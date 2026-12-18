import { useState } from 'react';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Button, Card, DataTable, Input, Modal, PageHeader, Pagination, SearchInput, Select } from '../../components/ui';
import { addExpense, getExpenses } from '../../services/billing';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDateTime, money } from '../../utils/format';

const CATEGORIES = ['Utilities', 'Maintenance', 'Supplies', 'Housekeeping', 'Transport', 'Salaries', 'Other'];

const Expenses = () => {
  const { userName } = useLookups();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ category: 'Utilities', description: '', amount: 0 });
  const [busy, setBusy] = useState(false);
  const q = useDebounce(search);
  const { data, loading, reload } = useAsync(() => getExpenses({ search: q, page, pageSize: 15 }), [q, page]);

  const submit = async () => {
    setBusy(true);
    try {
      await addExpense(form.category, form.description, form.amount);
      toastSuccess('Expense recorded');
      setOpen(false);
      reload();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Expenses" subtitle="Cash expenses are deducted from the expected cash at daily closing." actions={<Button onClick={() => { setForm({ category: 'Utilities', description: '', amount: 0 }); setOpen(true); }}><PlusIcon className="h-4 w-4" /> Record expense</Button>} />
      <Card bodyClassName="p-0">
        <div className="border-b border-stroke p-4">
          <SearchInput className="max-w-md" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search category or description" />
        </div>
        <DataTable
          rows={data?.items}
          rowKey={(e) => e.id}
          loading={loading}
          columns={[
            { key: 'at', header: 'Date', render: (e) => fmtDateTime(e.at) },
            { key: 'c', header: 'Category', render: (e) => e.category },
            { key: 'd', header: 'Description', render: (e) => e.description },
            { key: 'by', header: 'Recorded by', render: (e) => userName(e.by) },
            { key: 'a', header: 'Amount', align: 'right', render: (e) => <span className="tabular-nums">{money(e.amount)}</span> },
          ]}
        />
        {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Record expense" size="sm" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={submit}>Save</Button></>}>
        <div className="space-y-4">
          <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
          <Input label="Description" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Input label="Amount" type="number" min={1} required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
        </div>
      </Modal>
    </>
  );
};

export default Expenses;
