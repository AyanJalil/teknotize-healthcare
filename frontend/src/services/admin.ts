import type {
  AuditLog,
  Bed,
  Department,
  DoctorSchedule,
  FacilitySettings,
  ListQuery,
  Paged,
  Role,
  ServiceItem,
  Shift,
  ShiftType,
  StaffProfile,
  User,
  Ward,
} from '../types';
import { ApiError, apiCall } from './config';
import {
  audit,
  clone,
  commit,
  currentUser,
  db,
  matches,
  notFound,
  nowIso,
  paginate,
  requirePerm,
  resetDb,
  uid,
} from './mock/db';

/* ---------------- users & roles ---------------- */

/** Lightweight directory (id, name, role) every signed-in user may read. */
export const getDirectory = () =>
  apiCall<Pick<User, 'id' | 'name' | 'role' | 'departmentId'>[]>({ url: 'users/directory', method: 'get' }, () => {
    currentUser();
    return db().users.map(({ id, name, role, departmentId }) => ({ id, name, role, departmentId }));
  });

export const getUsers = (q: ListQuery = {}) =>
  apiCall<Paged<User>>({ url: 'users', method: 'get', data: q }, () => {
    requirePerm('admin.users');
    const list = db().users.filter(
      (u) => (!q.status || u.role === q.status) && matches(q.search, u.name, u.email),
    );
    return clone(paginate(list, { pageSize: 50, ...q }));
  });

export interface UserInput {
  name: string;
  email: string;
  phone: string;
  role: Role;
  departmentId?: string;
}

export const createUser = (input: UserInput) =>
  apiCall<{ user: User; tempPassword: string }>({ url: 'users', method: 'post', data: input }, () => {
    const actor = requirePerm('admin.users');
    const d = db();
    if (!input.name.trim() || !/^\S+@\S+\.\S+$/.test(input.email)) throw new ApiError(422, 'Name and a valid email are required.');
    if (d.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) throw new ApiError(409, 'A user with this email already exists.');
    if (input.role === 'super_admin' && actor.role !== 'super_admin') throw new ApiError(403, 'Only a super admin can create another super admin.');
    const user: User = { ...input, id: uid(), status: 'active', createdAt: nowIso() };
    const tempPassword = Math.random().toString(36).slice(2, 10);
    d.users.push(user);
    d.passwords[user.id] = tempPassword;
    audit('create', 'user', user.id, `${user.email} as ${user.role}`);
    commit();
    return clone({ user, tempPassword });
  });

export const updateUser = (id: string, input: Partial<UserInput> & { status?: User['status'] }) =>
  apiCall<User>({ url: `users/${id}`, method: 'patch', data: input }, () => {
    const actor = requirePerm('admin.users');
    const u = db().users.find((x) => x.id === id);
    if (!u) notFound('User');
    if (u.id === actor.id && (input.status === 'suspended' || (input.role && input.role !== u.role))) {
      throw new ApiError(422, 'You cannot suspend yourself or change your own role.');
    }
    if ((u.role === 'super_admin' || input.role === 'super_admin') && actor.role !== 'super_admin') {
      throw new ApiError(403, 'Only a super admin can change super admin accounts.');
    }
    Object.assign(u, input);
    audit(input.status ? `user_${input.status}` : 'update', 'user', u.id, Object.keys(input).join(', '));
    commit();
    return clone(u);
  });

export const resetUserPassword = (id: string) =>
  apiCall<{ tempPassword: string }>({ url: `users/${id}/reset-password`, method: 'post' }, () => {
    requirePerm('admin.users');
    const d = db();
    if (!d.users.some((u) => u.id === id)) notFound('User');
    const tempPassword = Math.random().toString(36).slice(2, 10);
    d.passwords[id] = tempPassword;
    audit('reset_password', 'user', id);
    commit();
    return { tempPassword };
  });

/* ---------------- facility setup ---------------- */

export const getDepartments = () =>
  apiCall<Department[]>({ url: 'departments', method: 'get' }, () => clone(db().departments));

export const saveDepartment = (dep: Omit<Department, 'id'> & { id?: string }) =>
  apiCall<Department>({ url: dep.id ? `departments/${dep.id}` : 'departments', method: dep.id ? 'patch' : 'post', data: dep }, () => {
    requirePerm('admin.config');
    const d = db();
    if (!dep.name.trim() || !dep.code.trim()) throw new ApiError(422, 'Code and name are required.');
    if (d.departments.some((x) => x.code === dep.code && x.id !== dep.id)) throw new ApiError(409, 'Department code already exists.');
    let saved: Department;
    if (dep.id) {
      saved = d.departments.find((x) => x.id === dep.id)!;
      Object.assign(saved, dep);
    } else {
      saved = { ...dep, id: uid() };
      d.departments.push(saved);
    }
    audit(dep.id ? 'update' : 'create', 'department', saved.id, saved.name);
    commit();
    return clone(saved);
  });

export const saveWard = (w: Omit<Ward, 'id'> & { id?: string }, bedCount?: number, bedPrefix?: string) =>
  apiCall<Ward>({ url: w.id ? `wards/${w.id}` : 'wards', method: w.id ? 'patch' : 'post', data: { ...w, bedCount, bedPrefix } }, () => {
    requirePerm('admin.config');
    const d = db();
    if (!w.name.trim()) throw new ApiError(422, 'Ward name is required.');
    let saved: Ward;
    if (w.id) {
      saved = d.wards.find((x) => x.id === w.id)!;
      Object.assign(saved, w);
    } else {
      saved = { ...w, id: uid() };
      d.wards.push(saved);
      for (let i = 1; i <= (bedCount ?? 0); i++) {
        d.beds.push({ id: uid(), wardId: saved.id, number: `${bedPrefix ?? ''}${i}`, status: 'available' });
      }
    }
    audit(w.id ? 'update' : 'create', 'ward', saved.id, saved.name);
    commit();
    return clone(saved);
  });

