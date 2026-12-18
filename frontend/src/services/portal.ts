// Patient portal API. Patients sign in with their own account (not a staff
// user) and every endpoint here is scoped to the signed-in patient: the
// "server" takes the patient id from the session, never from the request.
import { addDays, format } from 'date-fns';
import type {
  Allergy,
  Appointment,
  Diagnosis,
  Invoice,
  LabOrder,
  Patient,
  Payment,
  PortalMe,
  Prescription,
  Sex,
} from '../types';
import { ApiError, apiCall } from './config';
import {
  clone,
  commit,
  currentPortalAccount,
  db,
  nextNo,
  notFound,
  nowIso,
  portalAudit,
  requirePerm,
  audit,
  uid,
} from './mock/db';
import { assertSlotFree, freeSlots, toMin } from './mock/scheduling';

/* ---------------- rules ---------------- */

/** How far ahead a patient can book online. */
export const BOOKING_WINDOW_DAYS = 30;
/** Booked (not yet attended) online appointments a patient may hold at once. */
export const MAX_UPCOMING = 3;
/** Online cancel / reschedule closes this many minutes before the slot. */
export const CHANGE_CUTOFF_MIN = 60;
export const MIN_PASSWORD = 8;

const today = () => format(new Date(), 'yyyy-MM-dd');
const nowHm = () => format(new Date(), 'HH:mm');
const digits = (v: string) => v.replace(/\D/g, '');
const P = { portal: true } as const;

/* ---------------- response shapes ---------------- */

export interface PortalInfo {
  facilityName: string;
  phone: string;
  email: string;
  address: string;
}

export interface PortalLoginResponse {
  me: PortalMe;
  token: string;
}

export interface PortalDoctor {
  id: string;
  name: string;
  departmentId: string;
  departmentName: string;
  days: number[];
  start: string;
  end: string;
  slotMin: number;
  fee: number;
}

export interface PortalDirectory {
  departments: { id: string; name: string }[];
  doctors: PortalDoctor[];
}

export interface MyAppointment extends Appointment {
  doctorName: string;
  departmentName: string;
  fee?: number;
  /** Whether the patient can still cancel / reschedule it online. */
  changeable: boolean;
}

export interface MyPrescription extends Prescription {
  doctorName: string;
  encounterNumber: string;
  diagnoses: Diagnosis[];
}

export interface MyLabReport extends LabOrder {
  doctorName: string;
}

export interface MyBill extends Invoice {
  payments: Payment[];
}

export interface MyVisit {
  id: string;
  number: string;
  date: string;
  doctorName: string;
  departmentName: string;
  complaint: string;
  diagnoses: Diagnosis[];
  plan: string;
  followUpDate?: string;
  vitals?: { temperature?: number; pulse?: number; systolic?: number; diastolic?: number; spo2?: number; weightKg?: number };
  hasPrescription: boolean;
  labReportIds: string[];
}

export interface MyStay {
  id: string;
  number: string;
  admittedAt: string;
  dischargedAt?: string;
  status: string;
  wardName: string;
  doctorName: string;
  reason: string;
  diagnosis: string;
  discharge?: { summary: string; medications: string; instructions: string; followUpDate?: string };
}

export interface PortalHome {
  me: PortalMe;
  nextAppointment?: MyAppointment;
  upcomingCount: number;
  recentReports: MyLabReport[];
  pendingReports: number;
  balanceDue: number;
  unpaidBills: number;
  currentStay?: MyStay;
  allergies: Allergy[];
  lastVisit?: MyVisit;
}

/* ---------------- helpers ---------------- */

const doctorName = (id: string) => db().users.find((u) => u.id === id)?.name ?? '—';
const deptName = (id?: string) => db().departments.find((d) => d.id === id)?.name ?? '—';

function meOf(patient: Patient, accountId: string): PortalMe {
  return {
    accountId,
    patientId: patient.id,
    mrn: patient.mrn,
    name: `${patient.firstName} ${patient.lastName}`,
    firstName: patient.firstName,
    phone: patient.phone,
  };
}

function myPatient() {
  const acc = currentPortalAccount();
  const patient = db().patients.find((p) => p.id === acc.patientId);
  if (!patient) throw new ApiError(401, 'Your session has expired. Please sign in again.');
  return { acc, patient };
}

const startsAt = (a: Appointment) => new Date(`${a.date}T${a.time}:00`).getTime();

