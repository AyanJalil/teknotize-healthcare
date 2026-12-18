const Patient = require("../models/Patient");
const { toApi } = require("./model");
const { withPatients } = require("./patients");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const searchRx = (search) => {
  const s = typeof search === "string" ? search.trim() : "";
  return s ? new RegExp(escapeRegex(s), "i") : null;
};

/** Ids of patients whose name, MRN or phone match the search text. */
async function patientIdsMatching(search) {
  const rx = searchRx(search);
  if (!rx) return [];
  const s = search.trim();
  const parts = s.split(/\s+/);
  const nameClauses =
    parts.length > 1
      ? [{ firstName: new RegExp(escapeRegex(parts[0]), "i"), lastName: new RegExp(escapeRegex(parts.slice(1).join(" ")), "i") }]
      : [];
  const found = await Patient.find(
    { $or: [{ firstName: rx }, { lastName: rx }, { mrn: rx }, { phone: rx }, ...nameClauses] },
    { _id: 1 },
  ).lean();
  return found.map((p) => p._id);
}

/** Page number and size from the query string (same defaults as the mock API). */
function pageOf(q, defaultSize = 10) {
  const page = Math.max(1, Math.floor(Number(q.page ?? 1)) || 1);
  const pageSize = Math.min(500, Math.max(1, Math.floor(Number(q.pageSize ?? defaultSize)) || defaultSize));
  return { page, pageSize };
}

/**
 * Paged list: { items, total, page, pageSize }. Items that carry a patientId
 * get a `patient` reference, as every list in the frontend expects.
 */
async function paginate(Model, filter, sort, q = {}, defaultSize = 10, { attachPatient = true } = {}) {
  const { page, pageSize } = pageOf(q, defaultSize);
  const [rows, total] = await Promise.all([
    Model.find(filter).sort(sort).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Model.countDocuments(filter),
  ]);
  const items = toApi(rows);
  return { items: attachPatient ? await withPatients(items) : items, total, page, pageSize };
}

module.exports = { escapeRegex, searchRx, patientIdsMatching, pageOf, paginate };
