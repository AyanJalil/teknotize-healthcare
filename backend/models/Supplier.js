const { defineModel } = require("../helpers/model");

module.exports = defineModel("Supplier", "s-", {
  name: { type: String, required: true, trim: true },
  contactPerson: { type: String, default: "" },
  phone: { type: String, default: "" },
  email: { type: String, default: "" },
  address: { type: String, default: "" },
});