function canChange(a: Appointment) {
  return a.status === 'booked' && startsAt(a) - Date.now() > CHANGE_CUTOFF_MIN * 60_000;
}

function toMyAppointment(a: Appointment): MyAppointment {
  return {
    ...a,
    doctorName: doctorName(a.doctorId),
    departmentName: deptName(a.departmentId),
    fee: db().schedules.find((s) => s.doctorId === a.doctorId)?.fee,
    changeable: canChange(a),
  };
}

function toVisit(encId: string): MyVisit | undefined {
  const d = db();
  const e = d.encounters.find((x) => x.id === encId);
  if (!e || e.status !== 'finalized') return undefined;
  const v = d.vitals.find((x) => x.id === e.vitalsId);
  const doc = d.users.find((u) => u.id === e.doctorId);
  return {
    id: e.id,
    number: e.number,
    date: e.finalizedAt ?? e.createdAt,
    doctorName: doc?.name ?? '—',
    departmentName: deptName(doc?.departmentId),
    complaint: e.complaint,
    diagnoses: e.diagnoses,
    plan: e.plan,
    followUpDate: e.followUpDate,
    vitals: v && { temperature: v.temperature, pulse: v.pulse, systolic: v.systolic, diastolic: v.diastolic, spo2: v.spo2, weightKg: v.weightKg },
    hasPrescription: !!e.prescriptionId,
    labReportIds: e.labOrderIds.filter((id) => d.labOrders.find((o) => o.id === id)?.status === 'verified'),
  };
}

function toStay(id: string): MyStay | undefined {
  const d = db();
  const a = d.admissions.find((x) => x.id === id);
  if (!a || a.status === 'cancelled' || a.status === 'requested') return undefined;
  return {
    id: a.id,
    number: a.number,
    admittedAt: a.admittedAt,
    dischargedAt: a.dischargedAt,
    status: a.status,
    wardName: d.wards.find((w) => w.id === a.wardId)?.name ?? '—',
    doctorName: doctorName(a.doctorId),
    reason: a.reason,
    diagnosis: a.diagnosis,
    discharge: a.discharge && {
      summary: a.discharge.summary,
      medications: a.discharge.medications,
      instructions: a.discharge.instructions,
      followUpDate: a.discharge.followUpDate,
    },
  };
}

/** A prescription is shown to the patient once the doctor has signed the visit. */
function visiblePrescription(rx: Prescription) {
  const e = db().encounters.find((x) => x.id === rx.encounterId);
  return !!e && e.status === 'finalized' && rx.status !== 'cancelled';
}

/* ---------------- public ---------------- */

export const getPortalInfo = () =>
  apiCall<PortalInfo>({ url: 'portal/info', method: 'get', auth: false, ...P }, () => {
    const s = db().settings;
    return { facilityName: s.facilityName, phone: s.phone, email: s.email, address: s.address };
  });

// 5 failed sign-ins per identifier lock it for a minute; one generic message.
const failures: Record<string, { count: number; until: number }> = {};

function findAccountByIdentifier(identifier: string) {
  const d = db();
  const id = identifier.trim().toLowerCase();
  const phone = digits(identifier);
  const patients = d.patients.filter((p) => p.mrn.toLowerCase() === id || (phone.length >= 10 && digits(p.phone) === phone));
  return d.portalAccounts.find((a) => patients.some((p) => p.id === a.patientId));
}

export const portalLogin = (identifier: string, password: string) =>
  apiCall<PortalLoginResponse>(
    { url: 'portal/auth/login', method: 'post', data: { identifier, password }, auth: false, ...P },
    () => {
      const key = identifier.trim().toLowerCase();
      const f = failures[key];
      if (f && f.until > Date.now()) throw new ApiError(429, 'Too many attempts. Please wait a minute and try again.');
      const d = db();
      const acc = findAccountByIdentifier(identifier);
      if (!acc || d.portalPasswords[acc.id] !== password || acc.status !== 'active') {
        const cur = failures[key] ?? { count: 0, until: 0 };
        cur.count += 1;
        if (cur.count >= 5) {
          cur.until = Date.now() + 60_000;
          cur.count = 0;
        }
        failures[key] = cur;
        throw new ApiError(401, acc?.status === 'disabled' && d.portalPasswords[acc.id] === password
          ? 'Online access for this account is turned off. Please contact the hospital reception.'
          : 'Invalid mobile number / MRN or password.');
      }
      delete failures[key];
      acc.lastLoginAt = nowIso();
      const patient = d.patients.find((p) => p.id === acc.patientId)!;
      portalAudit(acc, 'login', 'portal_session');
      commit();
      return { me: meOf(patient, acc.id), token: `pmock.${acc.id}` };
    },
  );

