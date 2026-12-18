// In-browser stand-in for the backend database. Persisted to localStorage so
// the demo survives reloads. Everything in here is synthetic data.
import type {
  Admission,
  Appointment,
  AuditLog,
  Bed,
  CashClosing,
  Department,
  DoctorSchedule,
  Encounter,
  Expense,
  FacilitySettings,
  Invoice,
  LabOrder,
  LabTest,
  ListQuery,
  MedicationAdministration,
  Medicine,
  MedicineBatch,
  NursingNote,
  Paged,
  Patient,
  PatientRef,
  Payment,
  PortalAccount,
  Prescription,
  PurchaseOrder,
  ServiceItem,
  Shift,
  StaffProfile,
  StockTransaction,
  Supplier,
  User,
  Vitals,
  Ward,
} from '../../types';
import { ApiError, PORTAL_SESSION_KEY, STAFF_SESSION_KEY } from '../config';
import { can, type Permission } from '../../constants/permissions';
import { buildSeed, seedPortal } from './seed';

export interface MockDb {
  users: User[];
  passwords: Record<string, string>;
  departments: Department[];
  schedules: DoctorSchedule[];
  patients: Patient[];
  appointments: Appointment[];
  encounters: Encounter[];
  prescriptions: Prescription[];
  vitals: Vitals[];
  wards: Ward[];
  beds: Bed[];
  admissions: Admission[];
  nursingNotes: NursingNote[];
  mar: MedicationAdministration[];
  labTests: LabTest[];
  labOrders: LabOrder[];
  medicines: Medicine[];
  batches: MedicineBatch[];
  stockTx: StockTransaction[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  services: ServiceItem[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  closings: CashClosing[];
  staff: StaffProfile[];
  shifts: Shift[];
  audit: AuditLog[];
  settings: FacilitySettings;
  counters: Record<string, number>;
  /** Patient-portal sign-ins and their passwords (kept apart from staff). */
  portalAccounts: PortalAccount[];
  portalPasswords: Record<string, string>;
}

const KEY = 'tkh-mock-db-v1';
let cache: MockDb | null = null;

export function db(): MockDb {
  if (cache) return cache;
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      cache = JSON.parse(raw) as MockDb;
      // Databases saved before the patient portal existed get its tables now.
      if (!cache.portalAccounts) {
        seedPortal(cache);
        commit();
      }
      return cache;
    } catch {
      /* corrupted — reseed below */
    }
  }
  cache = buildSeed();
  commit();
  return cache;
}

export function commit() {
  if (cache) localStorage.setItem(KEY, JSON.stringify(cache));
}

export function resetDb() {
  localStorage.removeItem(KEY);
  cache = null;
  db();
}

/* ---------------- helpers ---------------- */

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const nowIso = () => new Date().toISOString();

/** Facility numbering sequences: MRN, invoice, receipt, lab order ... */
export function nextNo(key: string, prefix: string, pad = 5) {
  const d = db();
  d.counters[key] = (d.counters[key] ?? 0) + 1;
  return `${prefix}${String(d.counters[key]).padStart(pad, '0')}`;
}

/** The "server" resolves the caller from the token, like real auth middleware. */
export function currentUser(): User {
  const stored = localStorage.getItem(STAFF_SESSION_KEY);
  const token: string | undefined = stored
    ? JSON.parse(stored)?.state?.token
    : undefined;
  const id = token?.startsWith('mock.') ? token.slice(5) : undefined;
  const user = id ? db().users.find((u) => u.id === id) : undefined;
  if (!user || user.status !== 'active') {
    throw new ApiError(401, 'Your session has expired. Please sign in again.');
  }
  return user;
}

/** Server-side RBAC: deny by default. */
export function requirePerm(perm: Permission): User {
  const user = currentUser();
  if (!can(user.role, perm)) {
    throw new ApiError(403, 'You do not have permission to perform this action.');
  }
  return user;
}

export function audit(
  action: string,
  entity: string,
  entityId?: string,
  details?: string,
) {
  let actor: User | undefined;
  try {
    actor = currentUser();
  } catch {
    actor = undefined;
  }
  db().audit.unshift({
    id: uid(),
    at: nowIso(),
    actorId: actor?.id ?? 'system',
    actorName: actor?.name ?? 'System',
    action,
    entity,
    entityId,
    details,
  });
}

export function notFound(what: string): never {
  throw new ApiError(404, `${what} not found.`);
}

export function invalid(message: string): never {
  throw new ApiError(422, message);
}

export function paginate<T>(list: T[], q: ListQuery = {}): Paged<T> {
  const page = Math.max(1, Number(q.page ?? 1));
  const pageSize = Math.max(1, Number(q.pageSize ?? 10));
  return {
    items: list.slice((page - 1) * pageSize, page * pageSize).map(withPatient),
    total: list.length,
    page,
    pageSize,
  };
}

export const matches = (search: string | undefined, ...fields: (string | undefined)[]) => {
  if (!search) return true;
  const s = search.toLowerCase().trim();
  return fields.some((f) => f?.toLowerCase().includes(s));
};

export const patientName = (id: string) => {
  const p = db().patients.find((x) => x.id === id);
  return p ? `${p.firstName} ${p.lastName}` : 'Unknown';
};

export function patientRef(id: string): PatientRef | undefined {
  const p = db().patients.find((x) => x.id === id);
  return p
    ? { id: p.id, mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, sex: p.sex, dob: p.dob }
    : undefined;
}

/** Attach `patient` to anything that carries a patientId. */
export function withPatient<T>(item: T): T {
  const pid = (item as { patientId?: unknown })?.patientId;
  return typeof pid === 'string' ? { ...item, patient: patientRef(pid) } : item;
}

export const userName = (id?: string) =>
  db().users.find((u) => u.id === id)?.name ?? '—';

/** Deep copy so pages never mutate the "database" by reference. */
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/* ---------------- patient portal ---------------- */

/**
 * The portal "server" resolves the patient from the portal token. Every portal
 * endpoint scopes its data to this patient id, so one patient can never read
 * another's records.
 */
export function currentPortalAccount(): PortalAccount {
  const stored = localStorage.getItem(PORTAL_SESSION_KEY);
  const token: string | undefined = stored ? JSON.parse(stored)?.state?.token : undefined;
  const id = token?.startsWith('pmock.') ? token.slice(6) : undefined;
  const acc = id ? db().portalAccounts.find((a) => a.id === id) : undefined;
  if (!acc || acc.status !== 'active') {
    throw new ApiError(401, 'Your session has expired. Please sign in again.');
  }
  return acc;
}

/** Audit entry for something a patient did in the portal. */
export function portalAudit(acc: PortalAccount, action: string, entity: string, entityId?: string, details?: string) {
  db().audit.unshift({
    id: uid(),
    at: nowIso(),
    actorId: `portal:${acc.id}`,
    actorName: `${patientName(acc.patientId)} (patient portal)`,
    action,
    entity,
    entityId,
    details,
  });
}
