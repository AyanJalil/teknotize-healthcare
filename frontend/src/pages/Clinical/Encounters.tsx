import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Encounter } from '../../types';
import { Card, DataTable, PageHeader, Pagination, SearchInput, Select, StatusBadge, type Column } from '../../components/ui';
import { getEncounters } from '../../services/encounters';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { fmtDateTime } from '../../utils/format';

const Encounters = () => {
  const { user } = usePermission();
  const { userName } = useLookups();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [mine, setMine] = useState(user?.role === 'doctor');
  const [page, setPage] = useState(1);
  const q = useDebounce(search);
  const { data, loading } = useAsync(
    () => getEncounters({ search: q, status, page, pageSize: 15, doctorId: mine ? user?.id : undefined }),
    [q, status, page, mine],
  );

  const columns: Column<Encounter>[] = [
    { key: 'no', header: 'No.', render: (e) => <span className="font-medium text-primary-800">{e.number}</span> },
    { key: 'date', header: 'Date', render: (e) => fmtDateTime(e.createdAt) },
    { key: 'p', header: 'Patient', render: (e) => (<div><p className="font-medium">{e.patient?.name}</p><p className="text-xs text-body">{e.patient?.mrn}</p></div>) },
    { key: 'doc', header: 'Doctor', render: (e) => userName(e.doctorId) },
    { key: 'dx', header: 'Diagnosis', render: (e) => e.diagnoses.map((d) => d.description).join(', ') || <span className="text-body">—</span> },
    { key: 'st', header: 'Status', render: (e) => <StatusBadge status={e.status} /> },
  ];

  return (
    <>
      <PageHeader title="Encounters" subtitle="OPD consultations and clinical notes." />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-stroke p-4">
          <SearchInput className="min-w-[240px] flex-1" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search patient, number or diagnosis" />
          <Select aria-label="Status" placeholder="All statuses" className="w-40" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="draft">Draft</option>
            <option value="finalized">Finalized</option>
          </Select>
          {user?.role === 'doctor' && (
            <label className="flex items-center gap-2 text-sm text-black">
              <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="h-4 w-4 accent-primary" /> My patients only
            </label>
          )}
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(e) => e.id} loading={loading} onRowClick={(e) => navigate(`/encounters/${e.id}`)} />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
    </>
  );
};

export default Encounters;