export const portalLogout = () =>
  apiCall<{ ok: true }>({ url: 'portal/auth/logout', method: 'post', ...P }, () => {
    try {
      portalAudit(currentPortalAccount(), 'logout', 'portal_session');
      commit();
    } catch {
      /* already expired */
    }
    return { ok: true };
  });

/* ---------- sign-up and password reset (verification code to the phone) ---------- */

export type RegisterInput =
  | { mode: 'existing'; mrn: string; phone: string; dob: string; password: string }
  | {
      mode: 'new';
      firstName: string;
      lastName: string;
      dob: string;
      sex: Sex;
      phone: string;
      cnic?: string;
      email?: string;
      city: string;
      address: string;
      password: string;
    };

export interface CodeSent {
  requestId: string;
  /** Where the code went, masked, e.g. 0300-•••4567. */
  sentTo: string;
  /** Demo mode only: there is no SMS gateway yet, so the code is shown. */
  devCode?: string;
}

interface Pending {
  kind: 'register' | 'reset';
  code: string;
  expires: number;
  attempts: number;
  register?: RegisterInput;
  patientId?: string;
  accountId?: string;
}
// Lives only in memory, like a short-lived OTP cache on the server.
const pending = new Map<string, Pending>();
const CODE_TTL = 10 * 60_000;

const mask = (phone: string) => {
  const d = digits(phone);
  return d.length >= 4 ? `${d.slice(0, 4)}-•••${d.slice(-4)}` : '•••';
};

function issueCode(p: Omit<Pending, 'code' | 'expires' | 'attempts'>, phone: string): CodeSent {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const requestId = uid();
  pending.set(requestId, { ...p, code, expires: Date.now() + CODE_TTL, attempts: 0 });
  return { requestId, sentTo: mask(phone), devCode: code };
}

function takeCode(requestId: string, code: string, kind: Pending['kind']) {
  const p = pending.get(requestId);
  if (!p || p.kind !== kind || p.expires < Date.now()) {
    pending.delete(requestId);
    throw new ApiError(422, 'This code has expired. Please request a new one.');
  }
  if (p.code !== code.trim()) {
    p.attempts += 1;
    if (p.attempts >= 5) {
      pending.delete(requestId);
      throw new ApiError(422, 'Too many wrong codes. Please request a new one.');
    }
    throw new ApiError(422, 'That code is not correct.');
  }
  pending.delete(requestId);
  return p;
}

function checkPassword(pw: string) {
  if (pw.length < MIN_PASSWORD) throw new ApiError(422, `Password must be at least ${MIN_PASSWORD} characters.`);
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new ApiError(422, 'Use both letters and numbers in your password.');
}

const validMobile = (phone: string) => /^03\d{9}$/.test(digits(phone));

export const registerStart = (input: RegisterInput) =>
  apiCall<CodeSent>(
    { url: 'portal/auth/register', method: 'post', data: input, auth: false, ...P },
    () => {
      const d = db();
      checkPassword(input.password);
      if (!validMobile(input.phone)) throw new ApiError(422, 'Enter a valid mobile number, e.g. 0300-1234567.');
      if (!input.dob || input.dob > today()) throw new ApiError(422, 'Enter a valid date of birth.');

      if (input.mode === 'existing') {
        const p = d.patients.find(
          (x) =>
            x.mrn.toLowerCase() === input.mrn.trim().toLowerCase() &&
            digits(x.phone) === digits(input.phone) &&
            x.dob === input.dob,
        );
        if (!p) {
          throw new ApiError(422, 'We could not match these details to a patient record. Check your MRN, mobile number and date of birth, or ask the reception desk.');
        }
        if (d.portalAccounts.some((a) => a.patientId === p.id)) {
          throw new ApiError(409, 'An online account already exists for this patient. Sign in, or use "Forgot password".');
        }
        return issueCode({ kind: 'register', register: input, patientId: p.id }, p.phone);
      }

      if (!input.firstName.trim() || !input.lastName.trim()) throw new ApiError(422, 'Enter your first and last name.');
      if (!input.city.trim()) throw new ApiError(422, 'Enter your city.');
      if (input.cnic && !/^\d{5}-?\d{7}-?\d$/.test(input.cnic.trim())) throw new ApiError(422, 'Enter CNIC as 12345-1234567-1.');
      const existing = d.patients.find(
        (x) => digits(x.phone) === digits(input.phone) || (!!input.cnic && digits(x.cnic ?? '') === digits(input.cnic)),
      );
      if (existing) {
        throw new ApiError(409, 'These details match a patient already registered with us. Choose "I have visited before" and use your MRN (printed on your card or receipt), or ask the reception desk.');
      }
      return issueCode({ kind: 'register', register: input }, input.phone);
    },
  );

