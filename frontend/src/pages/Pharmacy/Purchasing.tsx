import { useEffect, useState } from 'react';
import { addYears, format } from 'date-fns';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { Medicine, PurchaseOrder, PurchaseOrderItem, Supplier } from '../../types';
import { Button, Card, ConfirmDialog, DataTable, Input, Modal, PageHeader, Select, StatusBadge, Tabs, type Column } from '../../components/ui';
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  getMedicines,
  getPurchaseOrders,
  getSuppliers,
  receivePurchaseOrder,
  saveSupplier,
  type GoodsReceiptLine,
} from '../../services/pharmacy';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, money } from '../../utils/format';

const EMPTY_SUPPLIER: Omit<Supplier, 'id'> = { name: '', contactPerson: '', phone: '', email: '', address: '' };

const Purchasing = () => {
  const { can } = usePermission();
  const { userName } = useLookups();
  const [tab, setTab] = useState('orders');
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const { data: suppliers, reload: reloadSuppliers } = useAsync(getSuppliers, []);
  const { data: orders, loading, reload } = useAsync(getPurchaseOrders, []);
  const [poOpen, setPoOpen] = useState(false);
  const [po, setPo] = useState<{ supplierId: string; items: PurchaseOrderItem[] }>({ supplierId: '', items: [] });
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);
  const [lines, setLines] = useState<GoodsReceiptLine[]>([]);
  const [cancel, setCancel] = useState<PurchaseOrder | null>(null);
  const [supplier, setSupplier] = useState<(Omit<Supplier, 'id'> & { id?: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getMedicines().then(setMedicines).catch(() => undefined);
  }, []);

  const med = (id: string) => {
    const m = medicines.find((x) => x.id === id);
    return m ? `${m.brand} ${m.strength}` : '…';
  };
  const supplierName = (id: string) => suppliers?.find((s) => s.id === id)?.name ?? '—';
  const poTotal = (items: PurchaseOrderItem[]) => items.reduce((s, i) => s + i.qty * i.cost, 0);

  const run = async (fn: () => Promise<unknown>, msg: string, after: () => void) => {
    setBusy(true);
    try {
      await fn();
      toastSuccess(msg);
      after();
    } catch (e) {
      toastError(e);
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const startReceive = (o: PurchaseOrder) => {
    setLines(o.items.map((i) => ({ medicineId: i.medicineId, qty: i.qty, cost: i.cost, batchNo: '', expiry: format(addYears(new Date(), 2), 'yyyy-MM-dd') })));
    setReceiving(o);
  };

  const columns: Column<PurchaseOrder>[] = [
    { key: 'no', header: 'PO', render: (o) => <span className="font-medium text-primary-800">{o.number}</span> },
    { key: 'sup', header: 'Supplier', render: (o) => supplierName(o.supplierId) },
    { key: 'items', header: 'Items', render: (o) => <span className="line-clamp-2 max-w-[280px]">{o.items.map((i) => `${med(i.medicineId)} ×${i.qty}`).join(', ')}</span> },
    { key: 'total', header: 'Value', align: 'right', render: (o) => money(poTotal(o.items)) },
    { key: 'at', header: 'Created', render: (o) => `${fmtDate(o.createdAt)} · ${userName(o.createdBy)}` },
    { key: 'st', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
    {
      key: 'a',
      header: '',
      align: 'right',
      render: (o) =>
        o.status === 'ordered' && (
          <div className="flex justify-end gap-1.5">
            {can('pharmacy.stock') && <Button size="sm" onClick={() => startReceive(o)}>Receive goods</Button>}
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => setCancel(o)}>Cancel</Button>
          </div>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchasing"
        subtitle="Purchase orders and goods receipt. Receiving creates new batches in stock."
        actions={
          tab === 'orders' ? (
            <Button onClick={() => { setPo({ supplierId: '', items: [{ medicineId: '', qty: 1, cost: 0 }] }); setPoOpen(true); }}>
              <PlusIcon className="h-4 w-4" /> New purchase order
            </Button>
          ) : (
            <Button onClick={() => setSupplier({ ...EMPTY_SUPPLIER })}><PlusIcon className="h-4 w-4" /> Add supplier</Button>
          )
        }
      />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs tabs={[{ key: 'orders', label: 'Purchase orders' }, { key: 'suppliers', label: 'Suppliers' }]} active={tab} onChange={setTab} />
        </div>
        {tab === 'orders' ? (
          <DataTable columns={columns} rows={orders} rowKey={(o) => o.id} loading={loading} empty="No purchase orders." />
        ) : (
          <DataTable
            rows={suppliers}
            rowKey={(s) => s.id}
            onRowClick={(s) => setSupplier({ ...s })}
            columns={[
              { key: 'n', header: 'Supplier', render: (s) => <span className="font-medium">{s.name}</span> },
              { key: 'c', header: 'Contact', render: (s) => s.contactPerson || '—' },
              { key: 'p', header: 'Phone', render: (s) => s.phone || '—' },
              { key: 'e', header: 'Email', render: (s) => s.email || '—' },
              { key: 'a', header: 'Address', render: (s) => s.address || '—' },
            ]}
          />
        )}
      </Card>

      <Modal
        open={poOpen}
        onClose={() => setPoOpen(false)}
        title="New purchase order"
        size="lg"
        footer={
          <>
            <span className="mr-auto self-center text-sm text-body">Total {money(poTotal(po.items))}</span>
            <Button variant="secondary" onClick={() => setPoOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={() => run(() => createPurchaseOrder(po.supplierId, po.items), 'Purchase order created', () => { setPoOpen(false); reload(); }).catch(() => undefined)}>Create order</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select label="Supplier" required placeholder="Select supplier" value={po.supplierId} onChange={(e) => setPo({ ...po, supplierId: e.target.value })}>
            {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          {po.items.map((it, i) => (
            <div key={i} className="grid grid-cols-[1fr_100px_120px_auto] items-end gap-3">
              <Select label={i === 0 ? 'Medicine' : undefined} aria-label="Medicine" placeholder="Select" value={it.medicineId} onChange={(e) => setPo({ ...po, items: po.items.map((x, j) => (j === i ? { ...x, medicineId: e.target.value } : x)) })}>
                {medicines.map((m) => <option key={m.id} value={m.id}>{m.brand} {m.strength}</option>)}
              </Select>
              <Input label={i === 0 ? 'Qty' : undefined} aria-label="Quantity" type="number" min={1} value={it.qty} onChange={(e) => setPo({ ...po, items: po.items.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)) })} />
              <Input label={i === 0 ? 'Unit cost' : undefined} aria-label="Unit cost" type="number" min={0} step="0.01" value={it.cost} onChange={(e) => setPo({ ...po, items: po.items.map((x, j) => (j === i ? { ...x, cost: Number(e.target.value) } : x)) })} />
              <button className="mb-2 rounded p-1.5 text-body hover:bg-red-50 hover:text-danger" aria-label="Remove line" onClick={() => setPo({ ...po, items: po.items.filter((_, j) => j !== i) })}>
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setPo({ ...po, items: [...po.items, { medicineId: '', qty: 1, cost: 0 }] })}>
            <PlusIcon className="h-4 w-4" /> Add line
          </Button>
        </div>
      </Modal>

      <Modal
        open={!!receiving}
        onClose={() => setReceiving(null)}
        title={`Receive ${receiving?.number}`}
        description="Enter the batch number and expiry printed on each delivered item."
        size="xl"
        footer={<><Button variant="secondary" onClick={() => setReceiving(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => receivePurchaseOrder(receiving!.id, lines), 'Goods received into stock', () => { setReceiving(null); reload(); }).catch(() => undefined)}>Post goods receipt</Button></>}
      >
        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-3 md:grid-cols-[1.4fr_1fr_1fr_100px_120px]">
              <div className="col-span-2 md:col-span-1"><p className="text-xs text-body">Medicine</p><p className="font-medium">{med(l.medicineId)}</p></div>
              <Input label="Batch no." required value={l.batchNo} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, batchNo: e.target.value } : x)))} />
              <Input label="Expiry" type="date" required value={l.expiry} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, expiry: e.target.value } : x)))} />
              <Input label="Qty" type="number" min={1} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} />
              <Input label="Unit cost" type="number" min={0} step="0.01" value={l.cost} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, cost: Number(e.target.value) } : x)))} />
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        open={!!supplier}
        onClose={() => setSupplier(null)}
        title={supplier?.id ? 'Edit supplier' : 'Add supplier'}
        size="md"
        footer={<><Button variant="secondary" onClick={() => setSupplier(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => saveSupplier(supplier!), 'Supplier saved', () => { setSupplier(null); reloadSuppliers(); }).catch(() => undefined)}>Save</Button></>}
      >
        {supplier && (
          <div className="grid grid-cols-2 gap-4">
            <Input className="col-span-2" label="Name" required value={supplier.name} onChange={(e) => setSupplier({ ...supplier, name: e.target.value })} />
            <Input label="Contact person" value={supplier.contactPerson} onChange={(e) => setSupplier({ ...supplier, contactPerson: e.target.value })} />
            <Input label="Phone" value={supplier.phone} onChange={(e) => setSupplier({ ...supplier, phone: e.target.value })} />
            <Input label="Email" type="email" value={supplier.email} onChange={(e) => setSupplier({ ...supplier, email: e.target.value })} />
            <Input label="Address" value={supplier.address} onChange={(e) => setSupplier({ ...supplier, address: e.target.value })} />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!cancel}
        title={`Cancel ${cancel?.number}?`}
        message="The supplier order is closed without receiving stock."
        confirmLabel="Cancel order"
        danger
        onConfirm={() => run(() => cancelPurchaseOrder(cancel!.id), 'Order cancelled', reload)}
        onClose={() => setCancel(null)}
      />
    </>
  );
};

export default Purchasing;
