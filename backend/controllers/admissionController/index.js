const { differenceInCalendarDays } = require("date-fns");
const Admission = require("../../models/Admission");
const Bed = require("../../models/Bed");
const Ward = require("../../models/Ward");
const Patient = require("../../models/Patient");
const User = require("../../models/User");
const Vitals = require("../../models/Vitals");
const NursingNote = require("../../models/NursingNote");
const Mar = require("../../models/MedicationAdministration");
const Invoice = require("../../models/Invoice");
const Settings = require("../../models/Settings");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { paginate, searchRx, patientIdsMatching } = require("../../helpers/query");
const { withPatients } = require("../../helpers/patients");
const { toApi } = require("../../helpers/model");
const { runTxn } = require("../../helpers/txn");
const { ApiError, notFound, str } = require("../../helpers/http");
const { isYmd } = require("../../helpers/dates");
const { vitalsOf } = require("../encounterController");

exports.wards = async (req, res) => res.json(toApi(await Ward.find().lean()));
exports.beds = async (req, res) => res.json(toApi(await Bed.find().lean()));

exports.list = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.status) filter.status = str(q.status);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ number: rx }, { diagnosis: rx }, { patientId: { $in: await patientIdsMatching(q.search) } }];
  res.json(await paginate(Admission, filter, { admittedAt: -1 }, q));
};

exports.get = async (req, res) => {
  const a = await Admission.findById(req.params.id).lean();
  if (!a) notFound("Admission");
  const [vitals, notes, mar] = await Promise.all([
    Vitals.find({ admissionId: a._id }).sort({ recordedAt: -1 }).lean(),
    NursingNote.find({ admissionId: a._id }).sort({ at: -1 }).lean(),
    Mar.find({ admissionId: a._id }).sort({ dueAt: 1 }).lean(),
  ]);
  res.json({ admission: await withPatients(toApi(a)), vitals: toApi(vitals), notes: toApi(notes), mar: toApi(mar) });
};

exports.admit = async (req, res) => {
  const b = req.body ?? {};
  const input = { patientId: str(b.patientId), doctorId: str(b.doctorId), bedId: str(b.bedId), reason: str(b.reason).trim(), diagnosis: str(b.diagnosis).trim() };
  if (!input.patientId || !input.doctorId || !input.bedId || !input.reason) {
    throw new ApiError(422, "Patient, doctor, bed and reason are required.");
  }
  if (!(await Patient.exists({ _id: input.patientId }))) throw new ApiError(422, "Select a patient.");
  if (!(await User.exists({ _id: input.doctorId, role: "doctor" }))) throw new ApiError(422, "Select a doctor.");
  if (await Admission.exists({ patientId: input.patientId, status: "admitted" })) {
    throw new ApiError(409, "This patient is already admitted.");
  }
  const bed = await Bed.findById(input.bedId).lean();
  if (!bed) notFound("Bed");
  const created = await runTxn(async (session) => {
    const a = new Admission({ ...input, number: await nextNo("admission", "ADM-", 5, session), wardId: bed.wardId, status: "admitted" });
    // Prevent double allocation: the bed is taken only if it is still available.
    const taken = await Bed.findOneAndUpdate(
      { _id: bed._id, status: "available" },
      { status: "occupied", admissionId: a.id },
      { new: true, session },
    );
    if (!taken) throw new ApiError(409, `Bed ${bed.number} is not available.`);
    try {
      await a.save({ session });
    } catch (err) {
      if (!session) await Bed.updateOne({ _id: bed._id, admissionId: a.id }, { status: "available", $unset: { admissionId: 1 } });
      throw err;
    }
    await audit(req.user, "admit", "admission", a.id, `${a.number} → bed ${bed.number}`, session);
    return a;
  });
  res.status(201).json(toApi(created));
};

exports.transfer = async (req, res) => {
  const toBedId = str(req.body.toBedId);
  const reason = str(req.body.reason).trim();
  const a = await Admission.findById(req.params.id);
  if (!a) notFound("Admission");
  if (a.status !== "admitted") throw new ApiError(422, "Only current admissions can be transferred.");
  const result = await runTxn(async (session) => {
    const to = await Bed.findOneAndUpdate(
      { _id: toBedId, status: "available" },
      { status: "occupied", admissionId: a.id },
      { new: true, session },
    );
    if (!to) throw new ApiError(409, "The selected bed is not available.");
    await Bed.updateOne({ _id: a.bedId, admissionId: a.id }, { status: "cleaning", $unset: { admissionId: 1 } }, { session });
    a.transfers.push({ fromBedId: a.bedId, toBedId: to.id, reason, at: new Date(), by: req.user.id });
    a.bedId = to.id;
    a.wardId = to.wardId;
    await a.save({ session });
    await audit(req.user, "transfer", "admission", a.id, `→ bed ${to.number}`, session);
    return a;
  });
  res.json(toApi(result));
};