export const registerVerify = (requestId: string, code: string) =>
  apiCall<PortalLoginResponse>(
    { url: 'portal/auth/register/verify', method: 'post', data: { requestId, code }, auth: false, ...P },
    () => {
      const p = takeCode(requestId, code, 'register');
      const d = db();
      const input = p.register!;
      let patient: Patient | undefined;
      if (input.mode === 'existing') {
        patient = d.patients.find((x) => x.id === p.patientId);
        if (!patient) throw new ApiError(422, 'Patient record not found.');
        if (d.portalAccounts.some((a) => a.patientId === patient!.id)) {
          throw new ApiError(409, 'An online account already exists for this patient.');
        }
      } else {
        // Re-check: someone may have registered the same phone meanwhile.
        if (d.patients.some((x) => digits(x.phone) === digits(input.phone))) {
          throw new ApiError(409, 'A patient with this mobile number is already registered. Choose "I have visited before".');
        }
        patient = {
          id: uid(),
          mrn: nextNo('mrn', d.settings.mrnPrefix),
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          dob: input.dob,
          sex: input.sex,
          phone: input.phone.trim(),
          cnic: input.cnic?.trim() || undefined,
          email: input.email?.trim() || undefined,
          address: input.address.trim(),
          city: input.city.trim(),
          emergencyContact: { name: '', phone: '', relation: '' },
          allergies: [],
          alerts: [],
          medicalHistory: '',
          createdAt: nowIso(),
          createdBy: 'portal',
        };
        d.patients.push(patient);
      }
      const acc = { id: uid(), patientId: patient.id, status: 'active' as const, createdAt: nowIso(), lastLoginAt: nowIso() };
      d.portalAccounts.push(acc);
      d.portalPasswords[acc.id] = input.password;
      if (input.mode === 'new') portalAudit(acc, 'self_register', 'patient', patient.id, patient.mrn);
      portalAudit(acc, 'create_account', 'portal_account', acc.id, patient.mrn);
      commit();
      return { me: meOf(patient, acc.id), token: `pmock.${acc.id}` };
    },
  );

/** Same answer whether or not an account exists (no account enumeration). */
export const forgotStart = (identifier: string) =>
  apiCall<CodeSent & { message: string }>(
    { url: 'portal/auth/forgot-password', method: 'post', data: { identifier }, auth: false, ...P },
    () => {
      const acc = findAccountByIdentifier(identifier);
      const patient = acc && db().patients.find((p) => p.id === acc.patientId);
      const message = 'If an account exists, a verification code has been sent to its registered mobile number.';
      if (!acc || !patient || acc.status !== 'active') return { requestId: uid(), sentTo: 'your registered mobile', message };
      return { ...issueCode({ kind: 'reset', accountId: acc.id }, patient.phone), message };
    },
  );

export const forgotVerify = (requestId: string, code: string, password: string) =>
  apiCall<{ message: string }>(
    { url: 'portal/auth/reset-password', method: 'post', data: { requestId, code, password }, auth: false, ...P },
    () => {
      checkPassword(password);
      const p = takeCode(requestId, code, 'reset');
      const d = db();
      const acc = d.portalAccounts.find((a) => a.id === p.accountId);
      if (!acc) throw new ApiError(422, 'This code has expired. Please request a new one.');
      d.portalPasswords[acc.id] = password;
      portalAudit(acc, 'reset_password', 'portal_account', acc.id);
      commit();
      return { message: 'Password updated. You can sign in now.' };
    },
  );

