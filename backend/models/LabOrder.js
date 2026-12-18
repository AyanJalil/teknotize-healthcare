const { defineModel, sub } = require("../helpers/model");

const OrderTest = sub({
  testId: String,
  name: String,
  unit: String,
  refText: String,
  result: String,
  flag: { type: String, enum: ["normal", "low", "high", "critical"] },
  comment: String,
});

module.exports = defineModel(
  "LabOrder",
  "lo-",
  {
    number: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    doctorId: String,
    encounterId: String,
    priority: { type: String, enum: ["routine", "urgent"], default: "routine" },
    status: {
      type: String,
      enum: ["ordered", "collected", "in_process", "completed", "verified", "rejected"],
      default: "ordered",
    },
    tests: { type: [OrderTest], default: [] },
    orderedAt: { type: Date, default: Date.now },
    sampleBarcode: String,
    collectedAt: Date,
    collectedBy: String,
    resultedAt: Date,
    resultedBy: String,
    verifiedAt: Date,
    verifiedBy: String,
    rejectionReason: String,
    revisions: { type: [sub({ at: Date, by: String, note: String })], default: [] },
  },
  { indexes: [[{ status: 1, orderedAt: -1 }]] },
);
