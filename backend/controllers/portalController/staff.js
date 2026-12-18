// Patient-portal access as seen and managed by staff on the patient record.
const PortalAccount = require("../../models/PortalAccount");
const { audit } = require("../../helpers/audit");
const { endAllSessions } = require("../../helpers/sessions");
const { ApiError } = require("../../helpers/http");

const view = (acc) => (acc ? { status: acc.status, createdAt: acc.createdAt, lastLoginAt: acc.lastLoginAt } : { status: "none" });

exports.getAccess = async (req, res) => {
  res.json(view(await PortalAccount.findOne({ patientId: req.params.id }).lean()));
};

/** Reception can switch a patient's online access off (e.g. lost phone) and back on. */
exports.setAccess = async (req, res) => {
  const status = req.body.status;
  if (!["active", "disabled"].includes(status)) throw new ApiError(422, "Choose active or disabled.");
  const acc = await PortalAccount.findOneAndUpdate({ patientId: req.params.id }, { status }, { new: true }).lean();
  if (!acc) throw new ApiError(404, "This patient has no online account.");
  // Turning access off signs the patient out at once.
  if (status === "disabled") await endAllSessions("portal", acc._id);
  await audit(req.user, status === "active" ? "enable_portal" : "disable_portal", "portal_account", acc._id, req.params.id);
  res.json(view(acc));
};