/* ---------------- signed in ---------------- */

export const getPortalMe = () =>
  apiCall<PortalMe>({ url: 'portal/me', method: 'get', ...P }, () => {
    const { acc, patient } = myPatient();
    return meOf(patient, acc.id);
  });

export const getPortalDirectory = () =>
  apiCall<PortalDirectory>({ url: 'portal/doctors', method: 'get', ...P }, () => {
    myPatient();
    const d = db();
    const doctors: PortalDoctor[] = d.schedules
      .map((s) => {
        const u = d.users.find((x) => x.id === s.doctorId && x.role === 'doctor' && x.status === 'active');
        return u
          ? { id: u.id, name: u.name, departmentId: u.departmentId ?? '', departmentName: deptName(u.departmentId), days: s.days, start: s.start, end: s.end, slotMin: s.slotMin, fee: s.fee }
          : undefined;
      })
      .filter((x): x is PortalDoctor => !!x)
      .sort((a, b) => a.departmentName.localeCompare(b.departmentName) || a.name.localeCompare(b.name));
    const depIds = new Set(doctors.map((x) => x.departmentId));
    return {
      departments: d.departments.filter((x) => depIds.has(x.id)).map((x) => ({ id: x.id, name: x.name })),
      doctors,
    };
  });

function assertBookableDate(date: string) {
  const last = format(addDays(new Date(), BOOKING_WINDOW_DAYS), 'yyyy-MM-dd');
  if (!date || date < today()) throw new ApiError(422, 'Choose today or a later date.');
  if (date > last) throw new ApiError(422, `Online booking is open up to ${BOOKING_WINDOW_DAYS} days ahead.`);
}

function bookableSlots(doctorId: string, date: string, ignoreId?: string) {
  const slots = freeSlots(doctorId, date, ignoreId);
  return date === today() ? slots.filter((s) => s > nowHm()) : slots;
}

/** Free slots, from the doctor's schedule, that a patient can still book. */
export const getPortalSlots = (doctorId: string, date: string, rescheduleId?: string) =>
  apiCall<string[]>({ url: 'portal/slots', method: 'get', data: { doctorId, date, rescheduleId }, ...P }, () => {
    myPatient();
    assertBookableDate(date);
    return bookableSlots(doctorId, date, rescheduleId);
  });

const active = (a: Appointment) => ['booked', 'checked_in', 'in_consultation'].includes(a.status);

/** The patient cannot hold two visits at once, or two with one doctor on a day. */
function assertPatientFree(patientId: string, doctorId: string, date: string, time: string, duration: number, ignoreId?: string) {
  const mine = db().appointments.filter((a) => a.patientId === patientId && a.id !== ignoreId && a.date === date && active(a));
  const sameDoctor = mine.find((a) => a.doctorId === doctorId);
  if (sameDoctor) {
    throw new ApiError(409, `You already have an appointment with ${doctorName(doctorId)} on this day (${sameDoctor.time}).`);
  }
  const start = toMin(time);
  const overlap = mine.find((a) => a.type !== 'walk_in' && start < toMin(a.time) + a.durationMin && toMin(a.time) < start + duration);
  if (overlap) {
    throw new ApiError(409, `This time overlaps your appointment with ${doctorName(overlap.doctorId)} at ${overlap.time}.`);
  }
}

export interface PortalBookInput {
  doctorId: string;
  date: string;
  time: string;
  type: 'consultation' | 'follow_up';
  reason: string;
}

