import { differenceInCalendarDays } from 'date-fns';
import type {
  Admission,
  Bed,
  BedStatus,
  DischargeSummary,
  ListQuery,
  MarStatus,
  MedicationAdministration,
  NursingNote,
  Paged,
  Vitals,
  VitalsInput,
  Ward,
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
  withPatient,
} from './mock/db';

export const getWards = () =>
  apiCall<Ward[]>({ url: 'wards', method: 'get' }, () => clone(db().wards));

export const getBeds = () =>
  apiCall<Bed[]>({ url: 'beds', method: 'get' }, () => {
    requirePerm('admissions.view');
    return clone(db().beds);
  });

export const getAdmissions = (q: ListQuery = {}) =>
  apiCall<Paged<Admission>>({ url: 'admissions', method: 'get', data: q }, () => {
    requirePerm('admissions.view');
    const list = db()
      .admissions.filter(
        (a) =>
          (!q.status || a.status === q.status) &&
          matches(q.search, a.number, patientName(a.patientId), a.diagnosis),
      )
      .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt));
    return clone(paginate(list, q));
  });

export interface AdmissionBundle {
  admission: Admission;
  vitals: Vitals[];
  notes: NursingNote[];
  mar: MedicationAdministration[];
}

export const getAdmission = (id: string) =>
  apiCall<AdmissionBundle>({ url: `admissions/${id}`, method: 'get' }, () => {
    requirePerm('admissions.view');
    const d = db();
    const admission = d.admissions.find((a) => a.id === id);
    if (!admission) notFound('Admission');
    return clone({
      admission: withPatient(admission),
      vitals: d.vitals.filter((v) => v.admissionId === id).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)),
      notes: d.nursingNotes.filter((n) => n.admissionId === id).sort((a, b) => b.at.localeCompare(a.at)),
      mar: d.mar.filter((m) => m.admissionId === id).sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    });
  });

export interface AdmitInput {
  patientId: string;
  doctorId: string;
  reason: string;
  diagnosis: string;
  bedId: string;
}

export const admitPatient = (input: AdmitInput) =>
  apiCall<Admission>({ url: 'admissions', method: 'post', data: input }, () => {
    requirePerm('admissions.manage');
    const d = db();
    if (!input.patientId || !input.doctorId || !input.bedId || !input.reason.trim()) {
      throw new ApiError(422, 'Patient, doctor, bed and reason are required.');
    }
    if (d.admissions.some((a) => a.patientId === input.patientId && a.status === 'admitted')) {
      throw new ApiError(409, 'This patient is already admitted.');
    }
    const bed = d.beds.find((b) => b.id === input.bedId);
    if (!bed) notFound('Bed');
    // Prevent double allocation: the check and the update happen together.
    if (bed.status !== 'available') throw new ApiError(409, `Bed ${bed.number} is not available.`);
    const a: Admission = {
      id: uid(),
      number: nextNo('admission', 'ADM-'),
      ...input,
      wardId: bed.wardId,
      status: 'admitted',
      admittedAt: nowIso(),
      transfers: [],
    };
    bed.status = 'occupied';
    bed.admissionId = a.id;
    d.admissions.push(a);
    audit('admit', 'admission', a.id, `${a.number} → bed ${bed.number}`);
    commit();
    return clone(a);
  });

export const transferPatient = (id: string, toBedId: string, reason: string) =>
  apiCall<Admission>({ url: `admissions/${id}/transfer`, method: 'post', data: { toBedId, reason } }, () => {
    const user = requirePerm('admissions.manage');
    const d = db();
    const a = d.admissions.find((x) => x.id === id);
    if (!a) notFound('Admission');
    if (a.status !== 'admitted') throw new ApiError(422, 'Only current admissions can be transferred.');
    const to = d.beds.find((b) => b.id === toBedId);
    if (!to || to.status !== 'available') throw new ApiError(409, 'The selected bed is not available.');
    const from = d.beds.find((b) => b.id === a.bedId);
    if (from) {
      from.status = 'cleaning';
      from.admissionId = undefined;
    }
    to.status = 'occupied';
    to.admissionId = a.id;
    a.transfers.push({ fromBedId: a.bedId, toBedId, reason, at: nowIso(), by: user.id });
    a.bedId = to.id;
    a.wardId = to.wardId;
    audit('transfer', 'admission', a.id, `→ bed ${to.number}`);
    commit();
    return clone(a);
  });

