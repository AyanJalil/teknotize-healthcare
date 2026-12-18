import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, format } from 'date-fns';
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline';
import type { Appointment, AppointmentStatus, PatientRef } from '../../types';
import { Badge, Button, Card, ConfirmDialog, DataTable, Input, PageHeader, SearchInput, Select, StatusBadge, type Column } from '../../components/ui';
import { getAppointments, setAppointmentStatus } from '../../services/appointments';
import { getPatient } from '../../services/patients';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { label, todayYmd } from '../../utils/format';
import BookAppointmentModal from './BookAppointmentModal';

const Appointments = () => {
  const [params, setParams] = useSearchParams();
  const [date, setDate] = useState(todayYmd());
  const [doctorId, setDoctorId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [bookOpen, setBookOpen] = useState(false);
  const [walkIn, setWalkIn] = useState(false);
  const [initialPatient, setInitialPatient] = useState<PatientRef | null>(null);
  const [resched, setResched] = useState<Appointment | null>(null);
  const [confirm, setConfirm] = useState<{ appt: Appointment; status: AppointmentStatus } | null>(null);
  const { can, user } = usePermission();
  const { doctors, userName } = useLookups();
  const manage = can('appointments.manage');

  useEffect(() => {
    if (user?.role === 'doctor') setDoctorId(user.id);
  }, [user]);

  // /appointments?patient=<id> opens the booking form for that patient.
  useEffect(() => {
    const pid = params.get('patient');
    if (!pid) return;
    getPatient(pid)
      .then((p) => {
        setInitialPatient({ id: p.id, mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, sex: p.sex, dob: p.dob });
        setWalkIn(false);
        setBookOpen(true);
      })
      .catch(() => undefined);
    params.delete('patient');
    setParams(params, { replace: true });
  }, [params, setParams]);

  const { data, loading, reload } = useAsync(() => getAppointments({ date, doctorId, status, search }), [date, doctorId, status, search]);

  const changeStatus = async (a: Appointment, s: AppointmentStatus) => {
    try {
      const r = await setAppointmentStatus(a.id, s);
      toastSuccess(s === 'checked_in' ? `Checked in — token ${r.token}` : `Marked ${label(s).toLowerCase()}`);
      reload();
    } catch (e) {
      toastError(e);
      throw e;
    }
  };

  const columns: Column<Appointment>[] = [
    { key: 'time', header: 'Time', render: (a) => <span className="font-medium tabular-nums">{a.type === 'walk_in' ? 'Walk-in' : a.time}</span> },
    { key: 'token', header: 'Token', render: (a) => (a.token ? <span className="tabular-nums">#{a.token}</span> : '—') },
    { key: 'patient', header: 'Patient', render: (a) => (<div><p className="font-medium">{a.patient?.name}</p><p className="text-xs text-body">{a.patient?.mrn}</p></div>) },
    { key: 'doctor', header: 'Doctor', render: (a) => userName(a.doctorId) },
    {
      key: 'type',
      header: 'Type',
      render: (a) => (
        <span className="flex flex-wrap items-center gap-1.5">
          {label(a.type)}
          {a.source === 'portal' && <Badge tone="violet">Online</Badge>}
        </span>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (a) => (
        <span className="line-clamp-2 max-w-[220px]">
          {a.reason || '—'}
          {a.cancelReason && <span className="block text-xs text-body">Cancelled: {a.cancelReason}</span>}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (a) =>
        manage && (
          <div className="flex justify-end gap-1.5">
            {a.status === 'booked' && (
              <>
                <Button size="sm" onClick={() => changeStatus(a, 'checked_in').catch(() => undefined)}>Check in</Button>
                <Button size="sm" variant="secondary" onClick={() => setResched(a)}>Reschedule</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm({ appt: a, status: 'no_show' })}>No-show</Button>
              </>
            )}
            {(a.status === 'booked' || a.status === 'checked_in') && (
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm({ appt: a, status: 'cancelled' })}>Cancel</Button>
            )}
          </div>
        ),
    },
  ];

  const shift = (n: number) => setDate(format(addDays(new Date(date + 'T00:00:00'), n), 'yyyy-MM-dd'));

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle={format(new Date(date + 'T00:00:00'), 'EEEE, d MMMM yyyy')}
        actions={
          manage && (
            <>
              <Button variant="secondary" onClick={() => { setInitialPatient(null); setWalkIn(true); setBookOpen(true); }}>
                Add walk-in
              </Button>
              <Button onClick={() => { setInitialPatient(null); setWalkIn(false); setBookOpen(true); }}>
                <PlusIcon className="h-4 w-4" /> Book appointment
              </Button>
            </>
          )
        }
      />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-end gap-3 border-b border-stroke p-4">
          <div className="flex items-end gap-1">
            <Button variant="secondary" size="md" aria-label="Previous day" onClick={() => shift(-1)}><ChevronLeftIcon className="h-4 w-4" /></Button>
            <Input type="date" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <Button variant="secondary" size="md" aria-label="Next day" onClick={() => shift(1)}><ChevronRightIcon className="h-4 w-4" /></Button>
            <Button variant="ghost" onClick={() => setDate(todayYmd())}>Today</Button>
          </div>
          <Select aria-label="Doctor" placeholder="All doctors" value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="w-56">
            {doctors().map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select aria-label="Status" placeholder="All statuses" value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
            {['booked', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'no_show'].map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </Select>
          <SearchInput className="min-w-[200px] flex-1" value={search} onChange={setSearch} placeholder="Search patient or number" />
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(a) => a.id} loading={loading} empty="No appointments for this day." />
      </Card>

      <BookAppointmentModal open={bookOpen} onClose={() => setBookOpen(false)} onSaved={reload} initialPatient={initialPatient} walkIn={walkIn} />
      <BookAppointmentModal open={!!resched} onClose={() => setResched(null)} onSaved={reload} reschedule={resched} />
      <ConfirmDialog
        open={!!confirm}
        title={confirm?.status === 'cancelled' ? 'Cancel appointment?' : 'Mark as no-show?'}
        message={`${confirm?.appt.number} for ${confirm?.appt.patient?.name}. This cannot be undone.`}
        confirmLabel={confirm?.status === 'cancelled' ? 'Cancel appointment' : 'Mark no-show'}
        danger
        onConfirm={() => changeStatus(confirm!.appt, confirm!.status)}
        onClose={() => setConfirm(null)}
      />
    </>
  );
};

export default Appointments;
