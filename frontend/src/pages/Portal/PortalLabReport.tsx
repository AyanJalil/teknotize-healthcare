import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { PrinterIcon } from '@heroicons/react/24/outline';
import { Badge, Button, Card, EmptyState } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { getMyLabReport } from '../../services/portal';
import { fmtDateTime, label } from '../../utils/format';
import { PortalHeading } from './PortalLayout';
import PrintHeader from './PrintHeader';

const flagTone = { normal: 'green', low: 'amber', high: 'amber', critical: 'red' } as const;

const PortalLabReport = () => {
  const { id = '' } = useParams();
  const { data: r, loading, error } = useAsync(() => getMyLabReport(id), [id]);

  if (loading && !r) return <Loader fullScreen={false} />;
  if (!r) {
    return (
      <Card>
        <EmptyState title={error ?? 'Report not found'}>
          <Link to="/portal/lab-reports" className="font-medium text-primary hover:underline">Back to lab reports</Link>
        </EmptyState>
      </Card>
    );
  }

  return (
    <>
      <PrintHeader title="Laboratory report" />
      <Link to="/portal/lab-reports" className="mb-3 inline-block text-sm font-medium text-primary hover:underline print:hidden">
        ← All lab reports
      </Link>
      <PortalHeading
        title={`Lab report ${r.number}`}
        subtitle={`Verified ${fmtDateTime(r.verifiedAt)} · requested by ${r.doctorName}`}
        actions={
          <Button variant="secondary" onClick={() => window.print()}>
            <PrinterIcon className="h-4 w-4" /> Print / save PDF
          </Button>
        }
      />
      <Card bodyClassName="p-0" className="print:border-0 print:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-stroke bg-whiten/60 text-left text-xs font-semibold uppercase tracking-wide text-body">
                <th className="px-5 py-3">Test</th>
                <th className="px-5 py-3">Result</th>
                <th className="px-5 py-3">Reference range</th>
                <th className="px-5 py-3">Flag</th>
              </tr>
            </thead>
            <tbody>
              {r.tests.map((t) => (
                <tr key={t.testId} className="border-b border-stroke last:border-0 align-top">
                  <td className="px-5 py-3 font-medium text-black">{t.name}</td>
                  <td className={clsx('px-5 py-3 tabular-nums', t.flag && t.flag !== 'normal' ? 'font-semibold text-black' : 'text-black')}>
                    {t.result} {t.unit}
                    {t.comment && <p className="mt-0.5 text-xs font-normal text-body">{t.comment}</p>}
                  </td>
                  <td className="px-5 py-3 text-body">{t.refText}</td>
                  <td className="px-5 py-3">{t.flag && <Badge tone={flagTone[t.flag]}>{label(t.flag)}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-1 border-t border-stroke px-5 py-4 text-xs text-body">
          <p>Sample {r.sampleBarcode ?? '—'} · collected {fmtDateTime(r.collectedAt)}</p>
          {r.revisions.length > 0 && <p>This report was corrected after first release ({r.revisions.length} revision{r.revisions.length > 1 ? 's' : ''}). The values above are the latest.</p>}
          <p>
            A result outside the reference range is not a diagnosis on its own. Please discuss your results with your doctor.
          </p>
        </div>
      </Card>
    </>
  );
};

export default PortalLabReport;
