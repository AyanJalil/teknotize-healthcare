const LabTest = require("../../models/LabTest");
const LabOrder = require("../../models/LabOrder");
const Patient = require("../../models/Patient");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { pageOf, searchRx, patientIdsMatching } = require("../../helpers/query");
const { withPatients } = require("../../helpers/patients");
const { toApi } = require("../../helpers/model");
const { ApiError, notFound, str, num } = require("../../helpers/http");

exports.tests = async (req, res) => res.json(toApi(await LabTest.find().lean()));

function testFields(b) {
  const opt = (v) => (v === undefined || v === null || v === "" ? undefined : num(v));
  return {
    code: str(b.code).trim(),
    name: str(b.name).trim(),
    category: str(b.category).trim(),
    specimen: str(b.specimen).trim(),
    unit: str(b.unit).trim(),
    refLow: opt(b.refLow),
    refHigh: opt(b.refHigh),
    refText: str(b.refText).trim(),
    price: Math.max(0, num(b.price)),
    tatHours: Math.max(0, num(b.tatHours, 24)),
    preparation: str(b.preparation).trim(),
  };
}

exports.saveTest = async (req, res) => {
  const t = testFields(req.body ?? {});
  const id = req.params.id;
  if (!t.code || !t.name) throw new ApiError(422, "Code and name are required.");
  if (await LabTest.exists({ code: t.code, ...(id ? { _id: { $ne: id } } : {}) })) throw new ApiError(409, "Test code already exists.");
  let saved;
  if (id) {
    saved = await LabTest.findById(id);
    if (!saved) notFound("Test");
    saved.set(t);
    if (t.refLow === undefined) saved.refLow = undefined;
    if (t.refHigh === undefined) saved.refHigh = undefined;
    await saved.save();
  } else {
    saved = await LabTest.create(t);
  }
  await audit(req.user, id ? "update" : "create", "lab_test", saved.id, saved.code);
  res.status(id ? 200 : 201).json(toApi(saved));
};

const STATUS_ORDER = ["ordered", "collected", "in_process", "completed", "verified", "rejected"];

exports.orders = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.status === "pending") filter.status = { $nin: ["verified", "rejected"] };
  else if (q.status) filter.status = str(q.status);
  if (q.patientId) filter.patientId = str(q.patientId);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ number: rx }, { sampleBarcode: rx }, { patientId: { $in: await patientIdsMatching(q.search) } }];
  // Urgent first, then by workflow stage, then newest: computed fields, so sort in an aggregation.
  const { page, pageSize } = pageOf(q);
  const [rows, total] = await Promise.all([
    LabOrder.aggregate([
      { $match: filter },
      {
        $addFields: {
          _urgent: { $cond: [{ $eq: ["$priority", "urgent"] }, 0, 1] },
          _stage: { $indexOfArray: [STATUS_ORDER, "$status"] },
        },
      },
      { $sort: { _urgent: 1, _stage: 1, orderedAt: -1 } },
      { $skip: (page - 1) * pageSize },
      { $limit: pageSize },
      { $project: { _urgent: 0, _stage: 0 } },
    ]),
    LabOrder.countDocuments(filter),
  ]);
  res.json({ items: await withPatients(toApi(rows)), total, page, pageSize });
};

exports.order = async (req, res) => {
  const o = await LabOrder.findById(req.params.id).lean();
  if (!o) notFound("Lab order");
  res.json(await withPatients(toApi(o)));
};

async function load(id) {
  const o = await LabOrder.findById(id);
  if (!o) notFound("Lab order");
  return o;
}

exports.collect = async (req, res) => {
  const o = await load(req.params.id);
  if (o.status !== "ordered") throw new ApiError(422, "Sample already collected.");
  o.status = "collected";
  o.collectedAt = new Date();
  o.collectedBy = req.user.id;
  o.sampleBarcode = `SMP${String(Date.now()).slice(-8)}`;
  await o.save();
  await audit(req.user, "collect", "lab_order", o.id, o.sampleBarcode);
  res.json(toApi(o));
};

exports.process = async (req, res) => {
  const o = await load(req.params.id);
  if (o.status !== "collected") throw new ApiError(422, "Collect the sample first.");
  o.status = "in_process";
  await o.save();
  await audit(req.user, "process", "lab_order", o.id);
  res.json(toApi(o));
};

