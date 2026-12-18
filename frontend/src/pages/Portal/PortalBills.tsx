import { useState } from 'react';
import { ChevronDownIcon, PrinterIcon } from '@heroicons/react/24/outline';
import clsx from 'clsx';
import { Button, Card, EmptyState, StatCard, StatusBadge } from '../../components/ui';
import Loader from '../../common/Loader';
import useAsync from '../../hooks/useAsync';
import { getMyBills } from '../../services/portal';
import { fmtDate, fmtDateTime, label, money } from '../../utils/format';
import { PortalHeading } from './PortalLayout';
import PrintHeader, { usePrintOne } from './PrintHeader';

const PortalBills = () => {
  const { data, loading } = useAsync(getMyBills, []);
  const [open, setOpen] = useState<string | null>(null);
  const { print, hiddenFor } = usePrintOne();

  if (loading && !data) return <Loader fullScreen={false} />;
  const live = (data ?? []).filter((i) => i.status !== 'void');
  const due = live.reduce((s, i) => s + i.total - i.paid, 0);

  return (
    <>
      <PrintHeader title="Invoice" />
      <PortalHeading title="Bills & receipts" subtitle="Payments are taken at the hospital cash counter. Online payment is not available yet." />
      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3 print:hidden">
        <StatCard label="Total billed" value={money(live.reduce((s, i) => s + i.total, 0))} />
        <StatCard label="Paid" value={money(live.reduce((s, i) => s + i.paid, 0))} />
        <StatCard label="Balance due" value={money(due)} tone={due > 0 ? 'amber' : 'teal'} hint={due > 0 ? 'Pay at the cash counter' : 'All settled'} />
      </div>
      {!data?.length ? (
        <Card>
          <EmptyState title="No bills yet." />
        </Card>
      ) : (
        <div className="space-y-3">
          {data.map((inv) => {
            const expanded = open === inv.id;
            return (
              <Card key={inv.id} className={clsx(hiddenFor(inv.id), 'print:border-0 print:shadow-none')} bodyClassName="p-0">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : inv.id)}
                  aria-expanded={expanded}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left print:hidden"
                >
                  <div>
                    <p className="text-sm font-semibold text-black">{inv.number}</p>
                    <p className="text-xs text-body">
                      {fmtDate(inv.createdAt)} · {inv.items.map((i) => i.description).join(', ')}
                    </p>
                  </div>
                  <span className="flex items-center gap-3">
                    <span className="text-right">
                      <span className="block text-sm font-semibold tabular-nums text-black">{money(inv.total)}</span>
                      {inv.status !== 'void' && inv.total > inv.paid && (
                        <span className="text-xs tabular-nums text-body">{money(inv.total - inv.paid)} due</span>
                      )}
                    </span>
                    <StatusBadge status={inv.status} />
                    <ChevronDownIcon className={clsx('h-4 w-4 text-body transition', expanded && 'rotate-180')} />
                  </span>
                </button>
                <div className={clsx('border-t border-stroke px-5 py-4 print:block print:border-0', !expanded && 'hidden')}>
                  <p className="mb-3 hidden text-sm font-semibold print:block">
                    {inv.number} · {fmtDate(inv.createdAt)}
                  </p>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wide text-body">
                        <th className="pb-2 font-semibold">Item</th>
                        <th className="pb-2 text-right font-semibold">Qty</th>
                        <th className="pb-2 text-right font-semibold">Rate</th>
                        <th className="pb-2 text-right font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {inv.items.map((it, k) => (
                        <tr key={k} className="border-t border-stroke">
                          <td className="py-2 pr-3 text-black">{it.description}</td>
                          <td className="py-2 text-right">{it.qty}</td>
                          <td className="py-2 text-right">{money(it.unitPrice)}</td>
                          <td className="py-2 text-right">{money(it.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="tabular-nums">
                      {inv.discount > 0 && (
                        <tr className="border-t border-stroke">
                          <td colSpan={3} className="py-1.5 text-right text-body">Discount</td>
                          <td className="py-1.5 text-right">−{money(inv.discount)}</td>
                        </tr>
                      )}
                      {inv.tax > 0 && (
                        <tr>
                          <td colSpan={3} className="py-1.5 text-right text-body">Tax</td>
                          <td className="py-1.5 text-right">{money(inv.tax)}</td>
                        </tr>
                      )}
                      <tr className="border-t border-stroke font-semibold text-black">
                        <td colSpan={3} className="py-2 text-right">Total</td>
                        <td className="py-2 text-right">{money(inv.total)}</td>
                      </tr>
                      <tr>
                        <td colSpan={3} className="py-1 text-right text-body">Paid</td>
                        <td className="py-1 text-right">{money(inv.paid)}</td>
                      </tr>
                      {inv.status !== 'void' && (
                        <tr className="font-semibold text-black">
                          <td colSpan={3} className="py-1 text-right">Balance</td>
                          <td className="py-1 text-right">{money(inv.total - inv.paid)}</td>
                        </tr>
                      )}
                    </tfoot>
                  </table>
                  {inv.status === 'void' && <p className="mt-3 text-sm text-body">This bill was cancelled{inv.voidReason ? `: ${inv.voidReason}` : '.'}</p>}
                  {inv.payments.length > 0 && (
                    <div className="mt-4">
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-body">Payments</p>
                      <ul className="space-y-1 text-sm">
                        {inv.payments.map((p) => (
                          <li key={p.id} className="flex justify-between gap-3">
                            <span className="text-black">
                              {p.receiptNo} · {fmtDateTime(p.at)} · {label(p.method)}
                              {p.amount < 0 && ' (refund)'}
                            </span>
                            <span className="tabular-nums">{money(p.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-4 flex justify-end print:hidden">
                    <Button size="sm" variant="secondary" onClick={() => print(inv.id)}>
                      <PrinterIcon className="h-4 w-4" /> Print
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
};

export default PortalBills;
