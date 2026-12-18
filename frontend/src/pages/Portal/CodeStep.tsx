import { useState } from 'react';
import { Button, Input } from '../../components/ui';
import type { CodeSent } from '../../services/portal';

/**
 * Second step of sign-up and password reset: enter the 6-digit code sent to
 * the patient's mobile. With no SMS gateway yet, demo mode shows the code.
 */
const CodeStep = ({
  sent,
  busy,
  error,
  onVerify,
  onBack,
  onResend,
  submitLabel,
  children,
}: {
  sent: CodeSent;
  busy: boolean;
  error: string;
  onVerify: (code: string) => void;
  onBack: () => void;
  onResend: () => void;
  submitLabel: string;
  children?: React.ReactNode;
}) => {
  const [code, setCode] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onVerify(code);
      }}
      className="space-y-5"
    >
      <p className="text-sm text-body">
        We sent a 6-digit code to <span className="font-medium text-black">{sent.sentTo}</span>. It expires in 10 minutes.
      </p>
      {sent.devCode && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Demo mode — no SMS is sent. Your code is <span className="font-semibold tabular-nums tracking-widest">{sent.devCode}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      <Input
        label="Verification code"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        pattern="\d{6}"
        title="6 digits"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        className="[&_input]:text-lg [&_input]:tracking-[0.4em]"
      />
      {children}
      <Button type="submit" loading={busy} className="w-full">
        {submitLabel}
      </Button>
      <div className="flex justify-between text-sm">
        <button type="button" onClick={onBack} className="font-medium text-body hover:text-black">
          ← Change details
        </button>
        <button type="button" onClick={onResend} disabled={busy} className="font-medium text-primary hover:underline disabled:opacity-50">
          Send a new code
        </button>
      </div>
    </form>
  );
};

export default CodeStep;
