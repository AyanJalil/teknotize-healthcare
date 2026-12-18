const Medicine = require("../../models/Medicine");
const MedicineBatch = require("../../models/MedicineBatch");
const StockTransaction = require("../../models/StockTransaction");
const Prescription = require("../../models/Prescription");
const Supplier = require("../../models/Supplier");
const PurchaseOrder = require("../../models/PurchaseOrder");
const Invoice = require("../../models/Invoice");
const Settings = require("../../models/Settings");
const IdempotencyKey = require("../../models/IdempotencyKey");
const { audit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { paginate, searchRx, patientIdsMatching } = require("../../helpers/query");
const { toApi } = require("../../helpers/model");
const { runTxn } = require("../../helpers/txn");
const { hasTransactions } = require("../../configs/db");
const { ApiError, notFound, str, num } = require("../../helpers/http");
const { today, isYmd } = require("../../helpers/dates");

const FORMS = ["tablet", "capsule", "syrup", "injection", "cream", "drops", "inhaler"];

/* ---------------- catalog ---------------- */

exports.medicines = async (req, res) => {
  res.json(toApi(await Medicine.find().sort({ generic: 1 }).collation({ locale: "en" }).lean()));
};

exports.saveMedicine = async (req, res) => {
  const b = req.body ?? {};
  const m = {
    generic: str(b.generic).trim(),
    brand: str(b.brand).trim(),
    strength: str(b.strength).trim(),
    form: FORMS.includes(b.form) ? b.form : "tablet",
    unit: str(b.unit).trim(),
    category: str(b.category).trim(),
    reorderLevel: Math.max(0, num(b.reorderLevel)),
    price: Math.max(0, num(b.price)),
    storage: str(b.storage).trim(),
  };
  if (!m.generic || !m.brand || !m.strength) throw new ApiError(422, "Generic name, brand and strength are required.");
  const id = req.params.id;
  let saved;
  if (id) {
    saved = await Medicine.findById(id);
    if (!saved) notFound("Medicine");
    saved.set(m);
    await saved.save();
  } else {
    saved = await Medicine.create(m);
  }
  await audit(req.user, id ? "update" : "create", "medicine", saved.id, saved.brand);
  res.status(id ? 200 : 201).json(toApi(saved));
};

/* ---------------- stock ---------------- */

exports.stock = async (req, res) => {
  const rx = searchRx(req.query.search);
  const meds = await Medicine.find(rx ? { $or: [{ generic: rx }, { brand: rx }, { category: rx }] } : {}).lean();
  const batches = await MedicineBatch.find({ medicineId: { $in: meds.map((m) => m._id) }, qty: { $gt: 0 } }).sort({ expiry: 1 }).lean();
  const t = today();
  const lines = toApi(meds).map((m) => {
    const mine = toApi(batches.filter((b) => b.medicineId === m.id));
    const usable = mine.filter((b) => b.expiry >= t).reduce((s, b) => s + b.qty, 0);
    return {
      medicine: m,
      batches: mine,
      onHand: mine.reduce((s, b) => s + b.qty, 0),
      usable,
      nearestExpiry: mine[0]?.expiry,
      low: usable <= m.reorderLevel,
    };
  });
  lines.sort((a, b) => Number(b.low) - Number(a.low) || a.medicine.generic.localeCompare(b.medicine.generic));
  res.json(lines);
};

exports.ledger = async (req, res) => {
  const q = req.query;
  const filter = {};
  if (q.medicineId) filter.medicineId = str(q.medicineId);
  if (q.status) filter.type = str(q.status);
  res.json(await paginate(StockTransaction, filter, { at: -1 }, q, 10, { attachPatient: false }));
};

/**
 * Move stock on one batch and write the ledger line. The decrement is
 * conditional (qty >= amount), so stock can never go below zero even when
 * two requests race.
 */
async function postTx(batch, type, qty, by, ref, reason, session) {
  const updated = await MedicineBatch.findOneAndUpdate(
    { _id: batch._id ?? batch.id, ...(qty < 0 ? { qty: { $gte: -qty } } : {}) },
    { $inc: { qty } },
    { new: true, session },
  );
  if (!updated) {
    const cur = await MedicineBatch.findById(batch._id ?? batch.id).lean();
    throw new ApiError(422, `Batch ${batch.batchNo} has only ${cur?.qty ?? 0} in stock.`);
  }
  const [{ total = 0 } = {}] = await MedicineBatch.aggregate([
    { $match: { medicineId: updated.medicineId } },
    { $group: { _id: null, total: { $sum: "$qty" } } },
  ]).session(session ?? null);
  await StockTransaction.create(
    [{ medicineId: updated.medicineId, batchId: updated.id, type, qty, balanceAfter: total, ref, reason, by }],
    { session },
  );
  return updated;
}

/** Manual adjustment (count correction, damage, expiry write-off, return). Reason required. */
exports.adjust = async (req, res) => {
  const qty = Math.trunc(num(req.body.qty));
  const type = req.body.type === "return" ? "return" : "adjustment";
  const reason = str(req.body.reason).trim();
  const batch = await MedicineBatch.findById(str(req.body.batchId)).lean();
  if (!batch) notFound("Batch");
  if (!qty) throw new ApiError(422, "Quantity cannot be zero.");
  if (!reason) throw new ApiError(422, "An adjustment reason is required.");
  const updated = await runTxn(async (session) => {
    const u = await postTx(batch, type, qty, req.user.id, "Manual", reason, session);
    await audit(req.user, `stock_${type}`, "batch", batch._id, `${batch.batchNo}: ${qty > 0 ? "+" : ""}${qty} (${reason})`, session);
    return u;
  });
  res.json(toApi(updated));
};

/* ---------------- prescriptions & dispensing ---------------- */

exports.prescriptionQueue = async (req, res) => {
  const q = req.query;
  const filter = { status: q.status ? str(q.status) : { $in: ["pending", "partially_dispensed"] } };
  const rx = searchRx(q.search);
  if (rx) filter.$or = [{ number: rx }, { patientId: { $in: await patientIdsMatching(q.search) } }];
  res.json(await paginate(Prescription, filter, { createdAt: -1 }, q));
};

/**
 * Dispense against a prescription. FEFO batch picking, all-or-nothing: every
 * line is planned first, and stock is only touched once the whole plan fits.
 * The idempotency key makes a double-click or retry a no-op.
 */
exports.dispense = async (req, res) => {
  const rxId = str(req.body.rxId);
  const key = str(req.body.idempotencyKey).trim();
  const lines = (Array.isArray(req.body.lines) ? req.body.lines : [])
    .map((l) => ({ itemIndex: Math.trunc(num(l?.itemIndex, -1)), qty: Math.trunc(num(l?.qty)) }))
    .filter((l) => l.qty > 0);
  if (!key) throw new ApiError(422, "Missing request key. Please reload and try again.");
  const rx = await Prescription.findById(rxId);
  if (!rx) notFound("Prescription");
  if (await IdempotencyKey.exists({ _id: `dispense:${key}` })) return res.json(toApi(rx));
  if (!["pending", "partially_dispensed"].includes(rx.status)) throw new ApiError(422, "This prescription is already closed.");

  // Plan phase: nothing is written yet.
  const t = today();
  const plan = [];
  for (const line of lines) {
    const item = rx.items[line.itemIndex];
    if (!item) throw new ApiError(422, "Invalid prescription line.");
    if (line.qty > item.quantity - item.dispensedQty) {
      throw new ApiError(422, `${item.medicineName}: cannot dispense more than prescribed.`);
    }
    let need = line.qty;
    const batches = await MedicineBatch.find({ medicineId: item.medicineId, qty: { $gt: 0 }, expiry: { $gte: t } }).sort({ expiry: 1 }).lean();
    for (const b of batches) {
      if (!need) break;
      const take = Math.min(need, b.qty);
      plan.push({ batch: b, qty: take, item: line.itemIndex });
      need -= take;
    }
    if (need > 0) throw new ApiError(422, `Not enough usable stock for ${item.medicineName}.`);
  }
  if (!plan.length) throw new ApiError(422, "Enter a quantity to dispense.");

  const settings = (await Settings.findById("facility").lean()) ?? { invoicePrefix: "INV-" };
  const done = [];
  try {
    const saved = await runTxn(async (session) => {
      // Claim the key first: a concurrent retry with the same key stops here.
      await IdempotencyKey.create([{ _id: `dispense:${key}`, scope: "dispense", resultId: rx.id }], { session });
      const fresh = await Prescription.findById(rx.id).session(session ?? null);
      const amounts = new Map();
      const qtys = new Map();
      for (const p of plan) {
        const item = fresh.items[p.item];
        if (item.dispensedQty + p.qty > item.quantity) throw new ApiError(422, `${item.medicineName}: cannot dispense more than prescribed.`);
        await postTx(p.batch, "dispense", -p.qty, req.user.id, rx.number, undefined, session);
        done.push(p);
        item.dispensedQty += p.qty;
        amounts.set(p.item, (amounts.get(p.item) ?? 0) + p.qty * p.batch.price);
        qtys.set(p.item, (qtys.get(p.item) ?? 0) + p.qty);
      }
      fresh.status = fresh.items.every((i) => i.dispensedQty >= i.quantity) ? "dispensed" : "partially_dispensed";
      await fresh.save({ session });
      const items = [...amounts.entries()].map(([idx, amount]) => {
        const qty = qtys.get(idx);
        return { description: fresh.items[idx].medicineName, category: "pharmacy", qty, unitPrice: Math.round((amount / qty) * 100) / 100, amount };
      });
      const subtotal = items.reduce((s, i) => s + i.amount, 0);
      await Invoice.create(
        [
          {
            number: await nextNo("invoice", settings.invoicePrefix, 5, session),
            patientId: fresh.patientId,
            encounterId: fresh.encounterId,
            items,
            subtotal,
            discount: 0,
            tax: 0,
            total: subtotal,
            paid: 0,
            status: "unpaid",
            createdBy: req.user.id,
          },
        ],
        { session },
      );
      await audit(req.user, "dispense", "prescription", fresh.id, `${fresh.number}: ${plan.length} batch pick(s)`, session);
      return fresh;
    });
    res.json(toApi(saved));
  } catch (err) {
    if (err?.code === 11000 && String(err.message).includes("dispense:")) {
      return res.json(toApi(await Prescription.findById(rx.id)));
    }
    if (!hasTransactions()) await undoDispense(done, rx, key, req.user.id);
    throw err;
  }
};

/** Standalone MongoDB only: put back stock taken before a failure. */
async function undoDispense(done, rx, key, by) {
  for (const p of done) {
    await postTx(p.batch, "return", p.qty, by, rx.number, "Automatic reversal of a failed dispense").catch(() => {});
  }
  await Prescription.updateOne({ _id: rx.id }, { items: rx.items, status: rx.status }).catch(() => {});
  await IdempotencyKey.deleteOne({ _id: `dispense:${key}` }).catch(() => {});
}

/* ---------------- suppliers & purchasing ---------------- */

exports.suppliers = async (req, res) => res.json(toApi(await Supplier.find().lean()));

exports.saveSupplier = async (req, res) => {
  const b = req.body ?? {};
  const s = {
    name: str(b.name).trim(),
    contactPerson: str(b.contactPerson).trim(),
    phone: str(b.phone).trim(),
    email: str(b.email).trim(),
    address: str(b.address).trim(),
  };
  if (!s.name) throw new ApiError(422, "Supplier name is required.");
  const id = req.params.id;
  let saved;
  if (id) {
    saved = await Supplier.findById(id);
    if (!saved) notFound("Supplier");
    saved.set(s);
    await saved.save();
    await audit(req.user, "update", "supplier", saved.id, saved.name);
  } else {
    saved = await Supplier.create(s);
    await audit(req.user, "create", "supplier", saved.id, saved.name);
  }
  res.status(id ? 200 : 201).json(toApi(saved));
};

exports.purchaseOrders = async (req, res) => {
  res.json(toApi(await PurchaseOrder.find().sort({ createdAt: -1 }).lean()));
};

exports.createPurchaseOrder = async (req, res) => {
  const supplierId = str(req.body.supplierId);
  const items = (Array.isArray(req.body.items) ? req.body.items : []).map((i) => ({
    medicineId: str(i?.medicineId),
    qty: Math.trunc(num(i?.qty)),
    cost: Math.max(0, num(i?.cost)),
  }));
  if (!supplierId || !(await Supplier.exists({ _id: supplierId }))) throw new ApiError(422, "Select a supplier.");
  if (!items.length || items.some((i) => !i.medicineId || i.qty <= 0)) {
    throw new ApiError(422, "Add at least one medicine with a quantity.");
  }
  const known = await Medicine.countDocuments({ _id: { $in: [...new Set(items.map((i) => i.medicineId))] } });
  if (known !== new Set(items.map((i) => i.medicineId)).size) throw new ApiError(422, "Select medicines from the catalog.");
  const po = await PurchaseOrder.create({ number: await nextNo("po", "PO-"), supplierId, items, status: "ordered", createdBy: req.user.id });
  await audit(req.user, "create", "purchase_order", po.id, po.number);
  res.status(201).json(toApi(po));
};

exports.cancelPurchaseOrder = async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) notFound("Purchase order");
  if (po.status === "received") throw new ApiError(422, "A received order cannot be cancelled.");
  po.status = "cancelled";
  await po.save();
  await audit(req.user, "cancel", "purchase_order", po.id, po.number);
  res.json(toApi(po));
};

