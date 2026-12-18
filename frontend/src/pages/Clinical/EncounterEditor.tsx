import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExclamationTriangleIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { Diagnosis, LabTest, Medicine, Patient, PrescriptionItem } from '../../types';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui';
import PatientBanner from '../../components/PatientBanner';
import VitalsForm from '../../components/VitalsForm';
import VitalsSummary from '../../components/VitalsSummary';
import Loader from '../../common/Loader';
import {
  addAddendum,
  finalizeEncounter,
  getEncounter,
  orderLabTests,
  recordEncounterVitals,
  saveEncounter,
  savePrescription,
  type EncounterBundle,
  type EncounterNotes,
} from '../../services/encounters';
import { getPatient } from '../../services/patients';
import { getMedicines } from '../../services/pharmacy';
import { getLabTests } from '../../services/lab';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDateTime, money } from '../../utils/format';

type RxLine = Omit<PrescriptionItem, 'dispensedQty'>;

const FREQUENCIES: [string, number][] = [
  ['Once daily', 1],
  ['Twice daily', 2],
  ['Three times daily', 3],
  ['Four times daily', 4],
  ['At bedtime', 1],
  ['As needed', 0],
];
const ROUTES = ['Oral', 'IV', 'IM', 'SC', 'Topical', 'Inhaled', 'Eye drops', 'Rectal'];

const emptyLine = (): RxLine => ({ medicineId: '', medicineName: '', dose: '1', route: 'Oral', frequency: 'Twice daily', durationDays: 5, quantity: 10, instructions: '' });

