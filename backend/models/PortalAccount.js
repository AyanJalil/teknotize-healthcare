const { defineModel } = require("../helpers/model");

// A patient's own sign-in for the portal; separate from staff users.
module.exports = defineModel(
  "PortalAccount",
  "pa-",
  {
    patientId: { type: String, required: true, unique: true },
    status: { type: String, enum: ["active", "disabled"], default: "active" },
    createdAt: { type: Date, default: Date.now },
    lastLoginAt: Date,
    passwordHash: { type: String, select: false },
  },
  {
    transform(ret) {
      delete ret.passwordHash;
      return ret;
    },
  },
);
