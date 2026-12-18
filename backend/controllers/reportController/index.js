const { addDays, subDays, differenceInCalendarDays, differenceInMinutes } = require("date-fns");
const M = require("../../models");
const { audit } = require("../../helpers/audit");
const { toApi } = require("../../helpers/model");
const { ApiError, str } = require("../../helpers/http");
const { ymd, today, dayBounds, rangeBounds, isYmd } = require("../../helpers/dates");
const { can } = require("../../constants/permissions");

const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const round1 = (n) => Math.round(n * 10) / 10;

/* ---------------- dashboard ---------------- */

/** One call for every role; each card is only filled if the role may see it. */
exports.dashboard = async (req, res) => {
  const user = req.user;
  const t = today();
  const mine = user.role === "doctor" ? { doctorId: user.id } : {};
  const soon = ymd(addDays(new Date(), 60));
  const from14 = ymd(subDays(new Date(), 13));
  const { start: todayStart, end: todayEnd } = dayBounds(t);

  const [todays, completed14, admitted, availableBeds, totalBeds, pendingLab, pendingRx, outstandingInv, todayPay, usableByMed, meds, nearExpiry, recent] =
    await Promise.all([
      M.Appointment.find({ date: t, ...mine }, { status: 1 }).lean(),
      M.Appointment.find({ date: { $gte: from14, $lte: t }, status: "completed", ...mine }, { date: 1 }).lean(),
      M.Admission.countDocuments({ status: "admitted" }),
      M.Bed.countDocuments({ status: "available" }),
      M.Bed.countDocuments({}),
      M.LabOrder.countDocuments({ status: { $nin: ["verified", "rejected"] } }),
      M.Prescription.countDocuments({ status: { $in: ["pending", "partially_dispensed"] } }),
      M.Invoice.find({ status: { $in: ["unpaid", "partial"] } }, { total: 1, paid: 1 }).lean(),
      M.Payment.aggregate([{ $match: { at: { $gte: todayStart, $lt: todayEnd } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
      M.MedicineBatch.aggregate([{ $match: { expiry: { $gte: t } } }, { $group: { _id: "$medicineId", qty: { $sum: "$qty" } } }]),
      M.Medicine.find({}, { reorderLevel: 1 }).lean(),
      M.MedicineBatch.countDocuments({ qty: { $gt: 0 }, expiry: { $gte: t, $lte: soon } }),
      // Recent activity carries no patient names (shared screens).
      M.AuditLog.find(can(user.role, "audit.view") ? {} : { actorId: user.id }).sort({ at: -1 }).limit(8).lean(),
    ]);
  const stock = new Map(usableByMed.map((x) => [x._id, x.qty]));
  res.json({
    todayAppointments: todays.length,
    waiting: todays.filter((a) => a.status === "checked_in").length,
    inConsultation: todays.filter((a) => a.status === "in_consultation").length,
    completedToday: todays.filter((a) => a.status === "completed").length,
    currentAdmissions: admitted,
    availableBeds,
    totalBeds,
    pendingLab,
    pendingRx,
    unpaidInvoices: outstandingInv.length,
    outstanding: sum(outstandingInv, (i) => i.total - i.paid),
    todayCollection: todayPay[0]?.t ?? 0,
    lowStock: meds.filter((m) => (stock.get(m._id) ?? 0) <= m.reorderLevel).length,
    nearExpiry,
    visitsSeries: Array.from({ length: 14 }, (_, i) => {
      const date = ymd(subDays(new Date(), 13 - i));
      return { date, count: completed14.filter((a) => a.date === date).length };
    }),
    recent: toApi(recent),
  });
};

/* ---------------- reports ---------------- */

function rangeOf(q) {
  const from = str(q.from);
  const to = str(q.to);
  if (!isYmd(from) || !isYmd(to) || from > to) throw new ApiError(422, "Choose a valid date range.");
  if (differenceInCalendarDays(new Date(to), new Date(from)) > 366) throw new ApiError(422, "Choose a range of one year or less.");
  return { from, to, ...rangeBounds(from, to) };
}

const daysOf = (r) => {
  const n = differenceInCalendarDays(new Date(`${r.to}T00:00:00`), new Date(`${r.from}T00:00:00`)) + 1;
  return Array.from({ length: Math.max(1, n) }, (_, i) => ymd(addDays(new Date(`${r.from}T00:00:00`), i)));
};

exports.visits = async (req, res) => {
  const r = rangeOf(req.query);
  const [appts, registrations, discharged, admissions, occupied, totalBeds, departments, doctors] = await Promise.all([
    M.Appointment.find({ date: { $gte: r.from, $lte: r.to } }, { status: 1, date: 1, doctorId: 1, departmentId: 1 }).lean(),
    M.Patient.countDocuments({ createdAt: { $gte: r.start, $lt: r.end } }),
    M.Admission.find({ status: "discharged", dischargedAt: { $gte: r.start, $lt: r.end } }, { admittedAt: 1, dischargedAt: 1 }).lean(),
    M.Admission.countDocuments({ admittedAt: { $gte: r.start, $lt: r.end } }),
    M.Bed.countDocuments({ status: "occupied" }),
    M.Bed.countDocuments({}),
    M.Department.find({ type: "clinical" }).lean(),
    M.User.find({ role: "doctor" }, { name: 1 }).lean(),
  ]);
  const completed = appts.filter((a) => a.status === "completed");
  const noShow = appts.filter((a) => a.status === "no_show").length;
  const los = discharged.map((a) => Math.max(1, differenceInCalendarDays(a.dischargedAt, a.admittedAt)));
  res.json({
    registrations,
    total: appts.length,
    completed: completed.length,
    noShow,
    cancelled: appts.filter((a) => a.status === "cancelled").length,
    noShowRate: appts.length ? Math.round((noShow / appts.length) * 1000) / 10 : 0,
    byDepartment: departments
      .map((dep) => ({ name: dep.name, count: completed.filter((a) => a.departmentId === dep._id).length }))
      .sort((a, b) => b.count - a.count),
    byDoctor: doctors.map((doc) => {
      const m = appts.filter((a) => a.doctorId === doc._id);
      return { name: doc.name, total: m.length, completed: m.filter((a) => a.status === "completed").length, noShow: m.filter((a) => a.status === "no_show").length };
    }),
    daily: daysOf(r).map((date) => ({ date, count: completed.filter((a) => a.date === date).length })),
    admissions,
    avgLengthOfStay: los.length ? round1(sum(los, (x) => x) / los.length) : 0,
    occupancyRate: totalBeds ? Math.round((occupied / totalBeds) * 1000) / 10 : 0,
  });
};

exports.revenue = async (req, res) => {
  const r = rangeOf(req.query);
  const [invoices, payments, outstanding, expenses] = await Promise.all([
    M.Invoice.find({ status: { $ne: "void" }, createdAt: { $gte: r.start, $lt: r.end } }, { total: 1, items: 1 }).lean(),
    M.Payment.find({ at: { $gte: r.start, $lt: r.end } }, { amount: 1, method: 1, at: 1 }).lean(),
    M.Invoice.find({ status: { $in: ["unpaid", "partial"] } }, { total: 1, paid: 1 }).lean(),
    M.Expense.aggregate([{ $match: { at: { $gte: r.start, $lt: r.end } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
  ]);
  const cats = ["consultation", "lab", "room", "procedure", "pharmacy", "other"];
  const methods = ["cash", "card", "bank", "other"];
  res.json({
    billed: sum(invoices, (i) => i.total),
    collected: sum(payments.filter((p) => p.amount > 0), (p) => p.amount),
    refunds: -sum(payments.filter((p) => p.amount < 0), (p) => p.amount),
    outstanding: sum(outstanding, (i) => i.total - i.paid),
    expenses: expenses[0]?.t ?? 0,
    byMethod: methods.map((method) => ({ method, amount: sum(payments.filter((p) => p.method === method), (p) => p.amount) })),
    byCategory: cats
      .map((category) => ({ category, amount: sum(invoices.flatMap((i) => i.items).filter((it) => it.category === category), (it) => it.amount) }))
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount),
    daily: daysOf(r).map((date) => ({ date, amount: sum(payments.filter((p) => ymd(p.at) === date), (p) => p.amount) })),
  });
};

exports.inventory = async (req, res) => {
  const r = rangeOf(req.query);
  const t = today();
  const soon = ymd(addDays(new Date(), 90));
  const [meds, batches, dispensed, receipts] = await Promise.all([
    M.Medicine.find({}, { brand: 1, strength: 1, reorderLevel: 1 }).lean(),
    M.MedicineBatch.find({}, { medicineId: 1, batchNo: 1, expiry: 1, qty: 1, cost: 1 }).lean(),
    M.StockTransaction.aggregate([
      { $match: { type: "dispense", at: { $gte: r.start, $lt: r.end } } },
      { $group: { _id: "$medicineId", qty: { $sum: { $multiply: ["$qty", -1] } } } },
    ]),
    M.StockTransaction.find({ type: "receipt", at: { $gte: r.start, $lt: r.end } }, { qty: 1, batchId: 1 }).lean(),
  ]);
  const name = new Map(meds.map((m) => [m._id, `${m.brand} ${m.strength}`]));
  const cost = new Map(batches.map((b) => [b._id, b.cost]));
  res.json({
    valuation: Math.round(sum(batches.filter((b) => b.expiry >= t), (b) => b.qty * b.cost)),
    lowStock: meds
      .map((m) => ({ name: name.get(m._id), reorderLevel: m.reorderLevel, usable: sum(batches.filter((b) => b.medicineId === m._id && b.expiry >= t), (b) => b.qty) }))
      .filter((x) => x.usable <= x.reorderLevel),
    nearExpiry: batches
      .filter((b) => b.qty > 0 && b.expiry <= soon)
      .sort((a, b) => a.expiry.localeCompare(b.expiry))
      .map((b) => ({ name: name.get(b.medicineId) ?? b.medicineId, batchNo: b.batchNo, expiry: b.expiry, qty: b.qty })),
    consumption: dispensed
      .map((d) => ({ name: name.get(d._id) ?? d._id, qty: d.qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10),
    purchases: sum(receipts, (x) => x.qty * (cost.get(x.batchId) ?? 0)),
  });
};

exports.lab = async (req, res) => {
  const r = rangeOf(req.query);
  const orders = await M.LabOrder.find({ orderedAt: { $gte: r.start, $lt: r.end } }, { status: 1, tests: 1, orderedAt: 1, resultedAt: 1 }).lean();
  const done = orders.filter((o) => o.resultedAt);
  const byTest = new Map();
  orders.flatMap((o) => o.tests).forEach((t) => byTest.set(t.name, (byTest.get(t.name) ?? 0) + 1));
  res.json({
    orders: orders.length,
    tests: sum(orders, (o) => o.tests.length),
    pending: orders.filter((o) => !["verified", "rejected"].includes(o.status)).length,
    rejected: orders.filter((o) => o.status === "rejected").length,
    avgTatHours: done.length ? round1(sum(done, (o) => differenceInMinutes(o.resultedAt, o.orderedAt)) / done.length / 60) : 0,
    byTest: [...byTest.entries()].map(([n, count]) => ({ name: n, count })).sort((a, b) => b.count - a.count),
  });
};

/** Exports are permission-controlled and logged (SRS section 4.11). */
exports.exportLog = async (req, res) => {
  const report = str(req.body.report).trim().slice(0, 100) || "report";
  await audit(req.user, "export", "report", undefined, `${report} by ${req.user.name}`);
  res.json({ ok: true });
};
