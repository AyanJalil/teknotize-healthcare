import { format } from 'date-fns';
import type {
  CashClosing,
  Expense,
  Invoice,
  InvoiceItem,
  ListQuery,
  Paged,
  Payment,
  PaymentMethod,
} from '../types';
import { ApiError, apiCall } from './config';
import { can } from '../constants/permissions';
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
  withPatient,
} from './mock/db';

const round = (n: number) => Math.round(n * 100) / 100;

function refreshStatus(inv: Invoice) {
  if (inv.status === 'void') return;
  inv.paid = round(db().payments.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + p.amount, 0));
  inv.status = inv.paid <= 0 ? 'unpaid' : inv.paid >= inv.total ? 'paid' : 'partial';
}

export const getInvoices = (q: ListQuery & { patientId?: string } = {}) =>
  apiCall<Paged<Invoice>>({ url: 'invoices', method: 'get', data: q }, () => {
    requirePerm('billing.view');
    const list = db()
      .invoices.filter(
        (i) =>
          (!q.patientId || i.patientId === q.patientId) &&
          (!q.status || (q.status === 'outstanding' ? ['unpaid', 'partial'].includes(i.status) : i.status === q.status)) &&
          matches(q.search, i.number, patientName(i.patientId)),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return clone(paginate(list, q));
  });

export interface InvoiceBundle {
  invoice: Invoice;
  payments: Payment[];
}

export const getInvoice = (id: string) =>
  apiCall<InvoiceBundle>({ url: `invoices/${id}`, method: 'get' }, () => {
    requirePerm('billing.view');
    const d = db();
    const invoice = d.invoices.find((i) => i.id === id);
    if (!invoice) notFound('Invoice');
    return clone({ invoice: withPatient(invoice), payments: d.payments.filter((p) => p.invoiceId === id).sort((a, b) => a.at.localeCompare(b.at)) });
  });

export const createInvoice = (patientId: string, items: InvoiceItem[], discount = 0, discountReason?: string) =>
  apiCall<Invoice>({ url: 'invoices', method: 'post', data: { patientId, items, discount, discountReason } }, () => {
    const user = requirePerm('billing.collect');
    const d = db();
    if (!patientId) throw new ApiError(422, 'Select a patient.');
    if (!items.length || items.some((i) => i.qty <= 0 || i.unitPrice < 0)) {
      throw new ApiError(422, 'Add at least one valid line item.');
    }
    if (discount > 0) {
      if (!can(user.role, 'billing.refund')) throw new ApiError(403, 'Discounts need accounts approval.');
      if (!discountReason?.trim()) throw new ApiError(422, 'A discount needs a reason.');
    }
    const lines = items.map((i) => ({ ...i, amount: round(i.qty * i.unitPrice) }));
    const subtotal = round(lines.reduce((s, i) => s + i.amount, 0));
    if (discount > subtotal) throw new ApiError(422, 'Discount cannot exceed the subtotal.');
    const tax = round(((subtotal - discount) * d.settings.taxRate) / 100);
    const inv: Invoice = {
      id: uid(),
      number: nextNo('invoice', d.settings.invoicePrefix),
      patientId,
      items: lines,
      subtotal,
      discount,
      discountReason,
      tax,
      total: round(subtotal - discount + tax),
      paid: 0,
      status: 'unpaid',
      createdAt: nowIso(),
      createdBy: user.id,
    };
    d.invoices.push(inv);
    audit('create', 'invoice', inv.id, `${inv.number} — ${inv.total}`);
    commit();
    return clone(inv);
  });

const usedKeys = new Set<string>();

export const recordPayment = (
  invoiceId: string,
  amount: number,
  method: PaymentMethod,
  reference: string | undefined,
  idempotencyKey: string,
) =>
  apiCall<Payment>(
    { url: `invoices/${invoiceId}/payments`, method: 'post', data: { amount, method, reference, idempotencyKey } },
    () => {
      const user = requirePerm('billing.collect');
      const d = db();
      const inv = d.invoices.find((i) => i.id === invoiceId);
      if (!inv) notFound('Invoice');
      if (usedKeys.has(idempotencyKey)) {
        return clone(d.payments.filter((p) => p.invoiceId === invoiceId).slice(-1)[0]);
      }
      if (inv.status === 'void') throw new ApiError(422, 'This invoice is void.');
      const balance = round(inv.total - inv.paid);
      if (amount <= 0) throw new ApiError(422, 'Enter an amount greater than zero.');
      if (amount > balance) throw new ApiError(422, `Amount exceeds the balance of ${balance}.`);
      const p: Payment = { id: uid(), receiptNo: nextNo('receipt', 'RCT-'), invoiceId, patientId: inv.patientId, amount: round(amount), method, reference, at: nowIso(), by: user.id };
      d.payments.push(p);
      refreshStatus(inv);
      usedKeys.add(idempotencyKey);
      audit('payment', 'invoice', inv.id, `${p.receiptNo}: ${p.amount} (${method})`);
      commit();
      return clone(p);
    },
  );

export const refundPayment = (paymentId: string, amount: number, reason: string) =>
  apiCall<Payment>({ url: `payments/${paymentId}/refund`, method: 'post', data: { amount, reason } }, () => {
    const user = requirePerm('billing.refund');
    const d = db();
    const pay = d.payments.find((p) => p.id === paymentId);
    if (!pay || pay.amount <= 0) notFound('Payment');
    if (!reason.trim()) throw new ApiError(422, 'A refund needs a reason.');
    const refunded = -d.payments.filter((p) => p.reason && p.reference === pay.receiptNo).reduce((s, p) => s + p.amount, 0);
    if (amount <= 0 || amount > pay.amount - refunded) {
      throw new ApiError(422, `Refund must be between 1 and ${round(pay.amount - refunded)}.`);
    }
    const r: Payment = { id: uid(), receiptNo: nextNo('receipt', 'RCT-'), invoiceId: pay.invoiceId, patientId: pay.patientId, amount: -round(amount), method: pay.method, reference: pay.receiptNo, reason, at: nowIso(), by: user.id };
    d.payments.push(r);
    const inv = d.invoices.find((i) => i.id === pay.invoiceId)!;
    refreshStatus(inv);
    audit('refund', 'payment', pay.id, `${r.receiptNo}: ${amount} — ${reason}`);
    commit();
    return clone(r);
  });

export const voidInvoice = (id: string, reason: string) =>
  apiCall<Invoice>({ url: `invoices/${id}/void`, method: 'post', data: { reason } }, () => {
    requirePerm('billing.refund');
    const inv = db().invoices.find((i) => i.id === id);
    if (!inv) notFound('Invoice');
    if (!reason.trim()) throw new ApiError(422, 'A reason is required to void an invoice.');
    if (inv.paid > 0) throw new ApiError(422, 'Refund the payments before voiding this invoice.');
    inv.status = 'void';
    inv.voidReason = reason;
    audit('void', 'invoice', inv.id, `${inv.number} — ${reason}`);
    commit();
    return clone(inv);
  });

/* ---------------- daily collection & closing ---------------- */

export interface DailyCollection {
  date: string;
  byMethod: Record<PaymentMethod, number>;
  refunds: number;
  net: number;
  cashExpected: number;
  payments: Payment[];
  closing?: CashClosing;
}

export const getDailyCollection = (date: string) =>
  apiCall<DailyCollection>({ url: 'finance/daily-collection', method: 'get', data: { date } }, () => {
    requirePerm('billing.view');
    const d = db();
    const payments = d.payments.filter((p) => format(new Date(p.at), 'yyyy-MM-dd') === date);
    const byMethod: Record<PaymentMethod, number> = { cash: 0, card: 0, bank: 0, other: 0 };
    let refunds = 0;
    payments.forEach((p) => {
      if (p.amount < 0) refunds += -p.amount;
      byMethod[p.method] = round(byMethod[p.method] + p.amount);
    });
    const cashExpenses = d.expenses.filter((e) => format(new Date(e.at), 'yyyy-MM-dd') === date).reduce((s, e) => s + e.amount, 0);
    return clone({
      date,
      byMethod,
      refunds: round(refunds),
      net: round(payments.reduce((s, p) => s + p.amount, 0)),
      cashExpected: round(byMethod.cash - cashExpenses),
      payments: payments.sort((a, b) => b.at.localeCompare(a.at)),
      closing: d.closings.find((c) => c.date === date),
    });
  });

export const closeDay = (date: string, counted: number, notes: string) =>
  apiCall<CashClosing>({ url: 'finance/cash-closings', method: 'post', data: { date, counted, notes } }, () => {
    const user = requirePerm('finance.closing');
    const d = db();
    if (d.closings.some((c) => c.date === date)) throw new ApiError(409, 'This day is already closed.');
    const daily = getDailyCollectionSync(date);
    const variance = round(counted - daily);
    if (variance !== 0 && !notes.trim()) throw new ApiError(422, 'Explain the cash variance in the notes.');
    const c: CashClosing = { id: uid(), date, expected: daily, counted, variance, notes, at: nowIso(), by: user.id };
    d.closings.push(c);
    audit('cash_closing', 'finance', c.id, `${date}: variance ${variance}`);
    commit();
    return clone(c);
  });

function getDailyCollectionSync(date: string) {
  const d = db();
  const cash = d.payments.filter((p) => p.method === 'cash' && format(new Date(p.at), 'yyyy-MM-dd') === date).reduce((s, p) => s + p.amount, 0);
  const exp = d.expenses.filter((e) => format(new Date(e.at), 'yyyy-MM-dd') === date).reduce((s, e) => s + e.amount, 0);
  return round(cash - exp);
}

/* ---------------- expenses ---------------- */

export const getExpenses = (q: ListQuery = {}) =>
  apiCall<Paged<Expense>>({ url: 'expenses', method: 'get', data: q }, () => {
    requirePerm('finance.closing');
    const list = db()
      .expenses.filter((e) => matches(q.search, e.category, e.description))
      .sort((a, b) => b.at.localeCompare(a.at));
    return clone(paginate(list, q));
  });

export const addExpense = (category: string, description: string, amount: number) =>
  apiCall<Expense>({ url: 'expenses', method: 'post', data: { category, description, amount } }, () => {
    const user = requirePerm('finance.closing');
    if (!category.trim() || !description.trim() || amount <= 0) {
      throw new ApiError(422, 'Category, description and a positive amount are required.');
    }
    const e: Expense = { id: uid(), category, description, amount, at: nowIso(), by: user.id };
    db().expenses.push(e);
    audit('create', 'expense', e.id, `${category}: ${amount}`);
    commit();
    return clone(e);
  });
