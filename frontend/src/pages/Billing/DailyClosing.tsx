import { useState } from 'react';
import { Button, Card, DataTable, Input, PageHeader, StatCard, Textarea } from '../../components/ui';
import { closeDay, getDailyCollection } from '../../services/billing';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDateTime, fmtTime, label, money, todayYmd } from '../../utils/format';

const DailyClosing = () => {
  const { can } = usePermission();
  const { userName } = useLookups();
  const [date, setDate] = useState(todayYmd());
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useAsync(() => getDailyCollection(date), [date]);

  const variance = counted === '' || !data ? null : Number(counted) - data.cashExpected;

  const submit = async () => {
    setBusy(true);
    try {
      await closeDay(date, Number(counted), notes);
      toastSuccess('Day closed');
      setCounted('');
      setNotes('');
      reload();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Daily closing" subtitle="Collections by method and cash drawer reconciliation." actions={<Input type="date" aria-label="Date" max={todayYmd()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Cash" value={money(data?.byMethod.cash)} />
        <StatCard label="Card" value={money(data?.byMethod.card)} />
        <StatCard label="Bank transfer" value={money(data?.byMethod.bank)} />
        <StatCard label="Refunds" value={money(data?.refunds)} tone="red" />
        <StatCard label="Net collected" value={money(data?.net)} tone="blue" />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Transactions" className="xl:col-span-2" bodyClassName="p-0">
          <DataTable
            rows={data?.payments}
            rowKey={(p) => p.id}
            loading={loading}
            empty="No payments on this day."
            columns={[
              { key: 't', header: 'Time', render: (p) => fmtTime(p.at) },
              { key: 'r', header: 'Receipt', render: (p) => p.receiptNo },
              { key: 'm', header: 'Method', render: (p) => label(p.method) },
              { key: 'by', header: 'Cashier', render: (p) => userName(p.by) },
              { key: 'a', header: 'Amount', align: 'right', render: (p) => <span className={`tabular-nums ${p.amount < 0 ? 'text-danger' : ''}`}>{money(p.amount)}</span> },
            ]}
          />
        </Card>
        <Card title="Cash drawer">
          {data?.closing ? (
            <dl className="space-y-2 text-sm">
              <p className="mb-3 rounded-md bg-green-50 px-3 py-2 text-green-900">Closed by {userName(data.closing.by)} · {fmtDateTime(data.closing.at)}</p>
              <div className="flex justify-between"><dt className="text-body">Expected cash</dt><dd className="tabular-nums">{money(data.closing.expected)}</dd></div>
              <div className="flex justify-between"><dt className="text-body">Counted</dt><dd className="tabular-nums">{money(data.closing.counted)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Variance</dt><dd className={`tabular-nums ${data.closing.variance ? 'text-danger' : 'text-success'}`}>{money(data.closing.variance)}</dd></div>
              {data.closing.notes && <p className="pt-2 text-body">{data.closing.notes}</p>}
            </dl>
          ) : (
            <div className="space-y-4">
              <div className="flex justify-between text-sm"><span className="text-body">Expected cash (cash receipts − cash expenses)</span><span className="font-semibold tabular-nums">{money(data?.cashExpected)}</span></div>
              {can('finance.closing') ? (
                <>
                  <Input label="Cash counted" type="number" min={0} value={counted} onChange={(e) => setCounted(e.target.value)} />
                  {variance !== null && (
                    <p className={`text-sm font-medium ${variance === 0 ? 'text-success' : 'text-danger'}`}>
                      Variance {money(variance)} {variance === 0 ? '— balanced' : variance > 0 ? '— over' : '— short'}
                    </p>
                  )}
                  <Textarea label="Notes" hint={variance ? 'Required when there is a variance.' : undefined} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  <Button className="w-full" loading={busy} disabled={counted === '' || (!!variance && !notes.trim())} onClick={submit}>Close day</Button>
                </>
              ) : (
                <p className="text-sm text-body">Only accounts can close the day.</p>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
};

export default DailyClosing;
