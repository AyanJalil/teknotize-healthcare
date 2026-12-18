const User = require("../../models/User");
const Department = require("../../models/Department");
const Ward = require("../../models/Ward");
const Bed = require("../../models/Bed");
const ServiceItem = require("../../models/ServiceItem");
const DoctorSchedule = require("../../models/DoctorSchedule");
const Settings = require("../../models/Settings");
const AuditLog = require("../../models/AuditLog");
const StaffProfile = require("../../models/StaffProfile");
const Shift = require("../../models/Shift");
const { CATEGORIES } = require("../../models/ServiceItem");
const { audit } = require("../../helpers/audit");
const { paginate, searchRx } = require("../../helpers/query");
const { toApi } = require("../../helpers/model");
const { endAllSessions } = require("../../helpers/sessions");
const { hashPassword, tempPassword } = require("../../helpers/security");
const { ApiError, notFound, str, num } = require("../../helpers/http");
const { isYmd, isHm } = require("../../helpers/dates");
const { ROLES } = require("../../constants/permissions");
const { appConfig } = require("../../configs/app.config");

/* ---------------- users & roles ---------------- */

/** Lightweight directory (id, name, role) every signed-in user may read. */
exports.directory = async (req, res) => {
  const users = await User.find({}, { name: 1, role: 1, departmentId: 1 }).lean();
  res.json(users.map((u) => ({ id: u._id, name: u.name, role: u.role, departmentId: u.departmentId })));
};

exports.users = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.status) filter.role = str(q.status);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ name: rx }, { email: rx }];
  res.json(await paginate(User, filter, { createdAt: 1 }, q, 50, { attachPatient: false }));
};

exports.createUser = async (req, res) => {
  const b = req.body ?? {};
  const input = {
    name: str(b.name).trim(),
    email: str(b.email).trim().toLowerCase(),
    phone: str(b.phone).trim(),
    role: b.role,
    departmentId: str(b.departmentId) || undefined,
  };
  if (!input.name || !/^\S+@\S+\.\S+$/.test(input.email)) throw new ApiError(422, "Name and a valid email are required.");
  if (!ROLES.includes(input.role)) throw new ApiError(422, "Choose a role.");
  if (await User.exists({ email: input.email })) throw new ApiError(409, "A user with this email already exists.");
  if (input.role === "super_admin" && req.user.role !== "super_admin") throw new ApiError(403, "Only a super admin can create another super admin.");
  const temp = tempPassword();
  const user = await User.create({ ...input, status: "active", passwordHash: await hashPassword(temp) });
  await audit(req.user, "create", "user", user.id, `${user.email} as ${user.role}`);
  res.status(201).json({ user: toApi(user), tempPassword: temp });
};

exports.updateUser = async (req, res) => {
  const b = req.body ?? {};
  const u = await User.findById(req.params.id);
  if (!u) notFound("User");
  const input = {};
  if (b.name !== undefined) input.name = str(b.name).trim();
  if (b.phone !== undefined) input.phone = str(b.phone).trim();
  if (b.departmentId !== undefined) input.departmentId = str(b.departmentId) || undefined;
  if (b.email !== undefined) {
    input.email = str(b.email).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(input.email)) throw new ApiError(422, "Name and a valid email are required.");
    if (await User.exists({ email: input.email, _id: { $ne: u.id } })) throw new ApiError(409, "A user with this email already exists.");
  }
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) throw new ApiError(422, "Choose a role.");
    input.role = b.role;
  }
  if (b.status !== undefined) {
    if (!["active", "suspended"].includes(b.status)) throw new ApiError(422, "Unknown status.");
    input.status = b.status;
  }
  if (input.name === "") throw new ApiError(422, "Name and a valid email are required.");
  if (u.id === req.user.id && (input.status === "suspended" || (input.role && input.role !== u.role))) {
    throw new ApiError(422, "You cannot suspend yourself or change your own role.");
  }
  if ((u.role === "super_admin" || input.role === "super_admin") && req.user.role !== "super_admin") {
    throw new ApiError(403, "Only a super admin can change super admin accounts.");
  }
  const roleChanged = Boolean(input.role && input.role !== u.role);
  u.set(input);
  await u.save();
  // A suspended user, or one whose role changed, is signed out everywhere.
  if (input.status === "suspended" || roleChanged) await endAllSessions("staff", u.id);
  await audit(req.user, input.status ? `user_${input.status}` : "update", "user", u.id, Object.keys(input).join(", "));
  res.json(toApi(u));
};