exports.reject = async (req, res) => {
  const reason = str(req.body.reason).trim();
  const o = await load(req.params.id);
  if (!reason) throw new ApiError(422, "A rejection reason is required.");
  if (["verified", "rejected"].includes(o.status)) throw new ApiError(422, "This order is closed.");
  o.status = "rejected";
  o.rejectionReason = reason;
  await o.save();
  await audit(req.user, "reject", "lab_order", o.id, reason);
  res.json(toApi(o));
};

/** Flag a numeric result against the test's reference range. */
function flagResult(test, value) {
  const n = Number(value);
  if (!test || String(value).trim() === "" || Number.isNaN(n) || test.refHigh === undefined || test.refHigh === null || test.refLow === undefined || test.refLow === null) {
    return "normal";
  }
  const span = test.refHigh - test.refLow;
  if (n > test.refHigh + span || n < test.refLow - span / 2) return "critical";
  if (n > test.refHigh) return "high";
  if (n < test.refLow) return "low";
  return "normal";
}
exports.flagResult = flagResult;

exports.results = async (req, res) => {
  const o = await load(req.params.id);
  if (!["collected", "in_process", "completed", "verified"].includes(o.status)) {
    throw new ApiError(422, "Results can be entered after the sample is collected.");
  }
  const incoming = Array.isArray(req.body.tests) ? req.body.tests : [];
  // Results are entered for the tests on the order: the client cannot add or swap tests.
  const results = o.tests.map((t) => {
    const r = incoming.find((x) => str(x?.testId) === t.testId) ?? {};
    return { result: str(r.result).trim(), comment: str(r.comment).trim() || undefined };
  });
  if (results.some((r) => !r.result)) throw new ApiError(422, "Enter a result for every test.");
  const catalog = new Map((await LabTest.find({ _id: { $in: o.tests.map((t) => t.testId) } }).lean()).map((t) => [t._id, t]));
  if (o.status === "verified" || o.status === "completed") {
    // Corrections are versioned, not silent overwrites.
    const changed = o.tests
      .map((t, i) => ({ t, prev: t.result, next: results[i].result }))
      .filter(({ prev, next }) => prev !== next)
      .map(({ t, prev, next }) => `${t.name}: ${prev} → ${next}`);
    if (changed.length) o.revisions.push({ at: new Date(), by: req.user.id, note: changed.join("; ") });
  }
  o.tests = o.tests.map((t, i) => ({
    testId: t.testId,
    name: t.name,
    unit: t.unit,
    refText: t.refText,
    result: results[i].result,
    comment: results[i].comment,
    flag: flagResult(catalog.get(t.testId), results[i].result),
  }));
  o.status = "completed";
  o.resultedAt = new Date();
  o.resultedBy = req.user.id;
  o.verifiedAt = undefined;
  o.verifiedBy = undefined;
  await o.save();
  await audit(req.user, "result", "lab_order", o.id, o.number);
  res.json(toApi(o));
};

exports.verify = async (req, res) => {
  const o = await LabOrder.findOneAndUpdate(
    { _id: req.params.id, status: "completed" },
    { status: "verified", verifiedAt: new Date(), verifiedBy: req.user.id },
    { new: true },
  );
  if (!o) {
    if (!(await LabOrder.exists({ _id: req.params.id }))) notFound("Lab order");
    throw new ApiError(422, "Only completed results can be verified.");
  }
  await audit(req.user, "verify", "lab_order", o.id, o.number);
  res.json(toApi(o));
};

/** Walk-in lab order from the lab counter (no encounter). */
exports.createOrder = async (req, res) => {
  const patientId = str(req.body.patientId);
  const testIds = Array.isArray(req.body.testIds) ? req.body.testIds.map(str) : [];
  if (!patientId || !testIds.length) throw new ApiError(422, "Select a patient and at least one test.");
  if (!(await Patient.exists({ _id: patientId }))) throw new ApiError(422, "Select a patient.");
  const tests = await LabTest.find({ _id: { $in: testIds } }).lean();
  if (!tests.length) throw new ApiError(422, "Select a patient and at least one test.");
  const o = await LabOrder.create({
    number: await nextNo("lab", "LAB-"),
    patientId,
    doctorId: str(req.body.doctorId),
    priority: req.body.priority === "urgent" ? "urgent" : "routine",
    status: "ordered",
    tests: tests.map((t) => ({ testId: t._id, name: t.name, unit: t.unit, refText: t.refText })),
  });
  await audit(req.user, "order", "lab_order", o.id, o.number);
  res.status(201).json(toApi(o));
};
