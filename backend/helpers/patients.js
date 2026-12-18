const Patient = require("../models/Patient");
const User = require("../models/User");

const refOf = (p) => ({ id: p._id, mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, sex: p.sex, dob: p.dob });

/** Attach `patient: { id, mrn, name, sex, dob }` to items that have a patientId. */
async function withPatients(items) {
  const list = Array.isArray(items) ? items : [items];
  const ids = [...new Set(list.map((x) => x?.patientId).filter((x) => typeof x === "string"))];
  if (!ids.length) return items;
  const found = await Patient.find({ _id: { $in: ids } }, { mrn: 1, firstName: 1, lastName: 1, sex: 1, dob: 1 }).lean();
  const map = new Map(found.map((p) => [p._id, refOf(p)]));
  const out = list.map((x) => (x && typeof x.patientId === "string" ? { ...x, patient: map.get(x.patientId) } : x));
  return Array.isArray(items) ? out : out[0];
}

async function patientName(id) {
  const p = await Patient.findById(id, { firstName: 1, lastName: 1 }).lean();
  return p ? `${p.firstName} ${p.lastName}` : "Unknown";
}

/** id → name lookup for a set of user ids. */
async function userNames(ids) {
  const found = await User.find({ _id: { $in: [...new Set(ids.filter(Boolean))] } }, { name: 1 }).lean();
  return new Map(found.map((u) => [u._id, u.name]));
}

const digits = (v) => String(v ?? "").replace(/\D/g, "");

module.exports = { withPatients, patientName, userNames, refOf, digits };
