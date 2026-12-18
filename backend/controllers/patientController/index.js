const Patient = require("../../models/Patient");
const Appointment = require("../../models/Appointment");
const Encounter = require("../../models/Encounter");
const Prescription = require("../../models/Prescription");
const LabOrder = require("../../models/LabOrder");
const Admission = require("../../models/Admission");
const Invoice = require("../../models/Invoice");
const Vitals = require("../../models/Vitals");
const Settings = require("../../models/Settings");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { paginate, searchRx } = require("../../helpers/query");
const { digits } = require("../../helpers/patients");
const { toApi } = require("../../helpers/model");
const { ApiError, notFound, str } = require("../../helpers/http");
const { can } = require("../../constants/permissions");
const { isYmd } = require("../../helpers/dates");

const SEXES = ["male", "female", "other"];
const SEVERITIES = ["mild", "moderate", "severe"];

const cleanContact = (c = {}) => ({ name: str(c.name).trim(), phone: str(c.phone).trim(), relation: str(c.relation).trim() });
const cleanAllergies = (list) =>
  (Array.isArray(list) ? list : [])
    .map((a) => ({ substance: str(a?.substance).trim(), reaction: str(a?.reaction).trim(), severity: SEVERITIES.includes(a?.severity) ? a.severity : "mild" }))
    .filter((a) => a.substance);
const cleanStrings = (list) => (Array.isArray(list) ? list.map((x) => str(x).trim()).filter(Boolean) : []);

/** Only the demographic fields a request may set (no mass assignment). */
function demographics(body, partial) {
  const out = {};
  const set = (k, v) => {
    if (!partial || body[k] !== undefined) out[k] = v;
  };
  set("firstName", str(body.firstName).trim());
  set("lastName", str(body.lastName).trim());
  set("dob", str(body.dob));
  set("sex", SEXES.includes(body.sex) ? body.sex : "other");
  set("phone", str(body.phone).trim());
  set("cnic", str(body.cnic).trim() || undefined);
  set("email", str(body.email).trim() || undefined);
  set("address", str(body.address).trim());
  set("city", str(body.city).trim());
  set("bloodGroup", str(body.bloodGroup).trim() || undefined);
  set("emergencyContact", cleanContact(body.emergencyContact));
  if (out.phone !== undefined) out.phoneDigits = digits(out.phone);
  return out;
}

exports.list = async (req, res) => {
  const q = req.query;
  const rx = searchRx(q.search);
  const filter = {};
  if (rx) {
    const parts = String(q.search).trim().split(/\s+/);
    filter.$or = [{ mrn: rx }, { phone: rx }, { cnic: rx }, { firstName: rx }, { lastName: rx }];
    if (parts.length > 1) {
      filter.$or.push({ firstName: searchRx(parts[0]), lastName: searchRx(parts.slice(1).join(" ")) });
    }
  }
  res.json(await paginate(Patient, filter, { createdAt: -1 }, q, 10, { attachPatient: false }));
};

exports.get = async (req, res) => {
  const p = await Patient.findById(req.params.id);
  if (!p) notFound("Patient");
  res.json(toApi(p));
};

