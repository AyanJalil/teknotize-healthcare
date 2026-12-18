// Scheduling rules shared by the staff appointment endpoints and the patient
// portal, so a slot can never be double-booked from either side.
const Appointment = require("../models/Appointment");
const DoctorSchedule = require("../models/DoctorSchedule");
const { ApiError } = require("./http");

const toMin = (t) => {
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + m;
};
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

const BLOCKING = ["booked", "checked_in", "in_consultation", "completed"];
const holdsSlot = (a) => a.type !== "walk_in" && BLOCKING.includes(a.status);
const slotKeyOf = (a) => (holdsSlot(a) ? `${a.doctorId}|${a.date}|${a.time}` : undefined);

/** Appointments that hold a slot for this doctor on this date. */
const takenOn = (doctorId, date, ignoreId, session) =>
  Appointment.find(
    { doctorId, date, type: { $ne: "walk_in" }, status: { $in: BLOCKING }, ...(ignoreId ? { _id: { $ne: ignoreId } } : {}) },
    { time: 1, durationMin: 1, number: 1 },
  )
    .session(session ?? null)
    .lean();

async function assertSlotFree(doctorId, date, time, duration, ignoreId, session) {
  const start = toMin(time);
  const clash = (await takenOn(doctorId, date, ignoreId, session)).find(
    (a) => start < toMin(a.time) + a.durationMin && toMin(a.time) < start + duration,
  );
  if (clash) throw new ApiError(409, `The doctor already has ${clash.number} at ${clash.time}. Pick another slot.`);
}

/** Free slots for a doctor on a date, from the doctor's weekly schedule. */
async function freeSlots(doctorId, date, ignoreId) {
  const sch = await DoctorSchedule.findOne({ doctorId }).lean();
  if (!sch || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return [];
  const dow = new Date(`${date}T00:00:00`).getDay();
  if (!sch.days.includes(dow)) return [];
  const taken = await takenOn(doctorId, date, ignoreId);
  const slots = [];
  for (let m = toMin(sch.start); m + sch.slotMin <= toMin(sch.end); m += sch.slotMin) {
    const busy = taken.some((a) => m < toMin(a.time) + a.durationMin && toMin(a.time) < m + sch.slotMin);
    if (!busy) slots.push(hhmm(m));
  }
  return slots;
}

async function nextToken(doctorId, date, session) {
  const top = await Appointment.findOne({ doctorId, date, token: { $exists: true, $ne: null } }, { token: 1 })
    .sort({ token: -1 })
    .session(session ?? null)
    .lean();
  return (top?.token ?? 0) + 1;
}

/** Turn a duplicate slotKey insert (two bookings at the same instant) into a 409. */
function slotRace(err) {
  if (err?.code === 11000 && String(err.message).includes("slotKey")) {
    return new ApiError(409, "That slot was just taken. Please pick another time.");
  }
  return err;
}

module.exports = { toMin, hhmm, holdsSlot, slotKeyOf, assertSlotFree, freeSlots, nextToken, slotRace, BLOCKING };
