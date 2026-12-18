const { defineModel } = require("../helpers/model");

module.exports = defineModel("Expense", "ex-", {
  category: { type: String, required: true },
  description: { type: String, required: true },
  amount: { type: Number, required: true },
  at: { type: Date, default: Date.now },
  by: String,
});
