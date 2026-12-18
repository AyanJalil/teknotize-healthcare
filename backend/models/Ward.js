const { defineModel } = require("../helpers/model");

module.exports = defineModel("Ward", "w-", {
  name: { type: String, required: true, trim: true },
  type: { type: String, enum: ["general", "private", "icu", "maternity", "pediatric"], default: "general" },
  floor: { type: String, default: "" },
  dailyRate: { type: Number, default: 0 },
});
