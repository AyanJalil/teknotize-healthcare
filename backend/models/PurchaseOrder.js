const { defineModel, sub } = require("../helpers/model");

module.exports = defineModel("PurchaseOrder", "po-", {
  number: { type: String, required: true, unique: true },
  supplierId: { type: String, required: true },
  items: { type: [sub({ medicineId: String, qty: Number, cost: Number })], default: [] },
  status: { type: String, enum: ["draft", "ordered", "received", "cancelled"], default: "ordered" },
  createdAt: { type: Date, default: Date.now },
  createdBy: String,
  receivedAt: Date,
});
