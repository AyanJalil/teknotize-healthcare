const Appointment = require("../../models/Appointment");
const DoctorSchedule = require("../../models/DoctorSchedule");
const Patient = require("../../models/Patient");
const User = require("../../models/User");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { paginate, searchRx, patientIdsMatching } = require("../../helpers/query");
const { withPatients } = require("../../helpers/patients");
const { toApi } = require("../../helpers/model");
const { ApiError, notFound, str } = require("../../helpers/http");
const { today, nowHm, isYmd, isHm } = require("../../helpers/dates");
const { assertSlotFree, freeSlots, nextToken, slotKeyOf, slotRace } = require("../../helpers/scheduling");
const { can } = require("../../constants/permissions");

const TYPES = ["consultation", "follow_up", "walk_in"];

exports.list = async (req, res) => {
  const q = req.query;
  const filter = {};
  const dates = [];
  if (q.date) dates.push({ date: str(q.date) });
  if (q.from) dates.push({ date: { $gte: str(q.from) } });
  if (q.to) dates.push({ date: { $lte: str(q.to) } });
  if (dates.length) filter.$and = dates;
  if (q.doctorId) filter.doctorId = str(q.doctorId);
  if (q.patientId) filter.patientId = str(q.patientId);
  if (q.status) filter.status = str(q.status);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ number: rx }, { patientId: { $in: await patientIdsMatching(q.search) } }];
  res.json(await paginate(Appointment, filter, { date: 1, time: 1 }, q, 500));
};

/** Today's queue for the queue board and the doctor workspace. */
exports.queue = async (req, res) => {
  const filter = { date: today(), status: { $ne: "cancelled" } };
  if (req.query.doctorId) filter.doctorId = str(req.query.doctorId);
  const rows = toApi(await Appointment.find(filter).lean());
  rows.sort((a, b) => (a.token ?? 999) - (b.token ?? 999) || a.time.localeCompare(b.time));
  res.json(await withPatients(rows));
};

exports.schedules = async (req, res) => {
  res.json(toApi(await DoctorSchedule.find().lean()).map(({ id, ...s }) => s));
};

exports.slots = async (req, res) => {
  res.json(await freeSlots(str(req.query.doctorId), str(req.query.date)));
};

exports.book = async (req, res) => {
  const b = req.body ?? {};
  const doctor = await User.findOne({ _id: str(b.doctorId), role: "doctor" }).lean();
  if (!doctor) throw new ApiError(422, "Select a doctor.");
  if (!(await Patient.exists({ _id: str(b.patientId) }))) throw new ApiError(422, "Select a patient.");
  if (!TYPES.includes(b.type)) throw new ApiError(422, "Select the appointment type.");
  const sch = await DoctorSchedule.findOne({ doctorId: doctor._id }).lean();
  const duration = sch?.slotMin ?? 15;
  const walkIn = b.type === "walk_in";
  // A walk-in is always for today (server clock), whatever the client sent.
  const date = walkIn ? today() : str(b.date);
  const time = walkIn ? nowHm() : str(b.time);
  if (!walkIn && (!date || !time)) throw new ApiError(422, "Pick a date and time slot.");
  if (!walkIn && (!isYmd(date) || !isHm(time))) throw new ApiError(422, "Pick a date and time slot.");
  if (!walkIn && date < today()) throw new ApiError(422, "Appointments cannot be booked in the past.");
  if (!walkIn) await assertSlotFree(doctor._id, date, time, duration);
  const a = new Appointment({
    number: await nextNo("appointment", "APT-"),
    patientId: str(b.patientId),
    doctorId: doctor._id,
    departmentId: doctor.departmentId ?? "",
    date,
    time,
    durationMin: duration,
    type: b.type,
    status: walkIn ? "checked_in" : "booked",
    token: walkIn ? await nextToken(doctor._id, date) : undefined,
    reason: str(b.reason).trim().slice(0, 500),
    source: "desk",
  });
  a.slotKey = slotKeyOf(a);
  try {
    await a.save();
  } catch (err) {
    throw slotRace(err);
  }
  await audit(req.user, walkIn ? "walk_in" : "book", "appointment", a.id, a.number);
  res.status(201).json(toApi(a));
};

exports.reschedule = async (req, res) => {
  const date = str(req.body.date);
  const time = str(req.body.time);
  const a = await Appointment.findById(req.params.id);
  if (!a) notFound("Appointment");
  if (a.status !== "booked") throw new ApiError(422, "Only booked appointments can be rescheduled.");
  if (!isYmd(date) || !isHm(time)) throw new ApiError(422, "Pick a date and time slot.");
  if (date < today()) throw new ApiError(422, "Appointments cannot be booked in the past.");
  await assertSlotFree(a.doctorId, date, time, a.durationMin, a.id);
  a.date = date;
  a.time = time;
  a.slotKey = slotKeyOf(a);
  try {
    await a.save();
  } catch (err) {
    throw slotRace(err);
  }
  await audit(req.user, "reschedule", "appointment", a.id, `${date} ${time}`);
  res.json(toApi(a));
};

const ALLOWED = {
  booked: ["checked_in", "cancelled", "no_show"],
  checked_in: ["in_consultation", "cancelled", "no_show"],
  in_consultation: ["completed"],
  completed: [],
  cancelled: [],
  no_show: [],
};

/** POST /appointments/:id/check-in and /appointments/:id/status. */
exports.setStatus = async (req, res) => {
  const status = req.path.endsWith("/check-in") ? "checked_in" : str(req.body.status);
  if (!ALLOWED[status] && status !== "checked_in") throw new ApiError(422, "Unknown status.");
  const perm = status === "completed" || status === "in_consultation" ? "queue.view" : "appointments.manage";
  if (!can(req.user.role, perm)) throw new ApiError(403, "You do not have permission to perform this action.");
  const a = await Appointment.findById(req.params.id);
  if (!a) notFound("Appointment");
  if (!ALLOWED[a.status].includes(status)) {
    throw new ApiError(422, `Cannot change an appointment from "${a.status}" to "${status}".`);
  }
  if (status === "checked_in") a.token = await nextToken(a.doctorId, a.date);
  a.status = status;
  a.slotKey = slotKeyOf(a);
  await a.save();
  await audit(req.user, status, "appointment", a.id, a.number);
  res.json(toApi(a));
};
