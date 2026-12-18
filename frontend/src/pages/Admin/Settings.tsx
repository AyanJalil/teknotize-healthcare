import { useEffect, useState } from 'react';
import type { FacilitySettings } from '../../types';
import { Button, Card, ConfirmDialog, Input, PageHeader } from '../../components/ui';
import { getSettings, resetDemoData, saveSettings } from '../../services/admin';
import { DEMO, USE_MOCK } from '../../services/config';
import useStore from '../../store/store';
import { toastError, toastSuccess } from '../../hooks/fireToast';

const Settings = () => {
  const [s, setS] = useState<FacilitySettings>();
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const logout = useStore((x) => x.logout);

  useEffect(() => {
    getSettings().then(setS).catch(toastError);
  }, []);

  if (!s) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      setS(await saveSettings(s));
      toastSuccess('Settings saved');
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Facility profile, localization and numbering." />
      <form onSubmit={save} className="space-y-6">
        <Card title="Facility profile">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input label="Facility name" required value={s.facilityName} onChange={(e) => setS({ ...s, facilityName: e.target.value })} />
            <Input label="Phone" value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} />
            <Input label="Email" type="email" value={s.email} onChange={(e) => setS({ ...s, email: e.target.value })} />
            <Input label="Address" value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} />
          </div>
        </Card>
        <Card title="Localization & billing">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Input label="Currency" value={s.currency} onChange={(e) => setS({ ...s, currency: e.target.value })} />
            <Input label="Time zone" value={s.timezone} onChange={(e) => setS({ ...s, timezone: e.target.value })} />
            <Input label="Tax rate (%)" type="number" min={0} max={100} step="0.1" value={s.taxRate} onChange={(e) => setS({ ...s, taxRate: Number(e.target.value) })} />
          </div>
        </Card>
        <Card title="Numbering sequences">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Input label="MRN prefix" hint="e.g. MRN-00046" value={s.mrnPrefix} onChange={(e) => setS({ ...s, mrnPrefix: e.target.value })} />
            <Input label="Invoice prefix" value={s.invoicePrefix} onChange={(e) => setS({ ...s, invoicePrefix: e.target.value })} />
          </div>
        </Card>
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>Save settings</Button>
        </div>
      </form>

      {DEMO && (
        <Card title="Demo data" className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl text-sm text-body">
              {USE_MOCK ? 'This browser runs on synthetic demo data stored locally.' : 'This demo server runs on synthetic data.'} Resetting restores the original sample hospital and signs you out.
            </p>
            <Button variant="danger" onClick={() => setResetOpen(true)}>Reset demo data</Button>
          </div>
        </Card>
      )}
      <ConfirmDialog
        open={resetOpen}
        title="Reset all demo data?"
        message={USE_MOCK ? 'Every change made in this browser is lost.' : 'Every change made on this demo server is lost, for everyone using it.'}
        confirmLabel="Reset"
        danger
        onConfirm={async () => {
          await resetDemoData();
          logout();
          window.location.href = '/auth/signin';
        }}
        onClose={() => setResetOpen(false)}
      />
    </>
  );
};

export default Settings;
