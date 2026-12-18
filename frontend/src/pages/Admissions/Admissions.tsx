import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { differenceInCalendarDays } from 'date-fns';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { Admission } from '../../types';
import { Button, Card, DataTable, PageHeader, Pagination, SearchInput, StatusBadge, Tabs, type Column } from '../../components/ui';
import { getAdmissions } from '../../services/admissions';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { fmtDateTime } from '../../utils/format';
import AdmitModal from './AdmitModal';

const Admissions = () => {
  const [status, setStatus] = useState('admitted');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [admitOpen, setAdmitOpen] = useState(false);
  const q = useDebounce(search);
  const { can } = usePermission();
  const { userName, wardName } = useLookups();
  const navigate = useNavigate();
  const { data, loading } = useAsync(() => getAdmissions({ status, search: q, page, pageSize: 15 }), [status, q, page]);

  const columns: Column<Admission>[] = [
    { key: 'no', header: 'No.', render: (a) => <span className="font-medium text-primary-800">{a.number}</span> },
    { key: 'p', header: 'Patient', render: (a) => (<div><p className="font-medium">{a.patient?.name}</p><p className="text-xs text-body">{a.patient?.mrn}</p></div>) },
    { key: 'ward', header: 'Ward / bed', render: (a) => wardName(a.wardId) },
    { key: 'doc', header: 'Doctor', render: (a) => userName(a.doctorId) },
    { key: 'dx', header: 'Diagnosis', render: (a) => a.diagnosis || a.reason },
    { key: 'in', header: 'Admitted', render: (a) => fmtDateTime(a.admittedAt) },
    {
      key: 'los',
      header: 'Days',
      align: 'right',
      render: (a) => Math.max(1, differenceInCalendarDays(a.dischargedAt ? new Date(a.dischargedAt) : new Date(), new Date(a.admittedAt))),
    },
    { key: 'st', header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Admissions"
        subtitle="Inpatient stays, transfers and discharges."
        actions={can('admissions.manage') && (
          <Button onClick={() => setAdmitOpen(true)}>
            <PlusIcon className="h-4 w-4" /> Admit patient
          </Button>
        )}
      />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs
            tabs={[{ key: 'admitted', label: 'Current' }, { key: 'discharged', label: 'Discharged' }, { key: '', label: 'All' }]}
            active={status}
            onChange={(k) => { setStatus(k); setPage(1); }}
          />
        </div>
        <div className="border-b border-stroke p-4">
          <SearchInput className="max-w-md" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search patient, number or diagnosis" />
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(a) => a.id} loading={loading} empty="No admissions." onRowClick={(a) => navigate(`/admissions/${a.id}`)} />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
      <AdmitModal open={admitOpen} onClose={() => setAdmitOpen(false)} onSaved={(id) => navigate(`/admissions/${id}`)} />
    </>
  );
};

export default Admissions;
