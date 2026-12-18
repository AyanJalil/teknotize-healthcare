import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from './AuthShell';
import { Button, Input } from '../../components/ui';
import { login } from '../../services/auth';
import { DEMO } from '../../services/config';
import useStore from '../../store/store';
import useLookups from '../../store/lookupStore';
import { ROLE_LABELS } from '../../constants/permissions';
import type { Role } from '../../types';

const DEMO_ACCOUNTS: { email: string; role: Role }[] = [
  { email: 'owner@demo.health', role: 'super_admin' },
  { email: 'admin@demo.health', role: 'admin' },
  { email: 'reception@demo.health', role: 'receptionist' },
  { email: 'doctor@demo.health', role: 'doctor' },
  { email: 'nurse@demo.health', role: 'nurse' },
  { email: 'lab@demo.health', role: 'lab_tech' },
  { email: 'pharmacy@demo.health', role: 'pharmacist' },
  { email: 'accounts@demo.health', role: 'accountant' },
  { email: 'inventory@demo.health', role: 'inventory_officer' },
];

const SignIn = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const storeLogin = useStore((s) => s.login);
  const loadLookups = useLookups((s) => s.load);
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { user, token } = await login(email, password);
      storeLogin(user, token);
      await loadLookups(true);
      // Always land on the home page: a page left open by a previous user may be off-limits to this role.
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Use your staff account to continue.">
      <form onSubmit={submit} className="space-y-5">
        {error && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
        <Input label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex justify-end">
          <Link to="/auth/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" loading={busy} className="w-full">
          Sign in
        </Button>
      </form>

      {DEMO && (
        <div className="mt-8 rounded-lg border border-stroke bg-white p-4">
          <p className="text-sm font-medium text-black">Demo accounts</p>
          <p className="mt-0.5 text-xs text-body">
            Password for all: <code className="rounded bg-whiten px-1">demo123</code>. Pick a role to fill the form.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                onClick={() => {
                  setEmail(a.email);
                  setPassword('demo123');
                }}
                className="rounded-md border border-stroke px-2 py-1.5 text-left text-xs text-black hover:border-primary hover:bg-primary-50"
              >
                {ROLE_LABELS[a.role]}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="mt-8 text-center text-sm text-body">
        Are you a patient?{' '}
        <Link to="/portal/login" className="font-medium text-primary hover:underline">
          Go to the patient portal
        </Link>
      </p>
    </AuthShell>
  );
};

export default SignIn;
