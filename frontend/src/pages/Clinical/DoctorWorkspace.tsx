import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Appointment } from '../../types';
import { Button, Card, DataTable, PageHeader, Select, StatCard, StatusBadge, type Column } from '../../components/ui';
import { getQueue } from '../../services/appointments';
import { startEncounter } from '../../services/encounters';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError } from '../../hooks/fireToast';
import { age, label } from '../../utils/format';

const DoctorWorkspace = () => {
  const { user } = usePermission();
  const { doctors } = useLookups();
  const navigate = useNavigate();
  const isDoctor = user?.role === 'doctor';
  const [doctorId, setDoctorId] = useState(isDoctor ? user!.id : '');
  const [opening, setOpening] = useState('');

  useEffect(() => {
    if (!isDoctor && !doctorId && doctors().length) setDoctorId(doctors()[0].id);
  }, [isDoctor, doctorId, doctors]);

  const { data, loading, reload } = useAsync(() => (doctorId ? getQueue(doctorId) : Promise.resolve([])), [doctorId]);

  useEffect(() => {
    const t = setInterval(reload, 30000);
    return () => clearInterval(t);
  }, [reload]);

  const open = async (a: Appointment) => {
    setOpening(a.id);
    try {
      const e = await startEncounter(a.id);
      navigate(`/encounters/${e.id}`);
    } catch (err) {
      toastError(err);
    } finally {
      setOpening('');
    }
  };

  const list = data ?? [];
  const columns: Column<Appointment>[] = [
    { key: 'token', header: 'Token', render: (a) => (a.token ? <span className="font-semibold tabular-nums">#{a.token}</span> : <span className="text-body">{a.time}</span>) },
    { key: 'p', header: 'Patient', render: (a) => (<div><p className="font-medium">{a.patient?.name}</p><p className="text-xs text-body">{a.patient?.mrn} · {age(a.patient?.dob)} {label(a.patient?.sex)}</p></div>) },
    { key: 'type', header: 'Visit', render: (a) => label(a.type) },
    { key: 'reason', header: 'Reason', render: (a) => a.reason || '—' },
    { key: 'st', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (a) =>
        a.status === 'checked_in' ? (
          <Button size="sm" loading={opening === a.id} onClick={() => open(a)}>Start consultation</Button>
        ) : a.status === 'in_consultation' ? (
          <Button size="sm" variant="secondary" loading={opening === a.id} onClick={() => open(a)}>Continue</Button>
        ) : a.encounterId ? (
          <Button size="sm" variant="ghost" onClick={() => navigate(`/encounters/${a.encounterId}`)}>View note</Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Doctor workspace"
        subtitle="Today's patients. Start a consultation once reception has checked the patient in."
        actions={
          !isDoctor && (
            <Select aria-label="Doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="w-64">
              {doctors().map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          )
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Waiting" value={list.filter((a) => a.status === 'checked_in').length} tone="amber" />
        <StatCard label="In consultation" value={list.filter((a) => a.status === 'in_consultation').length} tone="blue" />
        <StatCard label="Completed" value={list.filter((a) => a.status === 'completed').length} />
        <StatCard label="Not arrived" value={list.filter((a) => a.status === 'booked').length} />
      </div>
      <Card title="Today's patients" bodyClassName="p-0">
        <DataTable columns={columns} rows={list} rowKey={(a) => a.id} loading={loading} empty="No patients scheduled today." />
      </Card>
    </>
  );
};

export default DoctorWorkspace;
