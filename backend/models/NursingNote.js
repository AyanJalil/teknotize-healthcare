const { defineModel } = require("../helpers/model");

module.exports = defineModel("NursingNote", "nn-", {
  admissionId: { type: String, required: true, index: true },
  patientId: { type: String, required: true },
  type: { type: String, enum: ["observation", "handover", "escalation"], default: "observation" },
  note: { type: String, required: true },
  at: { type: Date, default: Date.now },
  by: String,
});
