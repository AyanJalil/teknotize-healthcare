import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, EmptyState, StatusBadge, Tabs } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { getMyVisits } from '../../services/portal';
import { fmtDate, fmtDateTime } from '../../utils/format';
import { PortalHeading } from './PortalLayout';

const PortalVisits = () => {
  const { data, loading } = useAsync(getMyVisits, []);
  const [tab, setTab] = useState('visits');
  if (loading && !data) return <Loader fullScreen={false} />;

  return (
    <>
      <PortalHeading title="Visit history" subtitle="Summaries of your signed consultations and hospital stays." />
      <Tabs
        tabs={[
          { key: 'visits', label: 'Consultations', count: data?.visits.length },
          { key: 'stays', label: 'Hospital stays', count: data?.stays.length },
        ]}
        active={tab}
        onChange={setTab}
      />
      <div className="mt-5 space-y-4">
        {tab === 'visits' &&
          (data?.visits.length ? (
            data.visits.map((v) => (
              <Card
                key={v.id}
                title={
                  <span>
                    {fmtDate(v.date)} <span className="font-normal text-body">· {v.doctorName} · {v.departmentName}</span>
                  </span>
                }
              >
                <dl className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-body">Reason for visit</dt>
                    <dd className="mt-0.5 text-black">{v.complaint || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-body">Diagnosis</dt>
                    <dd className="mt-0.5 text-black">{v.diagnoses.map((d) => d.description).join(', ') || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-body">Doctor's advice</dt>
                    <dd className="mt-0.5 text-black">{v.plan || '—'}</dd>
                  </div>
                  {v.vitals && (
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-body">Vitals</dt>
                      <dd className="mt-0.5 text-black">
                        {[
                          v.vitals.systolic && v.vitals.diastolic && `BP ${v.vitals.systolic}/${v.vitals.diastolic}`,
                          v.vitals.pulse && `Pulse ${v.vitals.pulse}`,
                          v.vitals.temperature && `Temp ${v.vitals.temperature} °C`,
                          v.vitals.spo2 && `SpO₂ ${v.vitals.spo2}%`,
                          v.vitals.weightKg && `Weight ${v.vitals.weightKg} kg`,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </dd>
                    </div>
                  )}
                </dl>
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-stroke pt-3 text-sm">
                  <span className="text-xs text-body">{v.number}</span>
                  {v.followUpDate && <span className="text-black">Follow-up advised: {fmtDate(v.followUpDate)}</span>}
                  {v.hasPrescription && <Link to="/portal/prescriptions" className="font-medium text-primary hover:underline">Prescription</Link>}
                  {v.labReportIds.map((id, i) => (
                    <Link key={id} to={`/portal/lab-reports/${id}`} className="font-medium text-primary hover:underline">
                      Lab report{v.labReportIds.length > 1 ? ` ${i + 1}` : ''}
                    </Link>
                  ))}
                </div>
              </Card>
            ))
          ) : (
            <Card>
              <EmptyState title="No consultations yet." />
            </Card>
          ))}

        {tab === 'stays' &&
          (data?.stays.length ? (
            data.stays.map((s) => (
              <Card
                key={s.id}
                title={
                  <span>
                    {s.wardName} <span className="font-normal text-body">· {s.number}</span>
                  </span>
                }
                actions={<StatusBadge status={s.status} />}
              >
                <p className="text-sm text-black">
                  {fmtDateTime(s.admittedAt)} → {s.dischargedAt ? fmtDateTime(s.dischargedAt) : 'still admitted'} · under {s.doctorName}
                </p>
                <p className="mt-1 text-sm text-body">
                  {s.reason} · {s.diagnosis}
                </p>
                {s.discharge && (
                  <dl className="mt-4 grid grid-cols-1 gap-4 border-t border-stroke pt-4 text-sm md:grid-cols-3">
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-body">Discharge summary</dt>
                      <dd className="mt-0.5 text-black">{s.discharge.summary}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-body">Medicines to take</dt>
                      <dd className="mt-0.5 text-black">{s.discharge.medications || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-body">Instructions</dt>
                      <dd className="mt-0.5 text-black">{s.discharge.instructions || '—'}</dd>
                      {s.discharge.followUpDate && <dd className="mt-1 text-black">Follow-up: {fmtDate(s.discharge.followUpDate)}</dd>}
                    </div>
                  </dl>
                )}
              </Card>
            ))
          ) : (
            <Card>
              <EmptyState title="No hospital stays." />
            </Card>
          ))}
      </div>
    </>
  );
};

export default PortalVisits;
