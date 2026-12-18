import { format } from 'date-fns';
import type { Appointment, AppointmentStatus, DoctorSchedule, ListQuery, Paged } from '../types';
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
  withPatient,
  patientName,
  requirePerm,
  uid,
} from './mock/db';
import { assertSlotFree, freeSlots, nextToken } from './mock/scheduling';

export interface AppointmentQuery extends ListQuery {
  date?: string;
  from?: string;
  to?: string;
  doctorId?: string;
  patientId?: string;
}

export const getAppointments = (q: AppointmentQuery = {}) =>
  apiCall<Paged<Appointment>>({ url: 'appointments', method: 'get', data: q }, () => {
    requirePerm('appointments.view');
    const d = db();
    const list = d.appointments
      .filter(
        (a) =>
          (!q.date || a.date === q.date) &&
          (!q.from || a.date >= q.from) &&
          (!q.to || a.date <= q.to) &&
          (!q.doctorId || a.doctorId === q.doctorId) &&
          (!q.patientId || a.patientId === q.patientId) &&
          (!q.status || a.status === q.status) &&
          matches(q.search, a.number, patientName(a.patientId)),
      )
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return clone(paginate(list, { pageSize: 500, ...q }));
  });

/** Today's queue for the queue board and the doctor workspace. */
export const getQueue = (doctorId?: string) =>
  apiCall<Appointment[]>({ url: 'queue', method: 'get', data: { doctorId } }, () => {
    requirePerm('queue.view');
    const today = format(new Date(), 'yyyy-MM-dd');
    return clone(
      db()
        .appointments.filter(
          (a) =>
            a.date === today &&
            (!doctorId || a.doctorId === doctorId) &&
            a.status !== 'cancelled',
        )
        .sort((a, b) => (a.token ?? 999) - (b.token ?? 999) || a.time.localeCompare(b.time))
        .map(withPatient),
    );
  });

export const getSchedules = () =>
  apiCall<DoctorSchedule[]>({ url: 'doctor-schedules', method: 'get' }, () => clone(db().schedules));

/** Free slots for a doctor on a date, from the doctor's schedule. */
export const getAvailableSlots = (doctorId: string, date: string) =>
  apiCall<string[]>({ url: 'appointments/slots', method: 'get', data: { doctorId, date } }, () => freeSlots(doctorId, date));

export interface BookInput {
  patientId: string;
  doctorId: string;
  date: string;
  time: string;
  type: Appointment['type'];
  reason: string;
}

export const bookAppointment = (input: BookInput) =>
  apiCall<Appointment>({ url: 'appointments', method: 'post', data: input }, () => {
    requirePerm('appointments.manage');
    const d = db();
    const doctor = d.users.find((u) => u.id === input.doctorId && u.role === 'doctor');
    if (!doctor) throw new ApiError(422, 'Select a doctor.');
    if (!d.patients.some((p) => p.id === input.patientId)) throw new ApiError(422, 'Select a patient.');
    const sch = d.schedules.find((s) => s.doctorId === input.doctorId);
    const duration = sch?.slotMin ?? 15;
    const walkIn = input.type === 'walk_in';
    // A walk-in is always for today (server clock), whatever the client sent.
    const date = walkIn ? format(new Date(), 'yyyy-MM-dd') : input.date;
    if (!walkIn && (!date || !input.time)) throw new ApiError(422, 'Pick a date and time slot.');
    if (!walkIn && date < format(new Date(), 'yyyy-MM-dd')) throw new ApiError(422, 'Appointments cannot be booked in the past.');
    if (!walkIn) assertSlotFree(input.doctorId, date, input.time, duration);
    const a: Appointment = {
      id: uid(),
      number: nextNo('appointment', 'APT-'),
      patientId: input.patientId,
      doctorId: input.doctorId,
      departmentId: doctor.departmentId ?? '',
      date,
      time: walkIn ? format(new Date(), 'HH:mm') : input.time,
      durationMin: duration,
      type: input.type,
      status: walkIn ? 'checked_in' : 'booked',
      token: walkIn ? nextToken(input.doctorId, date) : undefined,
      reason: input.reason,
      source: 'desk',
      createdAt: nowIso(),
    };
    d.appointments.push(a);
    audit(walkIn ? 'walk_in' : 'book', 'appointment', a.id, a.number);
    commit();
    return clone(a);
  });

export const rescheduleAppointment = (id: string, date: string, time: string) =>
  apiCall<Appointment>({ url: `appointments/${id}`, method: 'patch', data: { date, time } }, () => {
    requirePerm('appointments.manage');
    const a = db().appointments.find((x) => x.id === id);
    if (!a) notFound('Appointment');
    if (a.status !== 'booked') throw new ApiError(422, 'Only booked appointments can be rescheduled.');
    assertSlotFree(a.doctorId, date, time, a.durationMin, a.id);
    a.date = date;
    a.time = time;
    audit('reschedule', 'appointment', a.id, `${date} ${time}`);
    commit();
    return clone(a);
  });

const ALLOWED: Record<AppointmentStatus, AppointmentStatus[]> = {
  booked: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_consultation', 'cancelled', 'no_show'],
  in_consultation: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export const setAppointmentStatus = (id: string, status: AppointmentStatus) =>
  apiCall<Appointment>(
    { url: `appointments/${id}/${status === 'checked_in' ? 'check-in' : 'status'}`, method: 'post', data: { status } },
    () => {
      requirePerm(status === 'completed' || status === 'in_consultation' ? 'queue.view' : 'appointments.manage');
      const a = db().appointments.find((x) => x.id === id);
      if (!a) notFound('Appointment');
      if (!ALLOWED[a.status].includes(status)) {
        throw new ApiError(422, `Cannot change an appointment from "${a.status}" to "${status}".`);
      }
      if (status === 'checked_in') a.token = nextToken(a.doctorId, a.date);
      a.status = status;
      audit(status, 'appointment', a.id, a.number);
      commit();
      return clone(a);
    },
  );