export const bookMyAppointment = (input: PortalBookInput) =>
  apiCall<MyAppointment>({ url: 'portal/appointments', method: 'post', data: input, ...P }, () => {
    const { acc, patient } = myPatient();
    const d = db();
    const doctor = d.users.find((u) => u.id === input.doctorId && u.role === 'doctor' && u.status === 'active');
    const sch = d.schedules.find((s) => s.doctorId === input.doctorId);
    if (!doctor || !sch) throw new ApiError(422, 'Choose a doctor.');
    if (!['consultation', 'follow_up'].includes(input.type)) throw new ApiError(422, 'Choose the visit type.');
    if (!input.reason.trim()) throw new ApiError(422, 'Tell us briefly why you are visiting.');
    assertBookableDate(input.date);
    if (!input.time || !bookableSlots(doctor.id, input.date).includes(input.time)) {
      throw new ApiError(409, 'That slot is no longer available. Please pick another time.');
    }
    const upcoming = d.appointments.filter((a) => a.patientId === patient.id && a.status === 'booked' && startsAt(a) > Date.now());
    if (upcoming.length >= MAX_UPCOMING) {
      throw new ApiError(422, `You can hold up to ${MAX_UPCOMING} upcoming appointments online. Cancel one, or call the hospital.`);
    }
    assertPatientFree(patient.id, doctor.id, input.date, input.time, sch.slotMin);
    assertSlotFree(doctor.id, input.date, input.time, sch.slotMin);
    const a: Appointment = {
      id: uid(),
      number: nextNo('appointment', 'APT-'),
      patientId: patient.id,
      doctorId: doctor.id,
      departmentId: doctor.departmentId ?? '',
      date: input.date,
      time: input.time,
      durationMin: sch.slotMin,
      type: input.type,
      status: 'booked',
      reason: input.reason.trim().slice(0, 300),
      source: 'portal',
      createdAt: nowIso(),
    };
    d.appointments.push(a);
    portalAudit(acc, 'book', 'appointment', a.id, `${a.number} ${a.date} ${a.time}`);
    commit();
    return clone(toMyAppointment(a));
  });

function myAppointment(id: string, patientId: string) {
  const a = db().appointments.find((x) => x.id === id && x.patientId === patientId);
  if (!a) notFound('Appointment');
  return a;
}

function assertChangeable(a: Appointment) {
  if (a.status !== 'booked') throw new ApiError(422, 'Only upcoming booked appointments can be changed.');
  if (!canChange(a)) {
    throw new ApiError(422, `Online changes close ${CHANGE_CUTOFF_MIN} minutes before the appointment. Please call the hospital.`);
  }
}

export const cancelMyAppointment = (id: string, reason: string) =>
  apiCall<MyAppointment>({ url: `portal/appointments/${id}/cancel`, method: 'post', data: { reason }, ...P }, () => {
    const { acc, patient } = myPatient();
    const a = myAppointment(id, patient.id);
    assertChangeable(a);
    a.status = 'cancelled';
    a.cancelReason = reason.trim() || 'Cancelled by patient online';
    portalAudit(acc, 'cancel', 'appointment', a.id, a.number);
    commit();
    return clone(toMyAppointment(a));
  });

export const rescheduleMyAppointment = (id: string, date: string, time: string) =>
  apiCall<MyAppointment>({ url: `portal/appointments/${id}`, method: 'patch', data: { date, time }, ...P }, () => {
    const { acc, patient } = myPatient();
    const a = myAppointment(id, patient.id);
    assertChangeable(a);
    assertBookableDate(date);
    if (!time || !bookableSlots(a.doctorId, date, a.id).includes(time)) {
      throw new ApiError(409, 'That slot is no longer available. Please pick another time.');
    }
    assertPatientFree(patient.id, a.doctorId, date, time, a.durationMin, a.id);
    assertSlotFree(a.doctorId, date, time, a.durationMin, a.id);
    const was = `${a.date} ${a.time}`;
    a.date = date;
    a.time = time;
    portalAudit(acc, 'reschedule', 'appointment', a.id, `${a.number}: ${was} → ${date} ${time}`);
    commit();
    return clone(toMyAppointment(a));
  });

export const getMyAppointments = () =>
  apiCall<MyAppointment[]>({ url: 'portal/appointments', method: 'get', ...P }, () => {
    const { patient } = myPatient();
    return clone(
      db()
        .appointments.filter((a) => a.patientId === patient.id)
        .sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time))
        .map(toMyAppointment),
    );
  });

export const getMyPrescriptions = () =>
  apiCall<MyPrescription[]>({ url: 'portal/prescriptions', method: 'get', ...P }, () => {
    const { patient } = myPatient();
    const d = db();
    return clone(
      d.prescriptions
        .filter((rx) => rx.patientId === patient.id && visiblePrescription(rx))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((rx) => {
          const e = d.encounters.find((x) => x.id === rx.encounterId);
          return { ...rx, doctorName: doctorName(rx.doctorId), encounterNumber: e?.number ?? '', diagnoses: e?.diagnoses ?? [] };
        }),
    );
  });

const toReport = (o: LabOrder): MyLabReport => ({ ...o, doctorName: doctorName(o.doctorId) });

