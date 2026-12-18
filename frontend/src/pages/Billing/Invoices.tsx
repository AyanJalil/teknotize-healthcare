import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { Invoice } from '../../types';
import { Button, Card, DataTable, PageHeader, Pagination, SearchInput, StatusBadge, Tabs, type Column } from '../../components/ui';
import { getInvoices } from '../../services/billing';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import { fmtDate, money } from '../../utils/format';

const Invoices = () => {
  const { can } = usePermission();
  const navigate = useNavigate();
  const [status, setStatus] = useState('outstanding');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounce(search);
  const { data, loading } = useAsync(() => getInvoices({ status, search: q, page, pageSize: 15 }), [status, q, page]);

  const columns: Column<Invoice>[] = [
    { key: 'no', header: 'Invoice', render: (i) => <span className="font-medium text-primary-800">{i.number}</span> },
    { key: 'date', header: 'Date', render: (i) => fmtDate(i.createdAt) },
    { key: 'p', header: 'Patient', render: (i) => (<div><p className="font-medium">{i.patient?.name}</p><p className="text-xs text-body">{i.patient?.mrn}</p></div>) },
    { key: 'for', header: 'For', render: (i) => <span className="line-clamp-1 max-w-[240px]">{i.items.map((x) => x.description).join(', ')}</span> },
    { key: 'total', header: 'Total', align: 'right', render: (i) => <span className="tabular-nums">{money(i.total)}</span> },
    { key: 'bal', header: 'Balance', align: 'right', render: (i) => <span className={`tabular-nums ${i.status !== 'void' && i.total - i.paid > 0 ? 'font-semibold text-danger' : ''}`}>{i.status === 'void' ? '—' : money(i.total - i.paid)}</span> },
    { key: 'st', header: 'Status', render: (i) => <StatusBadge status={i.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Invoices"
        subtitle="Consultation, lab, pharmacy and room charges arrive here automatically."
        actions={can('billing.collect') && <Button onClick={() => navigate('/billing/new')}><PlusIcon className="h-4 w-4" /> New invoice</Button>}
      />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs
            tabs={[{ key: 'outstanding', label: 'Outstanding' }, { key: 'paid', label: 'Paid' }, { key: 'void', label: 'Void' }, { key: '', label: 'All' }]}
            active={status}
            onChange={(k) => { setStatus(k); setPage(1); }}
          />
        </div>
        <div className="border-b border-stroke p-4">
          <SearchInput className="max-w-md" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search invoice number or patient" />
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(i) => i.id} loading={loading} empty="No invoices." onRowClick={(i) => navigate(`/billing/invoices/${i.id}`)} />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
    </>
  );
};

export default Invoices;
