import { Fragment, useEffect, useState } from 'react';
import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline';
import { differenceInCalendarDays } from 'date-fns';
import type { Medicine, MedicineBatch } from '../../types';
import { Badge, Button, Card, Input, Modal, PageHeader, SearchInput, Select } from '../../components/ui';
import { adjustStock, getStock, saveMedicine } from '../../services/pharmacy';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, money } from '../../utils/format';

const FORMS: Medicine['form'][] = ['tablet', 'capsule', 'syrup', 'injection', 'cream', 'drops', 'inhaler'];
const EMPTY: Omit<Medicine, 'id'> = { generic: '', brand: '', strength: '', form: 'tablet', unit: 'tablet', category: '', reorderLevel: 20, price: 0, storage: 'Store below 30 °C' };

const expiryBadge = (expiry: string) => {
  const d = differenceInCalendarDays(new Date(expiry), new Date());
  if (d < 0) return <Badge tone="red">Expired</Badge>;
  if (d <= 60) return <Badge tone="amber">{d} days left</Badge>;
  return null;
};

const Stock = () => {
  const { can } = usePermission();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const [medForm, setMedForm] = useState<(Omit<Medicine, 'id'> & { id?: string }) | null>(null);
  const [adj, setAdj] = useState<{ batch: MedicineBatch; name: string } | null>(null);
  const [adjForm, setAdjForm] = useState({ qty: 0, type: 'adjustment' as 'adjustment' | 'return', reason: '' });
  const [busy, setBusy] = useState(false);
  const [onlyLow, setOnlyLow] = useState(false);
  const q = useDebounce(search);
  const { data, loading, reload } = useAsync(() => getStock({ search: q }), [q]);

  useEffect(() => {
    if (adj) setAdjForm({ qty: 0, type: 'adjustment', reason: '' });
  }, [adj]);

  const lines = (data ?? []).filter((l) => !onlyLow || l.low);
  const manage = can('pharmacy.stock');

  const saveMed = async () => {
    if (!medForm) return;
    setBusy(true);
    try {
      await saveMedicine(medForm);
      toastSuccess('Medicine saved');
      setMedForm(null);
      reload();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const saveAdj = async () => {
    if (!adj) return;
    setBusy(true);
    try {
      await adjustStock(adj.batch.id, adjForm.qty, adjForm.type, adjForm.reason);
      toastSuccess('Stock adjusted');
      setAdj(null);
      reload();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Stock & batches"
        subtitle="Usable stock excludes expired batches. Low-stock items are listed first."
        actions={manage && <Button onClick={() => setMedForm({ ...EMPTY })}><PlusIcon className="h-4 w-4" /> Add medicine</Button>}
      />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-4 border-b border-stroke p-4">
          <SearchInput className="min-w-[240px] max-w-md flex-1" value={search} onChange={setSearch} placeholder="Search generic, brand or category" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Low stock only</label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-stroke bg-whiten/60 text-left text-xs uppercase tracking-wide text-body">
                <th className="w-8 px-4 py-3" />
                <th className="px-4 py-3 font-semibold">Medicine</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 text-right font-semibold">Usable</th>
                <th className="px-4 py-3 text-right font-semibold">Reorder at</th>
                <th className="px-4 py-3 font-semibold">Nearest expiry</th>
                <th className="px-4 py-3 text-right font-semibold">Price</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading && !data && <tr><td colSpan={8} className="px-4 py-8 text-center text-body">Loading…</td></tr>}
              {lines.map((l) => {
                const expanded = open.includes(l.medicine.id);
                return (
                  <Fragment key={l.medicine.id}>
                    <tr className="cursor-pointer border-b border-stroke hover:bg-primary-50/40" onClick={() => setOpen(expanded ? open.filter((x) => x !== l.medicine.id) : [...open, l.medicine.id])}>
                      <td className="px-4 py-3 text-body">{expanded ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}</td>
                      <td className="px-4 py-3"><p className="font-medium">{l.medicine.brand} {l.medicine.strength}</p><p className="text-xs text-body">{l.medicine.generic} · {l.medicine.form}</p></td>
                      <td className="px-4 py-3">{l.medicine.category}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span className={l.low ? 'font-semibold text-danger' : ''}>{l.usable}</span> {l.low && <Badge tone="red" className="ml-1">Low</Badge>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-body">{l.medicine.reorderLevel}</td>
                      <td className="px-4 py-3">{l.nearestExpiry ? <span className="flex items-center gap-2">{fmtDate(l.nearestExpiry)} {expiryBadge(l.nearestExpiry)}</span> : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(l.medicine.price)}</td>
                      <td className="px-4 py-3 text-right">{manage && <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setMedForm({ ...l.medicine }); }}>Edit</Button>}</td>
                    </tr>
                    {expanded && (
                      <tr className="border-b border-stroke bg-whiten/40">
                        <td />
                        <td colSpan={7} className="px-4 py-3">
                          {!l.batches.length ? (
                            <p className="text-sm text-body">No batches in stock.</p>
                          ) : (
                            <table className="w-full text-xs">
                              <thead><tr className="text-left text-body"><th className="py-1 font-semibold">Batch</th><th className="py-1 font-semibold">Expiry</th><th className="py-1 text-right font-semibold">Qty</th><th className="py-1 text-right font-semibold">Cost</th><th className="py-1 font-semibold">Received</th><th /></tr></thead>
                              <tbody>
                                {l.batches.map((b) => (
                                  <tr key={b.id}>
                                    <td className="py-1.5 font-medium">{b.batchNo}</td>
                                    <td className="py-1.5"><span className="flex items-center gap-2">{fmtDate(b.expiry)} {expiryBadge(b.expiry)}</span></td>
                                    <td className="py-1.5 text-right tabular-nums">{b.qty}</td>
                                    <td className="py-1.5 text-right tabular-nums">{money(b.cost)}</td>
                                    <td className="py-1.5">{fmtDate(b.receivedAt)}</td>
                                    <td className="py-1.5 text-right">{manage && <Button size="sm" variant="ghost" onClick={() => setAdj({ batch: b, name: `${l.medicine.brand} ${l.medicine.strength}` })}>Adjust</Button>}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={!!medForm}
        onClose={() => setMedForm(null)}
        title={medForm?.id ? 'Edit medicine' : 'Add medicine'}
        size="md"
        footer={<><Button variant="secondary" onClick={() => setMedForm(null)}>Cancel</Button><Button loading={busy} onClick={saveMed}>Save</Button></>}
      >
        {medForm && (
          <div className="grid grid-cols-2 gap-4">
            <Input label="Generic name" required value={medForm.generic} onChange={(e) => setMedForm({ ...medForm, generic: e.target.value })} />
            <Input label="Brand" required value={medForm.brand} onChange={(e) => setMedForm({ ...medForm, brand: e.target.value })} />
            <Input label="Strength" required placeholder="500 mg" value={medForm.strength} onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })} />
            <Select label="Form" value={medForm.form} onChange={(e) => setMedForm({ ...medForm, form: e.target.value as Medicine['form'] })}>
              {FORMS.map((f) => <option key={f} value={f}>{f}</option>)}
            </Select>
            <Input label="Category" value={medForm.category} onChange={(e) => setMedForm({ ...medForm, category: e.target.value })} />
            <Input label="Unit" value={medForm.unit} onChange={(e) => setMedForm({ ...medForm, unit: e.target.value })} />
            <Input label="Selling price (per unit)" type="number" min={0} step="0.01" value={medForm.price} onChange={(e) => setMedForm({ ...medForm, price: Number(e.target.value) })} />
            <Input label="Reorder level" type="number" min={0} value={medForm.reorderLevel} onChange={(e) => setMedForm({ ...medForm, reorderLevel: Number(e.target.value) })} />
            <Input className="col-span-2" label="Storage notes" value={medForm.storage} onChange={(e) => setMedForm({ ...medForm, storage: e.target.value })} />
          </div>
        )}
      </Modal>

      <Modal
        open={!!adj}
        onClose={() => setAdj(null)}
        title={`Adjust ${adj?.name}`}
        description={`Batch ${adj?.batch.batchNo} · ${adj?.batch.qty} in stock`}
        size="sm"
        footer={<><Button variant="secondary" onClick={() => setAdj(null)}>Cancel</Button><Button loading={busy} disabled={!adjForm.qty || !adjForm.reason.trim()} onClick={saveAdj}>Post adjustment</Button></>}
      >
        <div className="space-y-4">
          <Select label="Type" value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value as 'adjustment' | 'return' })}>
            <option value="adjustment">Count correction / damage / write-off</option>
            <option value="return">Patient return to stock</option>
          </Select>
          <Input label="Quantity change" type="number" hint="Negative to remove, positive to add. Stock can never go below zero." value={adjForm.qty} onChange={(e) => setAdjForm({ ...adjForm, qty: Number(e.target.value) })} />
          <Input label="Reason" required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
        </div>
      </Modal>
    </>
  );
};

export default Stock;
