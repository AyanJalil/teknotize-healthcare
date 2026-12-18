const Invoice = require("../../models/Invoice");
const Payment = require("../../models/Payment");
const Patient = require("../../models/Patient");
const Expense = require("../../models/Expense");
const CashClosing = require("../../models/CashClosing");
const Settings = require("../../models/Settings");
const IdempotencyKey = require("../../models/IdempotencyKey");
const { CATEGORIES } = require("../../models/ServiceItem");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { paginate, searchRx, patientIdsMatching } = require("../../helpers/query");
const { withPatients } = require("../../helpers/patients");
const { toApi } = require("../../helpers/model");
const { runTxn } = require("../../helpers/txn");
const { hasTransactions } = require("../../configs/db");
const { ApiError, notFound, str, num } = require("../../helpers/http");
const { dayBounds, isYmd } = require("../../helpers/dates");
const { can } = require("../../constants/permissions");

const round = (n) => Math.round(n * 100) / 100;
const METHODS = ["cash", "card", "bank", "other"];

/** Recompute paid and status from the payments (never trust a running total). */
async function refreshStatus(invoiceId, session) {
  const inv = await Invoice.findById(invoiceId).session(session ?? null);
  if (!inv || inv.status === "void") return inv;
  const [{ total = 0 } = {}] = await Payment.aggregate([
    { $match: { invoiceId } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]).session(session ?? null);
  inv.paid = round(total);
  inv.status = inv.paid <= 0 ? "unpaid" : inv.paid >= inv.total ? "paid" : "partial";
  await inv.save({ session });
  return inv;
}

exports.list = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.patientId) filter.patientId = str(q.patientId);
  if (q.status === "outstanding") filter.status = { $in: ["unpaid", "partial"] };
  else if (q.status) filter.status = str(q.status);
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ number: rx }, { patientId: { $in: await patientIdsMatching(q.search) } }];
  res.json(await paginate(Invoice, filter, { createdAt: -1 }, q));
};

exports.get = async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).lean();
  if (!invoice) notFound("Invoice");
  const payments = await Payment.find({ invoiceId: invoice._id }).sort({ at: 1 }).lean();
  res.json({ invoice: await withPatients(toApi(invoice)), payments: toApi(payments) });
};

exports.create = async (req, res) => {
  const patientId = str(req.body.patientId);
  const discount = round(Math.max(0, num(req.body.discount)));
  const discountReason = str(req.body.discountReason).trim();
  const items = (Array.isArray(req.body.items) ? req.body.items : []).map((i) => ({
    description: str(i?.description).trim(),
    category: CATEGORIES.includes(i?.category) ? i.category : "other",
    qty: num(i?.qty),
    unitPrice: num(i?.unitPrice, -1),
  }));
  if (!patientId || !(await Patient.exists({ _id: patientId }))) throw new ApiError(422, "Select a patient.");
  if (!items.length || items.some((i) => i.qty <= 0 || i.unitPrice < 0 || !i.description)) {
    throw new ApiError(422, "Add at least one valid line item.");
  }
  if (discount > 0) {
    if (!can(req.user.role, "billing.refund")) throw new ApiError(403, "Discounts need accounts approval.");
    if (!discountReason) throw new ApiError(422, "A discount needs a reason.");
  }
  const lines = items.map((i) => ({ ...i, amount: round(i.qty * i.unitPrice) }));
  const subtotal = round(lines.reduce((s, i) => s + i.amount, 0));
  if (discount > subtotal) throw new ApiError(422, "Discount cannot exceed the subtotal.");
  const settings = (await Settings.findById("facility").lean()) ?? { taxRate: 0, invoicePrefix: "INV-" };
  const tax = round(((subtotal - discount) * (settings.taxRate ?? 0)) / 100);
  const inv = await Invoice.create({
    number: await nextNo("invoice", settings.invoicePrefix),
    patientId,
    items: lines,
    subtotal,
    discount,
    discountReason: discount > 0 ? discountReason : undefined,
    tax,
    total: round(subtotal - discount + tax),
    paid: 0,
    status: "unpaid",
    createdBy: req.user.id,
  });
  await audit(req.user, "create", "invoice", inv.id, `${inv.number} — ${inv.total}`);
  res.status(201).json(toApi(inv));
};

