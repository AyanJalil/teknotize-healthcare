import { format, isToday, isTomorrow } from 'date-fns';
import type { LabOrder } from '../../types';

/** "14:30" → "2:30 PM" */
export const time12 = (hhmm: string) => format(new Date(`2000-01-01T${hhmm}:00`), 'h:mm a');

/** "Today · 2:30 PM", "Tomorrow · 10:00 AM", "Mon, 22 Dec 2026 · 9:15 AM" */
export const apptWhen = (a: { date: string; time: string; type?: string }) => {
  const d = new Date(`${a.date}T00:00:00`);
  const day = isToday(d) ? 'Today' : isTomorrow(d) ? 'Tomorrow' : format(d, 'EEE, d MMM yyyy');
  return a.type === 'walk_in' ? `${day} · walk-in` : `${day} · ${time12(a.time)}`;
};

/** Overall flag of a report, for the badge next to it. Never colour alone: always a word. */
export const reportFlag = (o: Pick<LabOrder, 'tests'>): { tone: 'green' | 'amber' | 'red'; text: string } => {
  if (o.tests.some((t) => t.flag === 'critical')) return { tone: 'red', text: 'Critical value' };
  if (o.tests.some((t) => t.flag === 'high' || t.flag === 'low')) return { tone: 'amber', text: 'Out of range' };
  return { tone: 'green', text: 'Within range' };
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** [1,2,3,4,5,6] → "Mon – Sat"; [1,3,5] → "Mon, Wed, Fri" */
export const dayList = (days: number[]) => {
  const s = [...days].sort((a, b) => a - b);
  const consecutive = s.every((d, i) => i === 0 || d === s[i - 1] + 1);
  return consecutive && s.length > 2 ? `${WEEKDAYS[s[0]]} – ${WEEKDAYS[s[s.length - 1]]}` : s.map((d) => WEEKDAYS[d]).join(', ');
};