/** Likely duplicates: same phone, same CNIC, or same name + date of birth. */
exports.duplicates = async (req, res) => {
  const b = req.body ?? {};
  const or = [];
  if (str(b.phone).trim()) or.push({ phone: str(b.phone).trim() });
  if (str(b.cnic).trim()) or.push({ cnic: str(b.cnic).trim() });
  const first = str(b.firstName).trim();
  const last = str(b.lastName).trim();
  if ((first || last) && b.dob) {
    or.push({ firstName: new RegExp(`^${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), lastName: new RegExp(`^${last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"), dob: str(b.dob) });
  }
  if (!or.length) return res.json([]);
  const filter = { $or: or };
  if (b.excludeId) filter._id = { $ne: str(b.excludeId) };
  res.json(toApi(await Patient.find(filter).limit(20).lean()));
};

exports.create = async (req, res) => {
  const input = demographics(req.body ?? {}, false);
  if (!input.firstName || !input.lastName || !input.dob || !input.phone) {
    throw new ApiError(422, "Name, date of birth and phone are required.");
  }
  if (!isYmd(input.dob)) throw new ApiError(422, "Enter a valid date of birth.");
  if (!req.body.confirmDuplicate) {
    const dup = await Patient.findOne({ $or: [{ phone: input.phone }, ...(input.cnic ? [{ cnic: input.cnic }] : [])] }).lean();
    if (dup) {
      throw new ApiError(409, `A patient with this phone/CNIC already exists (${dup.mrn}). Confirm to register anyway.`);
    }
  }
  const settings = (await Settings.findById("facility").lean()) ?? { mrnPrefix: "MRN-" };
  const p = await Patient.create({
    ...input,
    allergies: cleanAllergies(req.body.allergies),
    alerts: cleanStrings(req.body.alerts),
    medicalHistory: str(req.body.medicalHistory),
    mrn: await nextNo("mrn", settings.mrnPrefix),
    createdBy: req.user.id,
  });
  await audit(req.user, "create", "patient", p.id, p.mrn);
  res.status(201).json(toApi(p));
};

exports.update = async (req, res) => {
  const p = await Patient.findById(req.params.id);
  if (!p) notFound("Patient");
  const input = demographics(req.body ?? {}, true);
  if (input.firstName === "" || input.lastName === "" || input.phone === "") {
    throw new ApiError(422, "Name, date of birth and phone are required.");
  }
  if (input.dob !== undefined && !isYmd(input.dob)) throw new ApiError(422, "Enter a valid date of birth.");
  // Clinical fields only through /clinical, and only for clinical roles.
  if (can(req.user.role, "patients.clinical")) {
    if (req.body.allergies !== undefined) input.allergies = cleanAllergies(req.body.allergies);
    if (req.body.alerts !== undefined) input.alerts = cleanStrings(req.body.alerts);
    if (req.body.medicalHistory !== undefined) input.medicalHistory = str(req.body.medicalHistory);
  }
  p.set(input);
  await p.save();
  await audit(req.user, "update", "patient", p.id, Object.keys(input).filter((k) => k !== "phoneDigits").join(", "));
  res.json(toApi(p));
};

/** Allergies/alerts are clinical data: doctors and nurses edit them. */
exports.updateClinical = async (req, res) => {
  const p = await Patient.findById(req.params.id);
  if (!p) notFound("Patient");
  p.allergies = cleanAllergies(req.body.allergies);
  p.alerts = cleanStrings(req.body.alerts);
  p.medicalHistory = str(req.body.medicalHistory);
  await p.save();
  await audit(req.user, "update_clinical", "patient", p.id);
  res.json(toApi(p));
};

exports.timeline = async (req, res) => {
  const id = req.params.id;
  if (!(await Patient.exists({ _id: id }))) notFound("Patient");
  const clinical = can(req.user.role, "patients.clinical");
  const billing = can(req.user.role, "billing.view");
  const none = Promise.resolve([]);
  const [appointments, admissions, encounters, prescriptions, labOrders, vitals, invoices] = await Promise.all([
    Appointment.find({ patientId: id }).sort({ date: -1, time: -1 }).lean(),
    Admission.find({ patientId: id }).sort({ admittedAt: -1 }).lean(),
    clinical ? Encounter.find({ patientId: id }).sort({ createdAt: -1 }).lean() : none,
    clinical ? Prescription.find({ patientId: id }).sort({ createdAt: -1 }).lean() : none,
    clinical ? LabOrder.find({ patientId: id }).sort({ orderedAt: -1 }).lean() : none,
    clinical ? Vitals.find({ patientId: id }).sort({ recordedAt: -1 }).lean() : none,
    billing ? Invoice.find({ patientId: id }).sort({ createdAt: -1 }).lean() : none,
  ]);
  await audit(req.user, "view", "patient_record", id);
  res.json({
    appointments: toApi(appointments),
    admissions: toApi(admissions),
    encounters: toApi(encounters),
    prescriptions: toApi(prescriptions),
    labOrders: toApi(labOrders),
    vitals: toApi(vitals),
    invoices: toApi(invoices),
  });
};
