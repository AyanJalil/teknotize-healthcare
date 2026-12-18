import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PrinterIcon } from '@heroicons/react/24/outline';
import type { FacilitySettings, Payment, PaymentMethod } from '../../types';
import { Button, Card, ConfirmDialog, Input, Modal, Select, StatusBadge } from '../../components/ui';
import Loader from '../../common/Loader';
import Logo from '../../components/Logo';
import { getInvoice, recordPayment, refundPayment, voidInvoice } from '../../services/billing';
import { getSettings } from '../../services/admin';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, fmtDateTime, label, money, newKey } from '../../utils/format';

const InvoiceDetail = () => {
  const { id = '' } = useParams();
  const { can } = usePermission();
  const { userName } = useLookups();
  const { data, reload } = useAsync(() => getInvoice(id), [id]);
  const [settings, setSettings] = useState<FacilitySettings>();
  const [payOpen, setPayOpen] = useState(false);
  const [pay, setPay] = useState({ amount: 0, method: 'cash' as PaymentMethod, reference: '' });
  const [refund, setRefund] = useState<Payment | null>(null);
  const [refundAmt, setRefundAmt] = useState(0);
  const [refundReason, setRefundReason] = useState('');
  const [voidOpen, setVoidOpen] = useState(false);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [busy, setBusy] = useState(false);
  // New idempotency key each time the payment dialog opens.
  const payKey = useMemo(() => newKey(), [payOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    getSettings().then(setSettings).catch(() => undefined);
  }, []);

  // Print only the receipt when one is selected, then go back to the invoice view.
  useEffect(() => {
    if (!receipt) return;
    const t = setTimeout(() => {
      window.print();
      setReceipt(null);
    }, 50);
    return () => clearTimeout(t);
  }, [receipt]);

  if (!data) return <Loader fullScreen={false} />;
  const { invoice: inv, payments } = data;
  const balance = Math.round((inv.total - inv.paid) * 100) / 100;
  const isVoid = inv.status === 'void';
  const refundedFor = (p: Payment) => -payments.filter((x) => x.amount < 0 && x.reference === p.receiptNo).reduce((s, x) => s + x.amount, 0);

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toastSuccess(msg);
      reload();
      return true;
    } catch (e) {
      toastError(e);
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="mb-6 flex items-start justify-between border-b border-stroke pb-4">
      <div>
        <Logo />
        <p className="mt-2 text-xs text-body">{settings?.address}<br />{settings?.phone} · {settings?.email}</p>
      </div>
      <div className="text-right">
        <p className="text-lg font-semibold text-black">{receipt ? 'Payment receipt' : 'Invoice'}</p>
        <p className="text-sm text-body">{receipt ? receipt.receiptNo : inv.number}</p>
      </div>
    </div>
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/billing" className="text-sm font-medium text-primary hover:underline">← Invoices</Link>
        <div className="flex flex-wrap gap-2">
          {can('billing.collect') && !isVoid && balance > 0 && (
            <Button onClick={() => { setPay({ amount: balance, method: 'cash', reference: '' }); setPayOpen(true); }}>Collect payment</Button>
          )}
          <Button variant="secondary" onClick={() => window.print()}><PrinterIcon className="h-4 w-4" /> Print invoice</Button>
          {can('billing.refund') && !isVoid && inv.paid <= 0 && (
            <Button variant="ghost" className="text-danger" onClick={() => setVoidOpen(true)}>Void</Button>
          )}
        </div>
      </div>

      {receipt ? (
        <Card className="mx-auto max-w-xl print:border-0 print:shadow-none">
          {header}
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-body">Patient</dt><dd>{inv.patient?.name} ({inv.patient?.mrn})</dd></div>
            <div className="flex justify-between"><dt className="text-body">Invoice</dt><dd>{inv.number}</dd></div>
            <div className="flex justify-between"><dt className="text-body">Date</dt><dd>{fmtDateTime(receipt.at)}</dd></div>
            <div className="flex justify-between"><dt className="text-body">Method</dt><dd>{label(receipt.method)}{receipt.reference ? ` · ${receipt.reference}` : ''}</dd></div>
            <div className="flex justify-between"><dt className="text-body">Received by</dt><dd>{userName(receipt.by)}</dd></div>
            <div className="flex justify-between border-t border-stroke pt-3 text-base font-semibold"><dt>{receipt.amount < 0 ? 'Refunded' : 'Amount received'}</dt><dd>{money(Math.abs(receipt.amount))}</dd></div>
            <div className="flex justify-between"><dt className="text-body">Balance after</dt><dd>{money(balance)}</dd></div>
          </dl>
        </Card>
      ) : (
        <Card className="print:border-0 print:shadow-none">
          {header}
          <div className="mb-6 grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <div><p className="text-xs text-body">Bill to</p><p className="font-medium">{inv.patient?.name}</p><p className="text-xs text-body">{inv.patient?.mrn}</p></div>
            <div><p className="text-xs text-body">Date</p><p className="font-medium">{fmtDate(inv.createdAt)}</p></div>
            <div><p className="text-xs text-body">Prepared by</p><p className="font-medium">{userName(inv.createdBy)}</p></div>
            <div><p className="text-xs text-body">Status</p><StatusBadge status={inv.status} /></div>
          </div>
          {isVoid && <p className="mb-4 rounded-md bg-slate-100 px-4 py-2 text-sm text-slate-700">Voided: {inv.voidReason}</p>}
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stroke text-left text-xs uppercase tracking-wide text-body">
                <th className="py-2 font-semibold">Description</th>
                <th className="py-2 font-semibold">Category</th>
                <th className="py-2 text-right font-semibold">Qty</th>
                <th className="py-2 text-right font-semibold">Unit price</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {inv.items.map((it, i) => (
                <tr key={i} className="border-b border-stroke">
                  <td className="py-2.5">{it.description}</td>
                  <td className="py-2.5 text-body">{label(it.category)}</td>
                  <td className="py-2.5 text-right tabular-nums">{it.qty}</td>
                  <td className="py-2.5 text-right tabular-nums">{money(it.unitPrice)}</td>
                  <td className="py-2.5 text-right tabular-nums">{money(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-body">Subtotal</dt><dd className="tabular-nums">{money(inv.subtotal)}</dd></div>
            {inv.discount > 0 && <div className="flex justify-between"><dt className="text-body">Discount ({inv.discountReason})</dt><dd className="tabular-nums">−{money(inv.discount)}</dd></div>}
            {inv.tax > 0 && <div className="flex justify-between"><dt className="text-body">Tax</dt><dd className="tabular-nums">{money(inv.tax)}</dd></div>}
            <div className="flex justify-between border-t border-stroke pt-2 font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(inv.total)}</dd></div>
            <div className="flex justify-between"><dt className="text-body">Paid</dt><dd className="tabular-nums">{money(inv.paid)}</dd></div>
            <div className="flex justify-between text-base font-semibold"><dt>Balance due</dt><dd className={`tabular-nums ${balance > 0 && !isVoid ? 'text-danger' : ''}`}>{money(isVoid ? 0 : balance)}</dd></div>
          </dl>
        </Card>
      )}

      <Card title="Payments" className="mt-6 print:hidden" bodyClassName="p-0">
        {!payments.length && <p className="px-5 py-6 text-sm text-body">No payments yet.</p>}
        <ul className="divide-y divide-stroke">
          {payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {p.receiptNo} · <span className={p.amount < 0 ? 'text-danger' : 'text-success'}>{p.amount < 0 ? `Refund ${money(-p.amount)}` : money(p.amount)}</span> · {label(p.method)}
                </p>
                <p className="text-xs text-body">{fmtDateTime(p.at)} · {userName(p.by)}{p.reason ? ` · ${p.reason}` : ''}{p.amount < 0 && p.reference ? ` (for ${p.reference})` : ''}</p>
              </div>
              <div className="flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setReceipt(p)}>Print receipt</Button>
                {can('billing.refund') && p.amount > 0 && refundedFor(p) < p.amount && (
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => { setRefund(p); setRefundAmt(p.amount - refundedFor(p)); setRefundReason(''); }}>Refund</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Collect payment"
        description={`Balance due ${money(balance)}`}
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button><Button loading={busy} onClick={() => run(() => recordPayment(inv.id, pay.amount, pay.method, pay.reference || undefined, payKey), 'Payment recorded').then(() => setPayOpen(false)).catch(() => undefined)}>Record {money(pay.amount)}</Button></>}
      >
        <div className="space-y-4">
          <Input label="Amount" type="number" min={1} max={balance} value={pay.amount} hint="Enter less than the balance for a partial payment." onChange={(e) => setPay({ ...pay, amount: Number(e.target.value) })} />
          <Select label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as PaymentMethod })}>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="bank">Bank transfer</option>
            <option value="other">Other</option>
          </Select>
          {pay.method !== 'cash' && <Input label="Reference" placeholder="Card slip / transaction ID" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />}
        </div>
      </Modal>

      <Modal
        open={!!refund}
        onClose={() => setRefund(null)}
        title={`Refund ${refund?.receiptNo}`}
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setRefund(null)}>Cancel</Button><Button variant="danger" loading={busy} disabled={!refundReason.trim()} onClick={() => run(() => refundPayment(refund!.id, refundAmt, refundReason), 'Refund recorded').then(() => setRefund(null)).catch(() => undefined)}>Refund {money(refundAmt)}</Button></>}
      >
        <div className="space-y-4">
          <Input label="Amount" type="number" min={1} value={refundAmt} onChange={(e) => setRefundAmt(Number(e.target.value))} />
          <Input label="Reason" required value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
        </div>
      </Modal>

      <ConfirmDialog
        open={voidOpen}
        title={`Void ${inv.number}?`}
        message="A void invoice stays on record for audit but no longer counts as revenue."
        confirmLabel="Void invoice"
        danger
        requireReason
        onConfirm={(reason) => run(() => voidInvoice(inv.id, reason), 'Invoice voided')}
        onClose={() => setVoidOpen(false)}
      />
    </>
  );
};

export default InvoiceDetail;
