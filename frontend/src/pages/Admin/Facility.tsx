import { useState } from 'react';
import clsx from 'clsx';
import { PlusIcon } from '@heroicons/react/24/outline';
import type { Department, DoctorSchedule, LabTest, ServiceCategory, ServiceItem, Ward } from '../../types';
import { Badge, Button, Card, DataTable, Input, Modal, PageHeader, Select, Tabs } from '../../components/ui';
import { addBed, getDepartments, getServices, saveDepartment, saveSchedule, saveService, saveWard } from '../../services/admin';
import { getBeds, getWards } from '../../services/admissions';
import { getSchedules } from '../../services/appointments';
import { getLabTests, saveLabTest } from '../../services/lab';
import useAsync from '../../hooks/useAsync';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { label, money } from '../../utils/format';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Editing =
  | { kind: 'department'; value: Omit<Department, 'id'> & { id?: string } }
  | { kind: 'ward'; value: Omit<Ward, 'id'> & { id?: string }; beds: number; prefix: string }
  | { kind: 'bed'; wardId: string; number: string }
  | { kind: 'service'; value: Omit<ServiceItem, 'id'> & { id?: string } }
  | { kind: 'test'; value: Omit<LabTest, 'id'> & { id?: string } }
  | { kind: 'schedule'; value: DoctorSchedule };

const NAMES: Record<Editing['kind'], string> = { department: 'department', ward: 'ward', bed: 'bed', service: 'service', test: 'lab test', schedule: 'doctor schedule' };

const modalTitle = (e: Editing | null) => {
  if (!e) return '';
  const isNew = e.kind === 'bed' || (e.kind !== 'schedule' && !e.value.id);
  return `${isNew ? 'Add' : 'Edit'} ${NAMES[e.kind]}`;
};

