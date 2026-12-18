import clsx from 'clsx';
import { label } from '../../utils/format';

type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'teal' | 'violet';

const tones: Record<Tone, string> = {
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-50 text-blue-700',
  green: 'bg-green-50 text-green-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  teal: 'bg-primary-50 text-primary-800',
  violet: 'bg-violet-50 text-violet-700',
};

export const Badge = ({ tone = 'gray', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) => (
  <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium', tones[tone], className)}>
    {children}
  </span>
);

// One place that decides how every workflow status looks. Status is always
// shown as text, never colour alone.
const STATUS_TONE: Record<string, Tone> = {
  booked: 'blue',
  checked_in: 'amber',
  in_consultation: 'violet',
  completed: 'green',
  cancelled: 'gray',
  no_show: 'red',
  draft: 'amber',
  finalized: 'green',
  pending: 'amber',
  partially_dispensed: 'blue',
  dispensed: 'green',
  requested: 'amber',
  admitted: 'teal',
  discharged: 'gray',
  available: 'green',
  occupied: 'red',
  cleaning: 'amber',
  blocked: 'gray',
  ordered: 'blue',
  collected: 'amber',
  in_process: 'violet',
  verified: 'green',
  rejected: 'red',
  unpaid: 'red',
  partial: 'amber',
  paid: 'green',
  void: 'gray',
  active: 'green',
  suspended: 'red',
  due: 'blue',
  administered: 'green',
  held: 'amber',
  refused: 'red',
  received: 'green',
  routine: 'gray',
  urgent: 'red',
  normal: 'green',
  low: 'amber',
  high: 'amber',
  critical: 'red',
};

export const StatusBadge = ({ status, className }: { status: string; className?: string }) => (
  <Badge tone={STATUS_TONE[status] ?? 'gray'} className={className}>
    {label(status)}
  </Badge>
);
