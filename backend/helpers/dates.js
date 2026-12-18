const { format, addDays, startOfDay } = require("date-fns");

// The server runs in the facility's timezone (TZ, default Asia/Karachi; set in
// app.js before anything else loads), so "today" matches the hospital clock.
const ymd = (d = new Date()) => format(new Date(d), "yyyy-MM-dd");
const today = () => ymd(new Date());
const nowHm = () => format(new Date(), "HH:mm");

/** [start, end) of a calendar day, for querying Date fields. */
function dayBounds(dateStr) {
  const start = startOfDay(new Date(`${dateStr}T00:00:00`));
  return { start, end: addDays(start, 1) };
}

/** [start, end) covering from..to inclusive. */
function rangeBounds(from, to) {
  return { start: dayBounds(from).start, end: dayBounds(to).end };
}

const isYmd = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());
const isHm = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

module.exports = { ymd, today, nowHm, dayBounds, rangeBounds, isYmd, isHm };
