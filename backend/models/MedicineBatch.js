const { defineModel } = require("../helpers/model");

module.exports = defineModel(
  "MedicineBatch",
  "b-",
  {
    medicineId: { type: String, required: true },
    batchNo: { type: String, required: true },
    supplierId: String,
    receivedAt: { type: Date, default: Date.now },
    expiry: { type: String, required: true }, // yyyy-MM-dd
    cost: { type: Number, default: 0 },
    price: { type: Number, default: 0 },
    qty: { type: Number, default: 0, min: 0 },
  },
  { collection: "batches", indexes: [[{ medicineId: 1, expiry: 1 }]] },
);