export const getMyLabReports = () =>
  apiCall<{ reports: MyLabReport[]; pending: MyLabReport[] }>({ url: 'portal/lab-reports', method: 'get', ...P }, () => {
    const { patient } = myPatient();
    const mine = db().labOrders.filter((o) => o.patientId === patient.id);
    // Only verified results are released to the patient; others show as "in progress".
    const pending = mine
      .filter((o) => !['verified', 'rejected'].includes(o.status))
      .map((o) => ({ ...toReport(o), tests: o.tests.map((t) => ({ testId: t.testId, name: t.name, unit: t.unit, refText: t.refText })) }));
    return clone({
      reports: mine.filter((o) => o.status === 'verified').sort((a, b) => (b.verifiedAt ?? '').localeCompare(a.verifiedAt ?? '')).map(toReport),
      pending: pending.sort((a, b) => b.orderedAt.localeCompare(a.orderedAt)),
    });
  });

export const getMyLabReport = (id: string) =>
  apiCall<MyLabReport>({ url: `portal/lab-reports/${id}`, method: 'get', ...P }, () => {
    const { acc, patient } = myPatient();
    const o = db().labOrders.find((x) => x.id === id && x.patientId === patient.id && x.status === 'verified');
    if (!o) notFound('Report');
    portalAudit(acc, 'view', 'lab_report', o.id, o.number);
    commit();
    return clone(toReport(o));
  });

export const getMyBills = () =>
  apiCall<MyBill[]>({ url: 'portal/bills', method: 'get', ...P }, () => {
    const { patient } = myPatient();
    const d = db();
    return clone(
      d.invoices
        .filter((i) => i.patientId === patient.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((i) => ({ ...i, payments: d.payments.filter((p) => p.invoiceId === i.id).sort((a, b) => a.at.localeCompare(b.at)) })),
    );
  });

export const getMyVisits = () =>
  apiCall<{ visits: MyVisit[]; stays: MyStay[] }>({ url: 'portal/visits', method: 'get', ...P }, () => {
    const { patient } = myPatient();
    const d = db();
    const visits = d.encounters
      .filter((e) => e.patientId === patient.id && !e.admissionId)
      .map((e) => toVisit(e.id))
      .filter((v): v is MyVisit => !!v)
      .sort((a, b) => b.date.localeCompare(a.date));
    const stays = d.admissions
      .filter((a) => a.patientId === patient.id)
      .map((a) => toStay(a.id))
      .filter((s): s is MyStay => !!s)
      .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt));
    return clone({ visits, stays });
  });

export const getPortalHome = () =>
  apiCall<PortalHome>({ url: 'portal/home', method: 'get', ...P }, () => {
    const { acc, patient } = myPatient();
    const d = db();
    const upcoming = d.appointments
      .filter((a) => a.patientId === patient.id && active(a) && (a.date > today() || (a.date === today() && (a.status !== 'booked' || a.time >= nowHm()))))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const mine = d.labOrders.filter((o) => o.patientId === patient.id);
    const bills = d.invoices.filter((i) => i.patientId === patient.id && i.status !== 'void' && i.total > i.paid);
    const stay = d.admissions.find((a) => a.patientId === patient.id && a.status === 'admitted');
    const lastEnc = d.encounters
      .filter((e) => e.patientId === patient.id && e.status === 'finalized' && !e.admissionId)
      .sort((a, b) => (b.finalizedAt ?? '').localeCompare(a.finalizedAt ?? ''))[0];
    return clone({
      me: meOf(patient, acc.id),
      nextAppointment: upcoming[0] && toMyAppointment(upcoming[0]),
      upcomingCount: upcoming.length,
      recentReports: mine
        .filter((o) => o.status === 'verified')
        .sort((a, b) => (b.verifiedAt ?? '').localeCompare(a.verifiedAt ?? ''))
        .slice(0, 3)
        .map(toReport),
      pendingReports: mine.filter((o) => !['verified', 'rejected'].includes(o.status)).length,
      balanceDue: bills.reduce((s, i) => s + i.total - i.paid, 0),
      unpaidBills: bills.length,
      currentStay: stay && toStay(stay.id),
      allergies: patient.allergies,
      lastVisit: lastEnc && toVisit(lastEnc.id),
    });
  });

/* ---------------- profile ---------------- */

export type PortalProfileInput = Pick<Patient, 'email' | 'address' | 'city' | 'emergencyContact'>;

