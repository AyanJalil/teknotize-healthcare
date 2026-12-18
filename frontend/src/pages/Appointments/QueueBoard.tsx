import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { ArrowsPointingOutIcon } from '@heroicons/react/24/outline';
import type { Appointment } from '../../types';
import { Button, Card, PageHeader, StatusBadge } from '../../components/ui';
import { getQueue } from '../../services/appointments';
import useAsync from '../../hooks/useAsync';
import useLookups from '../../store/lookupStore';
import usePermission from '../../hooks/usePermission';

// Shared-screen safe: first name + last initial only, no MRN or reason.
const masked = (name?: string) => {
  if (!name) return '—';
  const [first, ...rest] = name.split(' ');
  return `${first} ${rest.length ? rest[rest.length - 1][0] + '.' : ''}`;
};

const QueueBoard = () => {
  const { doctors, userName, departmentName } = useLookups();
  const { user } = usePermission();
  const { data, reload } = useAsync(() => getQueue(user?.role === 'doctor' ? user.id : undefined), []);
  const [display, setDisplay] = useState(false);

  useEffect(() => {
    const t = setInterval(reload, 20000);
    return () => clearInterval(t);
  }, [reload]);

  const byDoctor = doctors()
    .map((d) => ({ doctor: d, items: (data ?? []).filter((a) => a.doctorId === d.id) }))
    .filter((g) => g.items.length);

  const column = (items: Appointment[]) => {
    const current = items.find((a) => a.status === 'in_consultation');
    const waiting = items.filter((a) => a.status === 'checked_in');
    const done = items.filter((a) => a.status === 'completed').length;
    return { current, waiting, done, booked: items.filter((a) => a.status === 'booked').length };
  };

  const board = (
    <div className={clsx('grid gap-5', display ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4' : 'grid-cols-1 md:grid-cols-2 2xl:grid-cols-4')}>
      {byDoctor.map(({ doctor, items }) => {
        const c = column(items);
        return (
          <Card key={doctor.id} title={<span>{userName(doctor.id)}<span className="block text-xs font-normal text-body">{departmentName(doctor.departmentId)}</span></span>}>
            <div className="rounded-md bg-primary-50 p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-primary-800">Now seeing</p>
              <p className="mt-1 text-4xl font-bold tabular-nums text-primary-800">{c.current ? `#${c.current.token}` : '—'}</p>
              <p className="text-sm text-primary-900">{c.current ? masked(c.current.patient?.name) : 'Doctor available'}</p>
            </div>
            <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-body">Waiting ({c.waiting.length})</p>
            <ul className="space-y-1.5">
              {c.waiting.map((a) => (
                <li key={a.id} className="flex items-center justify-between rounded-md border border-stroke px-3 py-2">
                  <span className="text-lg font-semibold tabular-nums text-black">#{a.token}</span>
                  <span className="text-sm text-black">{masked(a.patient?.name)}</span>
                  <StatusBadge status={a.status} />
                </li>
              ))}
              {!c.waiting.length && <li className="text-sm text-body">No one waiting</li>}
            </ul>
            <p className="mt-4 text-xs text-body">
              {c.done} seen · {c.booked} booked, not yet arrived
            </p>
          </Card>
        );
      })}
      {data && !byDoctor.length && <p className="text-sm text-body">No patients in the queue today.</p>}
    </div>
  );

  if (display) {
    return (
      <div className="fixed inset-0 z-9999 overflow-y-auto bg-whiten p-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-3xl font-bold text-black">Patient queue</h1>
          <Button variant="secondary" onClick={() => setDisplay(false)}>Exit display mode</Button>
        </div>
        {board}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Queue board"
        subtitle="Refreshes every 20 seconds. Names are shortened so the board is safe on a waiting-room screen."
        actions={
          <Button variant="secondary" onClick={() => setDisplay(true)}>
            <ArrowsPointingOutIcon className="h-4 w-4" /> Display mode
          </Button>
        }
      />
      {board}
    </>
  );
};

export default QueueBoard;
