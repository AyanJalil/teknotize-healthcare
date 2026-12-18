import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import type { Admission, Bed, BedStatus } from '../../types';
import { Button, Card, Modal, PageHeader } from '../../components/ui';
import { getAdmissions, getBeds, setBedStatus } from '../../services/admissions';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { label, money } from '../../utils/format';

const TILE: Record<BedStatus, string> = {
  available: 'border-green-300 bg-green-50 text-green-900',
  occupied: 'border-red-300 bg-red-50 text-red-900',
  cleaning: 'border-amber-300 bg-amber-50 text-amber-900',
  blocked: 'border-slate-300 bg-slate-100 text-slate-600',
};

const BedMap = () => {
  const { wards } = useLookups();
  const { can } = usePermission();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<Bed | null>(null);
  const { data, reload } = useAsync(async () => {
    const [beds, adm] = await Promise.all([getBeds(), getAdmissions({ status: 'admitted', pageSize: 500 })]);
    return { beds, admissions: adm.items };
  }, []);

  const byId = new Map<string, Admission>((data?.admissions ?? []).map((a) => [a.id, a]));
  const beds = data?.beds ?? [];
  const count = (s: BedStatus) => beds.filter((b) => b.status === s).length;

  const change = async (status: Exclude<BedStatus, 'occupied'>) => {
    if (!selected) return;
    try {
      await setBedStatus(selected.id, status);
      toastSuccess(`Bed ${selected.number} is now ${status}`);
      setSelected(null);
      reload();
    } catch (e) {
      toastError(e);
    }
  };

  return (
    <>
      <PageHeader title="Ward & bed map" subtitle="Click an occupied bed to open the stay; click any other bed to change its status." />
      <div className="mb-6 flex flex-wrap gap-3 text-sm">
        {(['available', 'occupied', 'cleaning', 'blocked'] as BedStatus[]).map((s) => (
          <span key={s} className={clsx('flex items-center gap-2 rounded-md border px-3 py-1.5', TILE[s])}>
            <span className="font-semibold tabular-nums">{count(s)}</span> {label(s)}
          </span>
        ))}
      </div>
      <div className="space-y-6">
        {wards.map((w) => {
          const wb = beds.filter((b) => b.wardId === w.id);
          return (
            <Card key={w.id} title={`${w.name} · ${w.floor} floor`} actions={<span className="text-sm text-body">{wb.filter((b) => b.status === 'available').length} of {wb.length} free · {money(w.dailyRate)}/day</span>}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
                {wb.map((b) => {
                  const adm = b.admissionId ? byId.get(b.admissionId) : undefined;
                  return (
                    <button
                      key={b.id}
                      onClick={() => (b.status === 'occupied' && adm ? navigate(`/admissions/${adm.id}`) : can('admissions.manage') && setSelected(b))}
                      className={clsx('flex min-h-[84px] flex-col items-start rounded-md border p-3 text-left transition hover:shadow-default', TILE[b.status])}
                    >
                      <span className="text-base font-semibold">{b.number}</span>
                      <span className="text-xs font-medium">{label(b.status)}</span>
                      {adm && <span className="mt-1 line-clamp-1 text-xs">{adm.patient?.name}</span>}
                    </button>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Bed ${selected?.number}`} description={`Currently ${selected?.status}`} size="sm">
        <div className="grid grid-cols-1 gap-2">
          {(['available', 'cleaning', 'blocked'] as const)
            .filter((s) => s !== selected?.status)
            .map((s) => (
              <Button key={s} variant="secondary" onClick={() => change(s)}>
                Mark as {s}
              </Button>
            ))}
        </div>
      </Modal>
    </>
  );
};

export default BedMap;