/** Goods receipt: each line becomes a new batch and a receipt transaction. */
exports.receivePurchaseOrder = async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) notFound("Purchase order");
  if (po.status !== "ordered") throw new ApiError(422, "Only open orders can be received.");
  const t = today();
  const lines = (Array.isArray(req.body.lines) ? req.body.lines : []).map((l) => ({
    medicineId: str(l?.medicineId),
    batchNo: str(l?.batchNo).trim(),
    expiry: str(l?.expiry),
    qty: Math.trunc(num(l?.qty)),
    cost: Math.max(0, num(l?.cost)),
  }));
  if (!lines.length) throw new ApiError(422, "Each line needs a batch number, expiry and quantity.");
  for (const l of lines) {
    if (!l.batchNo || !isYmd(l.expiry) || l.qty <= 0) throw new ApiError(422, "Each line needs a batch number, expiry and quantity.");
    if (l.expiry <= t) throw new ApiError(422, `Batch ${l.batchNo} is already expired.`);
  }
  const meds = new Map((await Medicine.find({ _id: { $in: lines.map((l) => l.medicineId) } }).lean()).map((m) => [m._id, m]));
  if (lines.some((l) => !meds.has(l.medicineId))) throw new ApiError(422, "Select medicines from the catalog.");
  const saved = await runTxn(async (session) => {
    const claimed = await PurchaseOrder.findOneAndUpdate(
      { _id: po.id, status: "ordered" },
      { status: "received", receivedAt: new Date() },
      { new: true, session },
    );
    if (!claimed) throw new ApiError(422, "Only open orders can be received.");
    for (const l of lines) {
      const [batch] = await MedicineBatch.create(
        [{ medicineId: l.medicineId, batchNo: l.batchNo, supplierId: po.supplierId, expiry: l.expiry, cost: l.cost, price: meds.get(l.medicineId).price, qty: 0 }],
        { session },
      );
      await postTx(batch, "receipt", l.qty, req.user.id, po.number, undefined, session);
    }
    await audit(req.user, "receive", "purchase_order", po.id, po.number, session);
    return claimed;
  });
  res.json(toApi(saved));
};
