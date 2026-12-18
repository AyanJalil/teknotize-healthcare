import { PrinterIcon } from '@heroicons/react/24/outline';
import { Badge, Button, Card, EmptyState, StatusBadge } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { getMyPrescriptions } from '../../services/portal';
import { fmtDate } from '../../utils/format';
import { PortalHeading } from './PortalLayout';
import PrintHeader, { usePrintOne } from './PrintHeader';

const PortalPrescriptions = () => {
  const { data, loading } = useAsync(getMyPrescriptions, []);
  const { print, hiddenFor } = usePrintOne();

  if (loading && !data) return <Loader fullScreen={false} />;

  return (
    <>
      <PrintHeader title="Prescription" />
      <PortalHeading
        title="Prescriptions"
        subtitle="Medicines prescribed at your visits. Take them only as your doctor advised; do not change doses on your own."
      />
      {!data?.length ? (
        <Card>
          <EmptyState title="No prescriptions yet." />
        </Card>
      ) : (
        <div className="space-y-4">
          {data.map((rx) => (
            <Card
              key={rx.id}
              className={`${hiddenFor(rx.id)} print:border-0 print:shadow-none`}
              title={
                <span>
                  {fmtDate(rx.createdAt)} <span className="font-normal text-body">· {rx.doctorName}</span>
                </span>
              }
              actions={
                <>
                  <StatusBadge status={rx.status} />
                  <Button size="sm" variant="ghost" className="print:hidden" onClick={() => print(rx.id)}>
                    <PrinterIcon className="h-4 w-4" /> Print
                  </Button>
                </>
              }
            >
              <p className="mb-3 text-xs text-body">
                {rx.number} · visit {rx.encounterNumber}
                {rx.diagnoses.length > 0 && ` · ${rx.diagnoses.map((d) => d.description).join(', ')}`}
              </p>
              <ul className="divide-y divide-stroke rounded-md border border-stroke">
                {rx.items.map((i, k) => (
                  <li key={k} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-black">{i.medicineName}</p>
                      <p className="mt-0.5 text-sm text-black">
                        {i.dose} · {i.route} · {i.frequency} · for {i.durationDays} day{i.durationDays > 1 ? 's' : ''}
                      </p>
                      {i.instructions && <p className="mt-0.5 text-sm text-body">{i.instructions}</p>}
                    </div>
                    <div className="text-right text-xs text-body">
                      <p>Qty {i.quantity}</p>
                      {i.dispensedQty >= i.quantity ? (
                        <Badge tone="green" className="mt-1">Collected</Badge>
                      ) : i.dispensedQty > 0 ? (
                        <Badge tone="amber" className="mt-1">{i.dispensedQty} collected</Badge>
                      ) : (
                        <Badge tone="blue" className="mt-1">Not collected</Badge>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {rx.status !== 'dispensed' && (
                <p className="mt-3 text-xs text-body print:hidden">Show this at the hospital pharmacy to collect the remaining medicines.</p>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
};

export default PortalPrescriptions;
