import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthShell, { PATIENT_ASIDE } from '../Authentication/AuthShell';
import { Button, Input } from '../../components/ui';
import { getDemoPortalLogins, portalLogin } from '../../services/portal';
import { DEMO } from '../../services/config';
import usePortalStore from '../../store/portalStore';

const PortalLogin = () => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const login = usePortalStore((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { notice?: string } | null;
  const [demo, setDemo] = useState<{ mrn: string; name: string; phone: string }[]>([]);
  useEffect(() => {
    if (DEMO) getDemoPortalLogins().then(setDemo).catch(() => setDemo([]));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { me, token } = await portalLogin(identifier, password);
      login(me, token);
      // Always land on the portal home, never a page left open by another patient.
      navigate('/portal', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Patient sign in" subtitle="Use the mobile number or MRN you registered with." aside={PATIENT_ASIDE}>
      <form onSubmit={submit} className="space-y-5">
        {state?.notice && !error && (
          <div role="status" className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
            {state.notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
        <Input
          label="Mobile number or MRN"
          autoComplete="username"
          required
          placeholder="0300-1234567 or MRN-00012"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <Input label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex justify-end">
          <Link to="/portal/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" loading={busy} className="w-full">
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-body">
        New here?{' '}
        <Link to="/portal/register" className="font-medium text-primary hover:underline">
          Create your account
        </Link>
      </p>

      {DEMO && demo.length > 0 && (
        <div className="mt-8 rounded-lg border border-stroke bg-white p-4">
          <p className="text-sm font-medium text-black">Demo patients</p>
          <p className="mt-0.5 text-xs text-body">
            Synthetic records. Password: <code className="rounded bg-whiten px-1">demo123</code>. Pick one to fill the form.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {demo.map((d) => (
              <button
                key={d.mrn}
                type="button"
                onClick={() => {
                  setIdentifier(d.mrn);
                  setPassword('demo123');
                }}
                className="rounded-md border border-stroke px-3 py-2 text-left text-xs hover:border-primary hover:bg-primary-50"
              >
                <span className="block font-medium text-black">{d.name}</span>
                <span className="text-body">{d.mrn} · {d.phone}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="mt-8 text-center text-xs text-body">
        Hospital staff?{' '}
        <Link to="/auth/signin" className="font-medium text-primary hover:underline">
          Staff sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export default PortalLogin;