exports.resetUserPassword = async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) notFound("User");
  if (u.role === "super_admin" && req.user.role !== "super_admin") throw new ApiError(403, "Only a super admin can change super admin accounts.");
  const temp = tempPassword();
  await User.updateOne({ _id: u.id }, { passwordHash: await hashPassword(temp) });
  await endAllSessions("staff", u.id);
  await audit(req.user, "reset_password", "user", u.id);
  res.json({ tempPassword: temp });
};

/* ---------------- facility setup ---------------- */

exports.departments = async (req, res) => res.json(toApi(await Department.find().lean()));

exports.saveDepartment = async (req, res) => {
  const id = req.params.id;
  const dep = { code: str(req.body.code).trim(), name: str(req.body.name).trim(), type: req.body.type === "support" ? "support" : "clinical" };
  if (!dep.name || !dep.code) throw new ApiError(422, "Code and name are required.");
  if (await Department.exists({ code: dep.code, ...(id ? { _id: { $ne: id } } : {}) })) throw new ApiError(409, "Department code already exists.");
  let saved;
  if (id) {
    saved = await Department.findById(id);
    if (!saved) notFound("Department");
    saved.set(dep);
    await saved.save();
  } else {
    saved = await Department.create(dep);
  }
  await audit(req.user, id ? "update" : "create", "department", saved.id, saved.name);
  res.status(id ? 200 : 201).json(toApi(saved));
};

const WARD_TYPES = ["general", "private", "icu", "maternity", "pediatric"];

exports.saveWard = async (req, res) => {
  const id = req.params.id;
  const b = req.body ?? {};
  const w = { name: str(b.name).trim(), type: WARD_TYPES.includes(b.type) ? b.type : "general", floor: str(b.floor).trim(), dailyRate: Math.max(0, num(b.dailyRate)) };
  if (!w.name) throw new ApiError(422, "Ward name is required.");
  let saved;
  if (id) {
    saved = await Ward.findById(id);
    if (!saved) notFound("Ward");
    saved.set(w);
    await saved.save();
  } else {
    saved = await Ward.create(w);
    const count = Math.min(200, Math.max(0, Math.trunc(num(b.bedCount))));
    const prefix = str(b.bedPrefix).trim();
    if (count) {
      await Bed.insertMany(Array.from({ length: count }, (_, i) => ({ wardId: saved.id, number: `${prefix}${i + 1}`, status: "available" })));
    }
  }
  await audit(req.user, id ? "update" : "create", "ward", saved.id, saved.name);
  res.status(id ? 200 : 201).json(toApi(saved));
};

exports.addBed = async (req, res) => {
  const wardId = str(req.body.wardId);
  const number = str(req.body.number).trim();
  if (!number) throw new ApiError(422, "Bed number is required.");
  if (!(await Ward.exists({ _id: wardId }))) throw new ApiError(422, "Choose a ward.");
  if (await Bed.exists({ wardId, number })) throw new ApiError(409, "Bed number already exists in this ward.");
  const bed = await Bed.create({ wardId, number, status: "available" });
  await audit(req.user, "create", "bed", bed.id, number);
  res.status(201).json(toApi(bed));
};

exports.services = async (req, res) => res.json(toApi(await ServiceItem.find().lean()));

exports.saveService = async (req, res) => {
  const id = req.params.id;
  const b = req.body ?? {};
  const s = {
    code: str(b.code).trim(),
    name: str(b.name).trim(),
    category: CATEGORIES.includes(b.category) ? b.category : "other",
    price: num(b.price, -1),
    active: b.active !== false,
  };
  if (!s.code || !s.name || s.price < 0) throw new ApiError(422, "Code, name and a valid price are required.");
  if (await ServiceItem.exists({ code: s.code, ...(id ? { _id: { $ne: id } } : {}) })) throw new ApiError(409, "Service code already exists.");
  let saved;
  if (id) {
    saved = await ServiceItem.findById(id);
    if (!saved) notFound("Service");
    saved.set(s);
    await saved.save();
  } else {
    saved = await ServiceItem.create(s);
  }
  await audit(req.user, id ? "update" : "create", "service", saved.id, `${saved.code} @ ${saved.price}`);
  res.status(id ? 200 : 201).json(toApi(saved));
};

