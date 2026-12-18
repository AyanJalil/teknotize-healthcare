import { useEffect, useState } from 'react';
import usePortalStore from '../../store/portalStore';
import { usePortalInfo } from './PortalLayout';
import { fmtDateTime } from '../../utils/format';

/** Letterhead that appears only on paper (print / save as PDF). */
const PrintHeader = ({ title }: { title: string }) => {
  const me = usePortalStore((s) => s.me);
  const info = usePortalInfo();
  return (
    <div className="mb-4 hidden border-b border-black pb-3 print:block">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-lg font-bold">{info?.facilityName}</p>
          <p className="text-xs">{info?.address} · {info?.phone}</p>
        </div>
        <div className="text-right text-xs">
          <p className="text-base font-semibold">{title}</p>
          <p>Printed {fmtDateTime(new Date().toISOString())}</p>
        </div>
      </div>
      <p className="mt-2 text-sm">
        Patient: <span className="font-semibold">{me?.name}</span> · MRN {me?.mrn}
      </p>
    </div>
  );
};

/**
 * Print a single card out of a list: the others get `print:hidden` while the
 * browser's print dialog is open.
 */
export function usePrintOne() {
  const [printId, setPrintId] = useState<string | null>(null);
  useEffect(() => {
    if (!printId) return;
    const done = () => setPrintId(null);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printId]);
  return {
    print: setPrintId,
    hiddenFor: (id: string) => (printId && printId !== id ? 'print:hidden' : ''),
  };
}

export default PrintHeader;
