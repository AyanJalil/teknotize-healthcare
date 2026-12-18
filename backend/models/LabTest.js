const { defineModel } = require("../helpers/model");

module.exports = defineModel("LabTest", "t-", {
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, default: "" },
  specimen: { type: String, default: "" },
  unit: { type: String, default: "" },
  refLow: Number,
  refHigh: Number,
  refText: { type: String, default: "" },
  price: { type: Number, default: 0 },
  tatHours: { type: Number, default: 24 },
  preparation: { type: String, default: "" },
});
