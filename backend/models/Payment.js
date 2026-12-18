const { defineModel } = require("../helpers/model");

// Payments and refunds (negative amount). Never edited or deleted.
module.exports = defineModel(
  "Payment",
  "pay-",
  {
    receiptNo: { type: String, required: true, unique: true },
    invoiceId: { type: String, required: true, index: true },
    patientId: { type: String, required: true },
    amount: { type: Number, required: true },
    method: { type: String, enum: ["cash", "card", "bank", "other"], required: true },
    reference: String,
    reason: String,
    at: { type: Date, default: Date.now },
    by: String,
  },
  { indexes: [[{ at: -1 }]] },
);
