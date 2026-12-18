import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { Allergy, Patient } from '../../types';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  InfoRow,
  Input,
  Modal,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
} from '../../components/ui';
import PatientBanner from '../../components/PatientBanner';
import VitalsSummary from '../../components/VitalsSummary';
import Loader from '../../common/Loader';
import { getPatient, getPatientTimeline, updatePatientClinical } from '../../services/patients';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, fmtDateTime, money } from '../../utils/format';
import PatientFormModal from './PatientFormModal';
import PortalAccessCard from './PortalAccessCard';

const ClinicalModal = ({ open, onClose, patient, onSaved }: { open: boolean; onClose: () => void; patient: Patient; onSaved: (p: Patient) => void }) => {
  const [allergies, setAllergies] = useState<Allergy[]>([]);
  const [alerts, setAlerts] = useState('');
  const [history, setHistory] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setAllergies(patient.allergies);
      setAlerts(patient.alerts.join(', '));
      setHistory(patient.medicalHistory);
    }
  }, [open, patient]);

  const save = async () => {
    setBusy(true);
    try {
      const p = await updatePatientClinical(patient.id, {
        allergies: allergies.filter((a) => a.substance.trim()),
        alerts: alerts.split(',').map((s) => s.trim()).filter(Boolean),
        medicalHistory: history,
      });
      toastSuccess('Clinical details updated');
      onSaved(p);
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Allergies, alerts & history"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={busy}>Save</Button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-black">Allergies</p>
            <Button size="sm" variant="ghost" onClick={() => setAllergies([...allergies, { substance: '', reaction: '', severity: 'mild' }])}>
              <PlusIcon className="h-4 w-4" /> Add allergy
            </Button>
          </div>
          {!allergies.length && <p className="text-sm text-body">No known allergies.</p>}
          <div className="space-y-3">
            {allergies.map((a, i) => (
              <div key={i} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_140px_auto]">
                <Input label="Substance" value={a.substance} onChange={(e) => setAllergies(allergies.map((x, j) => (j === i ? { ...x, substance: e.target.value } : x)))} />
                <Input label="Reaction" value={a.reaction} onChange={(e) => setAllergies(allergies.map((x, j) => (j === i ? { ...x, reaction: e.target.value } : x)))} />
                <Select label="Severity" value={a.severity} onChange={(e) => setAllergies(allergies.map((x, j) => (j === i ? { ...x, severity: e.target.value as Allergy['severity'] } : x)))}>
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                </Select>
                <button className="mb-2 rounded p-1.5 text-body hover:bg-red-50 hover:text-danger" onClick={() => setAllergies(allergies.filter((_, j) => j !== i))} aria-label="Remove allergy">
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
        <Input label="Alerts" hint="Comma separated, e.g. Fall risk, Pacemaker" value={alerts} onChange={(e) => setAlerts(e.target.value)} />
        <Textarea label="Medical history" rows={4} value={history} onChange={(e) => setHistory(e.target.value)} />
      </div>
    </Modal>
  );
};

const PatientProfile = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = usePermission();
  const { userName, departmentName, wardName } = useLookups();
  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [clinicalOpen, setClinicalOpen] = useState(false);
  const { data: patient, setData: setPatient, loading } = useAsync(() => getPatient(id), [id]);
  const { data: t } = useAsync(() => getPatientTimeline(id), [id]);

  if (loading && !patient) return <Loader fullScreen={false} />;
  if (!patient) return <EmptyState title="Patient not found" />;

  const clinical = can('patients.clinical');
  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'visits', label: 'Visits', count: t?.appointments.length },
    ...(clinical
      ? [
          { key: 'encounters', label: 'Clinical notes', count: t?.encounters.length },
          { key: 'prescriptions', label: 'Prescriptions', count: t?.prescriptions.length },
          { key: 'results', label: 'Lab results', count: t?.labOrders.length },
        ]
      : []),
    { key: 'admissions', label: 'Admissions', count: t?.admissions.length },
    ...(can('billing.view') ? [{ key: 'invoices', label: 'Invoices', count: t?.invoices.length }] : []),
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to="/patients" className="text-sm font-medium text-primary hover:underline">
          ← All patients
        </Link>
        <div className="flex flex-wrap gap-2">
          {can('appointments.manage') && (
            <Button variant="secondary" onClick={() => navigate(`/appointments?patient=${patient.id}`)}>
              Book appointment
            </Button>
          )}
          {can('billing.collect') && (
            <Button variant="secondary" onClick={() => navigate(`/billing/new?patient=${patient.id}`)}>
              New invoice
            </Button>
          )}
          {can('patients.edit') && (
            <Button onClick={() => setEditOpen(true)}>
              <PencilSquareIcon className="h-4 w-4" /> Edit details
            </Button>
          )}
        </div>
      </div>

      <PatientBanner patient={patient} />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      <div className="mt-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title="Demographics & contact" className="lg:col-span-2">
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <InfoRow label="Phone">{patient.phone}</InfoRow>
                <InfoRow label="Email">{patient.email}</InfoRow>
                <InfoRow label="CNIC">{patient.cnic}</InfoRow>
                <InfoRow label="Address">{[patient.address, patient.city].filter(Boolean).join(', ')}</InfoRow>
                <InfoRow label="Emergency contact">
                  {patient.emergencyContact.name ? `${patient.emergencyContact.name} (${patient.emergencyContact.relation}) · ${patient.emergencyContact.phone}` : ''}
                </InfoRow>
                <InfoRow label="Registered">{fmtDate(patient.createdAt)}</InfoRow>
              </dl>
            </Card>
            {clinical ? (
              <Card title="Clinical summary" actions={<Button size="sm" variant="ghost" onClick={() => setClinicalOpen(true)}>Edit</Button>}>
                <dl className="space-y-4">
                  <InfoRow label="Medical history">{patient.medicalHistory}</InfoRow>
                  <InfoRow label="Latest vitals">
                    <VitalsSummary v={t?.vitals[0]} />
                  </InfoRow>
                </dl>
              </Card>
            ) : (
              <Card title="Clinical summary">
                <p className="text-sm text-body">Clinical details are visible to the care team only.</p>
              </Card>
            )}
            <PortalAccessCard patientId={patient.id} />
          </div>
        )}

        {tab === 'visits' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={t?.appointments}
              rowKey={(a) => a.id}
              empty="No visits yet."
              columns={[
                { key: 'no', header: 'No.', render: (a) => a.number },
                { key: 'date', header: 'Date', render: (a) => `${fmtDate(a.date)} ${a.time}` },
                { key: 'doc', header: 'Doctor', render: (a) => userName(a.doctorId) },
                { key: 'dep', header: 'Department', render: (a) => departmentName(a.departmentId) },
                { key: 'reason', header: 'Reason', render: (a) => a.reason },
                { key: 'st', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
              ]}
            />
          </Card>
        )}

        {tab === 'encounters' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={t?.encounters}
              rowKey={(e) => e.id}
              empty="No clinical notes."
              onRowClick={(e) => navigate(`/encounters/${e.id}`)}
              columns={[
                { key: 'no', header: 'No.', render: (e) => e.number },
                { key: 'date', header: 'Date', render: (e) => fmtDateTime(e.createdAt) },
                { key: 'doc', header: 'Doctor', render: (e) => userName(e.doctorId) },
                { key: 'c', header: 'Complaint', render: (e) => e.complaint },
                { key: 'dx', header: 'Diagnosis', render: (e) => e.diagnoses.map((d) => d.description).join(', ') || '—' },
                { key: 'st', header: 'Status', render: (e) => <StatusBadge status={e.status} /> },
              ]}
            />
          </Card>
        )}

        {tab === 'prescriptions' && (
          <div className="space-y-4">
            {!t?.prescriptions.length && <Card><EmptyState title="No prescriptions." /></Card>}
            {t?.prescriptions.map((rx) => (
              <Card key={rx.id} title={`${rx.number} · ${fmtDate(rx.createdAt)} · ${userName(rx.doctorId)}`} actions={<StatusBadge status={rx.status} />}>
                <ul className="space-y-1.5 text-sm">
                  {rx.items.map((i, k) => (
                    <li key={k}>
                      <span className="font-medium">{i.medicineName}</span> — {i.dose}, {i.route}, {i.frequency} × {i.durationDays} days (qty {i.quantity}){i.instructions && ` · ${i.instructions}`}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )}

        {tab === 'results' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={t?.labOrders}
              rowKey={(o) => o.id}
              empty="No lab orders."
              onRowClick={(o) => navigate(`/lab/${o.id}`)}
              columns={[
                { key: 'no', header: 'Order', render: (o) => o.number },
                { key: 'date', header: 'Ordered', render: (o) => fmtDateTime(o.orderedAt) },
                { key: 'tests', header: 'Tests', render: (o) => o.tests.map((x) => x.name).join(', ') },
                {
                  key: 'res',
                  header: 'Result',
                  render: (o) =>
                    o.status === 'verified'
                      ? o.tests.map((x) => `${x.result} ${x.unit}`.trim()).join(', ')
                      : <span className="text-body">Awaiting verification</span>,
                },
                { key: 'st', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
              ]}
            />
          </Card>
        )}

        {tab === 'admissions' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={t?.admissions}
              rowKey={(a) => a.id}
              empty="No admissions."
              onRowClick={(a) => navigate(`/admissions/${a.id}`)}
              columns={[
                { key: 'no', header: 'No.', render: (a) => a.number },
                { key: 'in', header: 'Admitted', render: (a) => fmtDateTime(a.admittedAt) },
                { key: 'out', header: 'Discharged', render: (a) => fmtDateTime(a.dischargedAt) },
                { key: 'ward', header: 'Ward', render: (a) => wardName(a.wardId) },
                { key: 'dx', header: 'Diagnosis', render: (a) => a.diagnosis },
                { key: 'st', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
              ]}
            />
          </Card>
        )}

        {tab === 'invoices' && (
          <Card bodyClassName="p-0">
            <DataTable
              rows={t?.invoices}
              rowKey={(i) => i.id}
              empty="No invoices."
              onRowClick={(i) => navigate(`/billing/invoices/${i.id}`)}
              columns={[
                { key: 'no', header: 'Invoice', render: (i) => i.number },
                { key: 'date', header: 'Date', render: (i) => fmtDate(i.createdAt) },
                { key: 'total', header: 'Total', align: 'right', render: (i) => money(i.total) },
                { key: 'bal', header: 'Balance', align: 'right', render: (i) => money(i.total - i.paid) },
                { key: 'st', header: 'Status', render: (i) => <StatusBadge status={i.status} /> },
              ]}
            />
          </Card>
        )}
      </div>

      <PatientFormModal open={editOpen} onClose={() => setEditOpen(false)} patient={patient} onSaved={setPatient} />
      <ClinicalModal open={clinicalOpen} onClose={() => setClinicalOpen(false)} patient={patient} onSaved={setPatient} />
    </>
  );
};

export default PatientProfile;
