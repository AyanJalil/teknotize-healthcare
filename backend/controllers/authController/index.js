const User = require("../../models/User");
const Session = require("../../models/Session");
const { audit } = require("../../helpers/audit");
const { openSession, endAllSessions } = require("../../helpers/sessions");
const { ApiError, str } = require("../../helpers/http");
const { hashPassword, checkPassword, sha256, randomToken, makeThrottle } = require("../../helpers/security");
const { sendEmail } = require("../../helpers/notify");
const { toApi } = require("../../helpers/model");
const { appConfig } = require("../../configs/app.config");
const { LOGIN_MAX_FAILURES, LOGIN_LOCK_MS } = require("../../constants/rules");

// 5 failed sign-ins per email lock it for a minute; one generic message (SRS section 10).
const throttle = makeThrottle(LOGIN_MAX_FAILURES, LOGIN_LOCK_MS);

exports.login = async (req, res) => {
  const email = str(req.body.email).trim().toLowerCase();
  const password = str(req.body.password);
  if (throttle.locked(email)) throw new ApiError(429, "Too many attempts. Please wait a minute and try again.");
  const user = await User.findOne({ email }).select("+passwordHash");
  const ok = user && (await checkPassword(password, user.passwordHash)) && user.status === "active";
  if (!ok) {
    throttle.fail(email);
    throw new ApiError(401, "Invalid email or password.");
  }
  throttle.clear(email);
  user.lastLoginAt = new Date();
  await user.save();
  const token = await openSession("staff", user.id, req);
  await audit(user, "login", "session");
  res.json({ user: toApi(user), token });
};

exports.logout = async (req, res) => {
  await Session.updateOne({ _id: req.session.id }, { isActive: false });
  await audit(req.user, "logout", "session");
  res.json({ ok: true });
};

exports.me = async (req, res) => {
  res.json(toApi(await User.findById(req.user.id)));
};

// Always the same answer whether or not the email exists (no account enumeration).
exports.forgotPassword = async (req, res) => {
  const email = str(req.body.email).trim().toLowerCase();
  const user = email && (await User.findOne({ email, status: "active" }));
  if (user) {
    const token = randomToken();
    await User.updateOne({ _id: user.id }, { resetTokenHash: sha256(token), resetTokenExpires: new Date(Date.now() + 30 * 60_000) });
    const link = `${appConfig.frontendUrl}/auth/reset-password?token=${token}`;
    await sendEmail(user.email, "Reset your password", `Open this link within 30 minutes to set a new password:\n${link}`);
    await audit(user, "request_password_reset", "user", user.id);
  }
  res.json({ message: "If an account exists for this email, a reset link has been sent." });
};

exports.resetPassword = async (req, res) => {
  const token = str(req.body.token);
  const password = str(req.body.password);
  const user = token
    ? await User.findOne({ resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() } }).select("+resetTokenHash")
    : null;
  if (!user) throw new ApiError(400, "This reset link is invalid or has expired.");
  if (password.length < 8) throw new ApiError(422, "Password must be at least 8 characters.");
  await User.updateOne(
    { _id: user.id },
    { passwordHash: await hashPassword(password), $unset: { resetTokenHash: 1, resetTokenExpires: 1 } },
  );
  await endAllSessions("staff", user.id);
  await audit(user, "reset_password", "user", user.id);
  res.json({ message: "Password updated. You can sign in now." });
};

exports.changePassword = async (req, res) => {
  const current = str(req.body.current);
  const next = str(req.body.next);
  const user = await User.findById(req.user.id).select("+passwordHash");
  if (!(await checkPassword(current, user.passwordHash))) throw new ApiError(422, "Current password is incorrect.");
  if (next.length < 8) throw new ApiError(422, "New password must be at least 8 characters.");
  user.passwordHash = await hashPassword(next);
  await user.save();
  // Sign out other devices; keep this session.
  await Session.updateMany({ kind: "staff", subjectId: user.id, isActive: true, _id: { $ne: req.session.id } }, { isActive: false });
  await audit(req.user, "change_password", "user", user.id);
  res.json({ message: "Password changed." });
};
