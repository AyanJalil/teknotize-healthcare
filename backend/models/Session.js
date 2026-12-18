const { defineModel } = require("../helpers/model");

// Server-side sessions (as in the HVAC backend): a valid JWT is not enough,
// the session must also be active. Logout, suspension or turning off portal
// access ends it at once. Expired sessions are removed by the TTL index.
module.exports = defineModel(
  "Session",
  "ses-",
  {
    kind: { type: String, enum: ["staff", "portal"], required: true },
    subjectId: { type: String, required: true }, // user id or portal account id
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
    lastUsedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    ip: String,
    userAgent: String,
  },
  { indexes: [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }], [{ kind: 1, subjectId: 1, isActive: 1 }]] },
);
