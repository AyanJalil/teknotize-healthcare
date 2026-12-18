const { defineModel } = require("../helpers/model");

// Append-only audit trail (SRS section 10). The API offers no update or delete.
module.exports = defineModel(
  "AuditLog",
  "au-",
  {
    at: { type: Date, default: Date.now },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: String,
    details: String,
  },
  { collection: "auditlogs", indexes: [[{ at: -1 }], [{ actorId: 1, at: -1 }], [{ entity: 1, at: -1 }]] },
);
