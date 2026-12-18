const { defineModel } = require("../helpers/model");

module.exports = defineModel("Medicine", "m-", {
  generic: { type: String, required: true, trim: true },
  brand: { type: String, required: true, trim: true },
  strength: { type: String, required: true, trim: true },
  form: { type: String, enum: ["tablet", "capsule", "syrup", "injection", "cream", "drops", "inhaler"], default: "tablet" },
  unit: { type: String, default: "" },
  category: { type: String, default: "" },
  reorderLevel: { type: Number, default: 0 },
  price: { type: Number, default: 0 },
  storage: { type: String, default: "" },
});
