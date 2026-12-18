const { defineModel, Mixed } = require("../helpers/model");

// Short-lived verification codes for portal sign-up and password reset. Only
// a hash of the code is stored; the TTL index deletes expired requests.
module.exports = defineModel(
  "PortalOtp",
  "otp-",
  {
    kind: { type: String, enum: ["register", "reset"], required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    register: Mixed, // sign-up form, password already hashed
    patientId: String,
    accountId: String,
  },
  { collection: "portalotps", indexes: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]] },
);
