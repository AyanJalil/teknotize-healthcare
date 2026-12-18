import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { differenceInCalendarDays, format } from 'date-fns';
import type { Bed, MedicationAdministration, NursingNote, Patient } from '../../types';
import {
  Button,
  Card,
  DataTable,
  InfoRow,
  Input,
  Modal,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
} from '../../components/ui';
import PatientBanner from '../../components/PatientBanner';
import VitalsForm from '../../components/VitalsForm';
import Loader from '../../common/Loader';
import {
  addNursingNote,
  dischargePatient,
  getAdmission,
  getBeds,
  recordAdmissionVitals,
  scheduleMedication,
  transferPatient,
  updateMedication,
} from '../../services/admissions';
import { getPatient } from '../../services/patients';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, fmtDateTime, fmtTime, label } from '../../utils/format';

export const MarActions = ({ m, onDone }: { m: MedicationAdministration; onDone: () => void }) => {
  const [mode, setMode] = useState<'held' | 'refused' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (status: 'administered' | 'held' | 'refused', why?: string) => {
    setBusy(true);
    try {
      await updateMedication(m.id, status, why);
      toastSuccess(`Dose ${status}`);
      setMode(null);
      onDone();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  if (m.status !== 'due') return null;
  return (
    <div className="flex justify-end gap-1.5">
      <Button size="sm" variant="success" loading={busy && !mode} onClick={() => act('administered')}>Given</Button>
      <Button size="sm" variant="secondary" onClick={() => { setMode('held'); setReason(''); }}>Hold</Button>
      <Button size="sm" variant="ghost" className="text-danger" onClick={() => { setMode('refused'); setReason(''); }}>Refused</Button>
      <Modal
        open={!!mode}
        onClose={() => setMode(null)}
        title={`${mode === 'held' ? 'Hold' : 'Record refusal of'} ${m.medicineName}`}
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setMode(null)}>Cancel</Button><Button loading={busy} disabled={!reason.trim()} onClick={() => act(mode!, reason)}>Save</Button></>}
      >
        <Textarea label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  );
};