exports.pay = async (req, res) => {
  const amount = round(num(req.body.amount));
  const method = METHODS.includes(req.body.method) ? req.body.method : null;
  const reference = str(req.body.reference).trim() || undefined;
  const key = str(req.body.idempotencyKey).trim();
  if (!key) throw new ApiError(422, "Missing request key. Please reload and try again.");
  const inv = await Invoice.findById(req.params.id).lean();
  if (!inv) notFound("Invoice");
  const replay = async () => {
    const seen = await IdempotencyKey.findById(`payment:${key}`).lean();
    return seen?.resultId ? toApi(await Payment.findById(seen.resultId).lean()) : null;
  };
  const seen = await replay();
  if (seen) return res.json(seen);
  if (!method) throw new ApiError(422, "Choose a payment method.");
  if (inv.status === "void") throw new ApiError(422, "This invoice is void.");
  const balance = round(inv.total - inv.paid);
  if (amount <= 0) throw new ApiError(422, "Enter an amount greater than zero.");
  if (amount > balance) throw new ApiError(422, `Amount exceeds the balance of ${balance}.`);
  let claimed = false;
  try {
    const p = await runTxn(async (session) => {
      // 1. Claim the request key: a retry of the same request stops here.
      await IdempotencyKey.create([{ _id: `payment:${key}`, scope: "payment" }], { session });
      claimed = true;
      // 2. Reserve the amount atomically: two cashiers cannot both take the last balance.
      const reserved = await Invoice.findOneAndUpdate(
        { _id: inv._id, status: { $ne: "void" }, $expr: { $lte: [{ $add: ["$paid", amount] }, { $add: ["$total", 0.001] }] } },
        { $inc: { paid: amount } },
        { new: true, session },
      );
      if (!reserved) throw new ApiError(409, "The balance changed while you were paying. Reload the invoice.");
      // 3. Record the payment and recompute the invoice from its payments.
      const [pay] = await Payment.create(
        [{ receiptNo: await nextNo("receipt", "RCT-", 5, session), invoiceId: inv._id, patientId: inv.patientId, amount, method, reference, by: req.user.id }],
        { session },
      );
      await IdempotencyKey.updateOne({ _id: `payment:${key}` }, { resultId: pay.id }, { session });
      await refreshStatus(inv._id, session);
      await audit(req.user, "payment", "invoice", inv._id, `${pay.receiptNo}: ${pay.amount} (${method})`, session);
      return pay;
    });
    res.status(201).json(toApi(p));
  } catch (err) {
    if (err?.code === 11000 && String(err.message).includes("payment:")) {
      const again = await replay();
      if (again) return res.json(again);
      throw new ApiError(409, "This payment is already being processed.");
    }
    if (!hasTransactions()) {
      // Standalone MongoDB: release the key and put the invoice back in step with its payments.
      if (claimed) await IdempotencyKey.deleteOne({ _id: `payment:${key}`, resultId: { $exists: false } }).catch(() => {});
      await refreshStatus(inv._id).catch(() => {});
    }
    throw err;
  }
};

