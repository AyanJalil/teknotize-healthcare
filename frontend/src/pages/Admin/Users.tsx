import { useState } from 'react';
import { CheckIcon, PlusIcon } from '@heroicons/react/24/outline';
import type { Role, User } from '../../types';
import { Button, Card, ConfirmDialog, DataTable, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Tabs } from '../../components/ui';
import { createUser, getUsers, resetUserPassword, updateUser, type UserInput } from '../../services/admin';
import { PERMISSIONS, ROLE_LABELS, ROLE_PERMISSIONS } from '../../constants/permissions';
import useAsync from '../../hooks/useAsync';
import useDebounce from '../../hooks/useDebounce';
import usePermission from '../../hooks/usePermission';
import useLookups from '../../store/lookupStore';
import { toastError, toastSuccess } from '../../hooks/fireToast';
import { ago, label } from '../../utils/format';

const ROLES = Object.keys(ROLE_LABELS) as Role[];
const EMPTY: UserInput = { name: '', email: '', phone: '', role: 'receptionist', departmentId: '' };

const Users = () => {
  const { user: me } = usePermission();
  const { departments, departmentName, load } = useLookups();
  const [tab, setTab] = useState('users');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [form, setForm] = useState<(UserInput & { id?: string }) | null>(null);
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null);
  const [toggle, setToggle] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useDebounce(search);
  const { data, loading, reload } = useAsync(() => getUsers({ search: q, status: role }), [q, role]);

  const save = async () => {
    if (!form) return;
    setBusy(true);
    try {
      if (form.id) {
        await updateUser(form.id, { name: form.name, phone: form.phone, role: form.role, departmentId: form.departmentId });
        toastSuccess('User updated');
      } else {
        const r = await createUser(form);
        setTemp({ email: r.user.email, password: r.tempPassword });
      }
      setForm(null);
      reload();
      load(true);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (u: User) => {
    try {
      const r = await resetUserPassword(u.id);
      setTemp({ email: u.email, password: r.tempPassword });
    } catch (e) {
      toastError(e);
    }
  };

  return (
    <>
      <PageHeader title="Users & roles" subtitle="Staff accounts and what each role can do." actions={tab === 'users' && <Button onClick={() => setForm({ ...EMPTY })}><PlusIcon className="h-4 w-4" /> Add user</Button>} />
      <Card bodyClassName="p-0">
        <div className="px-4 pt-2">
          <Tabs tabs={[{ key: 'users', label: 'Users' }, { key: 'matrix', label: 'Role permissions' }]} active={tab} onChange={setTab} />
        </div>
        {tab === 'users' ? (
          <>
            <div className="flex flex-wrap gap-3 border-b border-stroke p-4">
              <SearchInput className="min-w-[240px] max-w-md flex-1" value={search} onChange={setSearch} placeholder="Search name or email" />
              <Select aria-label="Role" placeholder="All roles" className="w-56" value={role} onChange={(e) => setRole(e.target.value)}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </Select>
            </div>
            <DataTable
              rows={data?.items}
              rowKey={(u) => u.id}
              loading={loading}
              columns={[
                { key: 'n', header: 'Name', render: (u) => (<div><p className="font-medium">{u.name}{u.id === me?.id && <span className="ml-1 text-xs text-body">(you)</span>}</p><p className="text-xs text-body">{u.email}</p></div>) },
                { key: 'r', header: 'Role', render: (u) => ROLE_LABELS[u.role] },
                { key: 'd', header: 'Department', render: (u) => departmentName(u.departmentId) },
                { key: 'l', header: 'Last sign-in', render: (u) => (u.lastLoginAt ? ago(u.lastLoginAt) : 'Never') },
                { key: 's', header: 'Status', render: (u) => <StatusBadge status={u.status} /> },
                {
                  key: 'a',
                  header: '',
                  align: 'right',
                  render: (u) => (
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => setForm({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, departmentId: u.departmentId ?? '' })}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => reset(u)}>Reset password</Button>
                      {u.id !== me?.id && (
                        <Button size="sm" variant="ghost" className={u.status === 'active' ? 'text-danger' : ''} onClick={() => setToggle(u)}>
                          {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-xs">
              <thead>
                <tr className="border-b border-stroke bg-whiten/60">
                  <th className="sticky left-0 bg-whiten px-4 py-3 text-left font-semibold uppercase tracking-wide text-body">Permission</th>
                  {ROLES.map((r) => <th key={r} className="px-2 py-3 text-center font-semibold text-body">{ROLE_LABELS[r]}</th>)}
                </tr>
              </thead>
              <tbody>
                {PERMISSIONS.map((p) => (
                  <tr key={p} className="border-b border-stroke last:border-0">
                    <td className="sticky left-0 bg-white px-4 py-2 font-mono text-[11px] text-black">{p}</td>
                    {ROLES.map((r) => (
                      <td key={r} className="px-2 py-2 text-center">
                        {ROLE_PERMISSIONS[r].includes(p) ? <CheckIcon className="mx-auto h-4 w-4 text-primary" aria-label="Allowed" /> : <span className="text-stroke" aria-label="Not allowed">–</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-4 py-3 text-xs text-body">The backend enforces this same matrix on every request; hiding a menu item is only a convenience.</p>
          </div>
        )}
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? 'Edit user' : 'Add user'} size="md" footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={busy} onClick={save}>{form?.id ? 'Save' : 'Create user'}</Button></>}>
        {form && (
          <div className="grid grid-cols-2 gap-4">
            <Input className="col-span-2" label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Email" type="email" required disabled={!!form.id} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Select label="Role" value={form.role} disabled={form.id === me?.id} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {ROLES.filter((r) => r !== 'super_admin' || me?.role === 'super_admin').map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </Select>
            <Select label="Department" placeholder="None" value={form.departmentId ?? ''} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            <p className="col-span-2 text-xs text-body">{label(form.role)} can: {ROLE_PERMISSIONS[form.role].length} of {PERMISSIONS.length} permissions. See the Role permissions tab.</p>
          </div>
        )}
      </Modal>

      <Modal open={!!temp} onClose={() => setTemp(null)} title="Temporary password" size="sm" footer={<Button onClick={() => setTemp(null)}>Done</Button>}>
        <p className="text-sm text-body">Share this with <span className="font-medium text-black">{temp?.email}</span> through a secure channel. It is shown only once.</p>
        <p className="mt-4 rounded-md bg-whiten px-4 py-3 text-center font-mono text-lg tracking-wider text-black">{temp?.password}</p>
        <p className="mt-3 text-xs text-body">In production the backend emails an invitation link instead.</p>
      </Modal>

      <ConfirmDialog
        open={!!toggle}
        title={toggle?.status === 'active' ? `Suspend ${toggle?.name}?` : `Reactivate ${toggle?.name}?`}
        message={toggle?.status === 'active' ? 'They are signed out and cannot sign in until reactivated.' : 'They will be able to sign in again.'}
        confirmLabel={toggle?.status === 'active' ? 'Suspend' : 'Reactivate'}
        danger={toggle?.status === 'active'}
        onConfirm={async () => {
          try {
            await updateUser(toggle!.id, { status: toggle!.status === 'active' ? 'suspended' : 'active' });
            toastSuccess('User updated');
            reload();
          } catch (e) {
            toastError(e);
            throw e;
          }
        }}
        onClose={() => setToggle(null)}
      />
    </>
  );
};

export default Users;
