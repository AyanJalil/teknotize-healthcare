import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { InvoiceItem, PatientRef, ServiceCategory, ServiceItem } from '../../types';
import { Button, Card, Input, PageHeader, Select } from '../../components/ui';
import PatientPicker from '../../components/PatientPicker';
import { createInvoice } from '../../services/billing';
import { getServices, getSettings } from '../../services/admin';
import { getLabTests } from '../../services/lab';
import { getPatient } from '../../services/patients';
import usePermission from '../../hooks/usePermission';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { label, money } from '../../utils/format';

const NewInvoice = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { can } = usePermission();
  const [patient, setPatient] = useState<PatientRef | null>(null);
  const [catalog, setCatalog] = useState<ServiceItem[]>([]);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [taxRate, setTaxRate] = useState(0);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([getServices(), getLabTests()])
      .then(([services, tests]) =>
        setCatalog([
          ...services.filter((s) => s.active),
          ...tests.map((t) => ({ id: `lab-${t.id}`, code: t.code, name: `Lab: ${t.name}`, category: 'lab' as const, price: t.price, active: true })),
        ]),
      )
      .catch(toastError);
    getSettings().then((s) => setTaxRate(s.taxRate)).catch(() => undefined);
    const pid = params.get('patient');
    if (pid) getPatient(pid).then((p) => setPatient({ id: p.id, mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, sex: p.sex, dob: p.dob })).catch(() => undefined);
  }, [params]);

  const addFromCatalog = (id: string) => {
    const s = catalog.find((c) => c.id === id);
    if (!s) return;
    setItems([...items, { description: s.name, category: s.category, qty: 1, unitPrice: s.price, amount: s.price }]);
    setPick('');
  };
  const update = (i: number, patch: Partial<InvoiceItem>) =>
    setItems(items.map((it, j) => {
      if (j !== i) return it;
      const n = { ...it, ...patch };
      return { ...n, amount: Math.round(n.qty * n.unitPrice * 100) / 100 };
    }));

  const subtotal = items.reduce((s, i) => s + i.amount, 0);
  const tax = Math.round(((subtotal - discount) * taxRate) / 100);
  const total = subtotal - discount + tax;

  const submit = async () => {
    setBusy(true);
    try {
      const inv = await createInvoice(patient?.id ?? '', items, discount, discountReason);
      toastSuccess(`Invoice ${inv.number} created`);
      navigate(`/billing/invoices/${inv.id}`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="New invoice" subtitle="For walk-in services. Visit, lab, pharmacy and room charges are invoiced automatically." actions={<Link to="/billing"><Button variant="secondary">Cancel</Button></Link>} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Items" className="xl:col-span-2">
          <div className="mb-5 max-w-md">
            <PatientPicker value={patient} onChange={setPatient} required />
          </div>
          <div className="space-y-3">
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-[1fr_130px_80px_120px_110px_auto] items-end gap-3">
                <Input label={i === 0 ? 'Description' : undefined} aria-label="Description" value={it.description} onChange={(e) => update(i, { description: e.target.value })} />
                <Select label={i === 0 ? 'Category' : undefined} aria-label="Category" value={it.category} onChange={(e) => update(i, { category: e.target.value as ServiceCategory })}>
                  {['consultation', 'lab', 'procedure', 'room', 'pharmacy', 'other'].map((c) => <option key={c} value={c}>{label(c)}</option>)}
                </Select>
                <Input label={i === 0 ? 'Qty' : undefined} aria-label="Quantity" type="number" min={1} value={it.qty} onChange={(e) => update(i, { qty: Number(e.target.value) })} />
                <Input label={i === 0 ? 'Unit price' : undefined} aria-label="Unit price" type="number" min={0} value={it.unitPrice} onChange={(e) => update(i, { unitPrice: Number(e.target.value) })} />
                <p className="pb-2.5 text-right text-sm font-medium tabular-nums">{money(it.amount)}</p>
                <button className="mb-2 rounded p-1.5 text-body hover:bg-red-50 hover:text-danger" aria-label="Remove line" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-stroke pt-5">
            <Select label="Add from service catalog" placeholder="Select a service or test" className="min-w-[280px] flex-1" value={pick} onChange={(e) => addFromCatalog(e.target.value)}>
              {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} — {money(c.price)}</option>)}
            </Select>
            <Button variant="secondary" onClick={() => setItems([...items, { description: '', category: 'other', qty: 1, unitPrice: 0, amount: 0 }])}>
              <PlusIcon className="h-4 w-4" /> Custom line
            </Button>
          </div>
        </Card>
        <Card title="Summary">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-body">Subtotal</dt><dd className="tabular-nums">{money(subtotal)}</dd></div>
            {can('billing.refund') ? (
              <div className="space-y-3 border-y border-stroke py-3">
                <Input label="Discount" type="number" min={0} max={subtotal} value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
                {discount > 0 && <Input label="Discount reason" required value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} />}
              </div>
            ) : (
              <p className="text-xs text-body">Discounts need accounts approval.</p>
            )}
            {taxRate > 0 && <div className="flex justify-between"><dt className="text-body">Tax ({taxRate}%)</dt><dd className="tabular-nums">{money(tax)}</dd></div>}
            <div className="flex justify-between border-t border-stroke pt-3 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(total)}</dd></div>
          </dl>
          <Button className="mt-5 w-full" loading={busy} disabled={!patient || !items.length || (discount > 0 && !discountReason.trim())} onClick={submit}>
            Create invoice
          </Button>
        </Card>
      </div>
    </>
  );
};

export default NewInvoice;
