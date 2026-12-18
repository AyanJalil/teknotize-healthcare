import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AuthShell from './AuthShell';
import { Button, Input } from '../../components/ui';
import { resetPassword } from '../../services/auth';
import { toastError } from '../../hooks/fireToast';

const ResetPassword = () => {
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    try {
      const r = await resetPassword(params.get('token') ?? '', password);
      setDone(r.message);
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Choose a new password">
      {done ? (
        <div className="rounded-md border border-primary-200 bg-primary-50 px-4 py-3 text-sm text-primary-900">{done}</div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Input label="New password" type="password" required minLength={8} hint="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Input label="Confirm password" type="password" required error={mismatch ? 'Passwords do not match' : undefined} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <Button type="submit" loading={busy} className="w-full">
            Update password
          </Button>
        </form>
      )}
      <Link to="/auth/signin" className="mt-6 block text-center text-sm font-medium text-primary hover:underline">
        Back to sign in
      </Link>
    </AuthShell>
  );
};

export default ResetPassword;
