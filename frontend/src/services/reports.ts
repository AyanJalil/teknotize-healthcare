import { addDays, differenceInCalendarDays, differenceInMinutes, format, subDays } from 'date-fns';
import type { AuditLog, PaymentMethod, ServiceCategory } from '../types';
import { apiCall } from './config';
import { can } from '../constants/permissions';
import { audit, clone, commit, currentUser, db, requirePerm } from './mock/db';

const ymd = (d: Date | string) => format(new Date(d), 'yyyy-MM-dd');

/* ---------------- dashboard ---------------- */

export interface DashboardStats {
  todayAppointments: number;
  waiting: number;
  inConsultation: number;
  completedToday: number;
  currentAdmissions: number;
  availableBeds: number;
  totalBeds: number;
  pendingLab: number;
  pendingRx: number;
  unpaidInvoices: number;
  outstanding: number;
  todayCollection: number;
  lowStock: number;
  nearExpiry: number;
  visitsSeries: { date: string; count: number }[];
  recent: AuditLog[];
}

/** One call for every role; each card is only filled if the role may see it. */
export const getDashboard = () =>
  apiCall<DashboardStats>({ url: 'dashboard', method: 'get' }, () => {
    const user = requirePerm('dashboard.view');
    const d = db();
    const today = ymd(new Date());
    const todays = d.appointments.filter(
      (a) => a.date === today && (user.role !== 'doctor' || a.doctorId === user.id),
    );
    const soon = ymd(addDays(new Date(), 60));
    const stockByMed = new Map<string, number>();
    d.batches.filter((b) => b.expiry >= today).forEach((b) => stockByMed.set(b.medicineId, (stockByMed.get(b.medicineId) ?? 0) + b.qty));
    const visitsSeries = Array.from({ length: 14 }, (_, i) => {
      const date = ymd(subDays(new Date(), 13 - i));
      return {
        date,
        count: d.appointments.filter((a) => a.date === date && a.status === 'completed' && (user.role !== 'doctor' || a.doctorId === user.id)).length,
      };
    });
    const outstandingInv = d.invoices.filter((i) => i.status === 'unpaid' || i.status === 'partial');
    return clone({
      todayAppointments: todays.length,
      waiting: todays.filter((a) => a.status === 'checked_in').length,
      inConsultation: todays.filter((a) => a.status === 'in_consultation').length,
      completedToday: todays.filter((a) => a.status === 'completed').length,
      currentAdmissions: d.admissions.filter((a) => a.status === 'admitted').length,
      availableBeds: d.beds.filter((b) => b.status === 'available').length,
      totalBeds: d.beds.length,
      pendingLab: d.labOrders.filter((o) => !['verified', 'rejected'].includes(o.status)).length,
      pendingRx: d.prescriptions.filter((p) => p.status === 'pending' || p.status === 'partially_dispensed').length,
      unpaidInvoices: outstandingInv.length,
      outstanding: outstandingInv.reduce((s, i) => s + i.total - i.paid, 0),
      todayCollection: d.payments.filter((p) => ymd(p.at) === today).reduce((s, p) => s + p.amount, 0),
      lowStock: d.medicines.filter((m) => (stockByMed.get(m.id) ?? 0) <= m.reorderLevel).length,
      nearExpiry: d.batches.filter((b) => b.qty > 0 && b.expiry >= today && b.expiry <= soon).length,
      visitsSeries,
      // Recent activity carries no patient names (shared screens).
      recent: can(user.role, 'audit.view') ? d.audit.slice(0, 8) : d.audit.filter((a) => a.actorId === user.id).slice(0, 8),
    });
  });

/* ---------------- reports ---------------- */

export interface Range {
  from: string;
  to: string;
}

const inRange = (date: string, r: Range) => {
  const d = ymd(date);
  return d >= r.from && d <= r.to;
};

const days = (r: Range) => {
  const n = differenceInCalendarDays(new Date(r.to), new Date(r.from)) + 1;
  return Array.from({ length: Math.max(1, n) }, (_, i) => ymd(addDays(new Date(r.from), i)));
};

