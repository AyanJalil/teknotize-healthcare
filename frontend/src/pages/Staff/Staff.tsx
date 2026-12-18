import { useState } from 'react';
import { addDays, addWeeks, format, startOfWeek } from 'date-fns';
import clsx from 'clsx';
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline';
import type { ShiftType, StaffProfile } from '../../types';
import { Button, Card, DataTable, Input, Modal, PageHeader, SearchInput, Select, Tabs } from '../../components/ui';
import { getShifts, getStaff, saveStaff, setShift } from '../../services/admin';
import useAsync from '../../hooks/useAsync';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { fmtDate, label } from '../../utils/format';

const SHIFT_STYLE: Record<ShiftType, string> = {
  morning: 'bg-primary-50 text-primary-800',
  evening: 'bg-blue-50 text-blue-800',
  night: 'bg-violet-50 text-violet-800',
  off: 'bg-slate-100 text-slate-500',
};

const EMPTY: Omit<StaffProfile, 'id'> = { name: '', designation: '', departmentId: '', phone: '', email: '', employmentStatus: 'permanent', joinedAt: format(new Date(), 'yyyy-MM-dd') };

const Staff = () => {
  const { can } = usePermission();
  const { departments, departmentName } = useLookups();
  const [tab, setTab] = useState('roster');
  const [search, setSearch] = useState('');
  const [week, setWeek] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [form, setForm] = useState<(Omit<StaffProfile, 'id'> & { id?: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const manage = can('staff.manage');
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const from = format(days[0], 'yyyy-MM-dd');
  const to = format(days[6], 'yyyy-MM-dd');
  const { data: staff, reload: reloadStaff } = useAsync(() => getStaff({ search }), [search]);
  const { data: shifts, setData: setShifts } = useAsync(() => getShifts(from, to), [from, to]);

  const shiftOf = (staffId: string, date: string): ShiftType => shifts?.find((s) => s.staffId === staffId && s.date === date)?.shift ?? 'off';

  const change = async (staffId: string, date: string, shift: ShiftType) => {
    try {
      const saved = await setShift(staffId, date, shift);
      setShifts([...(shifts ?? []).filter((s) => !(s.staffId === staffId && s.date === date)), saved]);
    } catch (e) {
      toastError(e);
    }
  };

  const save = async () => {
    if (!form) return;
    setBusy(true);
    try {
      await saveStaff(form);
      toastSuccess('Staff profile saved');
      setForm(null);
      reloadStaff();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const active = (staff ?? []).filter((s) => s.employmentStatus !== 'resigned');

  return (
    <>
      <PageHeader
        title="Staff & roster"
        subtitle="Staff directory and weekly duty roster."
        actions={manage && <Button onClick={() => setForm({ ...EMPTY, departmentId: departments[0]?.id ?? '' })}><PlusIcon className="h-4 w-4" /> Add staff</Button>}
      />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-2">
          <Tabs tabs={[{ key: 'roster', label: 'Duty roster' }, { key: 'directory', label: 'Directory', count: staff?.length }]} active={tab} onChange={setTab} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stroke p-4">
          <SearchInput className="max-w-sm flex-1" value={search} onChange={setSearch} placeholder="Search name or designation" />
          {tab === 'roster' && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" aria-label="Previous week" onClick={() => setWeek(addWeeks(week, -1))}><ChevronLeftIcon className="h-4 w-4" /></Button>
              <span className="min-w-[180px] text-center text-sm font-medium">{format(days[0], 'd MMM')} – {format(days[6], 'd MMM yyyy')}</span>
              <Button variant="secondary" aria-label="Next week" onClick={() => setWeek(addWeeks(week, 1))}><ChevronRightIcon className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
        {tab === 'roster' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-stroke bg-whiten/60 text-left text-xs uppercase tracking-wide text-body">
                  <th className="px-4 py-3 font-semibold">Staff</th>
                  {days.map((d) => <th key={d.toISOString()} className="px-2 py-3 text-center font-semibold">{format(d, 'EEE d')}</th>)}
                </tr>
              </thead>
              <tbody>
                {active.map((s) => (
                  <tr key={s.id} className="border-b border-stroke last:border-0">
                    <td className="px-4 py-2"><p className="font-medium">{s.name}</p><p className="text-xs text-body">{s.designation}</p></td>
                    {days.map((d) => {
                      const date = format(d, 'yyyy-MM-dd');
                      const v = shiftOf(s.id, date);
                      return (
                        <td key={date} className="px-1.5 py-2 text-center">
                          {manage ? (
                            <select
                              aria-label={`${s.name} ${format(d, 'EEEE')}`}
                              value={v}
                              onChange={(e) => change(s.id, date, e.target.value as ShiftType)}
                              className={clsx('w-full rounded-md border-0 px-1.5 py-1.5 text-xs font-medium outline-none focus:ring-2 focus:ring-primary/30', SHIFT_STYLE[v])}
                            >
                              {(['morning', 'evening', 'night', 'off'] as ShiftType[]).map((t) => <option key={t} value={t}>{label(t)}</option>)}
                            </select>
                          ) : (
                            <span className={clsx('block rounded-md px-1.5 py-1.5 text-xs font-medium', SHIFT_STYLE[v])}>{label(v)}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-4 py-3 text-xs text-body">Morning 08:00–14:00 · Evening 14:00–20:00 · Night 20:00–08:00</p>
          </div>
        ) : (
          <DataTable
            rows={staff}
            rowKey={(s) => s.id}
            onRowClick={manage ? (s) => setForm({ ...s }) : undefined}
            columns={[
              { key: 'n', header: 'Name', render: (s) => <span className="font-medium">{s.name}</span> },
              { key: 'd', header: 'Designation', render: (s) => s.designation },
              { key: 'dep', header: 'Department', render: (s) => departmentName(s.departmentId) },
              { key: 'p', header: 'Phone', render: (s) => s.phone || '—' },
              { key: 'st', header: 'Employment', render: (s) => label(s.employmentStatus) },
              { key: 'j', header: 'Joined', render: (s) => fmtDate(s.joinedAt) },
              { key: 'u', header: 'System user', render: (s) => (s.userId ? 'Yes' : '—') },
            ]}
          />
        )}
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit staff' : 'Add staff'} size="md" footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
        {form && (
          <div className="grid grid-cols-2 gap-4">
            <Input className="col-span-2" label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Designation" required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            <Select label="Department" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Select label="Employment" value={form.employmentStatus} onChange={(e) => setForm({ ...form, employmentStatus: e.target.value as StaffProfile['employmentStatus'] })}>
              {['permanent', 'contract', 'visiting', 'resigned'].map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </Select>
            <Input label="Joined" type="date" value={form.joinedAt} onChange={(e) => setForm({ ...form, joinedAt: e.target.value })} />
            <p className="col-span-2 text-xs text-body">Salary and payroll are not part of this release and will only be visible to HR/accounts roles.</p>
          </div>
        )}
      </Modal>
    </>
  );
};

export default Staff;
