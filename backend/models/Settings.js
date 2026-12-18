const { defineModel } = require("../helpers/model");

// A single document (_id "facility").
module.exports = defineModel(
  "Settings",
  "",
  {
    facilityName: { type: String, default: "Teknotize Healthcare" },
    address: { type: String, default: "" },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
    currency: { type: String, default: "PKR" },
    timezone: { type: String, default: "Asia/Karachi" },
    taxRate: { type: Number, default: 0 },
    mrnPrefix: { type: String, default: "MRN-" },
    invoicePrefix: { type: String, default: "INV-" },
  },
  {
    collection: "settings",
    transform(ret) {
      delete ret.id;
      return ret;
    },
  },
);
