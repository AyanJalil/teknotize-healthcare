// Reference data most screens need to turn ids into names. Loaded once per
// session after sign-in and refreshed after admin edits.
import { create } from 'zustand';
import type { Department, User, Ward } from '../types';
import { getDepartments, getDirectory } from '../services/admin';
import { getWards } from '../services/admissions';

type DirectoryEntry = Pick<User, 'id' | 'name' | 'role' | 'departmentId'>;

interface LookupState {
  loaded: boolean;
  users: DirectoryEntry[];
  departments: Department[];
  wards: Ward[];
  load: (force?: boolean) => Promise<void>;
  userName: (id?: string) => string;
  departmentName: (id?: string) => string;
  wardName: (id?: string) => string;
  doctors: () => DirectoryEntry[];
}

const useLookups = create<LookupState>()((set, get) => ({
  loaded: false,
  users: [],
  departments: [],
  wards: [],
  load: async (force = false) => {
    if (get().loaded && !force) return;
    const [users, departments, wards] = await Promise.all([getDirectory(), getDepartments(), getWards()]);
    set({ users, departments, wards, loaded: true });
  },
  userName: (id) => get().users.find((u) => u.id === id)?.name ?? '—',
  departmentName: (id) => get().departments.find((d) => d.id === id)?.name ?? '—',
  wardName: (id) => get().wards.find((w) => w.id === id)?.name ?? '—',
  doctors: () => get().users.filter((u) => u.role === 'doctor'),
}));

export default useLookups;
