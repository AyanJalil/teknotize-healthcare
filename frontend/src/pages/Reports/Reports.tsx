import { useState } from 'react';
import { format, subDays } from 'date-fns';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { Button, Card, DataTable, Input, PageHeader, StatCard, Tabs } from '../../components/ui';
import SimpleChart from '../../components/charts/SimpleChart';
import { getInventoryReport, getLabReport, getRevenueReport, getVisitsReport, logExport, type Range } from '../../services/reports';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { exportCsv } from '../../utils/exportCsv';
import { fmtDate, label, money } from '../../utils/format';

const short = (d: string) => format(new Date(d + 'T00:00:00'), 'd MMM');

const Reports = () => {
  const { can } = usePermission();
  const [tab, setTab] = useState('visits');
  const [range, setRange] = useState<Range>({ from: format(subDays(new Date(), 29), 'yyyy-MM-dd'), to: format(new Date(), 'yyyy-MM-dd') });
  const { data: visits } = useAsync(() => (tab === 'visits' ? getVisitsReport(range) : Promise.resolve(undefined)), [tab, range]);
  const { data: revenue } = useAsync(() => (tab === 'revenue' ? getRevenueReport(range) : Promise.resolve(undefined)), [tab, range]);
  const { data: inventory } = useAsync(() => (tab === 'inventory' ? getInventoryReport(range) : Promise.resolve(undefined)), [tab, range]);
  const { data: lab } = useAsync(() => (tab === 'lab' ? getLabReport(range) : Promise.resolve(undefined)), [tab, range]);

  // Exports carry aggregates only — no patient identifiers — and are logged.
  const doExport = async () => {
    try {
      let rows: Record<string, string | number>[] = [];
      if (tab === 'visits' && visits) rows = visits.byDoctor.map((d) => ({ Doctor: d.name, Appointments: d.total, Completed: d.completed, 'No-show': d.noShow }));
      if (tab === 'revenue' && revenue) rows = revenue.daily.map((d) => ({ Date: d.date, 'Net collected (PKR)': d.amount }));
      if (tab === 'inventory' && inventory) rows = inventory.nearExpiry.map((n) => ({ Medicine: n.name, Batch: n.batchNo, Expiry: n.expiry, Qty: n.qty }));
      if (tab === 'lab' && lab) rows = lab.byTest.map((t) => ({ Test: t.name, Count: t.count }));
      if (!rows.length) return toastError('Nothing to export for this range.');
      await logExport(`${tab} ${range.from}..${range.to}`);
      exportCsv(`${tab}-report-${range.from}-to-${range.to}`, rows);
      toastSuccess('Export downloaded and logged');
    } catch (e) {
      toastError(e);
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        actions={
          <>
            <Input type="date" aria-label="From" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
            <span className="text-body">to</span>
            <Input type="date" aria-label="To" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
            {can('reports.export') && <Button variant="secondary" onClick={doExport}><ArrowDownTrayIcon className="h-4 w-4" /> Export CSV</Button>}
          </>
        }
      />
      <Tabs
        tabs={[{ key: 'visits', label: 'Visits & admissions' }, { key: 'revenue', label: 'Revenue' }, { key: 'inventory', label: 'Inventory' }, { key: 'lab', label: 'Laboratory' }]}
        active={tab}
        onChange={setTab}
      />
      <div className="mt-6 space-y-6">
        {tab === 'visits' && visits && (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 2xl:grid-cols-7">
              <StatCard label="New registrations" value={visits.registrations} />
              <StatCard label="Appointments" value={visits.total} />
              <StatCard label="Completed visits" value={visits.completed} />
              <StatCard label="No-show rate" value={`${visits.noShowRate}%`} tone="amber" />
              <StatCard label="Admissions" value={visits.admissions} tone="blue" />
              <StatCard label="Avg. length of stay" value={`${visits.avgLengthOfStay} d`} tone="blue" />
              <StatCard label="Bed occupancy (now)" value={`${visits.occupancyRate}%`} tone="blue" />
            </div>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <Card title="Completed visits per day">
                <SimpleChart type="area" seriesName="Completed visits" categoryLabel="Date" categories={visits.daily.map((d) => short(d.date))} values={visits.daily.map((d) => d.count)} />
              </Card>
              <Card title="Completed visits by department">
                <SimpleChart type="bar" horizontal seriesName="Completed visits" categoryLabel="Department" categories={visits.byDepartment.map((d) => d.name)} values={visits.byDepartment.map((d) => d.count)} />
              </Card>
            </div>
            <Card title="Doctor utilization" bodyClassName="p-0">
              <DataTable
                rows={visits.byDoctor}
                rowKey={(d) => d.name}
                columns={[
                  { key: 'n', header: 'Doctor', render: (d) => d.name },
                  { key: 't', header: 'Appointments', align: 'right', render: (d) => d.total },
                  { key: 'c', header: 'Completed', align: 'right', render: (d) => d.completed },
                  { key: 'ns', header: 'No-show', align: 'right', render: (d) => d.noShow },
                  { key: 'r', header: 'Completion rate', align: 'right', render: (d) => (d.total ? `${Math.round((d.completed / d.total) * 100)}%` : '—') },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'revenue' && revenue && (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard label="Billed" value={money(revenue.billed)} />
              <StatCard label="Collected" value={money(revenue.collected)} />
              <StatCard label="Refunds" value={money(revenue.refunds)} tone="red" />
              <StatCard label="Outstanding (all time)" value={money(revenue.outstanding)} tone="amber" />
              <StatCard label="Expenses" value={money(revenue.expenses)} tone="blue" />
            </div>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              <Card title="Net collection per day" className="xl:col-span-2">
                <SimpleChart type="area" seriesName="Net collected" categoryLabel="Date" format={money} categories={revenue.daily.map((d) => short(d.date))} values={revenue.daily.map((d) => d.amount)} />
              </Card>
              <Card title="Billed by service category">
                <SimpleChart type="bar" horizontal seriesName="Billed" categoryLabel="Category" format={money} categories={revenue.byCategory.map((c) => label(c.category))} values={revenue.byCategory.map((c) => c.amount)} />
              </Card>
            </div>
            <Card title="Collection by payment method" bodyClassName="p-0">
              <DataTable rows={revenue.byMethod} rowKey={(m) => m.method} columns={[{ key: 'm', header: 'Method', render: (m) => label(m.method) }, { key: 'a', header: 'Net amount', align: 'right', render: (m) => money(m.amount) }]} />
            </Card>
          </>
        )}

        {tab === 'inventory' && inventory && (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard label="Stock value (at cost)" value={money(inventory.valuation)} />
              <StatCard label="Purchases in range" value={money(inventory.purchases)} tone="blue" />
              <StatCard label="Low-stock items" value={inventory.lowStock.length} tone="red" />
              <StatCard label="Batches expiring ≤ 90 days" value={inventory.nearExpiry.length} tone="amber" />
            </div>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <Card title="Top dispensed medicines">
                {inventory.consumption.length ? (
                  <SimpleChart type="bar" horizontal seriesName="Units dispensed" categoryLabel="Medicine" categories={inventory.consumption.map((c) => c.name)} values={inventory.consumption.map((c) => c.qty)} />
                ) : (
                  <p className="text-sm text-body">Nothing dispensed in this range.</p>
                )}
              </Card>
              <Card title="Low stock" bodyClassName="p-0">
                <DataTable rows={inventory.lowStock} rowKey={(l) => l.name} empty="All items above reorder level." columns={[{ key: 'n', header: 'Medicine', render: (l) => l.name }, { key: 'u', header: 'Usable', align: 'right', render: (l) => l.usable }, { key: 'r', header: 'Reorder at', align: 'right', render: (l) => l.reorderLevel }]} />
              </Card>
            </div>
            <Card title="Near-expiry & expired batches" bodyClassName="p-0">
              <DataTable rows={inventory.nearExpiry} rowKey={(n) => n.batchNo} empty="No batches near expiry." columns={[{ key: 'n', header: 'Medicine', render: (n) => n.name }, { key: 'b', header: 'Batch', render: (n) => n.batchNo }, { key: 'e', header: 'Expiry', render: (n) => fmtDate(n.expiry) }, { key: 'q', header: 'Qty', align: 'right', render: (n) => n.qty }]} />
            </Card>
          </>
        )}

        {tab === 'lab' && lab && (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard label="Orders" value={lab.orders} />
              <StatCard label="Tests" value={lab.tests} />
              <StatCard label="Pending" value={lab.pending} tone="amber" />
              <StatCard label="Rejected samples" value={lab.rejected} tone="red" />
              <StatCard label="Avg. turnaround" value={`${lab.avgTatHours} h`} tone="blue" />
            </div>
            <Card title="Workload by test">
              {lab.byTest.length ? (
                <SimpleChart type="bar" horizontal seriesName="Tests ordered" categoryLabel="Test" categories={lab.byTest.map((t) => t.name)} values={lab.byTest.map((t) => t.count)} height={Math.max(220, lab.byTest.length * 34)} />
              ) : (
                <p className="text-sm text-body">No tests in this range.</p>
              )}
            </Card>
          </>
        )}
      </div>
    </>
  );
};

export default Reports;
