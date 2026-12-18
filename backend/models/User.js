const { defineModel } = require("../helpers/model");
const { ROLES } = require("../constants/permissions");

// Staff accounts. The password hash and reset token never leave the server.
module.exports = defineModel(
  "User",
  "u-",
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    phone: { type: String, default: "" },
    role: { type: String, enum: ROLES, required: true },
    departmentId: String,
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    lastLoginAt: Date,
    createdAt: { type: Date, default: Date.now },
    passwordHash: { type: String, select: false },
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  {
    indexes: [[{ role: 1 }]],
    transform(ret) {
      delete ret.passwordHash;
      delete ret.resetTokenHash;
      delete ret.resetTokenExpires;
      return ret;
    },
  },
);
