const jwt = require("jsonwebtoken");
const Session = require("../models/Session");
const { appConfig } = require("../configs/app.config");

/** Create a server-side session and the JWT that points at it. */
async function openSession(kind, subjectId, req) {
  const hours = kind === "staff" ? appConfig.staffSessionHours : appConfig.portalSessionHours;
  const session = await Session.create({
    kind,
    subjectId,
    expiresAt: new Date(Date.now() + hours * 3600_000),
    ip: req?.ip,
    userAgent: String(req?.headers?.["user-agent"] ?? "").slice(0, 200),
  });
  const token = jwt.sign({ sid: session.id, sub: subjectId, kind }, appConfig.jwtSecret, { expiresIn: `${hours}h` });
  return token;
}

/** Decode a token and return its active session, or null. */
async function resolveSession(token, kind) {
  if (!token) return null;
  let decoded;
  try {
    decoded = jwt.verify(token, appConfig.jwtSecret);
  } catch {
    return null;
  }
  if (decoded.kind !== kind) return null;
  const session = await Session.findById(decoded.sid);
  if (!session || !session.isActive || session.kind !== kind || session.subjectId !== decoded.sub || session.expiresAt < new Date()) {
    return null;
  }
  return session;
}

/** End every session of a user or portal account (suspension, access turned off, password reset). */
const endAllSessions = (kind, subjectId) => Session.updateMany({ kind, subjectId, isActive: true }, { isActive: false });

module.exports = { openSession, resolveSession, endAllSessions };
