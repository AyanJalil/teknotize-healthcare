const { defineModel } = require("../helpers/model");

module.exports = defineModel(
  "Shift",
  "sh-",
  {
    staffId: { type: String, required: true },
    date: { type: String, required: true },
    shift: { type: String, enum: ["morning", "evening", "night", "off"], required: true },
  },
  { indexes: [[{ staffId: 1, date: 1 }, { unique: true }], [{ date: 1 }]] },
);
