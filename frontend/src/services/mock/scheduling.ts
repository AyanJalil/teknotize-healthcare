// Scheduling rules shared by the staff appointment endpoints and the patient
// portal, so a slot can never be double-booked from either side.
import { ApiError } from '../config';
import { db } from './db';

export const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const blocking = (status: string) => !['cancelled', 'no_show'].includes(status);

export function assertSlotFree(doctorId: string, date: string, time: string, duration: number, ignoreId?: string) {
  const start = toMin(time);
  const clash = db().appointments.find(
    (a) =>
      a.id !== ignoreId &&
      a.doctorId === doctorId &&
      a.date === date &&
      blocking(a.status) &&
      a.type !== 'walk_in' &&
      start < toMin(a.time) + a.durationMin &&
      toMin(a.time) < start + duration,
  );
  if (clash) {
    throw new ApiError(409, `The doctor already has ${clash.number} at ${clash.time}. Pick another slot.`);
  }
}

/** Free slots for a doctor on a date, from the doctor's weekly schedule. */
export function freeSlots(doctorId: string, date: string, ignoreId?: string): string[] {
  const d = db();
  const sch = d.schedules.find((s) => s.doctorId === doctorId);
  if (!sch) return [];
  const dow = new Date(date + 'T00:00:00').getDay();
  if (!sch.days.includes(dow)) return [];
  const taken = d.appointments.filter(
    (a) => a.id !== ignoreId && a.doctorId === doctorId && a.date === date && blocking(a.status) && a.type !== 'walk_in',
  );
  const slots: string[] = [];
  for (let m = toMin(sch.start); m + sch.slotMin <= toMin(sch.end); m += sch.slotMin) {
    const busy = taken.some((a) => m < toMin(a.time) + a.durationMin && toMin(a.time) < m + sch.slotMin);
    if (!busy) slots.push(hhmm(m));
  }
  return slots;
}

export function nextToken(doctorId: string, date: string) {
  const tokens = db()
    .appointments.filter((a) => a.doctorId === doctorId && a.date === date && a.token)
    .map((a) => a.token!);
  return (tokens.length ? Math.max(...tokens) : 0) + 1;
}
