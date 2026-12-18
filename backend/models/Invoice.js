const { defineModel, sub } = require("../helpers/model");

const Item = sub({
  description: String,
  category: { type: String, enum: ["consultation", "lab", "room", "procedure", "pharmacy", "other"] },
  qty: Number,
  unitPrice: Number,
  amount: Number,
});

module.exports = defineModel(
  "Invoice",
  "inv-",
  {
    number: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    encounterId: String,
    admissionId: String,
    items: { type: [Item], default: [] },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    discountReason: String,
    tax: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    paid: { type: Number, default: 0 },
    status: { type: String, enum: ["unpaid", "partial", "paid", "void"], default: "unpaid" },
    voidReason: String,
    createdAt: { type: Date, default: Date.now },
    createdBy: String,
  },
  { indexes: [[{ status: 1, createdAt: -1 }], [{ encounterId: 1 }]] },
);
