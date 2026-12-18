import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  BeakerIcon,
  CalendarDaysIcon,
  ClockIcon,
  CubeIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  IdentificationIcon,
  ReceiptPercentIcon,
  Squares2X2Icon,
  WalletIcon,
} from '@heroicons/react/24/outline';
import { Card, PageHeader, StatCard } from '../../components/ui';
import SimpleChart from '../../components/charts/SimpleChart';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import { getDashboard } from '../../services/reports';
import { ago, label, money } from '../../utils/format';
import type { Permission } from '../../constants/permissions';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

const Dashboard = () => {
  const { data, loading } = useAsync(getDashboard, []);
  const { user, can } = usePermission();
  const navigate = useNavigate();
  const icon = 'h-5 w-5';

  const cards: { perm: Permission; node: React.ReactNode }[] = [
    {
      perm: 'appointments.view',
      node: <StatCard label={user?.role === 'doctor' ? 'My appointments today' : "Today's appointments"} value={data?.todayAppointments ?? '–'} hint={`${data?.completedToday ?? 0} completed`} icon={<CalendarDaysIcon className={icon} />} onClick={() => navigate('/appointments')} />,
    },
    {
      perm: 'queue.view',
      node: <StatCard label="Waiting in queue" value={data?.waiting ?? '–'} hint={`${data?.inConsultation ?? 0} in consultation`} icon={<ClockIcon className={icon} />} tone="amber" onClick={() => navigate('/queue')} />,
    },
    {
      perm: 'admissions.view',
      node: <StatCard label="Current admissions" value={data?.currentAdmissions ?? '–'} icon={<IdentificationIcon className={icon} />} tone="blue" onClick={() => navigate('/admissions')} />,
    },
    {
      perm: 'admissions.view',
      node: <StatCard label="Available beds" value={data ? `${data.availableBeds} / ${data.totalBeds}` : '–'} icon={<Squares2X2Icon className={icon} />} onClick={() => navigate('/beds')} />,
    },
    {
      perm: 'lab.view',
      node: <StatCard label="Pending lab orders" value={data?.pendingLab ?? '–'} icon={<BeakerIcon className={icon} />} tone="blue" onClick={() => navigate('/lab')} />,
    },
    {
      perm: 'pharmacy.view',
      node: <StatCard label="Prescriptions to dispense" value={data?.pendingRx ?? '–'} icon={<DocumentTextIcon className={icon} />} tone="amber" onClick={() => navigate('/pharmacy/prescriptions')} />,
    },
    {
      perm: 'pharmacy.view',
      node: <StatCard label="Low-stock medicines" value={data?.lowStock ?? '–'} hint={`${data?.nearExpiry ?? 0} batches expire within 60 days`} icon={<CubeIcon className={icon} />} tone="red" onClick={() => navigate('/pharmacy/stock')} />,
    },
    {
      perm: 'billing.view',
      node: <StatCard label="Unpaid invoices" value={data?.unpaidInvoices ?? '–'} hint={data ? `${money(data.outstanding)} outstanding` : undefined} icon={<ReceiptPercentIcon className={icon} />} tone="red" onClick={() => navigate('/billing')} />,
    },
    {
      perm: 'billing.view',
      node: <StatCard label="Collected today" value={data ? money(data.todayCollection) : '–'} icon={<WalletIcon className={icon} />} onClick={() => navigate('/billing/closing')} />,
    },
  ];
  const visible = cards.filter((c) => can(c.perm));

  return (
    <>
      <PageHeader title={`${greeting()}, ${user?.name.split(' ').slice(0, 2).join(' ')}`} subtitle={format(new Date(), 'EEEE, d MMMM yyyy')} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {visible.map((c, i) => (
          <div key={i} className={loading ? 'animate-pulse' : ''}>
            {c.node}
          </div>
        ))}
      </div>

      {data && can('pharmacy.view') && data.nearExpiry > 0 && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" aria-hidden />
          {data.nearExpiry} medicine batch(es) expire within 60 days. Review them on the stock page.
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Completed visits — last 14 days" className="xl:col-span-2">
          {data && (
            <SimpleChart
              type="bar"
              seriesName="Completed visits"
              categoryLabel="Date"
              categories={data.visitsSeries.map((d) => format(new Date(d.date + 'T00:00:00'), 'd MMM'))}
              values={data.visitsSeries.map((d) => d.count)}
            />
          )}
        </Card>
        <Card title={can('audit.view') ? 'Recent activity' : 'My recent activity'} bodyClassName="p-0">
          <ul className="divide-y divide-stroke">
            {data?.recent.map((a) => (
              <li key={a.id} className="px-5 py-3">
                <p className="text-sm text-black">
                  <span className="font-medium">{a.actorName}</span> {label(a.action).toLowerCase()} {a.entity.replace(/_/g, ' ')}
                </p>
                <p className="text-xs text-body">{ago(a.at)}</p>
              </li>
            ))}
            {data && !data.recent.length && <li className="px-5 py-6 text-sm text-body">No activity yet.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
};

export default Dashboard;