const EncounterEditor = () => {
  const { id = '' } = useParams();
  const { user, can } = usePermission();
  const { userName } = useLookups();
  const [bundle, setBundle] = useState<EncounterBundle>();
  const [patient, setPatient] = useState<Patient>();
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [labTests, setLabTests] = useState<LabTest[]>([]);
  const [notes, setNotes] = useState<EncounterNotes>();
  const [rx, setRx] = useState<RxLine[]>([]);
  const [selTests, setSelTests] = useState<string[]>([]);
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine');
  const [addendum, setAddendum] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmSign, setConfirmSign] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = async () => {
    const b = await getEncounter(id);
    setBundle(b);
    const { encounter: e } = b;
    setNotes({ complaint: e.complaint, history: e.history, examination: e.examination, assessment: e.assessment, plan: e.plan, followUpDate: e.followUpDate, diagnoses: e.diagnoses });
    setRx(b.prescription?.items.map(({ dispensedQty: _d, ...rest }) => rest) ?? []);
    setDirty(false);
    return b;
  };

  useEffect(() => {
    load()
      .then((b) => getPatient(b.encounter.patientId).then(setPatient))
      .catch(toastError);
    getMedicines().then(setMedicines).catch(() => undefined);
    getLabTests().then(setLabTests).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const e = bundle?.encounter;
  const editable = !!e && e.status === 'draft' && can('encounters.write') && (user?.role !== 'doctor' || e.doctorId === user.id);

  // Warn when a prescribed medicine matches a recorded allergy (name match only —
  // the prescriber still decides; this is not a clinical decision engine).
  const allergyHits = useMemo(() => {
    if (!patient) return [] as string[];
    return rx
      .filter((l) => l.medicineId)
      .flatMap((l) => {
        const m = medicines.find((x) => x.id === l.medicineId);
        return patient.allergies
          .filter((a) => m && [m.generic, m.brand, m.category].some((f) => f.toLowerCase().includes(a.substance.toLowerCase().replace(/s$/, ''))))
          .map((a) => `${l.medicineName} — patient allergic to ${a.substance} (${a.severity})`);
      });
  }, [rx, medicines, patient]);

  if (!bundle || !notes || !e) return <Loader fullScreen={false} />;

  const set = <K extends keyof EncounterNotes>(k: K, v: EncounterNotes[K]) => {
    setNotes({ ...notes, [k]: v });
    setDirty(true);
  };

  const setDx = (i: number, patch: Partial<Diagnosis>) => set('diagnoses', notes.diagnoses.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  const setLine = (i: number, patch: Partial<RxLine>) => {
    setRx((lines) =>
      lines.map((l, j) => {
        if (j !== i) return l;
        const next = { ...l, ...patch };
        if (patch.medicineId !== undefined) {
          const m = medicines.find((x) => x.id === patch.medicineId);
          next.medicineName = m ? `${m.brand} ${m.strength}` : '';
          if (m?.form === 'injection') next.route = 'IV';
          else if (m?.form === 'cream') next.route = 'Topical';
          else if (m?.form === 'inhaler') next.route = 'Inhaled';
          else if (m?.form === 'drops') next.route = 'Eye drops';
        }
        // Keep quantity in step with frequency × duration for tablets/capsules.
        const m = medicines.find((x) => x.id === next.medicineId);
        if ((patch.frequency || patch.durationDays !== undefined || patch.dose) && m && ['tablet', 'capsule'].includes(m.form)) {
          const perDay = FREQUENCIES.find(([f]) => f === next.frequency)?.[1] ?? 1;
          const dose = parseFloat(next.dose) || 1;
          if (perDay > 0) next.quantity = Math.ceil(perDay * dose * next.durationDays);
        }
        return next;
      }),
    );
    setDirty(true);
  };

  const run = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try {
      await fn();
      toastSuccess(msg);
      await load();
    } catch (err) {
      toastError(err);
      throw err;
    } finally {
      setBusy('');
    }
  };

  const saveAll = async () => {
    await saveEncounter(id, notes);
    const lines = rx.filter((l) => l.medicineId);
    if (lines.length || bundle.prescription) await savePrescription(id, lines);
  };

  const ro = !editable;
  const textField = (k: 'complaint' | 'history' | 'examination' | 'assessment' | 'plan', lbl: string, rows = 3) => (
    <Textarea label={lbl} rows={rows} value={notes[k]} readOnly={ro} onChange={(ev) => set(k, ev.target.value)} />
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={can('encounters.write') ? '/doctor' : '/encounters'} className="text-sm font-medium text-primary hover:underline">
          ← Back
        </Link>
        <div className="flex items-center gap-2 text-sm text-body">
          <span className="font-medium text-black">{e.number}</span> · {userName(e.doctorId)} · {fmtDateTime(e.createdAt)} <StatusBadge status={e.status} />
        </div>
      </div>

      {patient && <PatientBanner patient={patient} />}

      {e.status === 'finalized' && (
        <div className="mb-5 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          Signed by {userName(e.doctorId)} on {fmtDateTime(e.finalizedAt)}. The note is locked; corrections go in an addendum below.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Clinical notes">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {textField('complaint', 'Presenting complaint', 2)}
              {textField('history', 'History', 2)}
              {textField('examination', 'Examination')}
              {textField('assessment', 'Assessment')}
              <div className="md:col-span-2">{textField('plan', 'Plan')}</div>
              <Input label="Follow-up date" type="date" readOnly={ro} value={notes.followUpDate ?? ''} onChange={(ev) => set('followUpDate', ev.target.value)} />
            </div>
          </Card>

          <Card
            title="Diagnoses"
            actions={editable && (
              <Button size="sm" variant="ghost" onClick={() => set('diagnoses', [...notes.diagnoses, { description: '', type: notes.diagnoses.length ? 'secondary' : 'primary', code: '' }])}>
                <PlusIcon className="h-4 w-4" /> Add diagnosis
              </Button>
            )}
          >
            {!notes.diagnoses.length && <p className="text-sm text-body">No diagnosis yet. At least one is required to sign the note.</p>}
            <div className="space-y-3">
              {notes.diagnoses.map((d, i) => (
                <div key={i} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_120px_140px_auto]">
                  <Input label={i === 0 ? 'Description' : undefined} aria-label="Diagnosis" readOnly={ro} value={d.description} onChange={(ev) => setDx(i, { description: ev.target.value })} />
                  <Input label={i === 0 ? 'ICD-10 (optional)' : undefined} aria-label="ICD-10 code" readOnly={ro} value={d.code ?? ''} onChange={(ev) => setDx(i, { code: ev.target.value })} />
                  <Select label={i === 0 ? 'Type' : undefined} aria-label="Diagnosis type" disabled={ro} value={d.type} onChange={(ev) => setDx(i, { type: ev.target.value as Diagnosis['type'] })}>
                    <option value="primary">Primary</option>
                    <option value="secondary">Secondary</option>
                  </Select>
                  {editable && (
                    <button className="mb-2 rounded p-1.5 text-body hover:bg-red-50 hover:text-danger" aria-label="Remove diagnosis" onClick={() => set('diagnoses', notes.diagnoses.filter((_, j) => j !== i))}>
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card
            title="Prescription"
            actions={
              <>
                {bundle.prescription && <StatusBadge status={bundle.prescription.status} />}
                {editable && (
                  <Button size="sm" variant="ghost" onClick={() => { setRx([...rx, emptyLine()]); setDirty(true); }}>
                    <PlusIcon className="h-4 w-4" /> Add medicine
                  </Button>
                )}
              </>
            }
          >
            {allergyHits.length > 0 && (
              <div role="alert" className="mb-4 flex gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <ExclamationTriangleIcon className="h-5 w-5 shrink-0" aria-hidden />
                <ul>{allergyHits.map((h) => <li key={h}>{h}</li>)}</ul>
              </div>
            )}
            {!rx.length && <p className="text-sm text-body">No medicines prescribed.</p>}
            <div className="space-y-4">
              {rx.map((l, i) => (
                <div key={i} className="rounded-md border border-stroke p-3">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                    <Select className="col-span-2 md:col-span-3" label="Medicine" placeholder="Select medicine" disabled={ro} value={l.medicineId} onChange={(ev) => setLine(i, { medicineId: ev.target.value })}>
                      {medicines.map((m) => (
                        <option key={m.id} value={m.id}>{m.brand} {m.strength} ({m.generic}, {m.form})</option>
                      ))}
                    </Select>
                    <Input label="Dose" readOnly={ro} value={l.dose} onChange={(ev) => setLine(i, { dose: ev.target.value })} />
                    <Select label="Route" disabled={ro} value={l.route} onChange={(ev) => setLine(i, { route: ev.target.value })}>
                      {ROUTES.map((r) => <option key={r}>{r}</option>)}
                    </Select>
                    <Select label="Frequency" disabled={ro} value={l.frequency} onChange={(ev) => setLine(i, { frequency: ev.target.value })}>
                      {FREQUENCIES.map(([f]) => <option key={f}>{f}</option>)}
                    </Select>
                    <Input label="Days" type="number" min={1} readOnly={ro} value={l.durationDays} onChange={(ev) => setLine(i, { durationDays: Number(ev.target.value) })} />
                    <Input label="Quantity" type="number" min={1} readOnly={ro} value={l.quantity} onChange={(ev) => setLine(i, { quantity: Number(ev.target.value) })} />
                    <Input className="col-span-2 md:col-span-3" label="Instructions" readOnly={ro} placeholder="e.g. After meals" value={l.instructions} onChange={(ev) => setLine(i, { instructions: ev.target.value })} />
                    {editable && (
                      <div className="flex items-end">
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => { setRx(rx.filter((_, j) => j !== i)); setDirty(true); }}>Remove</Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {e.addenda.length > 0 || e.status === 'finalized' ? (
            <Card title="Addenda">
              {!e.addenda.length && <p className="text-sm text-body">No addenda.</p>}
              <ul className="space-y-3">
                {e.addenda.map((a, i) => (
                  <li key={i} className="rounded-md bg-whiten px-4 py-3 text-sm">
                    <p className="text-black">{a.text}</p>
                    <p className="mt-1 text-xs text-body">{userName(a.by)} · {fmtDateTime(a.at)}</p>
                  </li>
                ))}
              </ul>
              {e.status === 'finalized' && can('encounters.write') && (
                <div className="mt-4 space-y-2">
                  <Textarea label="Add addendum" value={addendum} onChange={(ev) => setAddendum(ev.target.value)} />
                  <div className="flex justify-end">
                    <Button disabled={!addendum.trim()} loading={busy === 'add'} onClick={() => run('add', () => addAddendum(id, addendum), 'Addendum added').then(() => setAddendum('')).catch(() => undefined)}>
                      Add addendum
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <Card title="Vitals">
            <VitalsSummary v={bundle.vitals} />
            {editable && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-primary">Record new vitals</summary>
                <div className="mt-3">
                  <VitalsForm onSubmit={(v) => run('vitals', () => recordEncounterVitals(id, v), 'Vitals recorded')} />
                </div>
              </details>
            )}
          </Card>

          <Card title="Lab orders">
            {!bundle.labOrders.length && <p className="text-sm text-body">No tests ordered.</p>}
            <ul className="space-y-2">
              {bundle.labOrders.map((o) => (
                <li key={o.id} className="rounded-md border border-stroke px-3 py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <Link to={`/lab/${o.id}`} className="font-medium text-primary hover:underline">{o.number}</Link>
                    <span className="flex gap-1">
                      {o.priority === 'urgent' && <StatusBadge status="urgent" />}
                      <StatusBadge status={o.status} />
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-body">{o.tests.map((t) => (o.status === 'verified' ? `${t.name}: ${t.result} ${t.unit}` : t.name)).join(' · ')}</p>
                </li>
              ))}
            </ul>
            {editable && (
              <div className="mt-4 border-t border-stroke pt-4">
                <p className="mb-2 text-sm font-medium text-black">Order tests</p>
                <div className="max-h-56 space-y-1 overflow-y-auto">
                  {labTests.map((t) => (
                    <label key={t.id} className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-sm hover:bg-whiten">
                      <span className="flex items-center gap-2">
                        <input type="checkbox" className="h-4 w-4 accent-primary" checked={selTests.includes(t.id)} onChange={(ev) => setSelTests(ev.target.checked ? [...selTests, t.id] : selTests.filter((x) => x !== t.id))} />
                        {t.name}
                      </span>
                      <span className="text-xs text-body">{money(t.price)}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex items-end gap-2">
                  <Select aria-label="Priority" value={priority} onChange={(ev) => setPriority(ev.target.value as 'routine' | 'urgent')} className="flex-1">
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                  </Select>
                  <Button disabled={!selTests.length} loading={busy === 'lab'} onClick={() => run('lab', () => orderLabTests(id, selTests, priority), 'Tests ordered').then(() => setSelTests([])).catch(() => undefined)}>
                    Order {selTests.length || ''}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {editable && (
            <Card>
              <div className="space-y-2">
                {dirty && <Badge tone="amber">Unsaved changes</Badge>}
                <Button variant="secondary" className="w-full" loading={busy === 'save'} onClick={() => run('save', saveAll, 'Draft saved').catch(() => undefined)}>
                  Save draft
                </Button>
                <Button className="w-full" onClick={() => setConfirmSign(true)}>Sign & complete visit</Button>
                <p className="text-xs text-body">Signing locks the note, completes the appointment and sends the consultation charge to billing.</p>
              </div>
            </Card>
          )}
          {!editable && e.status === 'draft' && (
            <Card><EmptyState title="Draft — read only">Only the treating doctor can edit this note.</EmptyState></Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSign}
        title="Sign this note?"
        message="The note and diagnoses become read-only. You can still add an addendum later."
        confirmLabel="Sign note"
        onConfirm={() => run('sign', async () => { await saveAll(); await finalizeEncounter(id); }, 'Note signed — visit completed')}
        onClose={() => setConfirmSign(false)}
      />
    </>
  );
};

export default EncounterEditor;
