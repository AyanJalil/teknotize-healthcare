const { defineModel, sub } = require("../helpers/model");

module.exports = defineModel(
  "Encounter",
  "e-",
  {
    number: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true },
    appointmentId: String,
    admissionId: String,
    status: { type: String, enum: ["draft", "finalized"], default: "draft" },
    complaint: { type: String, default: "" },
    history: { type: String, default: "" },
    examination: { type: String, default: "" },
    assessment: { type: String, default: "" },
    diagnoses: {
      type: [sub({ code: String, description: String, type: { type: String, enum: ["primary", "secondary"] } })],
      default: [],
    },
    plan: { type: String, default: "" },
    followUpDate: String,
    vitalsId: String,
    prescriptionId: String,
    labOrderIds: { type: [String], default: [] },
    addenda: { type: [sub({ text: String, by: String, at: Date })], default: [] },
    createdAt: { type: Date, default: Date.now },
    finalizedAt: Date,
  },
  { indexes: [[{ createdAt: -1 }], [{ doctorId: 1, status: 1 }]] },
);