/** Discharge: writes the summary, frees the bed to cleaning, raises the final bill. */
export const dischargePatient = (id: string, summary: Omit<DischargeSummary, 'dischargedBy'>) =>
  apiCall<Admission>({ url: `admissions/${id}/discharge`, method: 'post', data: summary }, () => {
    const user = requirePerm('admissions.manage');
    const d = db();
    const a = d.admissions.find((x) => x.id === id);
    if (!a) notFound('Admission');
    if (a.status !== 'admitted') throw new ApiError(422, 'This admission is not active.');
    if (!summary.summary.trim()) throw new ApiError(422, 'A discharge summary is required.');
    const bed = d.beds.find((b) => b.id === a.bedId);
    if (bed) {
      bed.status = 'cleaning';
      bed.admissionId = undefined;
    }
    a.status = 'discharged';
    a.dischargedAt = nowIso();
    a.discharge = { ...summary, dischargedBy: user.id };
    const ward = d.wards.find((w) => w.id === a.wardId)!;
    const days = Math.max(1, differenceInCalendarDays(new Date(), new Date(a.admittedAt)));
    const total = days * ward.dailyRate;
    const inv = {
      id: uid(),
      number: nextNo('invoice', d.settings.invoicePrefix),
      patientId: a.patientId,
      admissionId: a.id,
      items: [{ description: `${ward.name} — ${days} day(s)`, category: 'room' as const, qty: days, unitPrice: ward.dailyRate, amount: total }],
      subtotal: total,
      discount: 0,
      tax: 0,
      total,
      paid: 0,
      status: 'unpaid' as const,
      createdAt: nowIso(),
      createdBy: user.id,
    };
    d.invoices.push(inv);
    a.invoiceId = inv.id;
    audit('discharge', 'admission', a.id, a.number);
    commit();
    return clone(a);
  });

export const setBedStatus = (bedId: string, status: Exclude<BedStatus, 'occupied'>) =>
  apiCall<Bed>({ url: `beds/${bedId}`, method: 'patch', data: { status } }, () => {
    requirePerm('admissions.manage');
    const bed = db().beds.find((b) => b.id === bedId);
    if (!bed) notFound('Bed');
    if (bed.status === 'occupied') throw new ApiError(422, 'An occupied bed is freed by transfer or discharge.');
    bed.status = status;
    audit('bed_status', 'bed', bed.id, `${bed.number} → ${status}`);
    commit();
    return clone(bed);
  });

export const addNursingNote = (admissionId: string, type: NursingNote['type'], note: string) =>
  apiCall<NursingNote>({ url: `admissions/${admissionId}/nursing-notes`, method: 'post', data: { type, note } }, () => {
    const user = requirePerm('nursing.write');
    const d = db();
    const a = d.admissions.find((x) => x.id === admissionId);
    if (!a) notFound('Admission');
    if (!note.trim()) throw new ApiError(422, 'Note text is required.');
    const n: NursingNote = { id: uid(), admissionId, patientId: a.patientId, type, note, at: nowIso(), by: user.id };
    d.nursingNotes.push(n);
    audit('nursing_note', 'admission', admissionId, type);
    commit();
    return clone(n);
  });

export const recordAdmissionVitals = (admissionId: string, v: VitalsInput) =>
  apiCall<Vitals>({ url: `admissions/${admissionId}/vitals`, method: 'post', data: v }, () => {
    const user = requirePerm('vitals.write');
    const d = db();
    const a = d.admissions.find((x) => x.id === admissionId);
    if (!a) notFound('Admission');
    const rec: Vitals = { ...v, id: uid(), patientId: a.patientId, admissionId, recordedAt: nowIso(), recordedBy: user.id };
    d.vitals.push(rec);
    audit('record_vitals', 'admission', admissionId);
    commit();
    return clone(rec);
  });

export const scheduleMedication = (
  admissionId: string,
  input: Pick<MedicationAdministration, 'medicineName' | 'dose' | 'route' | 'dueAt'>,
) =>
  apiCall<MedicationAdministration>({ url: `admissions/${admissionId}/mar`, method: 'post', data: input }, () => {
    requirePerm('admissions.manage');
    const d = db();
    const a = d.admissions.find((x) => x.id === admissionId);
    if (!a) notFound('Admission');
    const m: MedicationAdministration = { ...input, id: uid(), admissionId, patientId: a.patientId, status: 'due' };
    d.mar.push(m);
    audit('schedule_medication', 'admission', admissionId, input.medicineName);
    commit();
    return clone(m);
  });

export const updateMedication = (marId: string, status: Exclude<MarStatus, 'due'>, reason?: string) =>
  apiCall<MedicationAdministration>({ url: `mar/${marId}`, method: 'patch', data: { status, reason } }, () => {
    const user = requirePerm('nursing.write');
    const m = db().mar.find((x) => x.id === marId);
    if (!m) notFound('Medication entry');
    if (m.status !== 'due') throw new ApiError(422, 'This dose has already been recorded.');
    if (status !== 'administered' && !reason?.trim()) {
      throw new ApiError(422, 'A reason is required when a dose is held or refused.');
    }
    m.status = status;
    m.reason = reason;
    m.by = user.id;
    m.at = nowIso();
    audit(`mar_${status}`, 'admission', m.admissionId, m.medicineName);
    commit();
    return clone(m);
  });
