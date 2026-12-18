import { useEffect, useState } from 'react';
import Modal from './Modal';
import Button from './Button';
import { Textarea } from './Form';

interface Props {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Ask for a reason (refunds, voids, rejections) and pass it to onConfirm. */
  requireReason?: boolean;
  onConfirm: (reason: string) => Promise<unknown> | void;
  onClose: () => void;
}

const ConfirmDialog = ({ open, title, message, confirmLabel = 'Confirm', danger, requireReason, onConfirm, onClose }: Props) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason('');
  }, [open]);
  const submit = async () => {
    setBusy(true);
    try {
      await onConfirm(reason);
      onClose();
    } catch {
      /* caller shows the toast */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={requireReason && !reason.trim()} onClick={submit}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-body">{message}</p>
      {requireReason && <Textarea className="mt-4" label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />}
    </Modal>
  );
};

export default ConfirmDialog;
