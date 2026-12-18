const Encounter = require("../../models/Encounter");
const Appointment = require("../../models/Appointment");
const Vitals = require("../../models/Vitals");
const Prescription = require("../../models/Prescription");
const LabOrder = require("../../models/LabOrder");
const LabTest = require("../../models/LabTest");
const Medicine = require("../../models/Medicine");
const Invoice = require("../../models/Invoice");
const DoctorSchedule = require("../../models/DoctorSchedule");
const Settings = require("../../models/Settings");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { paginate, searchRx, patientIdsMatching } = require("../../helpers/query");
const { withPatients } = require("../../helpers/patients");
const { toApi } = require("../../helpers/model");
const { runTxn } = require("../../helpers/txn");
const { ApiError, notFound, str, num } = require("../../helpers/http");
const { isYmd } = require("../../helpers/dates");

exports.list = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.doctorId) filter.doctorId = str(q.doctorId);
  if (q.status) filter.status = str(q.status);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ number: rx }, { assessment: rx }, { patientId: { $in: await patientIdsMatching(q.search) } }];
  res.json(await paginate(Encounter, filter, { createdAt: -1 }, q));
};

async function bundle(e) {
  const [vitals, prescription, labOrders] = await Promise.all([
    e.vitalsId ? Vitals.findById(e.vitalsId).lean() : null,
    e.prescriptionId ? Prescription.findById(e.prescriptionId).lean() : null,
    LabOrder.find({ _id: { $in: e.labOrderIds } }).lean(),
  ]);
  return {
    encounter: await withPatients(toApi(e)),
    vitals: toApi(vitals) ?? undefined,
    prescription: toApi(prescription) ?? undefined,
    labOrders: toApi(labOrders),
  };
}

exports.get = async (req, res) => {
  const e = await Encounter.findById(req.params.id);
  if (!e) notFound("Encounter");
  await audit(req.user, "view", "encounter", e.id, e.number);
  res.json(await bundle(e));
};

/** Doctor opens an encounter from a queued appointment (or reopens the draft). */
exports.start = async (req, res) => {
  const appt = await Appointment.findById(str(req.body.appointmentId));
  if (!appt) notFound("Appointment");
  if (appt.doctorId !== req.user.id && req.user.role === "doctor") {
    throw new ApiError(403, "This patient is assigned to another doctor.");
  }
  if (appt.encounterId && appt.encounterId !== "pending") {
    return res.json(toApi(await Encounter.findById(appt.encounterId)));
  }
  if (!["checked_in", "in_consultation"].includes(appt.status)) {
    throw new ApiError(422, "Check the patient in before starting the consultation.");
  }
  const e = await runTxn(async (session) => {
    // Claim the appointment first, so two clicks cannot open two encounters.
    const claimed = await Appointment.findOneAndUpdate(
      { _id: appt.id, encounterId: { $exists: false }, status: { $in: ["checked_in", "in_consultation"] } },
      { status: "in_consultation", encounterId: "pending" },
      { new: true, session },
    );
    if (!claimed) return null;
    const [created] = await Encounter.create(
      [
        {
          number: await nextNo("encounter", "ENC-", 5, session),
          patientId: appt.patientId,
          doctorId: appt.doctorId,
          appointmentId: appt.id,
          status: "draft",
          complaint: appt.reason,
        },
      ],
      { session },
    );
    await Appointment.updateOne({ _id: appt.id }, { encounterId: created.id }, { session });
    await audit(req.user, "create", "encounter", created.id, created.number, session);
    return created;
  });
  if (!e) {
    const again = await Appointment.findById(appt.id).lean();
    const existing = again?.encounterId && again.encounterId !== "pending" ? await Encounter.findById(again.encounterId) : null;
    if (existing) return res.json(toApi(existing));
    throw new ApiError(409, "This consultation is being opened. Please try again.");
  }
  res.status(201).json(toApi(e));
};