export const addBed = (wardId: string, number: string) =>
  apiCall<Bed>({ url: 'beds', method: 'post', data: { wardId, number } }, () => {
    requirePerm('admin.config');
    const d = db();
    if (!number.trim()) throw new ApiError(422, 'Bed number is required.');
    if (d.beds.some((b) => b.wardId === wardId && b.number === number)) throw new ApiError(409, 'Bed number already exists in this ward.');
    const bed: Bed = { id: uid(), wardId, number, status: 'available' };
    d.beds.push(bed);
    audit('create', 'bed', bed.id, number);
    commit();
    return clone(bed);
  });

export const getServices = () =>
  apiCall<ServiceItem[]>({ url: 'services', method: 'get' }, () => clone(db().services));

export const saveService = (s: Omit<ServiceItem, 'id'> & { id?: string }) =>
  apiCall<ServiceItem>({ url: s.id ? `services/${s.id}` : 'services', method: s.id ? 'patch' : 'post', data: s }, () => {
    requirePerm('admin.config');
    const d = db();
    if (!s.code.trim() || !s.name.trim() || s.price < 0) throw new ApiError(422, 'Code, name and a valid price are required.');
    if (d.services.some((x) => x.code === s.code && x.id !== s.id)) throw new ApiError(409, 'Service code already exists.');
    let saved: ServiceItem;
    if (s.id) {
      saved = d.services.find((x) => x.id === s.id)!;
      Object.assign(saved, s);
    } else {
      saved = { ...s, id: uid() };
      d.services.push(saved);
    }
    audit(s.id ? 'update' : 'create', 'service', saved.id, `${saved.code} @ ${saved.price}`);
    commit();
    return clone(saved);
  });

export const saveSchedule = (s: DoctorSchedule) =>
  apiCall<DoctorSchedule>({ url: `doctor-schedules/${s.doctorId}`, method: 'put', data: s }, () => {
    requirePerm('admin.config');
    const d = db();
    if (s.start >= s.end) throw new ApiError(422, 'End time must be after start time.');
    const i = d.schedules.findIndex((x) => x.doctorId === s.doctorId);
    if (i >= 0) d.schedules[i] = s;
    else d.schedules.push(s);
    audit('update', 'doctor_schedule', s.doctorId);
    commit();
    return clone(s);
  });

export const getSettings = () =>
  apiCall<FacilitySettings>({ url: 'settings', method: 'get' }, () => clone(db().settings));

export const saveSettings = (s: FacilitySettings) =>
  apiCall<FacilitySettings>({ url: 'settings', method: 'put', data: s }, () => {
    requirePerm('admin.config');
    if (!s.facilityName.trim()) throw new ApiError(422, 'Facility name is required.');
    if (s.taxRate < 0 || s.taxRate > 100) throw new ApiError(422, 'Tax rate must be between 0 and 100.');
    db().settings = s;
    audit('update', 'settings');
    commit();
    return clone(s);
  });

export const getAuditLogs = (q: ListQuery = {}) =>
  apiCall<Paged<AuditLog>>({ url: 'audit-logs', method: 'get', data: q }, () => {
    requirePerm('audit.view');
    const list = db().audit.filter(
      (a) => (!q.status || a.entity === q.status) && matches(q.search, a.actorName, a.action, a.entity, a.details),
    );
    return clone(paginate(list, { pageSize: 25, ...q }));
  });

/** Demo only: wipe local data back to the seed. */
export const resetDemoData = () =>
  apiCall<{ ok: true }>({ url: 'demo/reset', method: 'post' }, () => {
    requirePerm('admin.config');
    resetDb();
    return { ok: true };
  });

/* ---------------- staff & roster ---------------- */

export const getStaff = (q: ListQuery = {}) =>
  apiCall<StaffProfile[]>({ url: 'staff', method: 'get', data: q }, () => {
    requirePerm('staff.view');
    return clone(db().staff.filter((s) => matches(q.search, s.name, s.designation)));
  });

export const saveStaff = (s: Omit<StaffProfile, 'id'> & { id?: string }) =>
  apiCall<StaffProfile>({ url: s.id ? `staff/${s.id}` : 'staff', method: s.id ? 'patch' : 'post', data: s }, () => {
    requirePerm('staff.manage');
    const d = db();
    if (!s.name.trim() || !s.designation.trim()) throw new ApiError(422, 'Name and designation are required.');
    let saved: StaffProfile;
    if (s.id) {
      saved = d.staff.find((x) => x.id === s.id)!;
      Object.assign(saved, s);
    } else {
      saved = { ...s, id: uid() };
      d.staff.push(saved);
    }
    audit(s.id ? 'update' : 'create', 'staff', saved.id, saved.name);
    commit();
    return clone(saved);
  });

export const getShifts = (from: string, to: string) =>
  apiCall<Shift[]>({ url: 'shifts', method: 'get', data: { from, to } }, () => {
    requirePerm('staff.view');
    return clone(db().shifts.filter((s) => s.date >= from && s.date <= to));
  });

export const setShift = (staffId: string, date: string, shift: ShiftType) =>
  apiCall<Shift>({ url: 'shifts', method: 'put', data: { staffId, date, shift } }, () => {
    requirePerm('staff.manage');
    const d = db();
    let s = d.shifts.find((x) => x.staffId === staffId && x.date === date);
    if (s) s.shift = shift;
    else {
      s = { id: uid(), staffId, date, shift };
      d.shifts.push(s);
    }
    commit();
    return clone(s);
  });
