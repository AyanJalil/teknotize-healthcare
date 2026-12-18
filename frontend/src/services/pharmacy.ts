import { format } from 'date-fns';
import type {
  ListQuery,
  Medicine,
  MedicineBatch,
  Paged,
  Prescription,
  PurchaseOrder,
  PurchaseOrderItem,
  StockTransaction,
  Supplier,
} from '../types';
import { ApiError, apiCall } from './config';
import {
  audit,
  clone,
  commit,
  db,
  matches,
  nextNo,
  notFound,
  nowIso,
  paginate,
  patientName,
  requirePerm,
  uid,
} from './mock/db';

const today = () => format(new Date(), 'yyyy-MM-dd');

/* ---------------- catalog ---------------- */

export const getMedicines = () =>
  apiCall<Medicine[]>({ url: 'medicines', method: 'get' }, () =>
    clone(db().medicines.slice().sort((a, b) => a.generic.localeCompare(b.generic))),
  );

export const saveMedicine = (m: Omit<Medicine, 'id'> & { id?: string }) =>
  apiCall<Medicine>({ url: m.id ? `medicines/${m.id}` : 'medicines', method: m.id ? 'patch' : 'post', data: m }, () => {
    requirePerm('pharmacy.stock');
    const d = db();
    if (!m.generic.trim() || !m.brand.trim() || !m.strength.trim()) {
      throw new ApiError(422, 'Generic name, brand and strength are required.');
    }
    if (m.id) {
      const cur = d.medicines.find((x) => x.id === m.id);
      if (!cur) notFound('Medicine');
      Object.assign(cur, m);
      audit('update', 'medicine', cur.id, cur.brand);
      commit();
      return clone(cur);
    }
    const created: Medicine = { ...m, id: uid() };
    d.medicines.push(created);
    audit('create', 'medicine', created.id, created.brand);
    commit();
    return clone(created);
  });

/* ---------------- stock ---------------- */

export interface StockLine {
  medicine: Medicine;
  onHand: number;
  usable: number; // excludes expired batches
  nearestExpiry?: string;
  batches: MedicineBatch[];
  low: boolean;
}

export const getStock = (q: ListQuery = {}) =>
  apiCall<StockLine[]>({ url: 'pharmacy/stock', method: 'get', data: q }, () => {
    requirePerm('pharmacy.view');
    const d = db();
    const t = today();
    return clone(
      d.medicines
        .filter((m) => matches(q.search, m.generic, m.brand, m.category))
        .map((m) => {
          const batches = d.batches
            .filter((b) => b.medicineId === m.id && b.qty > 0)
            .sort((a, b) => a.expiry.localeCompare(b.expiry));
          const usable = batches.filter((b) => b.expiry >= t).reduce((s, b) => s + b.qty, 0);
          return {
            medicine: m,
            batches,
            onHand: batches.reduce((s, b) => s + b.qty, 0),
            usable,
            nearestExpiry: batches[0]?.expiry,
            low: usable <= m.reorderLevel,
          };
        })
        .sort((a, b) => Number(b.low) - Number(a.low) || a.medicine.generic.localeCompare(b.medicine.generic)),
    );
  });

export const getLedger = (q: ListQuery & { medicineId?: string } = {}) =>
  apiCall<Paged<StockTransaction>>({ url: 'pharmacy/ledger', method: 'get', data: q }, () => {
    requirePerm('pharmacy.view');
    const list = db()
      .stockTx.filter((t) => (!q.medicineId || t.medicineId === q.medicineId) && (!q.status || t.type === q.status))
      .sort((a, b) => b.at.localeCompare(a.at));
    return clone(paginate(list, q));
  });

function postTx(batch: MedicineBatch, type: StockTransaction['type'], qty: number, by: string, ref?: string, reason?: string) {
  const d = db();
  if (batch.qty + qty < 0) {
    throw new ApiError(422, `Batch ${batch.batchNo} has only ${batch.qty} in stock.`);
  }
  batch.qty += qty;
  const balance = d.batches.filter((b) => b.medicineId === batch.medicineId).reduce((s, b) => s + b.qty, 0);
  d.stockTx.push({ id: uid(), medicineId: batch.medicineId, batchId: batch.id, type, qty, balanceAfter: balance, ref, reason, at: nowIso(), by });
}