/** The draft encounter, if the caller may edit it. */
async function editable(req, id) {
  const e = await Encounter.findById(id);
  if (!e) notFound("Encounter");
  if (e.status === "finalized") throw new ApiError(422, "This note is signed. Add an addendum instead of editing it.");
  if (req.user.role === "doctor" && e.doctorId !== req.user.id) {
    throw new ApiError(403, "Only the treating doctor can edit this encounter.");
  }
  return e;
}

const cleanDiagnoses = (list) =>
  (Array.isArray(list) ? list : [])
    .map((d) => ({ code: str(d?.code).trim() || undefined, description: str(d?.description).trim(), type: d?.type === "secondary" ? "secondary" : "primary" }))
    .filter((d) => d.description);

exports.save = async (req, res) => {
  const e = await editable(req, req.params.id);
  const b = req.body ?? {};
  for (const k of ["complaint", "history", "examination", "assessment", "plan"]) {
    if (b[k] !== undefined) e[k] = str(b[k]);
  }
  if (b.diagnoses !== undefined) e.diagnoses = cleanDiagnoses(b.diagnoses);
  if (b.followUpDate !== undefined) {
    if (b.followUpDate && !isYmd(b.followUpDate)) throw new ApiError(422, "Enter a valid follow-up date.");
    e.followUpDate = b.followUpDate || undefined;
  }
  await e.save();
  await audit(req.user, "update", "encounter", e.id, e.number);
  res.json(toApi(e));
};

const VITAL_FIELDS = ["temperature", "pulse", "systolic", "diastolic", "respRate", "spo2", "heightCm", "weightKg", "painScore"];
const vitalsOf = (b) => {
  const out = {};
  for (const k of VITAL_FIELDS) {
    if (b?.[k] !== undefined && b[k] !== null && b[k] !== "") {
      const n = Number(b[k]);
      if (!Number.isFinite(n) || n < 0) throw new ApiError(422, `Enter a valid value for ${k}.`);
      out[k] = n;
    }
  }
  return out;
};
exports.vitalsOf = vitalsOf;

exports.recordVitals = async (req, res) => {
  const e = await Encounter.findById(req.params.id);
  if (!e) notFound("Encounter");
  const rec = await Vitals.create({ ...vitalsOf(req.body), patientId: e.patientId, encounterId: e.id, recordedBy: req.user.id });
  e.vitalsId = rec.id;
  await e.save();
  await audit(req.user, "record_vitals", "encounter", e.id);
  res.status(201).json(toApi(rec));
};

exports.savePrescription = async (req, res) => {
  const e = await editable(req, req.params.id);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const meds = new Map((await Medicine.find({ _id: { $in: items.map((i) => str(i?.medicineId)) } }).lean()).map((m) => [m._id, m]));
  const clean = items.map((it) => {
    const quantity = num(it?.quantity);
    if (!it?.medicineId || !str(it.dose).trim() || !str(it.frequency).trim() || !(quantity > 0)) {
      throw new ApiError(422, "Each medicine needs a dose, frequency and quantity.");
    }
    const m = meds.get(str(it.medicineId));
    if (!m) throw new ApiError(422, "Select a medicine from the formulary.");
    return {
      medicineId: m._id,
      medicineName: str(it.medicineName).trim() || `${m.brand} ${m.strength}`,
      dose: str(it.dose).trim(),
      route: str(it.route).trim(),
      frequency: str(it.frequency).trim(),
      durationDays: Math.max(0, num(it.durationDays)),
      quantity: Math.floor(quantity),
      instructions: str(it.instructions).trim(),
      dispensedQty: 0,
    };
  });
  let rx = e.prescriptionId ? await Prescription.findById(e.prescriptionId) : null;
  if (rx && rx.status !== "pending") throw new ApiError(422, "Pharmacy has already started dispensing this prescription.");
  if (!rx) {
    rx = new Prescription({ number: await nextNo("rx", "RX-"), encounterId: e.id, patientId: e.patientId, doctorId: e.doctorId });
    e.prescriptionId = rx.id;
  }
  rx.items = clean;
  // Only replace items that pharmacy has not touched (status check above is repeated atomically).
  if (!rx.isNew) {
    const r = await Prescription.updateOne({ _id: rx.id, status: "pending" }, { items: clean });
    if (!r.matchedCount) throw new ApiError(422, "Pharmacy has already started dispensing this prescription.");
  } else {
    await rx.save();
    await e.save();
  }
  await audit(req.user, "prescribe", "prescription", rx.id, `${rx.number} — ${clean.length} item(s)`);
  res.json(toApi(await Prescription.findById(rx.id)));
};

