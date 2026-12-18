import { ReactNode } from 'react';
import clsx from 'clsx';
import { EmptyState } from './Card';

export interface Column<T> {
  key: string;
  header: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
  align?: 'left' | 'right' | 'center';
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  empty?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({ columns, rows, rowKey, loading, empty = 'Nothing to show yet.', onRowClick }: DataTableProps<T>) {
  const alignCls = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-stroke bg-whiten/60">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={clsx('px-4 py-3 text-xs font-semibold uppercase tracking-wide text-body', alignCls(c.align), c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && !rows?.length ? (
            Array.from({ length: 4 }).map((_, i) => (
              <tr key={i} className="border-b border-stroke">
                {columns.map((c) => (
                  <td key={c.key} className="px-4 py-3.5">
                    <div className="h-3.5 w-3/4 animate-pulse rounded bg-whiten" />
                  </td>
                ))}
              </tr>
            ))
          ) : !rows?.length ? (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState title={empty} />
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={clsx('border-b border-stroke last:border-0', onRowClick && 'cursor-pointer hover:bg-primary-50/40', loading && 'opacity-60')}
              >
                {columns.map((c) => (
                  <td key={c.key} className={clsx('px-4 py-3 align-middle text-black', alignCls(c.align), c.className)}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export const Pagination = ({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-stroke px-4 py-3 text-sm text-body">
      <span>
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <div className="flex gap-1">
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-md border border-stroke px-3 py-1 hover:bg-whiten disabled:opacity-40">
          Previous
        </button>
        <span className="px-2 py-1">
          {page} / {pages}
        </span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-md border border-stroke px-3 py-1 hover:bg-whiten disabled:opacity-40">
          Next
        </button>
      </div>
    </div>
  );
};
