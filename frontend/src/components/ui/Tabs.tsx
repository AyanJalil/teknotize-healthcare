import clsx from 'clsx';

export interface TabItem {
  key: string;
  label: string;
  count?: number;
}

const Tabs = ({ tabs, active, onChange }: { tabs: TabItem[]; active: string; onChange: (k: string) => void }) => (
  <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-stroke">
    {tabs.map((t) => (
      <button
        key={t.key}
        role="tab"
        aria-selected={active === t.key}
        onClick={() => onChange(t.key)}
        className={clsx(
          '-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
          active === t.key ? 'border-primary text-primary' : 'border-transparent text-body hover:text-black',
        )}
      >
        {t.label}
        {t.count !== undefined && (
          <span className={clsx('ml-2 rounded-full px-1.5 py-0.5 text-xs', active === t.key ? 'bg-primary-50' : 'bg-whiten')}>
            {t.count}
          </span>
        )}
      </button>
    ))}
  </div>
);

export default Tabs;