exports.orderLab = async (req, res) => {
  const e = await editable(req, req.params.id);
  const testIds = Array.isArray(req.body.testIds) ? req.body.testIds.map(str) : [];
  if (!testIds.length) throw new ApiError(422, "Select at least one test.");
  const tests = await LabTest.find({ _id: { $in: testIds } }).lean();
  if (!tests.length) throw new ApiError(422, "Select at least one test.");
  const order = await LabOrder.create({
    number: await nextNo("lab", "LAB-"),
    patientId: e.patientId,
    doctorId: e.doctorId,
    encounterId: e.id,
    priority: req.body.priority === "urgent" ? "urgent" : "routine",
    status: "ordered",
    tests: tests.map((t) => ({ testId: t._id, name: t.name, unit: t.unit, refText: t.refText })),
  });
  await Encounter.updateOne({ _id: e.id }, { $push: { labOrderIds: order.id } });
  await audit(req.user, "order", "lab_order", order.id, order.number);
  res.status(201).json(toApi(order));
};

/** Sign the note. Completes the visit and raises the consultation invoice. */
exports.finalize = async (req, res) => {
  const e = await editable(req, req.params.id);
  if (!e.diagnoses.length) throw new ApiError(422, "Add at least one diagnosis before signing.");
  const result = await runTxn(async (session) => {
    const signed = await Encounter.findOneAndUpdate(
      { _id: e.id, status: "draft" },
      { status: "finalized", finalizedAt: new Date() },
      { new: true, session },
    );
    if (!signed) throw new ApiError(422, "This note is signed. Add an addendum instead of editing it.");
    const appt = e.appointmentId ? await Appointment.findById(e.appointmentId).session(session ?? null) : null;
    if (appt) {
      appt.status = "completed";
      await appt.save({ session });
    }
    if (appt && !(await Invoice.exists({ encounterId: e.id }).session(session ?? null))) {
      const fee = (await DoctorSchedule.findOne({ doctorId: e.doctorId }).lean())?.fee ?? 2000;
      const settings = (await Settings.findById("facility").lean()) ?? { invoicePrefix: "INV-" };
      await Invoice.create(
        [
          {
            number: await nextNo("invoice", settings.invoicePrefix, 5, session),
            patientId: e.patientId,
            encounterId: e.id,
            items: [{ description: `Consultation — ${req.user.name}`, category: "consultation", qty: 1, unitPrice: fee, amount: fee }],
            subtotal: fee,
            discount: 0,
            tax: 0,
            total: fee,
            paid: 0,
            status: "unpaid",
            createdBy: req.user.id,
          },
        ],
        { session },
      );
    }
    await audit(req.user, "finalize", "encounter", e.id, e.number, session);
    return signed;
  });
  res.json(toApi(result));
};

/** Corrections to a signed note are appended, never overwritten. */
exports.addAddendum = async (req, res) => {
  const text = str(req.body.text);
  if (!text.trim()) throw new ApiError(422, "Addendum text is required.");
  const e = await Encounter.findByIdAndUpdate(
    req.params.id,
    { $push: { addenda: { text, by: req.user.id, at: new Date() } } },
    { new: true },
  );
  if (!e) notFound("Encounter");
  await audit(req.user, "addendum", "encounter", e.id, e.number);
  res.json(toApi(e));
};
