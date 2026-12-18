import type { Role } from '../types';

// Least-privilege permission matrix (SRS section 3). The sidebar, the route
// guards and the mock API all read from this one map. The backend must enforce
// the same matrix server-side; the frontend checks are only for UX.

export const PERMISSIONS = [
  'dashboard.view',
  'patients.view',
  'patients.create',
  'patients.edit',
  'patients.clinical', // allergies, history, encounters, results
  'appointments.view',
  'appointments.manage',
  'queue.view',
  'encounters.view',
  'encounters.write',
  'vitals.write',
  'admissions.view',
  'admissions.manage',
  'nursing.write',
  'lab.view',
  'lab.process',
  'lab.verify',
  'pharmacy.view',
  'pharmacy.dispense',
  'pharmacy.stock', // receive, adjust
  'inventory.purchase',
  'billing.view',
  'billing.collect',
  'billing.refund', // discounts, refunds, voids
  'finance.closing',
  'staff.view',
  'staff.manage',
  'reports.view',
  'reports.export',
  'admin.users',
  'admin.config',
  'audit.view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const all = [...PERMISSIONS] as Permission[];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: all,
  admin: all.filter((p) => p !== 'lab.verify' && p !== 'encounters.write'),
  receptionist: [
    'dashboard.view',
    'patients.view',
    'patients.create',
    'patients.edit',
    'appointments.view',
    'appointments.manage',
    'queue.view',
    'admissions.view',
    'billing.view',
    'billing.collect',
  ],
  doctor: [
    'dashboard.view',
    'patients.view',
    'patients.clinical',
    'appointments.view',
    'queue.view',
    'encounters.view',
    'encounters.write',
    'vitals.write',
    'admissions.view',
    'admissions.manage',
    'nursing.write',
    'lab.view',
    'pharmacy.view',
  ],
  nurse: [
    'dashboard.view',
    'patients.view',
    'patients.clinical',
    'queue.view',
    'encounters.view',
    'vitals.write',
    'admissions.view',
    'nursing.write',
    'lab.view',
  ],
  lab_tech: [
    'dashboard.view',
    'patients.view',
    'lab.view',
    'lab.process',
    'lab.verify',
    'reports.view',
  ],
  pharmacist: [
    'dashboard.view',
    'patients.view',
    'pharmacy.view',
    'pharmacy.dispense',
    'pharmacy.stock',
    'inventory.purchase',
    'reports.view',
  ],
  accountant: [
    'dashboard.view',
    'patients.view',
    'billing.view',
    'billing.collect',
    'billing.refund',
    'finance.closing',
    'reports.view',
    'reports.export',
  ],
  inventory_officer: [
    'dashboard.view',
    'pharmacy.view',
    'pharmacy.stock',
    'inventory.purchase',
    'reports.view',
  ],
};

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  admin: 'Hospital Admin',
  receptionist: 'Receptionist',
  doctor: 'Doctor',
  nurse: 'Nurse',
  lab_tech: 'Lab Technician',
  pharmacist: 'Pharmacist',
  accountant: 'Accountant / Cashier',
  inventory_officer: 'Inventory Officer',
};

export const can = (role: Role | undefined, perm: Permission) =>
  !!role && ROLE_PERMISSIONS[role].includes(perm);