export interface VisitsReport {
  registrations: number;
  total: number;
  completed: number;
  noShow: number;
  cancelled: number;
  noShowRate: number;
  byDepartment: { name: string; count: number }[];
  byDoctor: { name: string; completed: number; noShow: number; total: number }[];
  daily: { date: string; count: number }[];
  admissions: number;
  avgLengthOfStay: number;
  occupancyRate: number;
}

export const getVisitsReport = (r: Range) =>
  apiCall<VisitsReport>({ url: 'reports/visits', method: 'get', data: r }, () => {
    requirePerm('reports.view');
    const d = db();
    const appts = d.appointments.filter((a) => a.date >= r.from && a.date <= r.to);
    const completed = appts.filter((a) => a.status === 'completed');
    const noShow = appts.filter((a) => a.status === 'no_show').length;
    const discharged = d.admissions.filter((a) => a.status === 'discharged' && a.dischargedAt && inRange(a.dischargedAt, r));
    const los = discharged.map((a) => Math.max(1, differenceInCalendarDays(new Date(a.dischargedAt!), new Date(a.admittedAt))));
    const occupied = d.beds.filter((b) => b.status === 'occupied').length;
    return clone({
      registrations: d.patients.filter((p) => inRange(p.createdAt, r)).length,
      total: appts.length,
      completed: completed.length,
      noShow,
      cancelled: appts.filter((a) => a.status === 'cancelled').length,
      noShowRate: appts.length ? Math.round((noShow / appts.length) * 1000) / 10 : 0,
      byDepartment: d.departments
        .filter((dep) => dep.type === 'clinical')
        .map((dep) => ({ name: dep.name, count: completed.filter((a) => a.departmentId === dep.id).length }))
        .sort((a, b) => b.count - a.count),
      byDoctor: d.users
        .filter((u) => u.role === 'doctor')
        .map((doc) => {
          const mine = appts.filter((a) => a.doctorId === doc.id);
          return { name: doc.name, total: mine.length, completed: mine.filter((a) => a.status === 'completed').length, noShow: mine.filter((a) => a.status === 'no_show').length };
        }),
      daily: days(r).map((date) => ({ date, count: completed.filter((a) => a.date === date).length })),
      admissions: d.admissions.filter((a) => inRange(a.admittedAt, r)).length,
      avgLengthOfStay: los.length ? Math.round((los.reduce((s, x) => s + x, 0) / los.length) * 10) / 10 : 0,
      occupancyRate: d.beds.length ? Math.round((occupied / d.beds.length) * 1000) / 10 : 0,
    });
  });

export interface RevenueReport {
  billed: number;
  collected: number;
  refunds: number;
  outstanding: number;
  expenses: number;
  byMethod: { method: PaymentMethod; amount: number }[];
  byCategory: { category: ServiceCategory; amount: number }[];
  daily: { date: string; amount: number }[];
}

export const getRevenueReport = (r: Range) =>
  apiCall<RevenueReport>({ url: 'reports/revenue', method: 'get', data: r }, () => {
    requirePerm('reports.view');
    const d = db();
    const invoices = d.invoices.filter((i) => i.status !== 'void' && inRange(i.createdAt, r));
    const payments = d.payments.filter((p) => inRange(p.at, r));
    const cats: ServiceCategory[] = ['consultation', 'lab', 'room', 'procedure', 'pharmacy', 'other'];
    const methods: PaymentMethod[] = ['cash', 'card', 'bank', 'other'];
    return clone({
      billed: invoices.reduce((s, i) => s + i.total, 0),
      collected: payments.filter((p) => p.amount > 0).reduce((s, p) => s + p.amount, 0),
      refunds: -payments.filter((p) => p.amount < 0).reduce((s, p) => s + p.amount, 0),
      outstanding: d.invoices.filter((i) => i.status === 'unpaid' || i.status === 'partial').reduce((s, i) => s + i.total - i.paid, 0),
      expenses: d.expenses.filter((e) => inRange(e.at, r)).reduce((s, e) => s + e.amount, 0),
      byMethod: methods.map((method) => ({ method, amount: payments.filter((p) => p.method === method).reduce((s, p) => s + p.amount, 0) })),
      byCategory: cats
        .map((category) => ({ category, amount: invoices.flatMap((i) => i.items).filter((it) => it.category === category).reduce((s, it) => s + it.amount, 0) }))
        .filter((c) => c.amount > 0)
        .sort((a, b) => b.amount - a.amount),
      daily: days(r).map((date) => ({ date, amount: payments.filter((p) => ymd(p.at) === date).reduce((s, p) => s + p.amount, 0) })),
    });
  });

