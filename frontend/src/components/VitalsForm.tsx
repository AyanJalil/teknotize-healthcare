import { useState } from 'react';
import type { VitalsInput } from '../types';
import { Button, Input } from './ui';

type Numeric = Exclude<keyof VitalsInput, 'patientId' | 'encounterId' | 'admissionId'>;

const FIELDS: { key: Numeric; label: string; step?: string; min: number; max: number }[] = [
  { key: 'temperature', label: 'Temp (°C)', step: '0.1', min: 30, max: 45 },
  { key: 'pulse', label: 'Pulse (/min)', min: 20, max: 250 },
  { key: 'systolic', label: 'BP systolic', min: 50, max: 260 },
  { key: 'diastolic', label: 'BP diastolic', min: 30, max: 160 },
  { key: 'respRate', label: 'Resp. rate (/min)', min: 5, max: 60 },
  { key: 'spo2', label: 'SpO₂ (%)', min: 50, max: 100 },
  { key: 'heightCm', label: 'Height (cm)', min: 30, max: 250 },
  { key: 'weightKg', label: 'Weight (kg)', step: '0.1', min: 1, max: 300 },
  { key: 'painScore', label: 'Pain (0–10)', min: 0, max: 10 },
];

/** Shared by OPD encounters and ward nursing. Values are checked for plausible ranges. */
const VitalsForm = ({ onSubmit, submitLabel = 'Save vitals' }: { onSubmit: (v: VitalsInput) => Promise<unknown>; submitLabel?: string }) => {
  const [values, setValues] = useState<Partial<Record<Numeric, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<Numeric, string>>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const out: Partial<VitalsInput> = {};
    const errs: typeof errors = {};
    FIELDS.forEach((f) => {
      const raw = values[f.key];
      if (raw === undefined || raw === '') return;
      const n = Number(raw);
      if (Number.isNaN(n) || n < f.min || n > f.max) errs[f.key] = `${f.min}–${f.max}`;
      else out[f.key] = n;
    });
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (!Object.keys(out).length) {
      setErrors({ temperature: 'Enter at least one reading' });
      return;
    }
    setBusy(true);
    try {
      // onSubmit resolves false (or throws) when the save failed: keep the values.
      if ((await onSubmit(out as VitalsInput)) !== false) setValues({});
    } catch {
      /* caller already showed the error */
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {FIELDS.map((f) => (
          <Input
            key={f.key}
            label={f.label}
            type="number"
            step={f.step ?? '1'}
            inputMode="decimal"
            value={values[f.key] ?? ''}
            error={errors[f.key]}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
          />
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
};

export default VitalsForm;
