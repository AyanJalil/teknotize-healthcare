import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { Patient } from '../../types';
import { Button, Card, DataTable, PageHeader, Pagination, SearchInput, type Column } from '../../components/ui';
import { getPatients } from '../../services/patients';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import { age, fmtDate, label } from '../../utils/format';
import PatientFormModal from './PatientFormModal';

const PatientList = () => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const q = useDebounce(search);
  const { can } = usePermission();
  const navigate = useNavigate();
  const { data, loading } = useAsync(() => getPatients({ search: q, page, pageSize: 15 }), [q, page]);

  const columns: Column<Patient>[] = [
    { key: 'mrn', header: 'MRN', render: (p) => <span className="font-medium text-primary-800">{p.mrn}</span> },
    { key: 'name', header: 'Name', render: (p) => <span className="font-medium">{p.firstName} {p.lastName}</span> },
    { key: 'age', header: 'Age / Sex', render: (p) => `${age(p.dob)} / ${label(p.sex)}` },
    { key: 'phone', header: 'Phone', render: (p) => p.phone },
    { key: 'city', header: 'City', render: (p) => p.city || '—' },
    { key: 'allergy', header: 'Alerts', render: (p) => (p.allergies.length || p.alerts.length ? <span className="text-xs font-medium text-red-700">{[...p.allergies.map((a) => a.substance), ...p.alerts].join(', ')}</span> : <span className="text-body">—</span>) },
    { key: 'reg', header: 'Registered', render: (p) => fmtDate(p.createdAt) },
  ];

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Search by MRN, phone, name or CNIC."
        actions={
          can('patients.create') && (
            <Button onClick={() => setFormOpen(true)}>
              <PlusIcon className="h-4 w-4" /> Register patient
            </Button>
          )
        }
      />
      <Card bodyClassName="p-0">
        <div className="border-b border-stroke p-4">
          <SearchInput
            className="max-w-md"
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search MRN, phone, name or CNIC"
          />
        </div>
        <DataTable columns={columns} rows={data?.items} rowKey={(p) => p.id} loading={loading} empty="No patients match your search." onRowClick={(p) => navigate(`/patients/${p.id}`)} />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
      <PatientFormModal open={formOpen} onClose={() => setFormOpen(false)} onSaved={(p) => navigate(`/patients/${p.id}`)} />
    </>
  );
};

export default PatientList;