exports.saveSchedule = async (req, res) => {
  const doctorId = req.params.doctorId;
  const b = req.body ?? {};
  if (!(await User.exists({ _id: doctorId, role: "doctor" }))) throw new ApiError(422, "Choose a doctor.");
  const s = {
    doctorId,
    days: [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    start: str(b.start),
    end: str(b.end),
    slotMin: Math.trunc(num(b.slotMin, 15)),
    fee: Math.max(0, num(b.fee)),
  };
  if (!isHm(s.start) || !isHm(s.end)) throw new ApiError(422, "Enter start and end times.");
  if (s.start >= s.end) throw new ApiError(422, "End time must be after start time.");
  if (s.slotMin < 5 || s.slotMin > 240) throw new ApiError(422, "Slot length must be between 5 and 240 minutes.");
  await DoctorSchedule.findOneAndUpdate({ doctorId }, { $set: s, $setOnInsert: { _id: doctorId } }, { upsert: true });
  await audit(req.user, "update", "doctor_schedule", doctorId);
  res.json(s);
};

exports.settings = async (req, res) => {
  res.json(toApi((await Settings.findById("facility").lean()) ?? (await Settings.create({ _id: "facility" }))));
};

exports.saveSettings = async (req, res) => {
  const b = req.body ?? {};
  const s = {
    facilityName: str(b.facilityName).trim(),
    address: str(b.address).trim(),
    phone: str(b.phone).trim(),
    email: str(b.email).trim(),
    currency: str(b.currency).trim() || "PKR",
    timezone: str(b.timezone).trim() || "Asia/Karachi",
    taxRate: num(b.taxRate, -1),
    mrnPrefix: str(b.mrnPrefix).trim() || "MRN-",
    invoicePrefix: str(b.invoicePrefix).trim() || "INV-",
  };
  if (!s.facilityName) throw new ApiError(422, "Facility name is required.");
  if (s.taxRate < 0 || s.taxRate > 100) throw new ApiError(422, "Tax rate must be between 0 and 100.");
  const saved = await Settings.findByIdAndUpdate("facility", s, { upsert: true, new: true });
  await audit(req.user, "update", "settings");
  res.json(toApi(saved));
};

exports.auditLogs = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.status) filter.entity = str(q.status);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ actorName: rx }, { action: rx }, { entity: rx }, { details: rx }];
  res.json(await paginate(AuditLog, filter, { at: -1 }, q, 25, { attachPatient: false }));
};

/** Demo only: wipe the database back to the synthetic seed. */
exports.resetDemo = async (req, res) => {
  if (!appConfig.demoMode) throw new ApiError(403, "Demo reset is turned off on this server.");
  const { seedDatabase } = require("../../data/seed");
  await seedDatabase();
  res.json({ ok: true });
};

/* ---------------- staff & roster ---------------- */

exports.staff = async (req, res) => {
  const rx = searchRx(req.query.search);
  res.json(toApi(await StaffProfile.find(rx ? { $or: [{ name: rx }, { designation: rx }] } : {}).lean()));
};

exports.saveStaff = async (req, res) => {
  const id = req.params.id;
  const b = req.body ?? {};
  const s = {
    name: str(b.name).trim(),
    designation: str(b.designation).trim(),
    departmentId: str(b.departmentId) || undefined,
    phone: str(b.phone).trim(),
    email: str(b.email).trim(),
    employmentStatus: ["permanent", "contract", "visiting", "resigned"].includes(b.employmentStatus) ? b.employmentStatus : "permanent",
    joinedAt: isYmd(b.joinedAt) ? b.joinedAt : undefined,
    userId: str(b.userId) || undefined,
  };
  if (!s.name || !s.designation) throw new ApiError(422, "Name and designation are required.");
  let saved;
  if (id) {
    saved = await StaffProfile.findById(id);
    if (!saved) notFound("Staff member");
    saved.set(s);
    await saved.save();
  } else {
    saved = await StaffProfile.create(s);
  }
  await audit(req.user, id ? "update" : "create", "staff", saved.id, saved.name);
  res.status(id ? 200 : 201).json(toApi(saved));
};

exports.shifts = async (req, res) => {
  const from = str(req.query.from);
  const to = str(req.query.to);
  if (!isYmd(from) || !isYmd(to)) throw new ApiError(422, "Choose a valid date range.");
  res.json(toApi(await Shift.find({ date: { $gte: from, $lte: to } }).lean()));
};

exports.setShift = async (req, res) => {
  const staffId = str(req.body.staffId);
  const date = str(req.body.date);
  const shift = str(req.body.shift);
  if (!["morning", "evening", "night", "off"].includes(shift) || !isYmd(date)) throw new ApiError(422, "Choose a shift and date.");
  if (!(await StaffProfile.exists({ _id: staffId }))) notFound("Staff member");
  const s = await Shift.findOneAndUpdate({ staffId, date }, { $set: { shift } }, { upsert: true, new: true });
  await audit(req.user, "set_shift", "staff", staffId, `${date}: ${shift}`);
  res.json(toApi(s));
};
