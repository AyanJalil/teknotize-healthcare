import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { LabOrder, LabTest, PatientRef } from '../../types';
import { Button, Card, DataTable, Modal, PageHeader, Pagination, SearchInput, Select, StatusBadge, Tabs, type Column } from '../../components/ui';
import PatientPicker from '../../components/PatientPicker';
import { createLabOrder, getLabOrders, getLabTests } from '../../services/lab';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { ago, money } from '../../utils/format';

const NewOrderModal = ({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string) => void }) => {
  const { doctors } = useLookups();
  const [tests, setTests] = useState<LabTest[]>([]);
  const [patient, setPatient] = useState<PatientRef | null>(null);
  const [doctorId, setDoctorId] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPatient(null);
    setSel([]);
    setPriority('routine');
    setDoctorId('');
    getLabTests().then(setTests).catch(toastError);
  }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      const o = await createLabOrder(patient?.id ?? '', doctorId, sel, priority);
      toastSuccess(`Order ${o.number} created`);
      onSaved(o.id);
      onClose();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const total = tests.filter((t) => sel.includes(t.id)).reduce((s, t) => s + t.price, 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New lab order"
      description="For walk-in or outside-referral tests. Doctors order tests from the encounter."
      size="md"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!patient || !sel.length} onClick={submit}>Create order · {money(total)}</Button></>}
    >
      <div className="space-y-4">
        <PatientPicker value={patient} onChange={setPatient} required />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Referring doctor" placeholder="External / none" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            {doctors().map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as 'routine' | 'urgent')}>
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
          </Select>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-black">Tests</p>
          <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-stroke p-2">
            {tests.map((t) => (
              <label key={t.id} className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-sm hover:bg-whiten">
                <span className="flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={sel.includes(t.id)} onChange={(e) => setSel(e.target.checked ? [...sel, t.id] : sel.filter((x) => x !== t.id))} />
                  {t.name} <span className="text-xs text-body">({t.specimen})</span>
                </span>
                <span className="text-xs text-body">{money(t.price)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
};

const LabOrders = () => {
  const navigate = useNavigate();
  const { can } = usePermission();
  const { userName } = useLookups();
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [newOpen, setNewOpen] = useState(false);
  const q = useDebounce(search);
  const { data, loading } = useAsync(() => getLabOrders({ status, search: q, page, pageSize: 15 }), [status, q, page]);

  const columns: Column<LabOrder>[] = [
    { key: 'no', header: 'Order', render: (o) => (<div className="flex items-center gap-2"><span className="font-medium text-primary-800">{o.number}</span>{o.priority === 'urgent' && <StatusBadge status="urgent" />}</div>) },
    { key: 'p', header: 'Patient', render: (o) => (<div><p className="font-medium">{o.patient?.name}</p><p className="text-xs text-body">{o.patient?.mrn}</p></div>) },
    { key: 't', header: 'Tests', render: (o) => <span className="line-clamp-2 max-w-[260px]">{o.tests.map((t) => t.name).join(', ')}</span> },
    { key: 'doc', header: 'Ordered by', render: (o) => (o.doctorId ? userName(o.doctorId) : 'Walk-in') },
    { key: 'at', header: 'Ordered', render: (o) => ago(o.orderedAt) },
    { key: 'sample', header: 'Sample', render: (o) => o.sampleBarcode ?? '—' },
    { key: 'st', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Laboratory"
        subtitle="Urgent orders are listed first."
        actions={can('lab.process') && <Button onClick={() => setNewOpen(true)}><PlusIcon className="h-4 w-4" /> New order</Button>}
      />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs
            tabs={[
              { key: 'pending', label: 'Work queue' },
              { key: 'completed', label: 'Awaiting verification' },
              { key: 'verified', label: 'Verified' },
              { key: 'rejected', label: 'Rejected' },
              { key: '', label: 'All' },
            ]}
            active={status}
            onChange={(k) => { setStatus(k); setPage(1); }}
          />
        </div>
        <div className="border-b border-stroke p-4">
          <SearchInput className="max-w-md" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search order, patient or sample barcode" />
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(o) => o.id} loading={loading} empty="No orders here." onRowClick={(o) => navigate(`/lab/${o.id}`)} />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
      <NewOrderModal open={newOpen} onClose={() => setNewOpen(false)} onSaved={(id) => navigate(`/lab/${id}`)} />
    </>
  );
};

export default LabOrders;
