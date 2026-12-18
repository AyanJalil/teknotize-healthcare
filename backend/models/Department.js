const { defineModel } = require("../helpers/model");

module.exports = defineModel("Department", "dep-", {
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  type: { type: String, enum: ["clinical", "support"], default: "clinical" },
});
