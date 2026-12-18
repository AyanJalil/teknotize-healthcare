const { defineModel } = require("../helpers/model");

module.exports = defineModel(
  "StaffProfile",
  "st-",
  {
    name: { type: String, required: true, trim: true },
    designation: { type: String, required: true, trim: true },
    departmentId: String,
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
    employmentStatus: { type: String, enum: ["permanent", "contract", "visiting", "resigned"], default: "permanent" },
    joinedAt: String,
    userId: String,
  },
  { collection: "staff" },
);
