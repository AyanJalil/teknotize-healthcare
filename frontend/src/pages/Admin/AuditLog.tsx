import { useState } from 'react';
import { Card, DataTable, PageHeader, Pagination, SearchInput, Select } from '../../components/ui';
import { getAuditLogs } from '../../services/admin';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import { fmtDateTime, label } from '../../utils/format';

const ENTITIES = ['patient', 'patient_record', 'appointment', 'encounter', 'prescription', 'lab_order', 'admission', 'invoice', 'payment', 'batch', 'purchase_order', 'user', 'settings', 'report', 'session'];

const AuditLog = () => {
  const [search, setSearch] = useState('');
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounce(search);
  const { data, loading } = useAsync(() => getAuditLogs({ search: q, status: entity, page }), [q, entity, page]);

  return (
    <>
      <PageHeader title="Audit log" subtitle="Append-only record of sign-ins, record views, edits, prescriptions, dispensing, financial actions and exports." />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap gap-3 border-b border-stroke p-4">
          <SearchInput className="min-w-[240px] max-w-md flex-1" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search user, action or details" />
          <Select aria-label="Record type" placeholder="All record types" className="w-56" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }}>
            {ENTITIES.map((e) => <option key={e} value={e}>{label(e)}</option>)}
          </Select>
        </div>
        <DataTable
          rows={data?.items}
          rowKey={(a) => a.id}
          loading={loading}
          columns={[
            { key: 'at', header: 'When', render: (a) => <span className="whitespace-nowrap">{fmtDateTime(a.at)}</span> },
            { key: 'u', header: 'User', render: (a) => a.actorName },
            { key: 'a', header: 'Action', render: (a) => <span className="font-medium">{label(a.action)}</span> },
            { key: 'e', header: 'Record', render: (a) => `${label(a.entity)}${a.entityId ? ` · ${a.entityId.slice(0, 10)}` : ''}` },
            { key: 'd', header: 'Details', render: (a) => <span className="text-body">{a.details ?? '—'}</span> },
          ]}
        />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
    </>
  );
};

export default AuditLog;
