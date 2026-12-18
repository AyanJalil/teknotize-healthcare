import { Link } from 'react-router-dom';
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { Badge, Card, EmptyState, StatusBadge } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { getMyLabReports } from '../../services/portal';
import { fmtDate, fmtDateTime } from '../../utils/format';
import { PortalHeading } from './PortalLayout';
import { reportFlag } from './portalFormat';

const PortalLabReports = () => {
  const { data, loading } = useAsync(getMyLabReports, []);
  if (loading && !data) return <Loader fullScreen={false} />;

  return (
    <>
      <PortalHeading title="Lab reports" subtitle="Results appear here after the laboratory has checked and verified them." />

      {!!data?.pending.length && (
        <Card title="In progress" className="mb-5" bodyClassName="p-0">
          <ul className="divide-y divide-stroke">
            {data.pending.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-black">{o.tests.map((t) => t.name).join(', ')}</p>
                  <p className="text-xs text-body">{o.number} · ordered {fmtDateTime(o.orderedAt)} by {o.doctorName}</p>
                </div>
                <StatusBadge status={o.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Ready" bodyClassName="p-0">
        {data?.reports.length ? (
          <ul className="divide-y divide-stroke">
            {data.reports.map((r) => {
              const flag = reportFlag(r);
              return (
                <li key={r.id}>
                  <Link to={`/portal/lab-reports/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-whiten">
                    <div>
                      <p className="text-sm font-medium text-black">{r.tests.map((t) => t.name).join(', ')}</p>
                      <p className="text-xs text-body">
                        {r.number} · {fmtDate(r.verifiedAt)} · {r.doctorName}
                      </p>
                    </div>
                    <span className="flex items-center gap-2">
                      <Badge tone={flag.tone}>{flag.text}</Badge>
                      <ChevronRightIcon className="h-4 w-4 text-body" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No reports yet." />
        )}
      </Card>
    </>
  );
};

export default PortalLabReports;
