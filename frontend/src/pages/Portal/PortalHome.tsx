import { Link, useLocation } from 'react-router-dom';
import {
  BeakerIcon,
  CalendarDaysIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  ReceiptPercentIcon,
} from '@heroicons/react/24/outline';
import { Badge, Card, StatusBadge } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { getPortalHome } from '../../services/portal';
import { fmtDate, fmtDateTime, money } from '../../utils/format';
import { apptWhen, reportFlag } from './portalFormat';

const Tile = ({ to, icon: Icon, title, text }: { to: string; icon: typeof PlusIcon; title: string; text: string }) => (
  <Link to={to} className="flex items-start gap-3 rounded-lg border border-stroke bg-white p-4 shadow-card transition hover:border-primary/40">
    <span className="rounded-md bg-primary-50 p-2 text-primary-700">
      <Icon className="h-5 w-5" />
    </span>
    <span>
      <span className="block text-sm font-semibold text-black">{title}</span>
      <span className="mt-0.5 block text-xs text-body">{text}</span>
    </span>
  </Link>
);

const PortalHome = () => {
  const { data: h, loading } = useAsync(getPortalHome, []);
  const welcome = (useLocation().state as { welcome?: boolean } | null)?.welcome;

  if (loading && !h) return <Loader fullScreen={false} />;
  if (!h) return null;
  const a = h.nextAppointment;

  return (
    <div className="space-y-6">
      {welcome && (
        <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          Your account is ready. Your MRN is <span className="font-semibold">{h.me.mrn}</span> — keep it for hospital visits.
        </div>
      )}
      <div>
        <h1 className="text-xl font-semibold text-black md:text-2xl">Hello, {h.me.firstName}</h1>
        <p className="mt-1 text-sm text-body">{h.me.mrn}</p>
      </div>

      {h.allergies.length > 0 && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <span className="font-semibold">Allergies on your record:</span>{' '}
            {h.allergies.map((x) => `${x.substance} (${x.reaction}, ${x.severity})`).join('; ')}. If this is wrong or incomplete, tell your doctor at your next visit.
          </p>
        </div>
      )}

      {h.currentStay && (
        <Card title="You are currently admitted">
          <p className="text-sm text-black">
            {h.currentStay.wardName} · since {fmtDateTime(h.currentStay.admittedAt)} · under {h.currentStay.doctorName}
          </p>
          <p className="mt-1 text-sm text-body">{h.currentStay.reason}</p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title="Next appointment"
          actions={
            <Link to="/portal/appointments" className="text-sm font-medium text-primary hover:underline">
              All appointments
            </Link>
          }
        >
          {a ? (
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-lg font-semibold text-black">{apptWhen(a)}</p>
                <p className="mt-1 text-sm text-black">
                  {a.doctorName} · {a.departmentName}
                </p>
                <p className="mt-0.5 text-sm text-body">
                  {a.number}
                  {a.reason && ` · ${a.reason}`}
                </p>
                {a.status === 'booked' && (
                  <p className="mt-3 text-xs text-body">Please arrive 15 minutes early and bring your CNIC or patient card.</p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <StatusBadge status={a.status} />
                {a.token && <span className="text-sm font-medium text-black">Token #{a.token}</span>}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-body">You have no upcoming appointments.</p>
              <Link to="/portal/book" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-800">
                <PlusIcon className="h-4 w-4" /> Book appointment
              </Link>
            </div>
          )}
          {h.upcomingCount > 1 && <p className="mt-3 text-xs text-body">+ {h.upcomingCount - 1} more upcoming</p>}
        </Card>

        <Card title="Bills">
          {h.balanceDue > 0 ? (
            <>
              <p className="text-2xl font-semibold tabular-nums text-black">{money(h.balanceDue)}</p>
              <p className="mt-1 text-sm text-body">
                due on {h.unpaidBills} bill{h.unpaidBills > 1 ? 's' : ''}. Pay at the hospital cash counter.
              </p>
            </>
          ) : (
            <p className="text-sm text-body">Nothing to pay. Thank you.</p>
          )}
          <Link to="/portal/bills" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
            View bills
          </Link>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card
          title="Latest lab reports"
          actions={
            <Link to="/portal/lab-reports" className="text-sm font-medium text-primary hover:underline">
              All reports
            </Link>
          }
          bodyClassName="p-0"
        >
          {h.recentReports.length ? (
            <ul className="divide-y divide-stroke">
              {h.recentReports.map((r) => (
                <li key={r.id}>
                  <Link to={`/portal/lab-reports/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-whiten">
                    <span>
                      <span className="block text-sm font-medium text-black">{r.tests.map((t) => t.name).join(', ')}</span>
                      <span className="text-xs text-body">{r.number} · {fmtDate(r.verifiedAt)}</span>
                    </span>
                    <Badge tone={reportFlag(r).tone}>{reportFlag(r).text}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-body">No reports yet.</p>
          )}
          {h.pendingReports > 0 && (
            <p className="border-t border-stroke px-5 py-3 text-xs text-body">
              {h.pendingReports} test order{h.pendingReports > 1 ? 's are' : ' is'} still in progress. Results appear here once the lab verifies them.
            </p>
          )}
        </Card>

        <Card title="Last visit">
          {h.lastVisit ? (
            <dl className="space-y-2 text-sm">
              <p className="font-medium text-black">
                {fmtDate(h.lastVisit.date)} · {h.lastVisit.doctorName}
              </p>
              <p className="text-body">{h.lastVisit.complaint}</p>
              {h.lastVisit.diagnoses.length > 0 && (
                <p>
                  <span className="text-body">Diagnosis: </span>
                  {h.lastVisit.diagnoses.map((d) => d.description).join(', ')}
                </p>
              )}
              {h.lastVisit.followUpDate && (
                <p>
                  <span className="text-body">Follow-up advised: </span>
                  {fmtDate(h.lastVisit.followUpDate)}
                </p>
              )}
              <Link to="/portal/visits" className="inline-block pt-1 font-medium text-primary hover:underline">
                Visit history
              </Link>
            </dl>
          ) : (
            <p className="text-sm text-body">No visits yet.</p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile to="/portal/book" icon={CalendarDaysIcon} title="Book appointment" text="Choose a doctor and a free time slot." />
        <Tile to="/portal/prescriptions" icon={DocumentTextIcon} title="Prescriptions" text="Medicines your doctors prescribed." />
        <Tile to="/portal/lab-reports" icon={BeakerIcon} title="Lab reports" text="Verified test results to view or print." />
        <Tile to="/portal/bills" icon={ReceiptPercentIcon} title="Bills & receipts" text="Invoices, payments and balance." />
      </div>
    </div>
  );
};

export default PortalHome;
