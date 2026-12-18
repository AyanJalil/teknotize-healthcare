const { defineModel } = require("../helpers/model");

// Append-only stock ledger: every receipt, dispense, adjustment and return.
module.exports = defineModel(
  "StockTransaction",
  "tx-",
  {
    medicineId: { type: String, required: true },
    batchId: { type: String, required: true },
    type: { type: String, enum: ["receipt", "dispense", "adjustment", "return"], required: true },
    qty: { type: Number, required: true }, // signed
    balanceAfter: Number,
    ref: String,
    reason: String,
    at: { type: Date, default: Date.now },
    by: String,
  },
  { collection: "stocktransactions", indexes: [[{ at: -1 }], [{ medicineId: 1, at: -1 }]] },
);