const Facility = () => {
  const lookups = useLookups();
  const [tab, setTab] = useState('departments');
  const [edit, setEdit] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: departments, reload: rDep } = useAsync(getDepartments, []);
  const { data: wardData, reload: rWard } = useAsync(async () => ({ wards: await getWards(), beds: await getBeds() }), []);
  const { data: services, reload: rSvc } = useAsync(getServices, []);
  const { data: tests, reload: rTest } = useAsync(getLabTests, []);
  const { data: schedules, reload: rSch } = useAsync(getSchedules, []);

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      if (edit.kind === 'department') { await saveDepartment(edit.value); rDep(); }
      if (edit.kind === 'ward') { await saveWard(edit.value, edit.beds, edit.prefix); rWard(); }
      if (edit.kind === 'bed') { await addBed(edit.wardId, edit.number); rWard(); }
      if (edit.kind === 'service') { await saveService(edit.value); rSvc(); }
      if (edit.kind === 'test') { await saveLabTest(edit.value); rTest(); }
      if (edit.kind === 'schedule') { await saveSchedule(edit.value); rSch(); }
      await lookups.load(true);
      toastSuccess('Saved');
      setEdit(null);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const addAction: Record<string, () => void> = {
    departments: () => setEdit({ kind: 'department', value: { code: '', name: '', type: 'clinical' } }),
    wards: () => setEdit({ kind: 'ward', value: { name: '', type: 'general', floor: '', dailyRate: 0 }, beds: 4, prefix: '' }),
    services: () => setEdit({ kind: 'service', value: { code: '', name: '', category: 'procedure', price: 0, active: true } }),
    tests: () => setEdit({ kind: 'test', value: { code: '', name: '', category: '', specimen: 'Serum', unit: '', refText: '', price: 0, tatHours: 24, preparation: 'None' } }),
  };

  return (
    <>
      <PageHeader title="Facility setup" subtitle="Departments, wards and beds, price lists, lab catalog and doctor schedules." actions={addAction[tab] && <Button onClick={addAction[tab]}><PlusIcon className="h-4 w-4" /> Add</Button>} />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs
            tabs={[
              { key: 'departments', label: 'Departments' },
              { key: 'wards', label: 'Wards & beds' },
              { key: 'services', label: 'Service price list' },
              { key: 'tests', label: 'Lab test catalog' },
              { key: 'schedules', label: 'Doctor schedules' },
            ]}
            active={tab}
            onChange={setTab}
          />
        </div>

        {tab === 'departments' && (
          <DataTable rows={departments} rowKey={(d) => d.id} onRowClick={(d) => setEdit({ kind: 'department', value: { ...d } })} columns={[
            { key: 'c', header: 'Code', render: (d) => <span className="font-mono">{d.code}</span> },
            { key: 'n', header: 'Name', render: (d) => <span className="font-medium">{d.name}</span> },
            { key: 't', header: 'Type', render: (d) => label(d.type) },
          ]} />
        )}

        {tab === 'wards' && (
          <div className="divide-y divide-stroke">
            {wardData?.wards.map((w) => {
              const beds = wardData.beds.filter((b) => b.wardId === w.id);
              return (
                <div key={w.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                  <div>
                    <p className="font-medium text-black">{w.name}</p>
                    <p className="text-xs text-body">{label(w.type)} · {w.floor} floor · {money(w.dailyRate)}/day · {beds.length} beds</p>
                    <div className="mt-2 flex flex-wrap gap-1">{beds.map((b) => <Badge key={b.id}>{b.number}</Badge>)}</div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setEdit({ kind: 'bed', wardId: w.id, number: '' })}>Add bed</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEdit({ kind: 'ward', value: { ...w }, beds: 0, prefix: '' })}>Edit</Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'services' && (
          <DataTable rows={services} rowKey={(s) => s.id} onRowClick={(s) => setEdit({ kind: 'service', value: { ...s } })} columns={[
            { key: 'c', header: 'Code', render: (s) => <span className="font-mono">{s.code}</span> },
            { key: 'n', header: 'Service', render: (s) => <span className="font-medium">{s.name}</span> },
            { key: 'cat', header: 'Category', render: (s) => label(s.category) },
            { key: 'p', header: 'Price', align: 'right', render: (s) => money(s.price) },
            { key: 'a', header: 'Status', render: (s) => (s.active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>) },
          ]} />
        )}

        {tab === 'tests' && (
          <DataTable rows={tests} rowKey={(t) => t.id} onRowClick={(t) => setEdit({ kind: 'test', value: { ...t } })} columns={[
            { key: 'c', header: 'Code', render: (t) => <span className="font-mono">{t.code}</span> },
            { key: 'n', header: 'Test', render: (t) => <span className="font-medium">{t.name}</span> },
            { key: 's', header: 'Specimen', render: (t) => t.specimen },
            { key: 'r', header: 'Reference range', render: (t) => t.refText },
            { key: 'tat', header: 'TAT', align: 'right', render: (t) => `${t.tatHours} h` },
            { key: 'p', header: 'Price', align: 'right', render: (t) => money(t.price) },
          ]} />
        )}

        {tab === 'schedules' && (
          <DataTable
            rows={lookups.doctors()}
            rowKey={(d) => d.id}
            onRowClick={(d) => setEdit({ kind: 'schedule', value: schedules?.find((s) => s.doctorId === d.id) ?? { doctorId: d.id, days: [1, 2, 3, 4, 5], start: '09:00', end: '13:00', slotMin: 15, fee: 2000 } })}
            columns={[
              { key: 'n', header: 'Doctor', render: (d) => <span className="font-medium">{d.name}</span> },
              { key: 'd', header: 'Days', render: (d) => schedules?.find((s) => s.doctorId === d.id)?.days.map((x) => DAYS[x]).join(', ') ?? <span className="text-body">Not set</span> },
              { key: 'h', header: 'Hours', render: (d) => { const s = schedules?.find((x) => x.doctorId === d.id); return s ? `${s.start}–${s.end}` : '—'; } },
              { key: 's', header: 'Slot', render: (d) => { const s = schedules?.find((x) => x.doctorId === d.id); return s ? `${s.slotMin} min` : '—'; } },
              { key: 'f', header: 'Fee', align: 'right', render: (d) => { const s = schedules?.find((x) => x.doctorId === d.id); return s ? money(s.fee) : '—'; } },
            ]}
          />
        )}
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={modalTitle(edit)} size="md" footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
        {edit?.kind === 'department' && (
          <div className="grid grid-cols-2 gap-4">
            <Input label="Code" required value={edit.value.code} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, code: e.target.value.toUpperCase() } })} />
            <Select label="Type" value={edit.value.type} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, type: e.target.value as Department['type'] } })}>
              <option value="clinical">Clinical</option>
              <option value="support">Support</option>
            </Select>
            <Input className="col-span-2" label="Name" required value={edit.value.name} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, name: e.target.value } })} />
          </div>
        )}
        {edit?.kind === 'ward' && (
          <div className="grid grid-cols-2 gap-4">
            <Input className="col-span-2" label="Ward name" required value={edit.value.name} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, name: e.target.value } })} />
            <Select label="Type" value={edit.value.type} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, type: e.target.value as Ward['type'] } })}>
              {['general', 'private', 'icu', 'maternity', 'pediatric'].map((t) => <option key={t} value={t}>{label(t)}</option>)}
            </Select>
            <Input label="Floor" value={edit.value.floor} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, floor: e.target.value } })} />
            <Input label="Daily rate" type="number" min={0} value={edit.value.dailyRate} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, dailyRate: Number(e.target.value) } })} />
            {!edit.value.id && (
              <>
                <Input label="Number of beds" type="number" min={0} value={edit.beds} onChange={(e) => setEdit({ ...edit, beds: Number(e.target.value) })} />
                <Input label="Bed number prefix" placeholder="e.g. W" value={edit.prefix} onChange={(e) => setEdit({ ...edit, prefix: e.target.value })} />
              </>
            )}
          </div>
        )}
        {edit?.kind === 'bed' && <Input label="Bed number" required value={edit.number} onChange={(e) => setEdit({ ...edit, number: e.target.value })} />}
        {edit?.kind === 'service' && (
          <div className="grid grid-cols-2 gap-4">
            <Input label="Code" required value={edit.value.code} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, code: e.target.value.toUpperCase() } })} />
            <Select label="Category" value={edit.value.category} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, category: e.target.value as ServiceCategory } })}>
              {['consultation', 'procedure', 'room', 'lab', 'pharmacy', 'other'].map((c) => <option key={c} value={c}>{label(c)}</option>)}
            </Select>
            <Input className="col-span-2" label="Name" required value={edit.value.name} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, name: e.target.value } })} />
            <Input label="Price" type="number" min={0} value={edit.value.price} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, price: Number(e.target.value) } })} />
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={edit.value.active} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, active: e.target.checked } })} /> Active</label>
          </div>
        )}
        {edit?.kind === 'test' && (
          <div className="grid grid-cols-2 gap-4">
            <Input label="Code" required value={edit.value.code} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, code: e.target.value.toUpperCase() } })} />
            <Input label="Category" value={edit.value.category} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, category: e.target.value } })} />
            <Input className="col-span-2" label="Test name" required value={edit.value.name} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, name: e.target.value } })} />
            <Input label="Specimen" value={edit.value.specimen} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, specimen: e.target.value } })} />
            <Input label="Unit" value={edit.value.unit} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, unit: e.target.value } })} />
            <Input label="Ref. low" type="number" step="any" value={edit.value.refLow ?? ''} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, refLow: e.target.value === '' ? undefined : Number(e.target.value) } })} />
            <Input label="Ref. high" type="number" step="any" value={edit.value.refHigh ?? ''} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, refHigh: e.target.value === '' ? undefined : Number(e.target.value) } })} />
            <Input className="col-span-2" label="Reference range (as printed)" value={edit.value.refText} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, refText: e.target.value } })} />
            <Input label="Price" type="number" min={0} value={edit.value.price} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, price: Number(e.target.value) } })} />
            <Input label="Turnaround (hours)" type="number" min={1} value={edit.value.tatHours} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, tatHours: Number(e.target.value) } })} />
            <Input className="col-span-2" label="Patient preparation" value={edit.value.preparation} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, preparation: e.target.value } })} />
          </div>
        )}
        {edit?.kind === 'schedule' && (
          <div className="space-y-4">
            <p className="text-sm font-medium text-black">{lookups.userName(edit.value.doctorId)}</p>
            <div>
              <p className="mb-1.5 text-sm font-medium text-black">Working days</p>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d, i) => {
                  const on = edit.value.days.includes(i);
                  return (
                    <button key={d} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, value: { ...edit.value, days: on ? edit.value.days.filter((x) => x !== i) : [...edit.value.days, i].sort() } })} className={clsx('rounded-md border px-3 py-1.5 text-sm', on ? 'border-primary bg-primary text-white' : 'border-stroke')}>
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Start" type="time" value={edit.value.start} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, start: e.target.value } })} />
              <Input label="End" type="time" value={edit.value.end} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, end: e.target.value } })} />
              <Select label="Slot length" value={edit.value.slotMin} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, slotMin: Number(e.target.value) } })}>
                {[10, 15, 20, 30].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </Select>
              <Input label="Consultation fee" type="number" min={0} value={edit.value.fee} onChange={(e) => setEdit({ ...edit, value: { ...edit.value, fee: Number(e.target.value) } })} />
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};

export default Facility;
