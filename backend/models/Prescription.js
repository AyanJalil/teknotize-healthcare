const { defineModel, sub } = require("../helpers/model");

const Item = sub({
  medicineId: String,
  medicineName: String,
  dose: String,
  route: String,
  frequency: String,
  durationDays: Number,
  quantity: Number,
  instructions: String,
  dispensedQty: { type: Number, default: 0 },
});

module.exports = defineModel(
  "Prescription",
  "rx-",
  {
    number: { type: String, required: true, unique: true },
    encounterId: { type: String, required: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true },
    items: { type: [Item], default: [] },
    status: { type: String, enum: ["pending", "partially_dispensed", "dispensed", "cancelled"], default: "pending" },
    createdAt: { type: Date, default: Date.now },
  },
  { indexes: [[{ status: 1, createdAt: -1 }]] },
);
