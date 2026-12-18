const { defineModel } = require("../helpers/model");

module.exports = defineModel("CashClosing", "cc-", {
  date: { type: String, required: true, unique: true }, // one closing per day
  expected: Number,
  counted: Number,
  variance: Number,
  notes: { type: String, default: "" },
  at: { type: Date, default: Date.now },
  by: String,
});
