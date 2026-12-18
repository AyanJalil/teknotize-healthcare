import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { IdentificationIcon, UserPlusIcon } from '@heroicons/react/24/outline';
import AuthShell, { PATIENT_ASIDE } from '../Authentication/AuthShell';
import { Button, Input, Select } from '../../components/ui';
import CodeStep from './CodeStep';
import { MIN_PASSWORD, registerStart, registerVerify, type CodeSent, type RegisterInput } from '../../services/portal';
import usePortalStore from '../../store/portalStore';
import { todayYmd } from '../../utils/format';
import type { Sex } from '../../types';

type Mode = 'existing' | 'new';

const empty = {
  mrn: '',
  firstName: '',
  lastName: '',
  dob: '',
  sex: 'female' as Sex,
  phone: '',
  cnic: '',
  email: '',
  city: '',
  address: '',
  password: '',
  confirm: '',
};

const PortalRegister = () => {
  const [mode, setMode] = useState<Mode | null>(null);
  const [f, setF] = useState(empty);
  const [consent, setConsent] = useState(false);
  const [sent, setSent] = useState<CodeSent | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const login = usePortalStore((s) => s.login);
  const navigate = useNavigate();

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const input = (): RegisterInput =>
    mode === 'existing'
      ? { mode: 'existing', mrn: f.mrn, phone: f.phone, dob: f.dob, password: f.password }
      : {
          mode: 'new',
          firstName: f.firstName,
          lastName: f.lastName,
          dob: f.dob,
          sex: f.sex,
          phone: f.phone,
          cnic: f.cnic || undefined,
          email: f.email || undefined,
          city: f.city,
          address: f.address,
          password: f.password,
        };

  const start = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    if (f.password !== f.confirm) return setError('The two passwords do not match.');
    if (!consent) return setError('Please agree to the terms to continue.');
    setBusy(true);
    try {
      setSent(await registerStart(input()));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (code: string) => {
    if (!sent) return;
    setError('');
    setBusy(true);
    try {
      const { me, token } = await registerVerify(sent.requestId, code);
      login(me, token);
      navigate('/portal', { replace: true, state: { welcome: true } });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const errorBox = error && (
    <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {error}
    </div>
  );

  const passwordFields = (
    <>
      <Input
        label="Create password"
        type="password"
        autoComplete="new-password"
        required
        minLength={MIN_PASSWORD}
        hint={`At least ${MIN_PASSWORD} characters, with letters and numbers.`}
        value={f.password}
        onChange={set('password')}
      />
      <Input label="Confirm password" type="password" autoComplete="new-password" required value={f.confirm} onChange={set('confirm')} />
      <label className="flex items-start gap-2.5 text-sm text-body">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-stroke accent-primary" />
        <span>
          I agree that the hospital may keep my health record electronically and show it to me through this portal. I will keep my password private.
        </span>
      </label>
    </>
  );

  return (
    <AuthShell
      title={sent ? 'Verify your mobile' : 'Create your account'}
      subtitle={sent ? undefined : 'Book appointments and see your records online.'}
      aside={PATIENT_ASIDE}
    >
      {sent ? (
        <CodeStep
          sent={sent}
          busy={busy}
          error={error}
          submitLabel="Verify and create account"
          onVerify={verify}
          onBack={() => {
            setSent(null);
            setError('');
          }}
          onResend={() => start()}
        />
      ) : !mode ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-black">Have you visited our hospital before?</p>
          {(
            [
              { key: 'existing', icon: IdentificationIcon, title: 'Yes, I have visited before', text: 'Link your existing record with your MRN (on your patient card or receipt).' },
              { key: 'new', icon: UserPlusIcon, title: 'No, I am new here', text: 'Register as a new patient. You will get your MRN right away.' },
            ] as const
          ).map(({ key, icon: Icon, title, text }) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className="flex w-full items-start gap-3 rounded-lg border border-stroke bg-white p-4 text-left transition hover:border-primary hover:bg-primary-50/40"
            >
              <span className="rounded-md bg-primary-50 p-2 text-primary-700">
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-black">{title}</span>
                <span className="mt-0.5 block text-sm text-body">{text}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <form onSubmit={start} className="space-y-4">
          <button type="button" onClick={() => { setMode(null); setError(''); }} className="text-sm font-medium text-body hover:text-black">
            ← {mode === 'existing' ? 'I have visited before' : 'New patient'} · change
          </button>
          {errorBox}
          {mode === 'existing' ? (
            <>
              <Input label="MRN" required placeholder="MRN-00012" value={f.mrn} onChange={set('mrn')} hint="Printed on your patient card and receipts." />
              <Input label="Mobile number on your record" required type="tel" autoComplete="tel" placeholder="0300-1234567" value={f.phone} onChange={set('phone')} />
              <Input label="Date of birth" required type="date" max={todayYmd()} value={f.dob} onChange={set('dob')} />
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Input label="First name" required autoComplete="given-name" value={f.firstName} onChange={set('firstName')} />
                <Input label="Last name" required autoComplete="family-name" value={f.lastName} onChange={set('lastName')} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Date of birth" required type="date" max={todayYmd()} value={f.dob} onChange={set('dob')} />
                <Select label="Sex" required value={f.sex} onChange={set('sex')}>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </Select>
              </div>
              <Input label="Mobile number" required type="tel" autoComplete="tel" placeholder="0300-1234567" value={f.phone} onChange={set('phone')} hint="You will sign in with this number." />
              <div className="grid grid-cols-2 gap-3">
                <Input label="CNIC" placeholder="35202-1234567-1" value={f.cnic} onChange={set('cnic')} />
                <Input label="Email" type="email" autoComplete="email" value={f.email} onChange={set('email')} />
              </div>
              <div className="grid grid-cols-[1fr_2fr] gap-3">
                <Input label="City" required autoComplete="address-level2" value={f.city} onChange={set('city')} />
                <Input label="Address" autoComplete="street-address" value={f.address} onChange={set('address')} />
              </div>
            </>
          )}
          {passwordFields}
          <Button type="submit" loading={busy} className="w-full">
            Send verification code
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-body">
        Already have an account?{' '}
        <Link to="/portal/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export default PortalRegister;
