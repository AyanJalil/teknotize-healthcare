const AuditLog = require("../models/AuditLog");

/** Audit entry for a staff action. `actor` is req.user (or undefined = System). */
function audit(actor, action, entity, entityId, details, session) {
  return AuditLog.create(
    [
      {
        actorId: actor?.id ?? "system",
        actorName: actor?.name ?? "System",
        action,
        entity,
        entityId,
        details,
      },
    ],
    { session },
  );
}

/** Audit entry for something a patient did in the portal. */
function portalAudit(account, patientName, action, entity, entityId, details, session) {
  return AuditLog.create(
    [
      {
        actorId: `portal:${account.id}`,
        actorName: `${patientName} (patient portal)`,
        action,
        entity,
        entityId,
        details,
      },
    ],
    { session },
  );
}

module.exports = { audit, portalAudit };
