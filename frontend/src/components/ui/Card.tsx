import { ReactNode } from 'react';
import clsx from 'clsx';

export const Card = ({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) => (
  <section className={clsx('rounded-lg border border-stroke bg-white shadow-card', className)}>
    {(title || actions) && (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stroke px-5 py-3.5">
        {title && <h2 className="text-base font-semibold text-black">{title}</h2>}
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    )}
    <div className={clsx('p-5', bodyClassName)}>{children}</div>
  </section>
);

export const PageHeader = ({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h1 className="text-2xl font-semibold text-black">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-body">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const StatCard = ({
  label,
  value,
  hint,
  icon,
  onClick,
  tone = 'teal',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
  tone?: 'teal' | 'amber' | 'red' | 'blue';
}) => {
  const toneCls = {
    teal: 'bg-primary-50 text-primary-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
    blue: 'bg-blue-50 text-blue-700',
  }[tone];
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      onClick={onClick}
      className={clsx(
        'flex w-full items-start justify-between gap-3 rounded-lg border border-stroke bg-white p-5 text-left shadow-card',
        onClick && 'transition hover:border-primary/40 hover:shadow-default',
      )}
    >
      <div>
        <p className="text-sm font-medium text-body">{label}</p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-black">{value}</p>
        {hint && <p className="mt-1 text-xs text-body">{hint}</p>}
      </div>
      {icon && <span className={clsx('rounded-md p-2.5', toneCls)}>{icon}</span>}
    </Comp>
  );
};

export const EmptyState = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
    <p className="text-sm font-medium text-black">{title}</p>
    {children && <div className="mt-1 text-sm text-body">{children}</div>}
  </div>
);

export const InfoRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-0.5">
    <dt className="text-xs font-medium uppercase tracking-wide text-body">{label}</dt>
    <dd className="text-sm text-black">{children || '—'}</dd>
  </div>
);
