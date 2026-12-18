const { defineModel } = require("../helpers/model");

// Medication administration record (MAR) entries for admitted patients.
module.exports = defineModel(
  "MedicationAdministration",
  "mar-",
  {
    admissionId: { type: String, required: true, index: true },
    patientId: { type: String, required: true },
    medicineName: { type: String, required: true },
    dose: { type: String, default: "" },
    route: { type: String, default: "" },
    dueAt: { type: Date, required: true },
    status: { type: String, enum: ["due", "administered", "held", "refused"], default: "due" },
    reason: String,
    by: String,
    at: Date,
  },
  { collection: "mar" },
);
