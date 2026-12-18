import { useState } from 'react';
import { Button, Input, Modal } from '../ui';
import { changePassword } from '../../services/auth';
import { toastError, toastSuccess } from '../../hooks/fireToast';

const ChangePasswordDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const mismatch = form.confirm.length > 0 && form.next !== form.confirm;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true);
    try {
      const r = await changePassword(form.current, form.next);
      toastSuccess(r.message);
      setForm({ current: '', next: '', confirm: '' });
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Change password" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Input label="Current password" type="password" required autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
        <Input label="New password" type="password" required minLength={8} autoComplete="new-password" hint="At least 8 characters" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
        <Input label="Confirm new password" type="password" required autoComplete="new-password" error={mismatch ? 'Passwords do not match' : undefined} value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Update password
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default ChangePasswordDialog;
