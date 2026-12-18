import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell, { PATIENT_ASIDE } from '../Authentication/AuthShell';
import { Button, Input } from '../../components/ui';
import CodeStep from './CodeStep';
import { MIN_PASSWORD, forgotStart, forgotVerify, type CodeSent } from '../../services/portal';

const PortalForgotPassword = () => {
  const [identifier, setIdentifier] = useState('');
  const [sent, setSent] = useState<(CodeSent & { message: string }) | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const start = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setBusy(true);
    try {
      setSent(await forgotStart(identifier));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (code: string) => {
    if (!sent) return;
    setError('');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const r = await forgotVerify(sent.requestId, code, password);
      navigate('/portal/login', { replace: true, state: { notice: r.message } });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle={sent ? sent.message : 'Enter the mobile number or MRN of your account.'}
      aside={PATIENT_ASIDE}
    >
      {sent ? (
        <CodeStep
          sent={sent}
          busy={busy}
          error={error}
          submitLabel="Set new password"
          onVerify={verify}
          onBack={() => {
            setSent(null);
            setError('');
          }}
          onResend={() => start()}
        >
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD}
            hint={`At least ${MIN_PASSWORD} characters, with letters and numbers.`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Input label="Confirm new password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </CodeStep>
      ) : (
        <form onSubmit={start} className="space-y-5">
          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}
          <Input label="Mobile number or MRN" required autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
          <Button type="submit" loading={busy} className="w-full">
            Send verification code
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-body">
        <Link to="/portal/login" className="font-medium text-primary hover:underline">
          ← Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export default PortalForgotPassword;
