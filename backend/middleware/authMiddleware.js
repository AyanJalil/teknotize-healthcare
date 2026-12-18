const User = require("../models/User");
const { resolveSession } = require("../helpers/sessions");
const { can } = require("../constants/permissions");
const { ApiError } = require("../helpers/http");

const EXPIRED = "Your session has expired. Please sign in again.";

/**
 * Staff authentication (same header as the HVAC backend: x-auth-token). The
 * JWT must point at an active session, and the user must still be active, so
 * logout and suspension take effect immediately.
 */
async function verifyToken(req, res, next) {
  try {
    const token = req.header("x-auth-token");
    const session = await resolveSession(token, "staff");
    if (!session) return next(new ApiError(401, EXPIRED));
    const user = await User.findById(session.subjectId).lean();
    if (!user || user.status !== "active") return next(new ApiError(401, EXPIRED));
    req.user = { id: user._id, name: user.name, role: user.role, email: user.email, departmentId: user.departmentId };
    req.session = session;
    Session_touch(session);
    next();
  } catch (err) {
    next(err);
  }
}

// lastUsedAt is informational: update it at most once a minute, without waiting.
function Session_touch(session) {
  if (Date.now() - session.lastUsedAt.getTime() > 60_000) {
    session.lastUsedAt = new Date();
    session.save().catch(() => {});
  }
}

/** Server-side RBAC: deny by default. Use after verifyToken. */
const requirePerm = (perm) => (req, res, next) => {
  if (!can(req.user?.role, perm)) {
    return next(new ApiError(403, "You do not have permission to perform this action."));
  }
  next();
};

module.exports = verifyToken;
module.exports.verifyToken = verifyToken;
module.exports.requirePerm = requirePerm;
module.exports.touch = Session_touch;
