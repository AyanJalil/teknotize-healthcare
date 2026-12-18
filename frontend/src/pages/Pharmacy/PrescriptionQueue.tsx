import { useEffect, useMemo, useState } from 'react';
import type { Prescription } from '../../types';
import { Button, Card, DataTable, Input, Modal, PageHeader, SearchInput, StatusBadge, Tabs, type Column } from '../../components/ui';
import { dispensePrescription, getPrescriptionQueue, getStock, type StockLine } from '../../services/pharmacy';
import { getPatient } from '../../services/patients';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { ago, fmtDate, newKey, todayYmd } from '../../utils/format';

const DispenseModal = ({ rx, onClose, onDone }: { rx: Prescription | null; onClose: () => void; onDone: () => void }) => {
  const [stock, setStock] = useState<StockLine[]>([]);
  const [qty, setQty] = useState<number[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // One key per dialog opening: a double click or retry cannot dispense twice.
  const key = useMemo(() => newKey(), [rx]);

  useEffect(() => {
    if (!rx) return;
    setQty(rx.items.map((i) => i.quantity - i.dispensedQty));
    getStock().then(setStock).catch(toastError);
    getPatient(rx.patientId).then((p) => setAllergies(p.allergies.map((a) => `${a.substance} (${a.severity})`))).catch(() => setAllergies([]));
  }, [rx]);

  if (!rx) return null;

  const submit = async () => {
    setBusy(true);
    try {
      await dispensePrescription(rx.id, qty.map((q, i) => ({ itemIndex: i, qty: q })), key);
      toastSuccess('Dispensed — stock updated and charge sent to billing');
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
      open={!!rx}
      onClose={onClose}
      title={`Dispense ${rx.number}`}
      description={`${rx.patient?.name} · ${rx.patient?.mrn}`}
      size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!qty.some((q) => q > 0)} onClick={submit}>Dispense</Button></>}
    >
      {allergies.length > 0 && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          <strong>Allergies:</strong> {allergies.join(', ')}
        </div>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-stroke text-left text-xs uppercase tracking-wide text-body">
            <th className="py-2 pr-3 font-semibold">Medicine</th>
            <th className="py-2 pr-3 text-right font-semibold">Prescribed</th>
            <th className="py-2 pr-3 text-right font-semibold">Given</th>
            <th className="py-2 pr-3 text-right font-semibold">In stock</th>
            <th className="py-2 font-semibold">Dispense now</th>
          </tr>
        </thead>
        <tbody>
          {rx.items.map((it, i) => {
            const line = stock.find((s) => s.medicine.id === it.medicineId);
            const remaining = it.quantity - it.dispensedQty;
            const short = (qty[i] ?? 0) > (line?.usable ?? 0);
            const fefo = line?.batches.find((b) => b.expiry >= todayYmd());
            return (
              <tr key={i} className="border-b border-stroke last:border-0 align-top">
                <td className="py-2.5 pr-3">
                  <p className="font-medium">{it.medicineName}</p>
                  <p className="text-xs text-body">{it.dose} · {it.route} · {it.frequency} × {it.durationDays}d{it.instructions && ` · ${it.instructions}`}</p>
                  {fefo && <p className="text-xs text-body">Next batch (FEFO): {fefo.batchNo}, exp {fmtDate(fefo.expiry)}</p>}
                </td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{it.quantity}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{it.dispensedQty}</td>
                <td className={`py-2.5 pr-3 text-right tabular-nums ${short ? 'font-semibold text-danger' : ''}`}>{line?.usable ?? '…'}</td>
                <td className="py-2.5">
                  <Input
                    aria-label={`Quantity for ${it.medicineName}`}
                    type="number"
                    min={0}
                    max={remaining}
                    value={qty[i] ?? 0}
                    disabled={remaining === 0}
                    error={short ? 'Not enough stock' : undefined}
                    onChange={(e) => setQty(qty.map((q, j) => (j === i ? Math.max(0, Math.min(remaining, Number(e.target.value))) : q)))}
                    className="w-28"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-4 text-xs text-body">Batches are picked earliest-expiry first. Expired batches are never dispensed. A partial quantity leaves the prescription open.</p>
    </Modal>
  );
};

const PrescriptionQueue = () => {
  const { can } = usePermission();
  const { userName } = useLookups();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<Prescription | null>(null);
  const q = useDebounce(search);
  const { data, loading, reload } = useAsync(() => getPrescriptionQueue({ status, search: q, pageSize: 50 }), [status, q]);

  const columns: Column<Prescription>[] = [
    { key: 'no', header: 'Rx', render: (r) => <span className="font-medium text-primary-800">{r.number}</span> },
    { key: 'p', header: 'Patient', render: (r) => (<div><p className="font-medium">{r.patient?.name}</p><p className="text-xs text-body">{r.patient?.mrn}</p></div>) },
    { key: 'doc', header: 'Prescriber', render: (r) => userName(r.doctorId) },
    { key: 'items', header: 'Medicines', render: (r) => <span className="line-clamp-2 max-w-[280px]">{r.items.map((i) => `${i.medicineName} ×${i.quantity}`).join(', ')}</span> },
    { key: 'at', header: 'Received', render: (r) => ago(r.createdAt) },
    { key: 'st', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { key: 'a', header: '', align: 'right', render: (r) => can('pharmacy.dispense') && ['pending', 'partially_dispensed'].includes(r.status) && <Button size="sm" onClick={() => setActive(r)}>Dispense</Button> },
  ];

  return (
    <>
      <PageHeader title="Prescription queue" subtitle="Prescriptions signed by doctors arrive here for dispensing." />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs tabs={[{ key: '', label: 'To dispense' }, { key: 'dispensed', label: 'Dispensed' }]} active={status} onChange={setStatus} />
        </div>
        <div className="border-b border-stroke p-4">
          <SearchInput className="max-w-md" value={search} onChange={setSearch} placeholder="Search Rx number or patient" />
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(r) => r.id} loading={loading} empty="Queue is empty." />
      </Card>
      <DispenseModal rx={active} onClose={() => setActive(null)} onDone={reload} />
    </>
  );
};

export default PrescriptionQueue;
