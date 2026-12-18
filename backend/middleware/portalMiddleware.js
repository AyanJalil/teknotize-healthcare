const PortalAccount = require("../models/PortalAccount");
const Patient = require("../models/Patient");
const { resolveSession } = require("../helpers/sessions");
const { ApiError } = require("../helpers/http");
const { touch } = require("./authMiddleware");

/**
 * Patient-portal authentication. Every portal endpoint takes the patient from
 * this session (req.portal), never from the request, so one patient can never
 * read another's records. A disabled account is signed out at once.
 */
async function verifyPortal(req, res, next) {
  try {
    const session = await resolveSession(req.header("x-auth-token"), "portal");
    const expired = new ApiError(401, "Your session has expired. Please sign in again.");
    if (!session) return next(expired);
    const account = await PortalAccount.findById(session.subjectId).lean();
    if (!account || account.status !== "active") return next(expired);
    const patient = await Patient.findById(account.patientId);
    if (!patient) return next(expired);
    req.portal = { account: { ...account, id: account._id }, patient, name: `${patient.firstName} ${patient.lastName}` };
    req.session = session;
    touch(session);
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = verifyPortal;
