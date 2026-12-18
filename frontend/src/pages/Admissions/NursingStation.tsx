import { Link } from 'react-router-dom';
import { isBefore } from 'date-fns';
import type { MedicationAdministration } from '../../types';
import { Card, EmptyState, PageHeader, StatusBadge } from '../../components/ui';
import { getAdmission, getAdmissions } from '../../services/admissions';
import useAsync from '../../hooks/useAsync';
import useLookups from '../../store/lookupStore';
import { fmtTime } from '../../utils/format';
import { MarActions } from './AdmissionDetail';

/** Ward round view: every current inpatient with today's due doses. */
const NursingStation = () => {
  const { wardName } = useLookups();
  const { data, loading, reload } = useAsync(async () => {
    const list = await getAdmissions({ status: 'admitted', pageSize: 200 });
    return Promise.all(list.items.map((a) => getAdmission(a.id).then((b) => ({ ...b, patient: a.patient }))));
  }, []);

  const overdue = (m: MedicationAdministration) => m.status === 'due' && isBefore(new Date(m.dueAt), new Date());

  return (
    <>
      <PageHeader title="Nursing station" subtitle="Current inpatients and their medication due today." />
      {loading && !data && <p className="text-sm text-body">Loading…</p>}
      {data && !data.length && <Card><EmptyState title="No inpatients right now." /></Card>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {data?.map(({ admission: a, mar, vitals, notes, patient }) => {
          const today = new Date().toDateString();
          const doses = mar.filter((m) => new Date(m.dueAt).toDateString() === today);
          const lastV = vitals[0];
          const escalations = notes.filter((n) => n.type === 'escalation').length;
          return (
            <Card
              key={a.id}
              title={
                <Link to={`/admissions/${a.id}`} className="hover:text-primary">
                  {patient?.name} <span className="font-normal text-body">· {wardName(a.wardId)}</span>
                </Link>
              }
              actions={escalations > 0 && <span className="text-xs font-semibold text-danger">{escalations} escalation(s)</span>}
            >
              <p className="text-sm text-body">{a.diagnosis || a.reason}</p>
              <p className="mt-1 text-xs text-body">
                Last vitals: {lastV ? `${fmtTime(lastV.recordedAt)} — T ${lastV.temperature ?? '–'} °C, P ${lastV.pulse ?? '–'}, BP ${lastV.systolic ?? '–'}/${lastV.diastolic ?? '–'}, SpO₂ ${lastV.spo2 ?? '–'}%` : 'none recorded'}
              </p>
              <ul className="mt-4 divide-y divide-stroke rounded-md border border-stroke">
                {doses.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="text-sm">
                      <span className={overdue(m) ? 'font-semibold text-danger' : 'font-medium'}>{fmtTime(m.dueAt)}</span> · {m.medicineName} {m.dose} {m.route}
                      {overdue(m) && <span className="ml-2 text-xs font-semibold text-danger">Overdue</span>}
                    </span>
                    {m.status === 'due' ? <MarActions m={m} onDone={reload} /> : <StatusBadge status={m.status} />}
                  </li>
                ))}
                {!doses.length && <li className="px-3 py-3 text-sm text-body">No doses scheduled today.</li>}
              </ul>
            </Card>
          );
        })}
      </div>
    </>
  );
};

export default NursingStation;