export const getMyProfile = () =>
  apiCall<{ patient: Patient; account: { createdAt: string; lastLoginAt?: string } }>(
    { url: 'portal/profile', method: 'get', ...P },
    () => {
      const { acc, patient } = myPatient();
      return clone({ patient, account: { createdAt: acc.createdAt, lastLoginAt: acc.lastLoginAt } });
    },
  );

/**
 * Patients may update contact details only. Name, date of birth, mobile number
 * (the sign-in) and CNIC are identity fields: the reception desk changes those.
 */
export const updateMyProfile = (input: PortalProfileInput) =>
  apiCall<Patient>({ url: 'portal/profile', method: 'patch', data: input, ...P }, () => {
    const { acc, patient } = myPatient();
    if (input.email && !/^\S+@\S+\.\S+$/.test(input.email.trim())) throw new ApiError(422, 'Enter a valid email address.');
    if (!input.city?.trim()) throw new ApiError(422, 'Enter your city.');
    const ec = input.emergencyContact;
    if (ec.phone && digits(ec.phone).length < 10) throw new ApiError(422, 'Enter a valid emergency contact number.');
    patient.email = input.email?.trim() || undefined;
    patient.address = input.address.trim();
    patient.city = input.city.trim();
    patient.emergencyContact = { name: ec.name.trim(), phone: ec.phone.trim(), relation: ec.relation.trim() };
    portalAudit(acc, 'update_contact', 'patient', patient.id, 'email, address, city, emergency contact');
    commit();
    return clone(patient);
  });

export const changeMyPassword = (current: string, next: string) =>
  apiCall<{ message: string }>({ url: 'portal/auth/change-password', method: 'post', data: { current, next }, ...P }, () => {
    const { acc } = myPatient();
    const d = db();
    if (d.portalPasswords[acc.id] !== current) throw new ApiError(422, 'Current password is incorrect.');
    checkPassword(next);
    d.portalPasswords[acc.id] = next;
    portalAudit(acc, 'change_password', 'portal_account', acc.id);
    commit();
    return { message: 'Password changed.' };
  });

/* ---------------- demo helper ---------------- */

/** Mock mode only: the seeded portal sign-ins, for the demo box on the login page. */
export function demoPortalLogins(): { mrn: string; name: string; phone: string }[] {
  const d = db();
  return d.portalAccounts
    .filter((a) => a.id.startsWith('pa-') && a.status === 'active')
    .map((a) => d.patients.find((p) => p.id === a.patientId))
    .filter((p): p is Patient => !!p)
    .map((p) => ({ mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, phone: p.phone }));
}

/** The demo sign-ins for the login page (empty unless the server runs in demo mode). */
export const getDemoPortalLogins = () =>
  apiCall<{ mrn: string; name: string; phone: string }[]>(
    { url: 'portal/demo-logins', method: 'get', auth: false, ...P },
    () => demoPortalLogins(),
  );

/* ---------------- staff side ---------------- */

export interface PortalAccess {
  status: 'none' | 'active' | 'disabled';
  createdAt?: string;
  lastLoginAt?: string;
}

/** Whether a patient has registered for the portal (shown on the patient record). */
export const getPortalAccess = (patientId: string) =>
  apiCall<PortalAccess>({ url: `patients/${patientId}/portal`, method: 'get' }, () => {
    requirePerm('patients.view');
    const acc = db().portalAccounts.find((a) => a.patientId === patientId);
    return acc ? { status: acc.status, createdAt: acc.createdAt, lastLoginAt: acc.lastLoginAt } : { status: 'none' };
  });

/** Reception can switch a patient's online access off (e.g. lost phone) and back on. */
export const setPortalAccess = (patientId: string, status: 'active' | 'disabled') =>
  apiCall<PortalAccess>({ url: `patients/${patientId}/portal`, method: 'patch', data: { status } }, () => {
    requirePerm('patients.edit');
    const acc = db().portalAccounts.find((a) => a.patientId === patientId);
    if (!acc) throw new ApiError(404, 'This patient has no online account.');
    acc.status = status;
    audit(status === 'active' ? 'enable_portal' : 'disable_portal', 'portal_account', acc.id, patientId);
    commit();
    return { status: acc.status, createdAt: acc.createdAt, lastLoginAt: acc.lastLoginAt };
  });
