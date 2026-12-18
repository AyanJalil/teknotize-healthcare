import { differenceInYears, format, formatDistanceToNow, isValid } from 'date-fns';

const currency = new Intl.NumberFormat('en-PK', {
  style: 'currency',
  currency: 'PKR',
  maximumFractionDigits: 0,
});

export const money = (n: number | undefined) => currency.format(Math.round(n ?? 0));

const parse = (v?: string) => {
  if (!v) return undefined;
  const d = new Date(v.length === 10 ? v + 'T00:00:00' : v);
  return isValid(d) ? d : undefined;
};

export const fmtDate = (v?: string) => {
  const d = parse(v);
  return d ? format(d, 'dd MMM yyyy') : '—';
};

export const fmtDateTime = (v?: string) => {
  const d = parse(v);
  return d ? format(d, 'dd MMM yyyy, hh:mm a') : '—';
};

export const fmtTime = (v?: string) => {
  const d = parse(v);
  return d ? format(d, 'hh:mm a') : '—';
};

export const ago = (v?: string) => {
  const d = parse(v);
  return d ? formatDistanceToNow(d, { addSuffix: true }) : '—';
};

export const todayYmd = () => format(new Date(), 'yyyy-MM-dd');

export const age = (dob?: string) => {
  const d = parse(dob);
  if (!d) return '—';
  const y = differenceInYears(new Date(), d);
  return y > 0 ? `${y} y` : `${Math.max(0, Math.floor((Date.now() - d.getTime()) / (30 * 86400000)))} m`;
};

export const sexShort = (s?: string) => (s ? s[0].toUpperCase() : '—');

/** snake_case → Sentence case for statuses and enums. */
export const label = (v?: string) =>
  v ? v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '—';

export const newKey = () =>
  (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).toString();