/** Manual adjustment (count correction, damage, expiry write-off, return). Reason required. */
export const adjustStock = (batchId: string, qty: number, type: 'adjustment' | 'return', reason: string) =>
  apiCall<MedicineBatch>({ url: 'stock/adjustments', method: 'post', data: { batchId, qty, type, reason } }, () => {
    const user = requirePerm('pharmacy.stock');
    const batch = db().batches.find((b) => b.id === batchId);
    if (!batch) notFound('Batch');
    if (!qty) throw new ApiError(422, 'Quantity cannot be zero.');
    if (!reason.trim()) throw new ApiError(422, 'An adjustment reason is required.');
    postTx(batch, type, qty, user.id, 'Manual', reason);
    audit('stock_' + type, 'batch', batch.id, `${batch.batchNo}: ${qty > 0 ? '+' : ''}${qty} (${reason})`);
    commit();
    return clone(batch);
  });

/* ---------------- prescriptions & dispensing ---------------- */

export const getPrescriptionQueue = (q: ListQuery = {}) =>
  apiCall<Paged<Prescription>>({ url: 'pharmacy/prescriptions', method: 'get', data: q }, () => {
    requirePerm('pharmacy.view');
    const list = db()
      .prescriptions.filter(
        (p) =>
          (q.status ? p.status === q.status : ['pending', 'partially_dispensed'].includes(p.status)) &&
          matches(q.search, p.number, patientName(p.patientId)),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return clone(paginate(list, q));
  });

export interface DispenseLine {
  itemIndex: number;
  qty: number;
}

const seenKeys = new Set<string>();

/**
 * Dispense against a prescription. FEFO batch picking, all-or-nothing: every
 * line is planned first, and stock is only touched once the whole plan fits.
 * The idempotency key makes a double-click or retry a no-op.
 */
export const dispensePrescription = (rxId: string, lines: DispenseLine[], idempotencyKey: string) =>
  apiCall<Prescription>(
    { url: 'pharmacy/dispense', method: 'post', data: { rxId, lines, idempotencyKey } },
    () => {
      const user = requirePerm('pharmacy.dispense');
      const d = db();
      const rx = d.prescriptions.find((p) => p.id === rxId);
      if (!rx) notFound('Prescription');
      if (seenKeys.has(idempotencyKey)) return clone(rx);
      if (!['pending', 'partially_dispensed'].includes(rx.status)) {
        throw new ApiError(422, 'This prescription is already closed.');
      }
      const t = today();
      const plan: { batch: MedicineBatch; qty: number; item: number }[] = [];
      for (const line of lines.filter((l) => l.qty > 0)) {
        const item = rx.items[line.itemIndex];
        if (!item) throw new ApiError(422, 'Invalid prescription line.');
        if (line.qty > item.quantity - item.dispensedQty) {
          throw new ApiError(422, `${item.medicineName}: cannot dispense more than prescribed.`);
        }
        let need = line.qty;
        const batches = d.batches
          .filter((b) => b.medicineId === item.medicineId && b.qty > 0 && b.expiry >= t)
          .sort((a, b) => a.expiry.localeCompare(b.expiry));
        for (const b of batches) {
          if (!need) break;
          const take = Math.min(need, b.qty);
          plan.push({ batch: b, qty: take, item: line.itemIndex });
          need -= take;
        }
        if (need > 0) throw new ApiError(422, `Not enough usable stock for ${item.medicineName}.`);
      }
      if (!plan.length) throw new ApiError(422, 'Enter a quantity to dispense.');

      // Commit phase.
      const invoiceItems = new Map<number, number>();
      for (const p of plan) {
        postTx(p.batch, 'dispense', -p.qty, user.id, rx.number);
        rx.items[p.item].dispensedQty += p.qty;
        invoiceItems.set(p.item, (invoiceItems.get(p.item) ?? 0) + p.qty * p.batch.price);
      }
      rx.status = rx.items.every((i) => i.dispensedQty >= i.quantity) ? 'dispensed' : 'partially_dispensed';
      const items = [...invoiceItems.entries()].map(([idx, amount]) => {
        const qty = lines.find((l) => l.itemIndex === idx)!.qty;
        return { description: rx.items[idx].medicineName, category: 'pharmacy' as const, qty, unitPrice: Math.round((amount / qty) * 100) / 100, amount };
      });
      const subtotal = items.reduce((s, i) => s + i.amount, 0);
      d.invoices.push({
        id: uid(),
        number: nextNo('invoice', d.settings.invoicePrefix),
        patientId: rx.patientId,
        encounterId: rx.encounterId,
        items,
        subtotal,
        discount: 0,
        tax: 0,
        total: subtotal,
        paid: 0,
        status: 'unpaid',
        createdAt: nowIso(),
        createdBy: user.id,
      });
      seenKeys.add(idempotencyKey);
      audit('dispense', 'prescription', rx.id, `${rx.number}: ${plan.length} batch pick(s)`);
      commit();
      return clone(rx);
    },
  );

/* ---------------- suppliers & purchasing ---------------- */

export const getSuppliers = () =>
  apiCall<Supplier[]>({ url: 'suppliers', method: 'get' }, () => clone(db().suppliers));

export const saveSupplier = (s: Omit<Supplier, 'id'> & { id?: string }) =>
  apiCall<Supplier>({ url: s.id ? `suppliers/${s.id}` : 'suppliers', method: s.id ? 'patch' : 'post', data: s }, () => {
    requirePerm('inventory.purchase');
    const d = db();
    if (!s.name.trim()) throw new ApiError(422, 'Supplier name is required.');
    if (s.id) {
      const cur = d.suppliers.find((x) => x.id === s.id);
      if (!cur) notFound('Supplier');
      Object.assign(cur, s);
      commit();
      return clone(cur);
    }
    const created = { ...s, id: uid() };
    d.suppliers.push(created);
    audit('create', 'supplier', created.id, created.name);
    commit();
    return clone(created);
  });

export const getPurchaseOrders = () =>
  apiCall<PurchaseOrder[]>({ url: 'purchase-orders', method: 'get' }, () => {
    requirePerm('inventory.purchase');
    return clone(db().purchaseOrders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });

export const createPurchaseOrder = (supplierId: string, items: PurchaseOrderItem[]) =>
  apiCall<PurchaseOrder>({ url: 'purchase-orders', method: 'post', data: { supplierId, items } }, () => {
    const user = requirePerm('inventory.purchase');
    if (!supplierId) throw new ApiError(422, 'Select a supplier.');
    if (!items.length || items.some((i) => !i.medicineId || i.qty <= 0)) {
      throw new ApiError(422, 'Add at least one medicine with a quantity.');
    }
    const po: PurchaseOrder = { id: uid(), number: nextNo('po', 'PO-'), supplierId, items, status: 'ordered', createdAt: nowIso(), createdBy: user.id };
    db().purchaseOrders.push(po);
    audit('create', 'purchase_order', po.id, po.number);
    commit();
    return clone(po);
  });

export const cancelPurchaseOrder = (id: string) =>
  apiCall<PurchaseOrder>({ url: `purchase-orders/${id}/cancel`, method: 'post' }, () => {
    requirePerm('inventory.purchase');
    const po = db().purchaseOrders.find((p) => p.id === id);
    if (!po) notFound('Purchase order');
    if (po.status === 'received') throw new ApiError(422, 'A received order cannot be cancelled.');
    po.status = 'cancelled';
    audit('cancel', 'purchase_order', po.id, po.number);
    commit();
    return clone(po);
  });

export interface GoodsReceiptLine {
  medicineId: string;
  batchNo: string;
  expiry: string;
  qty: number;
  cost: number;
}

/** Goods receipt: each line becomes a new batch and a receipt transaction. */
export const receivePurchaseOrder = (id: string, lines: GoodsReceiptLine[]) =>
  apiCall<PurchaseOrder>({ url: `purchase-orders/${id}/receive`, method: 'post', data: { lines } }, () => {
    const user = requirePerm('pharmacy.stock');
    const d = db();
    const po = d.purchaseOrders.find((p) => p.id === id);
    if (!po) notFound('Purchase order');
    if (po.status !== 'ordered') throw new ApiError(422, 'Only open orders can be received.');
    const t = today();
    for (const l of lines) {
      if (!l.batchNo.trim() || !l.expiry || l.qty <= 0) throw new ApiError(422, 'Each line needs a batch number, expiry and quantity.');
      if (l.expiry <= t) throw new ApiError(422, `Batch ${l.batchNo} is already expired.`);
    }
    for (const l of lines) {
      const med = d.medicines.find((m) => m.id === l.medicineId)!;
      const batch: MedicineBatch = { id: uid(), medicineId: l.medicineId, batchNo: l.batchNo, supplierId: po.supplierId, receivedAt: nowIso(), expiry: l.expiry, cost: l.cost, price: med.price, qty: 0 };
      d.batches.push(batch);
      postTx(batch, 'receipt', l.qty, user.id, po.number);
    }
    po.status = 'received';
    po.receivedAt = nowIso();
    audit('receive', 'purchase_order', po.id, po.number);
    commit();
    return clone(po);
  });
