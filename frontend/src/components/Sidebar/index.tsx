import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { NAVIGATION } from '../../constants/navigation';
import usePermission from '../../hooks/usePermission';
import Logo from '../Logo';

interface SidebarProps {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const Sidebar = ({ sidebarOpen, setSidebarOpen }: SidebarProps) => {
  const { can } = usePermission();
  const { pathname } = useLocation();
  const sidebar = useRef<HTMLElement>(null);

  // close on route change (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname, setSidebarOpen]);

  // close if the esc key is pressed
  useEffect(() => {
    const keyHandler = (e: KeyboardEvent) => {
      if (sidebarOpen && e.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', keyHandler);
    return () => document.removeEventListener('keydown', keyHandler);
  }, [sidebarOpen, setSidebarOpen]);

  const groups = NAVIGATION.map((g) => ({ ...g, items: g.items.filter((i) => can(i.perm)) })).filter((g) => g.items.length);

  // Longest matching path wins, so /billing/closing does not also light up /billing.
  const activePath = NAVIGATION.flatMap((g) => g.items)
    .map((i) => i.path)
    .filter((p) => pathname === p || pathname.startsWith(p + '/'))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      {sidebarOpen && <div className="fixed inset-0 z-999 bg-black/30 lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden />}
      <aside
        ref={sidebar}
        className={clsx(
          'fixed left-0 top-0 z-9999 flex h-screen w-64 flex-col border-r border-stroke bg-white transition-transform duration-300 ease-linear lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-stroke px-5">
          <NavLink to="/dashboard">
            <Logo />
          </NavLink>
          <button className="rounded p-1 text-body hover:bg-whiten lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
          {groups.map((g) => (
            <div key={g.title} className="mb-5">
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-body/80">{g.title}</p>
              <ul className="space-y-0.5">
                {g.items.map((item) => {
                  const active = item.path === activePath;
                  return (
                    <li key={item.path}>
                      <NavLink
                        to={item.path}
                        className={clsx(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                          active ? 'bg-primary-50 text-primary-800' : 'text-slate-600 hover:bg-whiten hover:text-black',
                        )}
                      >
                        <item.icon className={clsx('h-5 w-5 shrink-0', active ? 'text-primary' : 'text-body')} aria-hidden />
                        {item.label}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;