exports.refund = async (req, res) => {
  const amount = round(num(req.body.amount));
  const reason = str(req.body.reason).trim();
  const pay = await Payment.findById(req.params.id).lean();
  if (!pay || pay.amount <= 0) notFound("Payment");
  if (!reason) throw new ApiError(422, "A refund needs a reason.");
  const r = await runTxn(async (session) => {
    const [{ total = 0 } = {}] = await Payment.aggregate([
      { $match: { reference: pay.receiptNo, amount: { $lt: 0 } } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]).session(session ?? null);
    const left = round(pay.amount + total);
    if (amount <= 0 || amount > left) throw new ApiError(422, `Refund must be between 1 and ${left}.`);
    const [created] = await Payment.create(
      [{ receiptNo: await nextNo("receipt", "RCT-", 5, session), invoiceId: pay.invoiceId, patientId: pay.patientId, amount: -amount, method: pay.method, reference: pay.receiptNo, reason, by: req.user.id }],
      { session },
    );
    await refreshStatus(pay.invoiceId, session);
    await audit(req.user, "refund", "payment", pay._id, `${created.receiptNo}: ${amount} — ${reason}`, session);
    return created;
  });
  res.status(201).json(toApi(r));
};

exports.void = async (req, res) => {
  const reason = str(req.body.reason).trim();
  const inv = await Invoice.findById(req.params.id);
  if (!inv) notFound("Invoice");
  if (!reason) throw new ApiError(422, "A reason is required to void an invoice.");
  if (inv.status === "void") throw new ApiError(422, "This invoice is already void.");
  const updated = await Invoice.findOneAndUpdate({ _id: inv.id, paid: { $lte: 0 }, status: { $ne: "void" } }, { status: "void", voidReason: reason }, { new: true });
  if (!updated) throw new ApiError(422, "Refund the payments before voiding this invoice.");
  await audit(req.user, "void", "invoice", inv.id, `${inv.number} — ${reason}`);
  res.json(toApi(updated));
};

/* ---------------- daily collection & closing ---------------- */

async function cashExpected(date) {
  const { start, end } = dayBounds(date);
  const [cash, exp] = await Promise.all([
    Payment.aggregate([{ $match: { method: "cash", at: { $gte: start, $lt: end } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
    Expense.aggregate([{ $match: { at: { $gte: start, $lt: end } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
  ]);
  return round((cash[0]?.t ?? 0) - (exp[0]?.t ?? 0));
}

exports.dailyCollection = async (req, res) => {
  const date = str(req.query.date);
  if (!isYmd(date)) throw new ApiError(422, "Choose a date.");
  const { start, end } = dayBounds(date);
  const [payments, closing] = await Promise.all([
    Payment.find({ at: { $gte: start, $lt: end } }).sort({ at: -1 }).lean(),
    CashClosing.findOne({ date }).lean(),
  ]);
  const byMethod = { cash: 0, card: 0, bank: 0, other: 0 };
  let refunds = 0;
  payments.forEach((p) => {
    if (p.amount < 0) refunds += -p.amount;
    byMethod[p.method] = round(byMethod[p.method] + p.amount);
  });
  res.json({
    date,
    byMethod,
    refunds: round(refunds),
    net: round(payments.reduce((s, p) => s + p.amount, 0)),
    cashExpected: await cashExpected(date),
    payments: toApi(payments),
    closing: toApi(closing) ?? undefined,
  });
};

exports.closeDay = async (req, res) => {
  const date = str(req.body.date);
  const counted = round(num(req.body.counted, NaN));
  const notes = str(req.body.notes).trim();
  if (!isYmd(date)) throw new ApiError(422, "Choose a date.");
  if (!Number.isFinite(counted) || counted < 0) throw new ApiError(422, "Enter the cash counted.");
  if (await CashClosing.exists({ date })) throw new ApiError(409, "This day is already closed.");
  const expected = await cashExpected(date);
  const variance = round(counted - expected);
  if (variance !== 0 && !notes) throw new ApiError(422, "Explain the cash variance in the notes.");
  let c;
  try {
    c = await CashClosing.create({ date, expected, counted, variance, notes, by: req.user.id });
  } catch (err) {
    if (err?.code === 11000) throw new ApiError(409, "This day is already closed.");
    throw err;
  }
  await audit(req.user, "cash_closing", "finance", c.id, `${date}: variance ${variance}`);
  res.status(201).json(toApi(c));
};

/* ---------------- expenses ---------------- */

exports.expenses = async (req, res) => {
  const rx = searchRx(req.query.search);
  const filter = rx ? { $or: [{ category: rx }, { description: rx }] } : {};
  res.json(await paginate(Expense, filter, { at: -1 }, req.query, 10, { attachPatient: false }));
};

exports.addExpense = async (req, res) => {
  const category = str(req.body.category).trim();
  const description = str(req.body.description).trim();
  const amount = round(num(req.body.amount));
  if (!category || !description || amount <= 0) {
    throw new ApiError(422, "Category, description and a positive amount are required.");
  }
  const e = await Expense.create({ category, description, amount, by: req.user.id });
  await audit(req.user, "create", "expense", e.id, `${category}: ${amount}`);
  res.status(201).json(toApi(e));
};
