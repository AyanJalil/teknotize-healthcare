import type { Vitals } from '../types';
import { fmtDateTime } from '../utils/format';

const VitalsSummary = ({ v }: { v?: Vitals }) => {
  if (!v) return <p className="text-sm text-body">No vitals recorded.</p>;
  const items: [string, string | undefined][] = [
    ['Temp', v.temperature !== undefined ? `${v.temperature} °C` : undefined],
    ['Pulse', v.pulse !== undefined ? `${v.pulse} /min` : undefined],
    ['BP', v.systolic ? `${v.systolic}/${v.diastolic ?? '–'} mmHg` : undefined],
    ['RR', v.respRate !== undefined ? `${v.respRate} /min` : undefined],
    ['SpO₂', v.spo2 !== undefined ? `${v.spo2} %` : undefined],
    ['Weight', v.weightKg !== undefined ? `${v.weightKg} kg` : undefined],
    ['Height', v.heightCm !== undefined ? `${v.heightCm} cm` : undefined],
    ['Pain', v.painScore !== undefined ? `${v.painScore}/10` : undefined],
  ];
  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items
          .filter(([, val]) => val)
          .map(([k, val]) => (
            <div key={k} className="rounded-md bg-whiten px-3 py-2">
              <dt className="text-xs text-body">{k}</dt>
              <dd className="text-sm font-semibold tabular-nums text-black">{val}</dd>
            </div>
          ))}
      </dl>
      <p className="mt-2 text-xs text-body">Recorded {fmtDateTime(v.recordedAt)}</p>
    </div>
  );
};

export default VitalsSummary;
