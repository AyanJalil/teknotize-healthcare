import type { ComponentType, SVGProps } from 'react';
import {
  BanknotesIcon,
  BeakerIcon,
  BuildingOffice2Icon,
  CalendarDaysIcon,
  ChartBarIcon,
  ClipboardDocumentListIcon,
  Cog6ToothIcon,
  CubeIcon,
  DocumentTextIcon,
  HeartIcon,
  HomeIcon,
  IdentificationIcon,
  QueueListIcon,
  ShieldCheckIcon,
  ShoppingCartIcon,
  Squares2X2Icon,
  UserGroupIcon,
  UsersIcon,
  WalletIcon,
  BookOpenIcon,
  ArchiveBoxIcon,
  ReceiptPercentIcon,
} from '@heroicons/react/24/outline';
import type { Permission } from './permissions';

export interface NavItem {
  label: string;
  path: string;
  perm: Permission;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAVIGATION: NavGroup[] = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', path: '/dashboard', perm: 'dashboard.view', icon: HomeIcon }],
  },
  {
    title: 'Front desk',
    items: [
      { label: 'Patients', path: '/patients', perm: 'patients.view', icon: UsersIcon },
      { label: 'Appointments', path: '/appointments', perm: 'appointments.view', icon: CalendarDaysIcon },
      { label: 'Queue board', path: '/queue', perm: 'queue.view', icon: QueueListIcon },
    ],
  },
  {
    title: 'Clinical',
    items: [
      { label: 'Doctor workspace', path: '/doctor', perm: 'encounters.write', icon: HeartIcon },
      { label: 'Encounters', path: '/encounters', perm: 'encounters.view', icon: ClipboardDocumentListIcon },
      { label: 'Admissions', path: '/admissions', perm: 'admissions.view', icon: IdentificationIcon },
      { label: 'Ward & beds', path: '/beds', perm: 'admissions.view', icon: Squares2X2Icon },
      { label: 'Nursing station', path: '/nursing', perm: 'nursing.write', icon: BookOpenIcon },
    ],
  },
  {
    title: 'Diagnostics',
    items: [{ label: 'Laboratory', path: '/lab', perm: 'lab.view', icon: BeakerIcon }],
  },
  {
    title: 'Pharmacy',
    items: [
      { label: 'Prescription queue', path: '/pharmacy/prescriptions', perm: 'pharmacy.view', icon: DocumentTextIcon },
      { label: 'Stock & batches', path: '/pharmacy/stock', perm: 'pharmacy.view', icon: CubeIcon },
      { label: 'Stock ledger', path: '/pharmacy/ledger', perm: 'pharmacy.view', icon: ArchiveBoxIcon },
      { label: 'Purchasing', path: '/pharmacy/purchasing', perm: 'inventory.purchase', icon: ShoppingCartIcon },
    ],
  },
  {
    title: 'Finance',
    items: [
      { label: 'Invoices', path: '/billing', perm: 'billing.view', icon: ReceiptPercentIcon },
      { label: 'Daily closing', path: '/billing/closing', perm: 'finance.closing', icon: WalletIcon },
      { label: 'Expenses', path: '/billing/expenses', perm: 'finance.closing', icon: BanknotesIcon },
    ],
  },
  {
    title: 'Management',
    items: [
      { label: 'Staff & roster', path: '/staff', perm: 'staff.view', icon: UserGroupIcon },
      { label: 'Reports', path: '/reports', perm: 'reports.view', icon: ChartBarIcon },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Users & roles', path: '/admin/users', perm: 'admin.users', icon: ShieldCheckIcon },
      { label: 'Facility setup', path: '/admin/facility', perm: 'admin.config', icon: BuildingOffice2Icon },
      { label: 'Settings', path: '/admin/settings', perm: 'admin.config', icon: Cog6ToothIcon },
      { label: 'Audit log', path: '/admin/audit', perm: 'audit.view', icon: ClipboardDocumentListIcon },
    ],
  },
];
