import { useEffect, useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import clsx from 'clsx';
import { BOOKING_WINDOW_DAYS, getPortalSlots, type PortalDoctor } from '../../services/portal';
import { time12 } from './portalFormat';

const ymd = (d: Date) => format(d, 'yyyy-MM-dd');

/** The first day the doctor still sees patients: today counts only before the last slot starts. */
export const firstWorkingDay = (doctor: PortalDoctor) => {
  const now = new Date();
  const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const [eh, em] = doctor.end.split(':').map(Number);
  const lastStart = eh * 60 + em - doctor.slotMin;
  const lastHm = `${String(Math.floor(lastStart / 60)).padStart(2, '0')}:${String(lastStart % 60).padStart(2, '0')}`;
  for (let i = 0; i <= BOOKING_WINDOW_DAYS; i++) {
    const d = addDays(now, i);
    if (i === 0 && nowHm >= lastHm) continue;
    if (doctor.days.includes(d.getDay())) return ymd(d);
  }
  return ymd(new Date());
};

const groupOf = (t: string) => (t < '12:00' ? 'Morning' : t < '17:00' ? 'Afternoon' : 'Evening');

const SlotPicker = ({
  doctor,
  date,
  time,
  onDate,
  onTime,
  rescheduleId,
}: {
  doctor: PortalDoctor;
  date: string;
  time: string;
  onDate: (d: string) => void;
  onTime: (t: string) => void;
  rescheduleId?: string;
}) => {
  const [slots, setSlots] = useState<string[] | null>(null);
  const [error, setError] = useState('');

  const days = useMemo(
    () => Array.from({ length: BOOKING_WINDOW_DAYS + 1 }, (_, i) => addDays(new Date(), i)),
    [],
  );

  useEffect(() => {
    let alive = true;
    setSlots(null);
    setError('');
    getPortalSlots(doctor.id, date, rescheduleId)
      .then((s) => alive && setSlots(s))
      .catch((e) => {
        if (!alive) return;
        setSlots([]);
        setError((e as Error).message);
      });
    return () => {
      alive = false;
    };
  }, [doctor.id, date, rescheduleId]);

  const groups = useMemo(() => {
    const g: Record<string, string[]> = {};
    (slots ?? []).forEach((s) => (g[groupOf(s)] ??= []).push(s));
    return Object.entries(g);
  }, [slots]);

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm font-medium text-black">Date</p>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="listbox" aria-label="Date">
          {days.map((d) => {
            const v = ymd(d);
            const works = doctor.days.includes(d.getDay());
            const selected = v === date;
            return (
              <button
                key={v}
                type="button"
                role="option"
                aria-selected={selected}
                disabled={!works}
                onClick={() => {
                  onDate(v);
                  onTime('');
                }}
                className={clsx(
                  'flex w-16 shrink-0 flex-col items-center rounded-lg border px-2 py-2 text-center transition',
                  selected
                    ? 'border-primary bg-primary text-white'
                    : works
                      ? 'border-stroke bg-white text-black hover:border-primary'
                      : 'cursor-not-allowed border-dashed border-stroke bg-whiten text-body/50',
                )}
              >
                <span className="text-[11px] font-medium uppercase">{format(d, 'EEE')}</span>
                <span className="text-lg font-semibold leading-tight">{format(d, 'd')}</span>
                <span className="text-[11px]">{works ? format(d, 'MMM') : 'Off'}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium text-black">
          Time <span className="font-normal text-body">· {format(new Date(date + 'T00:00:00'), 'EEEE, d MMMM')}</span>
        </p>
        {slots === null ? (
          <p className="text-sm text-body">Loading free times…</p>
        ) : error ? (
          <p className="text-sm text-danger">{error}</p>
        ) : !slots.length ? (
          <p className="rounded-md bg-whiten px-3 py-2.5 text-sm text-body">No free times left on this day. Please choose another date.</p>
        ) : (
          <div className="space-y-3">
            {groups.map(([g, list]) => (
              <div key={g}>
                <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-body">{g}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                  {list.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onTime(s)}
                      aria-pressed={time === s}
                      className={clsx(
                        'rounded-md border px-2 py-2 text-sm tabular-nums transition',
                        time === s ? 'border-primary bg-primary text-white' : 'border-stroke bg-white hover:border-primary',
                      )}
                    >
                      {time12(s)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default SlotPicker;
