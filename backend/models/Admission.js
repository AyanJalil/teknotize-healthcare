const { defineModel, sub } = require("../helpers/model");

module.exports = defineModel(
  "Admission",
  "ad-",
  {
    number: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true },
    reason: { type: String, default: "" },
    diagnosis: { type: String, default: "" },
    wardId: String,
    bedId: String,
    status: { type: String, enum: ["requested", "admitted", "discharged", "cancelled"], default: "admitted" },
    admittedAt: { type: Date, default: Date.now },
    transfers: {
      type: [sub({ fromBedId: String, toBedId: String, reason: String, at: Date, by: String })],
      default: [],
    },
    dischargedAt: Date,
    discharge: sub({ summary: String, medications: String, instructions: String, followUpDate: String, dischargedBy: String }),
    invoiceId: String,
  },
  { indexes: [[{ status: 1, admittedAt: -1 }]] },
);
