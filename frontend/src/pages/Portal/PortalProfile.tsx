import { useEffect, useState } from 'react';
import { Button, Card, InfoRow, Input } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { MIN_PASSWORD, changeMyPassword, getMyProfile, updateMyProfile, type PortalProfileInput } from '../../services/portal';
import { age, fmtDate, fmtDateTime, label } from '../../utils/format';
import { PortalHeading } from './PortalLayout';

const PasswordCard = () => {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return toastError('The two new passwords do not match.');
    setBusy(true);
    try {
      const r = await changeMyPassword(cur, next);
      toastSuccess(r.message);
      setCur('');
      setNext('');
      setConfirm('');
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Change password">
      <form onSubmit={submit} className="space-y-4">
        <Input label="Current password" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} />
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          hint={`At least ${MIN_PASSWORD} characters, with letters and numbers.`}
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
        <Input label="Confirm new password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>Change password</Button>
        </div>
      </form>
    </Card>
  );
};

const PortalProfile = () => {
  const { data, loading, setData } = useAsync(getMyProfile, []);
  const [form, setForm] = useState<PortalProfileInput | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) {
      const p = data.patient;
      setForm({ email: p.email ?? '', address: p.address, city: p.city, emergencyContact: { ...p.emergencyContact } });
    }
  }, [data]);

  if ((loading && !data) || !data || !form) return <Loader fullScreen={false} />;
  const p = data.patient;
  const ec = form.emergencyContact;
  const setEc = (k: keyof typeof ec) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, emergencyContact: { ...ec, [k]: e.target.value } });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const patient = await updateMyProfile(form);
      setData({ ...data, patient });
      toastSuccess('Contact details saved');
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PortalHeading title="My profile" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Personal details">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <InfoRow label="Name">{`${p.firstName} ${p.lastName}`}</InfoRow>
              <InfoRow label="MRN">{p.mrn}</InfoRow>
              <InfoRow label="Date of birth">{`${fmtDate(p.dob)} (${age(p.dob)})`}</InfoRow>
              <InfoRow label="Sex">{label(p.sex)}</InfoRow>
              <InfoRow label="Mobile (sign-in)">{p.phone}</InfoRow>
              <InfoRow label="CNIC">{p.cnic}</InfoRow>
              <InfoRow label="Blood group">{p.bloodGroup}</InfoRow>
            </dl>
            <p className="mt-4 text-xs text-body">
              To correct your name, date of birth, mobile number or CNIC, please visit the reception desk with your CNIC.
            </p>
          </Card>

          <Card title="Contact details">
            <form onSubmit={save} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input label="Email" type="email" autoComplete="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <Input label="City" required autoComplete="address-level2" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </div>
              <Input label="Address" autoComplete="street-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              <p className="pt-2 text-sm font-semibold text-black">Emergency contact</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input label="Name" value={ec.name} onChange={setEc('name')} />
                <Input label="Relation" value={ec.relation} onChange={setEc('relation')} placeholder="e.g. Spouse" />
                <Input label="Phone" type="tel" value={ec.phone} onChange={setEc('phone')} />
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={busy}>Save contact details</Button>
              </div>
            </form>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Allergies on record">
            {p.allergies.length ? (
              <ul className="space-y-2 text-sm">
                {p.allergies.map((a, i) => (
                  <li key={i}>
                    <span className="font-medium text-black">{a.substance}</span>
                    <span className="text-body"> — {a.reaction}, {a.severity}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-body">No known allergies recorded.</p>
            )}
            <p className="mt-3 text-xs text-body">Only your doctor or nurse can change this. Tell them at your next visit if anything is missing.</p>
          </Card>
          <PasswordCard />
          <Card title="Account">
            <dl className="space-y-3">
              <InfoRow label="Online account since">{fmtDate(data.account.createdAt)}</InfoRow>
              <InfoRow label="Last sign-in">{fmtDateTime(data.account.lastLoginAt)}</InfoRow>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
};

export default PortalProfile;
