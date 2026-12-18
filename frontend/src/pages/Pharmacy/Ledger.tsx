import { useEffect, useState } from 'react';
import type { Medicine, StockTransaction } from '../../types';
import { Card, DataTable, PageHeader, Pagination, Select, type Column } from '../../components/ui';
import { getLedger, getMedicines } from '../../services/pharmacy';
import useAsync from '../../hooks/useAsync';
import useLookups from '../../store/lookupStore';
import { fmtDateTime, label } from '../../utils/format';

const Ledger = () => {
  const { userName } = useLookups();
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [medicineId, setMedicineId] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => getLedger({ medicineId, status: type, page, pageSize: 25 }), [medicineId, type, page]);

  useEffect(() => {
    getMedicines().then(setMedicines).catch(() => undefined);
  }, []);
  const med = (id: string) => {
    const m = medicines.find((x) => x.id === id);
    return m ? `${m.brand} ${m.strength}` : '…';
  };

  const columns: Column<StockTransaction>[] = [
    { key: 'at', header: 'Date', render: (t) => fmtDateTime(t.at) },
    { key: 'm', header: 'Medicine', render: (t) => <span className="font-medium">{med(t.medicineId)}</span> },
    { key: 'type2', header: 'Movement', render: (t) => label(t.type) },
    { key: 'qty', header: 'Qty', align: 'right', render: (t) => <span className={`tabular-nums font-medium ${t.qty < 0 ? 'text-danger' : 'text-success'}`}>{t.qty > 0 ? `+${t.qty}` : t.qty}</span> },
    { key: 'bal', header: 'Balance', align: 'right', render: (t) => <span className="tabular-nums">{t.balanceAfter}</span> },
    { key: 'ref', header: 'Reference', render: (t) => t.ref ?? '—' },
    { key: 'reason', header: 'Reason', render: (t) => t.reason ?? '—' },
    { key: 'by', header: 'By', render: (t) => userName(t.by) },
  ];

  return (
    <>
      <PageHeader title="Stock ledger" subtitle="Every stock movement, append-only. Corrections are new entries, never edits." />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap gap-3 border-b border-stroke p-4">
          <Select aria-label="Medicine" placeholder="All medicines" className="w-72" value={medicineId} onChange={(e) => { setMedicineId(e.target.value); setPage(1); }}>
            {medicines.map((m) => <option key={m.id} value={m.id}>{m.brand} {m.strength}</option>)}
          </Select>
          <Select aria-label="Movement type" placeholder="All movements" className="w-48" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            {['receipt', 'dispense', 'adjustment', 'return'].map((t) => <option key={t} value={t}>{label(t)}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(t) => t.id} loading={loading} empty="No stock movements." />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
    </>
  );
};

export default Ledger;