/** Discharge: writes the summary, frees the bed to cleaning, raises the final bill. */
exports.discharge = async (req, res) => {
  const b = req.body ?? {};
  const summary = {
    summary: str(b.summary).trim(),
    medications: str(b.medications).trim(),
    instructions: str(b.instructions).trim(),
    followUpDate: b.followUpDate && isYmd(b.followUpDate) ? b.followUpDate : undefined,
  };
  if (!summary.summary) throw new ApiError(422, "A discharge summary is required.");
  const a = await Admission.findById(req.params.id);
  if (!a) notFound("Admission");
  if (a.status !== "admitted") throw new ApiError(422, "This admission is not active.");
  const ward = await Ward.findById(a.wardId).lean();
  const settings = (await Settings.findById("facility").lean()) ?? { invoicePrefix: "INV-" };
  const result = await runTxn(async (session) => {
    const claimed = await Admission.findOneAndUpdate(
      { _id: a.id, status: "admitted" },
      { status: "discharged", dischargedAt: new Date(), discharge: { ...summary, dischargedBy: req.user.id } },
      { new: true, session },
    );
    if (!claimed) throw new ApiError(422, "This admission is not active.");
    await Bed.updateOne({ _id: a.bedId, admissionId: a.id }, { status: "cleaning", $unset: { admissionId: 1 } }, { session });
    const days = Math.max(1, differenceInCalendarDays(new Date(), a.admittedAt));
    const rate = ward?.dailyRate ?? 0;
    const total = days * rate;
    const [inv] = await Invoice.create(
      [
        {
          number: await nextNo("invoice", settings.invoicePrefix, 5, session),
          patientId: a.patientId,
          admissionId: a.id,
          items: [{ description: `${ward?.name ?? "Ward"} — ${days} day(s)`, category: "room", qty: days, unitPrice: rate, amount: total }],
          subtotal: total,
          discount: 0,
          tax: 0,
          total,
          paid: 0,
          status: "unpaid",
          createdBy: req.user.id,
        },
      ],
      { session },
    );
    claimed.invoiceId = inv.id;
    await claimed.save({ session });
    await audit(req.user, "discharge", "admission", a.id, a.number, session);
    return claimed;
  });
  res.json(toApi(result));
};

exports.setBedStatus = async (req, res) => {
  const status = str(req.body.status);
  if (!["available", "cleaning", "blocked"].includes(status)) throw new ApiError(422, "An occupied bed is freed by transfer or discharge.");
  const bed = await Bed.findById(req.params.id);
  if (!bed) notFound("Bed");
  if (bed.status === "occupied") throw new ApiError(422, "An occupied bed is freed by transfer or discharge.");
  const updated = await Bed.findOneAndUpdate({ _id: bed.id, status: { $ne: "occupied" } }, { status }, { new: true });
  if (!updated) throw new ApiError(422, "An occupied bed is freed by transfer or discharge.");
  await audit(req.user, "bed_status", "bed", bed.id, `${bed.number} → ${status}`);
  res.json(toApi(updated));
};

exports.addNote = async (req, res) => {
  const a = await Admission.findById(req.params.id).lean();
  if (!a) notFound("Admission");
  const note = str(req.body.note);
  if (!note.trim()) throw new ApiError(422, "Note text is required.");
  const type = ["observation", "handover", "escalation"].includes(req.body.type) ? req.body.type : "observation";
  const n = await NursingNote.create({ admissionId: a._id, patientId: a.patientId, type, note, by: req.user.id });
  await audit(req.user, "nursing_note", "admission", a._id, type);
  res.status(201).json(toApi(n));
};

exports.recordVitals = async (req, res) => {
  const a = await Admission.findById(req.params.id).lean();
  if (!a) notFound("Admission");
  const rec = await Vitals.create({ ...vitalsOf(req.body), patientId: a.patientId, admissionId: a._id, recordedBy: req.user.id });
  await audit(req.user, "record_vitals", "admission", a._id);
  res.status(201).json(toApi(rec));
};

exports.scheduleMedication = async (req, res) => {
  const a = await Admission.findById(req.params.id).lean();
  if (!a) notFound("Admission");
  const b = req.body ?? {};
  const dueAt = new Date(b.dueAt);
  if (!str(b.medicineName).trim() || Number.isNaN(dueAt.getTime())) throw new ApiError(422, "Medicine and due time are required.");
  const m = await Mar.create({
    admissionId: a._id,
    patientId: a.patientId,
    medicineName: str(b.medicineName).trim(),
    dose: str(b.dose).trim(),
    route: str(b.route).trim(),
    dueAt,
    status: "due",
  });
  await audit(req.user, "schedule_medication", "admission", a._id, m.medicineName);
  res.status(201).json(toApi(m));
};

exports.updateMedication = async (req, res) => {
  const status = str(req.body.status);
  const reason = str(req.body.reason).trim();
  if (!["administered", "held", "refused"].includes(status)) throw new ApiError(422, "Choose administered, held or refused.");
  if (status !== "administered" && !reason) throw new ApiError(422, "A reason is required when a dose is held or refused.");
  const m = await Mar.findOneAndUpdate(
    { _id: req.params.id, status: "due" },
    { status, reason: reason || undefined, by: req.user.id, at: new Date() },
    { new: true },
  );
  if (!m) {
    if (!(await Mar.exists({ _id: req.params.id }))) notFound("Medication entry");
    throw new ApiError(422, "This dose has already been recorded.");
  }
  await audit(req.user, `mar_${status}`, "admission", m.admissionId, m.medicineName);
  res.json(toApi(m));
};