export interface InventoryReport {
  valuation: number;
  lowStock: { name: string; usable: number; reorderLevel: number }[];
  nearExpiry: { name: string; batchNo: string; expiry: string; qty: number }[];
  consumption: { name: string; qty: number }[];
  purchases: number;
}

export const getInventoryReport = (r: Range) =>
  apiCall<InventoryReport>({ url: 'reports/inventory', method: 'get', data: r }, () => {
    requirePerm('reports.view');
    const d = db();
    const today = ymd(new Date());
    const soon = ymd(addDays(new Date(), 90));
    const name = (id: string) => {
      const m = d.medicines.find((x) => x.id === id);
      return m ? `${m.brand} ${m.strength}` : id;
    };
    const consumption = new Map<string, number>();
    d.stockTx.filter((t) => t.type === 'dispense' && inRange(t.at, r)).forEach((t) => consumption.set(t.medicineId, (consumption.get(t.medicineId) ?? 0) - t.qty));
    return clone({
      valuation: Math.round(d.batches.filter((b) => b.expiry >= today).reduce((s, b) => s + b.qty * b.cost, 0)),
      lowStock: d.medicines
        .map((m) => ({ name: name(m.id), reorderLevel: m.reorderLevel, usable: d.batches.filter((b) => b.medicineId === m.id && b.expiry >= today).reduce((s, b) => s + b.qty, 0) }))
        .filter((x) => x.usable <= x.reorderLevel),
      nearExpiry: d.batches
        .filter((b) => b.qty > 0 && b.expiry <= soon)
        .sort((a, b) => a.expiry.localeCompare(b.expiry))
        .map((b) => ({ name: name(b.medicineId), batchNo: b.batchNo, expiry: b.expiry, qty: b.qty })),
      consumption: [...consumption.entries()].map(([id, qty]) => ({ name: name(id), qty })).sort((a, b) => b.qty - a.qty).slice(0, 10),
      purchases: d.stockTx.filter((t) => t.type === 'receipt' && inRange(t.at, r)).reduce((s, t) => s + t.qty * (d.batches.find((b) => b.id === t.batchId)?.cost ?? 0), 0),
    });
  });

export interface LabReport {
  orders: number;
  tests: number;
  pending: number;
  rejected: number;
  avgTatHours: number;
  byTest: { name: string; count: number }[];
}

export const getLabReport = (r: Range) =>
  apiCall<LabReport>({ url: 'reports/lab', method: 'get', data: r }, () => {
    requirePerm('reports.view');
    const orders = db().labOrders.filter((o) => inRange(o.orderedAt, r));
    const done = orders.filter((o) => o.resultedAt);
    const byTest = new Map<string, number>();
    orders.flatMap((o) => o.tests).forEach((t) => byTest.set(t.name, (byTest.get(t.name) ?? 0) + 1));
    return clone({
      orders: orders.length,
      tests: orders.reduce((s, o) => s + o.tests.length, 0),
      pending: orders.filter((o) => !['verified', 'rejected'].includes(o.status)).length,
      rejected: orders.filter((o) => o.status === 'rejected').length,
      avgTatHours: done.length ? Math.round((done.reduce((s, o) => s + differenceInMinutes(new Date(o.resultedAt!), new Date(o.orderedAt)), 0) / done.length / 60) * 10) / 10 : 0,
      byTest: [...byTest.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    });
  });

/** Exports are permission-controlled and logged (SRS §4.11). */
export const logExport = (report: string) =>
  apiCall<{ ok: true }>({ url: 'reports/export-log', method: 'post', data: { report } }, () => {
    requirePerm('reports.export');
    audit('export', 'report', undefined, `${report} by ${currentUser().name}`);
    commit();
    return { ok: true };
  });
