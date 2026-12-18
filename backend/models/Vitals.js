const { defineModel } = require("../helpers/model");

module.exports = defineModel(
  "Vitals",
  "v-",
  {
    patientId: { type: String, required: true, index: true },
    encounterId: String,
    admissionId: { type: String, index: true },
    temperature: Number,
    pulse: Number,
    systolic: Number,
    diastolic: Number,
    respRate: Number,
    spo2: Number,
    heightCm: Number,
    weightKg: Number,
    painScore: Number,
    recordedAt: { type: Date, default: Date.now },
    recordedBy: String,
  },
  { collection: "vitals" },
);