const AdmissionDetail = () => {
  const { id = '' } = useParams();
  const { can } = usePermission();
  const { userName, wardName } = useLookups();
  const [tab, setTab] = useState('overview');
  const [patient, setPatient] = useState<Patient>();
  const [beds, setBeds] = useState<Bed[]>([]);
  const [modal, setModal] = useState<'' | 'transfer' | 'discharge' | 'med' | 'vitals'>('');
  const [busy, setBusy] = useState(false);
  const [noteType, setNoteType] = useState<NursingNote['type']>('observation');
  const [note, setNote] = useState('');
  const [transfer, setTransfer] = useState({ bedId: '', reason: '' });
  const [dc, setDc] = useState({ summary: '', medications: '', instructions: '', followUpDate: '' });
  const [med, setMed] = useState({ medicineName: '', dose: '', route: 'Oral', dueAt: '' });
  const { data, reload } = useAsync(() => getAdmission(id), [id]);

  useEffect(() => {
    if (data) getPatient(data.admission.patientId).then(setPatient).catch(() => undefined);
  }, [data]);
  useEffect(() => {
    getBeds().then(setBeds).catch(() => undefined);
  }, [data]);

  if (!data) return <Loader fullScreen={false} />;
  const { admission: a, vitals, notes, mar } = data;
  const active = a.status === 'admitted';
  const manage = can('admissions.manage') && active;
  const bed = beds.find((b) => b.id === a.bedId);
  const stay = Math.max(1, differenceInCalendarDays(a.dischargedAt ? new Date(a.dischargedAt) : new Date(), new Date(a.admittedAt)));

  const submit = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toastSuccess(msg);
      setModal('');
      reload();
      return true;
    } catch (e) {
      toastError(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to="/admissions" className="text-sm font-medium text-primary hover:underline">← Admissions</Link>
        <div className="flex flex-wrap gap-2">
          {can('vitals.write') && active && <Button variant="secondary" onClick={() => setModal('vitals')}>Record vitals</Button>}
          {manage && (
            <>
              <Button variant="secondary" onClick={() => { setMed({ medicineName: '', dose: '', route: 'Oral', dueAt: format(new Date(), "yyyy-MM-dd'T'HH:mm") }); setModal('med'); }}>Schedule medication</Button>
              <Button variant="secondary" onClick={() => { setTransfer({ bedId: '', reason: '' }); setModal('transfer'); }}>Transfer</Button>
              <Button onClick={() => setModal('discharge')}>Discharge</Button>
            </>
          )}
          {a.invoiceId && can('billing.view') && <Link to={`/billing/invoices/${a.invoiceId}`}><Button variant="secondary">Final bill</Button></Link>}
        </div>
      </div>

      {patient && (
        <PatientBanner
          patient={patient}
          extra={
            <div className="text-sm">
              <span className="text-body">Bed: </span>
              <span className="font-medium">{wardName(a.wardId)} · {bed?.number ?? '—'}</span> <StatusBadge status={a.status} className="ml-1" />
            </div>
          }
        />
      )}

      <Tabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'vitals', label: 'Vitals', count: vitals.length },
          { key: 'notes', label: 'Nursing notes', count: notes.length },
          { key: 'mar', label: 'Medication chart', count: mar.length },
        ]}
        active={tab}
        onChange={setTab}
      />

      <div className="mt-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title={`Admission ${a.number}`} className="lg:col-span-2">
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <InfoRow label="Admitted">{fmtDateTime(a.admittedAt)}</InfoRow>
                <InfoRow label="Length of stay">{stay} day(s)</InfoRow>
                <InfoRow label="Doctor">{userName(a.doctorId)}</InfoRow>
                <InfoRow label="Reason">{a.reason}</InfoRow>
                <InfoRow label="Diagnosis">{a.diagnosis}</InfoRow>
                <InfoRow label="Discharged">{a.dischargedAt ? fmtDateTime(a.dischargedAt) : ''}</InfoRow>
              </dl>
              {a.discharge && (
                <div className="mt-6 border-t border-stroke pt-4">
                  <h3 className="mb-3 text-sm font-semibold text-black">Discharge summary</h3>
                  <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <InfoRow label="Summary">{a.discharge.summary}</InfoRow>
                    <InfoRow label="Discharge medication">{a.discharge.medications}</InfoRow>
                    <InfoRow label="Instructions">{a.discharge.instructions}</InfoRow>
                    <InfoRow label="Follow-up">{a.discharge.followUpDate ? fmtDate(a.discharge.followUpDate) : ''}</InfoRow>
                  </dl>
                </div>
              )}
            </Card>
            <Card title="Transfers">
              {!a.transfers.length && <p className="text-sm text-body">No transfers.</p>}
              <ul className="space-y-3 text-sm">
                {a.transfers.map((t, i) => (
                  <li key={i}>
                    <p className="text-black">
                      {beds.find((b) => b.id === t.fromBedId)?.number ?? '?'} → {beds.find((b) => b.id === t.toBedId)?.number ?? '?'}
                    </p>
                    <p className="text-xs text-body">{t.reason} · {userName(t.by)} · {fmtDateTime(t.at)}</p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}

        {tab === 'vitals' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={vitals}
              rowKey={(v) => v.id}
              empty="No vitals recorded."
              columns={[
                { key: 'at', header: 'Time', render: (v) => fmtDateTime(v.recordedAt) },
                { key: 't', header: 'Temp °C', align: 'right', render: (v) => v.temperature ?? '—' },
                { key: 'p', header: 'Pulse', align: 'right', render: (v) => v.pulse ?? '—' },
                { key: 'bp', header: 'BP', align: 'right', render: (v) => (v.systolic ? `${v.systolic}/${v.diastolic}` : '—') },
                { key: 'rr', header: 'RR', align: 'right', render: (v) => v.respRate ?? '—' },
                { key: 'o', header: 'SpO₂ %', align: 'right', render: (v) => v.spo2 ?? '—' },
                { key: 'pain', header: 'Pain', align: 'right', render: (v) => v.painScore ?? '—' },
                { key: 'by', header: 'By', render: (v) => userName(v.recordedBy) },
              ]}
            />
          </Card>
        )}

        {tab === 'notes' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2" bodyClassName="p-0">
              <ul className="divide-y divide-stroke">
                {notes.map((n) => (
                  <li key={n.id} className="px-5 py-4">
                    <div className="mb-1 flex items-center gap-2">
                      <span className={n.type === 'escalation' ? 'text-xs font-semibold uppercase text-danger' : 'text-xs font-semibold uppercase text-body'}>{label(n.type)}</span>
                      <span className="text-xs text-body">· {userName(n.by)} · {fmtDateTime(n.at)}</span>
                    </div>
                    <p className="text-sm text-black">{n.note}</p>
                  </li>
                ))}
                {!notes.length && <li className="px-5 py-8 text-center text-sm text-body">No nursing notes.</li>}
              </ul>
            </Card>
            {can('nursing.write') && active && (
              <Card title="Add note">
                <div className="space-y-3">
                  <Select label="Type" value={noteType} onChange={(e) => setNoteType(e.target.value as NursingNote['type'])}>
                    <option value="observation">Observation</option>
                    <option value="handover">Handover</option>
                    <option value="escalation">Escalation</option>
                  </Select>
                  <Textarea label="Note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
                  <Button className="w-full" disabled={!note.trim()} loading={busy} onClick={() => submit(() => addNursingNote(a.id, noteType, note), 'Note added').then((ok) => ok && setNote(''))}>
                    Save note
                  </Button>
                </div>
              </Card>
            )}
          </div>
        )}

        {tab === 'mar' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={mar}
              rowKey={(m) => m.id}
              empty="No medication scheduled."
              columns={[
                { key: 'due', header: 'Due', render: (m) => `${fmtDate(m.dueAt)} ${fmtTime(m.dueAt)}` },
                { key: 'm', header: 'Medicine', render: (m) => <span className="font-medium">{m.medicineName}</span> },
                { key: 'd', header: 'Dose / route', render: (m) => `${m.dose} · ${m.route}` },
                { key: 's', header: 'Status', render: (m) => <StatusBadge status={m.status} /> },
                { key: 'by', header: 'Recorded', render: (m) => (m.by ? `${userName(m.by)}, ${fmtTime(m.at)}${m.reason ? ` — ${m.reason}` : ''}` : '—') },
                { key: 'a', header: '', align: 'right', render: (m) => (can('nursing.write') && active ? <MarActions m={m} onDone={reload} /> : null) },
              ]}
            />
          </Card>
        )}
      </div>

      <Modal open={modal === 'vitals'} onClose={() => setModal('')} title="Record vitals" size="md">
        <VitalsForm onSubmit={(v) => submit(() => recordAdmissionVitals(a.id, v), 'Vitals recorded')} />
      </Modal>

      <Modal
        open={modal === 'transfer'}
        onClose={() => setModal('')}
        title="Transfer to another bed"
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setModal('')}>Cancel</Button><Button loading={busy} disabled={!transfer.bedId} onClick={() => submit(() => transferPatient(a.id, transfer.bedId, transfer.reason), 'Patient transferred')}>Transfer</Button></>}
      >
        <div className="space-y-4">
          <Select label="New bed" required placeholder="Select an available bed" value={transfer.bedId} onChange={(e) => setTransfer({ ...transfer, bedId: e.target.value })}>
            {beds.filter((b) => b.status === 'available').map((b) => <option key={b.id} value={b.id}>{wardName(b.wardId)} · {b.number}</option>)}
          </Select>
          <Input label="Reason" value={transfer.reason} onChange={(e) => setTransfer({ ...transfer, reason: e.target.value })} />
          <p className="text-xs text-body">The current bed is set to cleaning.</p>
        </div>
      </Modal>

      <Modal
        open={modal === 'med'}
        onClose={() => setModal('')}
        title="Schedule medication dose"
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setModal('')}>Cancel</Button><Button loading={busy} disabled={!med.medicineName || !med.dose || !med.dueAt} onClick={() => submit(() => scheduleMedication(a.id, { ...med, dueAt: new Date(med.dueAt).toISOString() }), 'Dose scheduled')}>Schedule</Button></>}
      >
        <div className="space-y-4">
          <Input label="Medicine" required value={med.medicineName} onChange={(e) => setMed({ ...med, medicineName: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Dose" required value={med.dose} onChange={(e) => setMed({ ...med, dose: e.target.value })} />
            <Select label="Route" value={med.route} onChange={(e) => setMed({ ...med, route: e.target.value })}>
              {['Oral', 'IV', 'IM', 'SC', 'Topical', 'Inhaled'].map((r) => <option key={r}>{r}</option>)}
            </Select>
          </div>
          <Input label="Due at" type="datetime-local" required value={med.dueAt} onChange={(e) => setMed({ ...med, dueAt: e.target.value })} />
        </div>
      </Modal>

      <Modal
        open={modal === 'discharge'}
        onClose={() => setModal('')}
        title="Discharge patient"
        description="The bed moves to cleaning and the final room bill is raised."
        size="lg"
        footer={<><Button variant="secondary" onClick={() => setModal('')}>Cancel</Button><Button loading={busy} disabled={!dc.summary.trim()} onClick={() => submit(() => dischargePatient(a.id, { ...dc, followUpDate: dc.followUpDate || undefined }), 'Patient discharged')}>Discharge</Button></>}
      >
        <div className="space-y-4">
          <Textarea label="Discharge summary" required rows={4} value={dc.summary} onChange={(e) => setDc({ ...dc, summary: e.target.value })} />
          <Textarea label="Discharge medication" value={dc.medications} onChange={(e) => setDc({ ...dc, medications: e.target.value })} />
          <Textarea label="Instructions" value={dc.instructions} onChange={(e) => setDc({ ...dc, instructions: e.target.value })} />
          <Input label="Follow-up date" type="date" value={dc.followUpDate} onChange={(e) => setDc({ ...dc, followUpDate: e.target.value })} />
        </div>
      </Modal>
    </>
  );
};

export default AdmissionDetail;
