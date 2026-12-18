import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { Patient, PatientRef } from '../types';
import { getPatients } from '../services/patients';
import useDebounce from '../hooks/useDebounce';
import { age, sexShort } from '../utils/format';

interface Props {
  value?: PatientRef | null;
  onChange: (p: PatientRef | null) => void;
  label?: string;
  required?: boolean;
}

const toRef = (p: Patient): PatientRef => ({ id: p.id, mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, sex: p.sex, dob: p.dob });

/** Search by MRN, phone or name and pick one patient. */
const PatientPicker = ({ value, onChange, label = 'Patient', required }: Props) => {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounce(q, 250);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    getPatients({ search: debounced, pageSize: 8 })
      .then((r) => alive && setResults(r.items))
      .catch(() => alive && setResults([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [debounced, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  return (
    <div className="flex flex-col gap-1.5" ref={box}>
      <span className="text-sm font-medium text-black">
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </span>
      {value ? (
        <div className="flex h-10 items-center justify-between rounded-md border border-primary/40 bg-primary-50 px-3 text-sm">
          <span>
            <span className="font-medium text-black">{value.name}</span>
            <span className="ml-2 text-body">
              {value.mrn} · {age(value.dob)} {sexShort(value.sex)}
            </span>
          </span>
          <button type="button" onClick={() => onChange(null)} className="text-xs font-medium text-primary hover:underline">
            Change
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Search MRN, phone or name"
            className="h-10 w-full rounded-md border border-stroke px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
          {open && (
            <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-stroke bg-white py-1 shadow-default">
              {loading && <li className="px-3 py-2 text-sm text-body">Searching…</li>}
              {!loading && !results.length && <li className="px-3 py-2 text-sm text-body">No patients found</li>}
              {!loading &&
                results.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(toRef(p));
                        setOpen(false);
                        setQ('');
                      }}
                      className={clsx('flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-primary-50')}
                    >
                      <span className="font-medium text-black">
                        {p.firstName} {p.lastName}
                      </span>
                      <span className="text-xs text-body">
                        {p.mrn} · {p.phone}
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default PatientPicker;
