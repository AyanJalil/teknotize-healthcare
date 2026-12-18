import { Link } from 'react-router-dom';
import { ExclamationTriangleIcon } from '@heroicons/react/24/solid';
import type { Patient } from '../types';
import { age, fmtDate, label } from '../utils/format';

/** Identity strip shown on every clinical screen, with allergy/alert banner. */
const PatientBanner = ({ patient, extra }: { patient: Patient; extra?: React.ReactNode }) => (
  <div className="mb-5 rounded-lg border border-stroke bg-white shadow-card">
    <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-50 text-base font-semibold text-primary-800">
          {patient.firstName[0]}
          {patient.lastName[0]}
        </span>
        <div>
          <Link to={`/patients/${patient.id}`} className="text-base font-semibold text-black hover:text-primary">
            {patient.firstName} {patient.lastName}
          </Link>
          <p className="text-xs text-body">{patient.mrn}</p>
        </div>
      </div>
      <div className="text-sm">
        <span className="text-body">Age / Sex: </span>
        {age(patient.dob)} / {label(patient.sex)}
      </div>
      <div className="text-sm">
        <span className="text-body">DOB: </span>
        {fmtDate(patient.dob)}
      </div>
      {patient.bloodGroup && (
        <div className="text-sm">
          <span className="text-body">Blood: </span>
          {patient.bloodGroup}
        </div>
      )}
      {extra}
    </div>
    {(patient.allergies.length > 0 || patient.alerts.length > 0) && (
      <div className="flex flex-wrap items-center gap-2 border-t border-red-100 bg-red-50 px-5 py-2.5 text-sm text-red-800">
        <ExclamationTriangleIcon className="h-4 w-4 shrink-0" aria-hidden />
        {patient.allergies.length > 0 && (
          <span>
            <strong>Allergies:</strong>{' '}
            {patient.allergies.map((a) => `${a.substance} (${a.severity}, ${a.reaction})`).join('; ')}
          </span>
        )}
        {patient.alerts.length > 0 && (
          <span>
            <strong>Alerts:</strong> {patient.alerts.join(', ')}
          </span>
        )}
      </div>
    )}
    {patient.allergies.length === 0 && (
      <div className="border-t border-stroke px-5 py-2 text-xs text-body">No known allergies recorded</div>
    )}
  </div>
);

export default PatientBanner;
