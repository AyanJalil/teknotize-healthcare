import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Button, Card, EmptyState, Modal, StatusBadge, Tabs, Textarea } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import {
  CHANGE_CUTOFF_MIN,
  cancelMyAppointment,
  getMyAppointments,
  getPortalDirectory,
  rescheduleMyAppointment,
  type MyAppointment,
} from '../../services/portal';
import { label, todayYmd } from '../../utils/format';
import { PortalHeading } from './PortalLayout';
import SlotPicker from './SlotPicker';
import { apptWhen } from './portalFormat';

const isUpcoming = (a: MyAppointment) =>
  ['booked', 'checked_in', 'in_consultation'].includes(a.status) && a.date >= todayYmd();

const RescheduleModal = ({ appt, onClose, onDone }: { appt: MyAppointment | null; onClose: () => void; onDone: () => void }) => {
  const { data: dir } = useAsync(getPortalDirectory, []);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const doctor = dir?.doctors.find((d) => d.id === appt?.doctorId);

  // Start on the current appointment's day each time the modal opens.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (appt && openedFor !== appt.id) {
    setOpenedFor(appt.id);
    setDate(appt.date);
    setTime('');
  }

  const save = async () => {
    if (!appt) return;
    setBusy(true);
    try {
      const r = await rescheduleMyAppointment(appt.id, date, time);
      toastSuccess(`Moved to ${apptWhen(r)}`);
      onDone();
      onClose();
    } catch (e) {
      toastError(e);
      setTime('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!appt}
      onClose={onClose}
      title="Change appointment time"
      description={appt ? `${appt.number} · ${appt.doctorName} · now ${apptWhen(appt)}` : undefined}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Keep current time</Button>
          <Button onClick={save} loading={busy} disabled={!time}>Move appointment</Button>
        </>
      }
    >
      {!doctor || !appt ? (
        <Loader fullScreen={false} />
      ) : (
        <SlotPicker doctor={doctor} date={date} time={time} onDate={setDate} onTime={setTime} rescheduleId={appt.id} />
      )}
    </Modal>
  );
};

const CancelModal = ({ appt, onClose, onDone }: { appt: MyAppointment | null; onClose: () => void; onDone: () => void }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!appt) return;
    setBusy(true);
    try {
      await cancelMyAppointment(appt.id, reason);
      toastSuccess(`${appt.number} cancelled`);
      setReason('');
      onDone();
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={!!appt}
      onClose={onClose}
      title="Cancel appointment?"
      description={appt ? `${appt.doctorName} · ${apptWhen(appt)}` : undefined}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Keep it</Button>
          <Button variant="danger" onClick={submit} loading={busy}>Cancel appointment</Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-body">The time will be offered to other patients. This cannot be undone.</p>
      <Textarea label="Reason (optional)" rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Modal>
  );
};

const PortalAppointments = () => {
  const { data, loading, reload } = useAsync(getMyAppointments, []);
  const [tab, setTab] = useState('upcoming');
  const [resched, setResched] = useState<MyAppointment | null>(null);
  const [cancel, setCancel] = useState<MyAppointment | null>(null);

  const upcoming = useMemo(() => (data ?? []).filter(isUpcoming).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), [data]);
  const past = useMemo(() => (data ?? []).filter((a) => !isUpcoming(a)), [data]);

  if (loading && !data) return <Loader fullScreen={false} />;

  return (
    <>
      <PortalHeading
        title="My appointments"
        actions={
          <Link to="/portal/book" className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-800">
            <PlusIcon className="h-4 w-4" /> Book appointment
          </Link>
        }
      />
      <Tabs
        tabs={[
          { key: 'upcoming', label: 'Upcoming', count: upcoming.length },
          { key: 'past', label: 'Past & cancelled', count: past.length },
        ]}
        active={tab}
        onChange={setTab}
      />
      <div className="mt-5 space-y-3">
        {tab === 'upcoming' &&
          (upcoming.length ? (
            upcoming.map((a) => (
              <Card key={a.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-base font-semibold text-black">{apptWhen(a)}</p>
                    <p className="mt-1 text-sm text-black">
                      {a.doctorName} · {a.departmentName}
                    </p>
                    <p className="mt-0.5 text-sm text-body">
                      {a.number} · {label(a.type)}
                      {a.reason && ` · ${a.reason}`}
                    </p>
                    {a.status === 'booked' && !a.changeable && (
                      <p className="mt-2 text-xs text-body">
                        Online changes close {CHANGE_CUTOFF_MIN} minutes before the appointment. Call the hospital if you cannot come.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <StatusBadge status={a.status} />
                    {a.token && <span className="text-sm font-medium text-black">Token #{a.token}</span>}
                    {a.changeable && (
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setResched(a)}>Change time</Button>
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => setCancel(a)}>Cancel</Button>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            ))
          ) : (
            <Card>
              <EmptyState title="No upcoming appointments">
                <Link to="/portal/book" className="font-medium text-primary hover:underline">Book one now</Link>
              </EmptyState>
            </Card>
          ))}

        {tab === 'past' && (
          <Card bodyClassName="p-0">
            {past.length ? (
              <ul className="divide-y divide-stroke">
                {past.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div>
                      <p className="text-sm font-medium text-black">{apptWhen(a)}</p>
                      <p className="text-sm text-body">
                        {a.doctorName} · {a.departmentName} · {a.number}
                      </p>
                      {a.cancelReason && <p className="text-xs text-body">Reason: {a.cancelReason}</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={a.status} />
                      {a.status === 'completed' && (
                        <Link to={`/portal/book?doctor=${a.doctorId}&type=follow_up`} className="text-sm font-medium text-primary hover:underline">
                          Book follow-up
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nothing here yet." />
            )}
          </Card>
        )}
      </div>

      <RescheduleModal appt={resched} onClose={() => setResched(null)} onDone={reload} />
      <CancelModal appt={cancel} onClose={() => setCancel(null)} onDone={reload} />
    </>
  );
};

export default PortalAppointments;
