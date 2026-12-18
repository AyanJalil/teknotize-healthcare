import type {
  Admission,
  Appointment,
  Encounter,
  Invoice,
  LabOrder,
  ListQuery,
  Paged,
  Patient,
  PatientInput,
  Prescription,
  Vitals,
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
  requirePerm,
  uid,
} from './mock/db';

export const getPatients = (q: ListQuery = {}) =>
  apiCall<Paged<Patient>>({ url: 'patients', method: 'get', data: q }, () => {
    requirePerm('patients.view');
    const list = db()
      .patients.filter((p) =>
        matches(q.search, p.mrn, p.phone, `${p.firstName} ${p.lastName}`, p.cnic),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return clone(paginate(list, q));
  });

export const getPatient = (id: string) =>
  apiCall<Patient>({ url: `patients/${id}`, method: 'get' }, () => {
    requirePerm('patients.view');
    const p = db().patients.find((x) => x.id === id);
    if (!p) notFound('Patient');
    return clone(p);
  });

/** Likely duplicates: same phone, same CNIC, or same name + date of birth. */
export const findDuplicates = (input: Partial<PatientInput>, excludeId?: string) =>
  apiCall<Patient[]>({ url: 'patients/duplicates', method: 'post', data: { ...input, excludeId } }, () => {
    requirePerm('patients.view');
    const name = `${input.firstName ?? ''} ${input.lastName ?? ''}`.trim().toLowerCase();
    return clone(
      db().patients.filter(
        (p) =>
          p.id !== excludeId &&
          ((input.phone && p.phone === input.phone) ||
            (input.cnic && p.cnic === input.cnic) ||
            (name &&
              input.dob &&
              `${p.firstName} ${p.lastName}`.toLowerCase() === name &&
              p.dob === input.dob)),
      ),
    );
  });

export const createPatient = (input: PatientInput, confirmDuplicate = false) =>
  apiCall<Patient>(
    { url: 'patients', method: 'post', data: { ...input, confirmDuplicate } },
    () => {
      const user = requirePerm('patients.create');
      const d = db();
      if (!input.firstName.trim() || !input.lastName.trim() || !input.dob || !input.phone.trim()) {
        throw new ApiError(422, 'Name, date of birth and phone are required.');
      }
      if (!confirmDuplicate) {
        const dup = d.patients.find(
          (p) => p.phone === input.phone || (input.cnic && p.cnic === input.cnic),
        );
        if (dup) {
          throw new ApiError(
            409,
            `A patient with this phone/CNIC already exists (${dup.mrn}). Confirm to register anyway.`,
          );
        }
      }
      const p: Patient = {
        ...input,
        id: uid(),
        mrn: nextNo('mrn', d.settings.mrnPrefix),
        createdAt: nowIso(),
        createdBy: user.id,
      };
      d.patients.push(p);
      audit('create', 'patient', p.id, p.mrn);
      commit();
      return clone(p);
    },
  );

export const updatePatient = (id: string, input: Partial<PatientInput>) =>
  apiCall<Patient>({ url: `patients/${id}`, method: 'patch', data: input }, () => {
    requirePerm('patients.edit');
    const p = db().patients.find((x) => x.id === id);
    if (!p) notFound('Patient');
    Object.assign(p, input);
    audit('update', 'patient', p.id, Object.keys(input).join(', '));
    commit();
    return clone(p);
  });

/** Allergies/alerts are clinical data: doctors and nurses edit them. */
export const updatePatientClinical = (
  id: string,
  input: Pick<Patient, 'allergies' | 'alerts' | 'medicalHistory'>,
) =>
  apiCall<Patient>({ url: `patients/${id}/clinical`, method: 'patch', data: input }, () => {
    requirePerm('patients.clinical');
    const p = db().patients.find((x) => x.id === id);
    if (!p) notFound('Patient');
    Object.assign(p, input);
    audit('update_clinical', 'patient', p.id);
    commit();
    return clone(p);
  });

export interface PatientTimeline {
  appointments: Appointment[];
  encounters: Encounter[];
  prescriptions: Prescription[];
  labOrders: LabOrder[];
  admissions: Admission[];
  invoices: Invoice[];
  vitals: Vitals[];
}

export const getPatientTimeline = (id: string) =>
  apiCall<PatientTimeline>({ url: `patients/${id}/timeline`, method: 'get' }, () => {
    const user = requirePerm('patients.view');
    const d = db();
    const clinical = can(user.role, 'patients.clinical');
    const billing = can(user.role, 'billing.view');
    const byDate = <T,>(key: keyof T) => (a: T, b: T) =>
      String(b[key]).localeCompare(String(a[key]));
    audit('view', 'patient_record', id);
    commit();
    return clone({
      appointments: d.appointments.filter((a) => a.patientId === id).sort(byDate<Appointment>('date')),
      admissions: d.admissions.filter((a) => a.patientId === id).sort(byDate<Admission>('admittedAt')),
      encounters: clinical ? d.encounters.filter((e) => e.patientId === id).sort(byDate<Encounter>('createdAt')) : [],
      prescriptions: clinical ? d.prescriptions.filter((e) => e.patientId === id).sort(byDate<Prescription>('createdAt')) : [],
      labOrders: clinical ? d.labOrders.filter((e) => e.patientId === id).sort(byDate<LabOrder>('orderedAt')) : [],
      vitals: clinical ? d.vitals.filter((e) => e.patientId === id).sort(byDate<Vitals>('recordedAt')) : [],
      invoices: billing ? d.invoices.filter((e) => e.patientId === id).sort(byDate<Invoice>('createdAt')) : [],
    });
  });
