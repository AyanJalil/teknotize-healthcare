import { ReactNode, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  BeakerIcon,
  CalendarDaysIcon,
  DocumentTextIcon,
  HeartIcon,
  HomeIcon,
  PhoneIcon,
  PlusIcon,
  ReceiptPercentIcon,
  UserCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import Logo from '../../components/Logo';
import PageTitle from '../../components/PageTitle';
import ErrorBoundary from '../../components/ErrorBoundary';
import Loader from '../../common/Loader';
import usePortalStore from '../../store/portalStore';
import { getPortalInfo, portalLogout, type PortalInfo } from '../../services/portal';

export const PORTAL_NAV = [
  { to: '/portal', label: 'Home', icon: HomeIcon, end: true },
  { to: '/portal/appointments', label: 'Appointments', icon: CalendarDaysIcon },
  { to: '/portal/prescriptions', label: 'Prescriptions', icon: DocumentTextIcon },
  { to: '/portal/lab-reports', label: 'Lab reports', icon: BeakerIcon },
  { to: '/portal/visits', label: 'Visits', icon: HeartIcon },
  { to: '/portal/bills', label: 'Bills', icon: ReceiptPercentIcon },
  { to: '/portal/profile', label: 'Profile', icon: UserCircleIcon },
];

let infoCache: PortalInfo | null = null;
/** Facility name and help-line, shown in the portal chrome. */
export function usePortalInfo() {
  const [info, setInfo] = useState<PortalInfo | null>(infoCache);
  useEffect(() => {
    if (infoCache) return;
    getPortalInfo()
      .then((i) => {
        infoCache = i;
        setInfo(i);
      })
      .catch(() => undefined);
  }, []);
  return info;
}

const PortalLayout = ({ title, children }: { title: string; children: ReactNode }) => {
  const { isAuthenticated, me, logout } = usePortalStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const info = usePortalInfo();

  useEffect(() => setMenuOpen(false), [location.pathname]);

  if (!isAuthenticated || !me) {
    return <Navigate to="/portal/login" replace />;
  }

  const signOut = async () => {
    await portalLogout().catch(() => undefined);
    logout();
    navigate('/portal/login', { replace: true });
  };

  const navLink = (mobile: boolean) =>
    ({ isActive }: { isActive: boolean }) =>
      clsx(
        'flex items-center gap-2 rounded-md text-sm font-medium transition-colors',
        mobile ? 'px-3 py-2.5' : 'px-3 py-2',
        isActive ? 'bg-primary-50 text-primary-800' : 'text-body hover:bg-whiten hover:text-black',
      );

  return (
    <div className="flex min-h-screen flex-col bg-whiten">
      <PageTitle title={`${title} · Patient portal`} />
      <header className="sticky top-0 z-999 border-b border-stroke bg-white print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
          <Link to="/portal" className="flex items-center gap-3">
            <Logo />
            <span className="hidden rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-medium text-primary-800 sm:inline">
              Patient portal
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/portal/book"
              className="hidden h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-800 sm:inline-flex"
            >
              <PlusIcon className="h-4 w-4" /> Book appointment
            </Link>
            <div className="hidden text-right md:block">
              <p className="text-sm font-medium text-black">{me.name}</p>
              <p className="text-xs text-body">{me.mrn}</p>
            </div>
            <button
              onClick={signOut}
              className="hidden items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium text-body hover:bg-whiten hover:text-black md:inline-flex"
            >
              <ArrowRightOnRectangleIcon className="h-5 w-5" /> Sign out
            </button>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="rounded-md p-2 text-black hover:bg-whiten lg:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <XMarkIcon className="h-6 w-6" /> : <Bars3Icon className="h-6 w-6" />}
            </button>
          </div>
        </div>
        <nav aria-label="Portal" className="mx-auto hidden max-w-6xl gap-1 px-4 pb-2 md:px-6 lg:flex">
          {PORTAL_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navLink(false)}>
              <Icon className="h-[18px] w-[18px]" /> {label}
            </NavLink>
          ))}
        </nav>
        {menuOpen && (
          <nav aria-label="Portal" className="border-t border-stroke px-4 py-3 lg:hidden">
            <div className="mb-3 flex items-center justify-between gap-3 rounded-md bg-whiten px-3 py-2 md:hidden">
              <div>
                <p className="text-sm font-medium text-black">{me.name}</p>
                <p className="text-xs text-body">{me.mrn}</p>
              </div>
            </div>
            <Link
              to="/portal/book"
              className="mb-2 flex items-center gap-2 rounded-md bg-primary px-3 py-2.5 text-sm font-medium text-white sm:hidden"
            >
              <PlusIcon className="h-[18px] w-[18px]" /> Book appointment
            </Link>
            <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
              {PORTAL_NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={navLink(true)}>
                  <Icon className="h-[18px] w-[18px]" /> {label}
                </NavLink>
              ))}
              <button onClick={signOut} className="flex items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm font-medium text-body hover:bg-whiten md:hidden">
                <ArrowRightOnRectangleIcon className="h-[18px] w-[18px]" /> Sign out
              </button>
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center">
                <Loader fullScreen={false} />
              </div>
            }
          >
            {children}
          </Suspense>
        </ErrorBoundary>
      </main>

      <footer className="border-t border-stroke bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-body md:px-6">
          <span>{info?.facilityName ?? 'Teknotize Healthcare'} · {info?.address}</span>
          {info?.phone && (
            <span className="inline-flex items-center gap-1.5">
              <PhoneIcon className="h-4 w-4" /> Need help? Call <a href={`tel:${info.phone}`} className="font-medium text-primary">{info.phone}</a>
            </span>
          )}
          <span className="w-full text-[11px] text-body/80">
            In an emergency, go to the nearest emergency department. This portal is not monitored around the clock.
          </span>
        </div>
      </footer>
    </div>
  );
};

/** Small helper shared by portal pages for their heading row. */
export const PortalHeading = ({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-xl font-semibold text-black md:text-2xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-body">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
  </div>
);

export default PortalLayout;
