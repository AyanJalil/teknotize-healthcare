import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { CheckIcon, PrinterIcon } from '@heroicons/react/24/outline';
import type { LabOrderTest, LabTest, Patient } from '../../types';
import { Button, Card, ConfirmDialog, Input, StatusBadge } from '../../components/ui';
import Loader from '../../common/Loader';
import Logo from '../../components/Logo';
import { collectSample, enterResults, flagResult, getLabOrder, getLabTests, rejectSample, startProcessing, verifyResults } from '../../services/lab';
import { getPatient } from '../../services/patients';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { age, fmtDateTime, label } from '../../utils/format';

const STEPS = ['ordered', 'collected', 'in_process', 'completed', 'verified'] as const;

const LabOrderDetail = () => {
  const { id = '' } = useParams();
  const { can } = usePermission();
  const { userName } = useLookups();
  const { data: o, reload } = useAsync(() => getLabOrder(id), [id]);
  const [patient, setPatient] = useState<Patient>();
  const [catalog, setCatalog] = useState<LabTest[]>([]);
  const [results, setResults] = useState<LabOrderTest[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);

  useEffect(() => {
    getLabTests().then(setCatalog).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!o) return;
    setResults(o.tests);
    setEditing(['collected', 'in_process'].includes(o.status));
    getPatient(o.patientId).then(setPatient).catch(() => undefined);
  }, [o]);

  if (!o) return <Loader fullScreen={false} />;
  const process = can('lab.process');
  const closed = o.status === 'rejected';

  const act = async (key: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(key);
    try {
      await fn();
      toastSuccess(msg);
      reload();
    } catch (e) {
      toastError(e);
      throw e;
    } finally {
      setBusy('');
    }
  };

  const stepIndex = STEPS.indexOf(o.status as (typeof STEPS)[number]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/lab" className="text-sm font-medium text-primary hover:underline">← Laboratory</Link>
        <div className="flex flex-wrap gap-2">
          {process && o.status === 'ordered' && <Button loading={busy === 'c'} onClick={() => act('c', () => collectSample(o.id), 'Sample collected').catch(() => undefined)}>Collect sample</Button>}
          {process && o.status === 'collected' && <Button variant="secondary" loading={busy === 'p'} onClick={() => act('p', () => startProcessing(o.id), 'Processing started').catch(() => undefined)}>Start processing</Button>}
          {can('lab.verify') && o.status === 'completed' && <Button variant="success" loading={busy === 'v'} onClick={() => act('v', () => verifyResults(o.id), 'Results verified and released').catch(() => undefined)}><CheckIcon className="h-4 w-4" /> Verify & release</Button>}
          {process && ['completed', 'verified'].includes(o.status) && !editing && <Button variant="secondary" onClick={() => setEditing(true)}>Correct results</Button>}
          {process && !['verified', 'rejected'].includes(o.status) && <Button variant="ghost" className="text-danger" onClick={() => setRejectOpen(true)}>Reject sample</Button>}
          {o.status === 'verified' && <Button variant="secondary" onClick={() => window.print()}><PrinterIcon className="h-4 w-4" /> Print report</Button>}
        </div>
      </div>

      {!closed && (
        <ol className="mb-6 flex flex-wrap items-center gap-2 print:hidden" aria-label="Order progress">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span className={clsx('flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium', i <= stepIndex ? 'bg-primary text-white' : 'bg-white text-body ring-1 ring-stroke')}>
                {i < stepIndex && <CheckIcon className="h-3.5 w-3.5" />} {label(s)}
              </span>
              {i < STEPS.length - 1 && <span className="h-px w-6 bg-stroke" />}
            </li>
          ))}
        </ol>
      )}
      {closed && (
        <div className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Sample rejected: {o.rejectionReason}. A new order is needed.
        </div>
      )}

      {/* Report — also the printable layout */}
      <Card className="print:border-0 print:shadow-none">
        <div className="mb-6 hidden items-center justify-between border-b border-stroke pb-4 print:flex">
          <Logo />
          <p className="text-lg font-semibold">Laboratory report</p>
        </div>
        <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
          <div><p className="text-xs text-body">Patient</p><p className="font-medium">{patient ? `${patient.firstName} ${patient.lastName}` : o.patient?.name}</p><p className="text-xs text-body">{o.patient?.mrn} · {age(o.patient?.dob)} {label(o.patient?.sex)}</p></div>
          <div><p className="text-xs text-body">Order</p><p className="font-medium">{o.number} {o.priority === 'urgent' && <StatusBadge status="urgent" className="ml-1 print:hidden" />}</p><p className="text-xs text-body">{fmtDateTime(o.orderedAt)}</p></div>
          <div><p className="text-xs text-body">Referred by</p><p className="font-medium">{o.doctorId ? userName(o.doctorId) : 'Walk-in'}</p></div>
          <div><p className="text-xs text-body">Sample</p><p className="font-medium">{o.sampleBarcode ?? 'Not collected'}</p><p className="text-xs text-body">{o.collectedAt ? `${fmtDateTime(o.collectedAt)} · ${userName(o.collectedBy)}` : ''}</p></div>
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stroke text-left text-xs uppercase tracking-wide text-body">
                <th className="py-2 pr-4 font-semibold">Test</th>
                <th className="py-2 pr-4 font-semibold">Result</th>
                <th className="py-2 pr-4 font-semibold">Unit</th>
                <th className="py-2 pr-4 font-semibold">Reference range</th>
                <th className="py-2 pr-4 font-semibold">Flag</th>
                <th className="py-2 font-semibold">Comment</th>
              </tr>
            </thead>
            <tbody>
              {results.map((t, i) => {
                const flag = editing ? flagResult(catalog.find((c) => c.id === t.testId), t.result ?? '') : t.flag;
                return (
                  <tr key={t.testId} className="border-b border-stroke last:border-0">
                    <td className="py-2.5 pr-4 font-medium">{t.name}</td>
                    <td className="py-2.5 pr-4">
                      {editing && process ? (
                        <Input aria-label={`${t.name} result`} value={t.result ?? ''} onChange={(e) => setResults(results.map((r, j) => (j === i ? { ...r, result: e.target.value } : r)))} className="w-32" />
                      ) : (
                        <span className={clsx('tabular-nums', flag && flag !== 'normal' && 'font-semibold')}>{o.status === 'verified' || process ? t.result ?? '—' : 'Pending'}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-body">{t.unit || '—'}</td>
                    <td className="py-2.5 pr-4 text-body">{t.refText}</td>
                    <td className="py-2.5 pr-4">{flag && (t.result || editing) ? <StatusBadge status={flag} /> : '—'}</td>
                    <td className="py-2.5">
                      {editing && process ? (
                        <Input aria-label={`${t.name} comment`} value={t.comment ?? ''} onChange={(e) => setResults(results.map((r, j) => (j === i ? { ...r, comment: e.target.value } : r)))} />
                      ) : (
                        t.comment || '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {editing && process && (
          <div className="mt-4 flex justify-end gap-2 print:hidden">
            {['completed', 'verified'].includes(o.status) && <Button variant="secondary" onClick={() => { setEditing(false); setResults(o.tests); }}>Cancel</Button>}
            <Button loading={busy === 'r'} onClick={() => act('r', () => enterResults(o.id, results), o.status === 'verified' ? 'Correction saved — needs re-verification' : 'Results saved').then(() => setEditing(false)).catch(() => undefined)}>
              Save results
            </Button>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-stroke pt-4 text-xs text-body sm:grid-cols-2">
          <p>Resulted: {o.resultedAt ? `${fmtDateTime(o.resultedAt)} · ${userName(o.resultedBy)}` : '—'}</p>
          <p>Verified: {o.verifiedAt ? `${fmtDateTime(o.verifiedAt)} · ${userName(o.verifiedBy)}` : 'Not yet verified'}</p>
        </div>
      </Card>

      {o.revisions.length > 0 && (
        <Card title="Revision history" className="mt-6 print:hidden">
          <ul className="space-y-2 text-sm">
            {o.revisions.map((r, i) => (
              <li key={i}>
                <p className="text-black">{r.note}</p>
                <p className="text-xs text-body">{userName(r.by)} · {fmtDateTime(r.at)}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={rejectOpen}
        title="Reject sample?"
        message="The order is closed and the clinician must order again."
        confirmLabel="Reject"
        danger
        requireReason
        onConfirm={(reason) => act('x', () => rejectSample(o.id, reason), 'Sample rejected')}
        onClose={() => setRejectOpen(false)}
      />
    </>
  );
};

export default LabOrderDetail;
