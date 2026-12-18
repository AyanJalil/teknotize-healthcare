import type {
  Diagnosis,
  Encounter,
  LabOrder,
  ListQuery,
  Paged,
  Prescription,
  PrescriptionItem,
  Vitals,
  VitalsInput,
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

export const getEncounters = (q: ListQuery & { doctorId?: string } = {}) =>
  apiCall<Paged<Encounter>>({ url: 'encounters', method: 'get', data: q }, () => {
    requirePerm('encounters.view');
    const list = db()
      .encounters.filter(
        (e) =>
          (!q.doctorId || e.doctorId === q.doctorId) &&
          (!q.status || e.status === q.status) &&
          matches(q.search, e.number, patientName(e.patientId), e.assessment),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return clone(paginate(list, q));
  });

export interface EncounterBundle {
  encounter: Encounter;
  vitals?: Vitals;
  prescription?: Prescription;
  labOrders: LabOrder[];
}

const bundle = (e: Encounter): EncounterBundle => {
  const d = db();
  return clone({
    encounter: withPatient(e),
    vitals: d.vitals.find((v) => v.id === e.vitalsId),
    prescription: d.prescriptions.find((p) => p.id === e.prescriptionId),
    labOrders: d.labOrders.filter((l) => e.labOrderIds.includes(l.id)),
  });
};

export const getEncounter = (id: string) =>
  apiCall<EncounterBundle>({ url: `encounters/${id}`, method: 'get' }, () => {
    requirePerm('encounters.view');
    const e = db().encounters.find((x) => x.id === id);
    if (!e) notFound('Encounter');
    audit('view', 'encounter', e.id, e.number);
    commit();
    return bundle(e);
  });

/** Doctor opens an encounter from a queued appointment (or reopens the draft). */
export const startEncounter = (appointmentId: string) =>
  apiCall<Encounter>({ url: 'encounters', method: 'post', data: { appointmentId } }, () => {
    const user = requirePerm('encounters.write');
    const d = db();
    const appt = d.appointments.find((a) => a.id === appointmentId);
    if (!appt) notFound('Appointment');
    if (appt.doctorId !== user.id && user.role === 'doctor') {
      throw new ApiError(403, 'This patient is assigned to another doctor.');
    }
    if (appt.encounterId) {
      return clone(d.encounters.find((e) => e.id === appt.encounterId)!);
    }
    if (!['checked_in', 'in_consultation'].includes(appt.status)) {
      throw new ApiError(422, 'Check the patient in before starting the consultation.');
    }
    const e: Encounter = {
      id: uid(),
      number: nextNo('encounter', 'ENC-'),
      patientId: appt.patientId,
      doctorId: appt.doctorId,
      appointmentId: appt.id,
      status: 'draft',
      complaint: appt.reason,
      history: '',
      examination: '',
      assessment: '',
      diagnoses: [],
      plan: '',
      labOrderIds: [],
      addenda: [],
      createdAt: nowIso(),
    };
    d.encounters.push(e);
    appt.encounterId = e.id;
    appt.status = 'in_consultation';
    audit('create', 'encounter', e.id, e.number);
    commit();
    return clone(e);
  });

export type EncounterNotes = Pick<
  Encounter,
  'complaint' | 'history' | 'examination' | 'assessment' | 'plan' | 'followUpDate'
> & { diagnoses: Diagnosis[] };

const editable = (id: string) => {
  const user = requirePerm('encounters.write');
  const e = db().encounters.find((x) => x.id === id);
  if (!e) notFound('Encounter');
  if (e.status === 'finalized') {
    throw new ApiError(422, 'This note is signed. Add an addendum instead of editing it.');
  }
  if (user.role === 'doctor' && e.doctorId !== user.id) {
    throw new ApiError(403, 'Only the treating doctor can edit this encounter.');
  }
  return { e, user };
};

export const saveEncounter = (id: string, notes: EncounterNotes) =>
  apiCall<Encounter>({ url: `encounters/${id}`, method: 'patch', data: notes }, () => {
    const { e } = editable(id);
    Object.assign(e, notes);
    audit('update', 'encounter', e.id, e.number);
    commit();
    return clone(e);
  });

export const recordEncounterVitals = (id: string, v: VitalsInput) =>
  apiCall<Vitals>({ url: `encounters/${id}/vitals`, method: 'post', data: v }, () => {
    const user = requirePerm('vitals.write');
    const d = db();
    const e = d.encounters.find((x) => x.id === id);
    if (!e) notFound('Encounter');
    const rec: Vitals = { ...v, id: uid(), patientId: e.patientId, encounterId: e.id, recordedAt: nowIso(), recordedBy: user.id };
    d.vitals.push(rec);
    e.vitalsId = rec.id;
    audit('record_vitals', 'encounter', e.id);
    commit();
    return clone(rec);
  });

export const savePrescription = (id: string, items: Omit<PrescriptionItem, 'dispensedQty'>[]) =>
  apiCall<Prescription>({ url: `encounters/${id}/prescriptions`, method: 'post', data: { items } }, () => {
    const { e } = editable(id);
    const d = db();
    for (const it of items) {
      if (!it.medicineId || !it.dose || !it.frequency || it.quantity <= 0) {
        throw new ApiError(422, 'Each medicine needs a dose, frequency and quantity.');
      }
    }
    let rx = d.prescriptions.find((p) => p.id === e.prescriptionId);
    if (rx && rx.status !== 'pending') {
      throw new ApiError(422, 'Pharmacy has already started dispensing this prescription.');
    }
    if (!rx) {
      rx = { id: uid(), number: nextNo('rx', 'RX-'), encounterId: e.id, patientId: e.patientId, doctorId: e.doctorId, items: [], status: 'pending', createdAt: nowIso() };
      d.prescriptions.push(rx);
      e.prescriptionId = rx.id;
    }
    rx.items = items.map((i) => ({ ...i, dispensedQty: 0 }));
    audit('prescribe', 'prescription', rx.id, `${rx.number} — ${items.length} item(s)`);
    commit();
    return clone(rx);
  });

export const orderLabTests = (id: string, testIds: string[], priority: LabOrder['priority']) =>
  apiCall<LabOrder>({ url: `encounters/${id}/orders`, method: 'post', data: { testIds, priority } }, () => {
    const { e } = editable(id);
    const d = db();
    if (!testIds.length) throw new ApiError(422, 'Select at least one test.');
    const tests = d.labTests.filter((t) => testIds.includes(t.id));
    const order: LabOrder = {
      id: uid(),
      number: nextNo('lab', 'LAB-'),
      patientId: e.patientId,
      doctorId: e.doctorId,
      encounterId: e.id,
      priority,
      status: 'ordered',
      tests: tests.map((t) => ({ testId: t.id, name: t.name, unit: t.unit, refText: t.refText })),
      orderedAt: nowIso(),
      revisions: [],
    };
    d.labOrders.push(order);
    e.labOrderIds.push(order.id);
    audit('order', 'lab_order', order.id, order.number);
    commit();
    return clone(order);
  });

/** Sign the note. Completes the visit and raises the consultation invoice. */
export const finalizeEncounter = (id: string) =>
  apiCall<Encounter>({ url: `encounters/${id}/finalize`, method: 'post' }, () => {
    const { e, user } = editable(id);
    const d = db();
    if (!e.diagnoses.length) throw new ApiError(422, 'Add at least one diagnosis before signing.');
    e.status = 'finalized';
    e.finalizedAt = nowIso();
    const appt = d.appointments.find((a) => a.id === e.appointmentId);
    if (appt) appt.status = 'completed';
    if (appt && !d.invoices.some((i) => i.encounterId === e.id)) {
      const fee = d.schedules.find((s) => s.doctorId === e.doctorId)?.fee ?? 2000;
      d.invoices.push({
        id: uid(),
        number: nextNo('invoice', d.settings.invoicePrefix),
        patientId: e.patientId,
        encounterId: e.id,
        items: [{ description: `Consultation — ${user.name}`, category: 'consultation', qty: 1, unitPrice: fee, amount: fee }],
        subtotal: fee,
        discount: 0,
        tax: 0,
        total: fee,
        paid: 0,
        status: 'unpaid',
        createdAt: nowIso(),
        createdBy: user.id,
      });
    }
    audit('finalize', 'encounter', e.id, e.number);
    commit();
    return clone(e);
  });

/** Corrections to a signed note are appended, never overwritten. */
export const addAddendum = (id: string, text: string) =>
  apiCall<Encounter>({ url: `encounters/${id}/addenda`, method: 'post', data: { text } }, () => {
    const user = requirePerm('encounters.write');
    const e = db().encounters.find((x) => x.id === id);
    if (!e) notFound('Encounter');
    if (!text.trim()) throw new ApiError(422, 'Addendum text is required.');
    e.addenda.push({ text, by: user.id, at: nowIso() });
    audit('addendum', 'encounter', e.id, e.number);
    commit();
    return clone(e);
  });
