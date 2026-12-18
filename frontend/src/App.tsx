import { Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Loader from './common/Loader';
import PageTitle from './components/PageTitle';
import RouteGuard from './components/RouteGuard';
import useStore from './store/store';
import useLookups from './store/lookupStore';
import usePortalStore from './store/portalStore';
import PortalLayout from './pages/Portal/PortalLayout';
import { lazyRoute, prefetchRoutes } from './utils/lazyRoute';
import type { Permission } from './constants/permissions';

const SignIn = lazyRoute(() => import('./pages/Authentication/SignIn'));
const ForgotPassword = lazyRoute(() => import('./pages/Authentication/ForgotPassword'));
const ResetPassword = lazyRoute(() => import('./pages/Authentication/ResetPassword'));
const Dashboard = lazyRoute(() => import('./pages/Dashboard/Dashboard'));
const PatientList = lazyRoute(() => import('./pages/Patients/PatientList'));
const PatientProfile = lazyRoute(() => import('./pages/Patients/PatientProfile'));
const Appointments = lazyRoute(() => import('./pages/Appointments/Appointments'));
const QueueBoard = lazyRoute(() => import('./pages/Appointments/QueueBoard'));
const DoctorWorkspace = lazyRoute(() => import('./pages/Clinical/DoctorWorkspace'));
const Encounters = lazyRoute(() => import('./pages/Clinical/Encounters'));
const EncounterEditor = lazyRoute(() => import('./pages/Clinical/EncounterEditor'));
const Admissions = lazyRoute(() => import('./pages/Admissions/Admissions'));
const AdmissionDetail = lazyRoute(() => import('./pages/Admissions/AdmissionDetail'));
const BedMap = lazyRoute(() => import('./pages/Admissions/BedMap'));
const NursingStation = lazyRoute(() => import('./pages/Admissions/NursingStation'));
const LabOrders = lazyRoute(() => import('./pages/Lab/LabOrders'));
const LabOrderDetail = lazyRoute(() => import('./pages/Lab/LabOrderDetail'));
const PrescriptionQueue = lazyRoute(() => import('./pages/Pharmacy/PrescriptionQueue'));
const Stock = lazyRoute(() => import('./pages/Pharmacy/Stock'));
const Ledger = lazyRoute(() => import('./pages/Pharmacy/Ledger'));
const Purchasing = lazyRoute(() => import('./pages/Pharmacy/Purchasing'));
const Invoices = lazyRoute(() => import('./pages/Billing/Invoices'));
const NewInvoice = lazyRoute(() => import('./pages/Billing/NewInvoice'));
const InvoiceDetail = lazyRoute(() => import('./pages/Billing/InvoiceDetail'));
const DailyClosing = lazyRoute(() => import('./pages/Billing/DailyClosing'));
const Expenses = lazyRoute(() => import('./pages/Billing/Expenses'));
const Staff = lazyRoute(() => import('./pages/Staff/Staff'));
const Reports = lazyRoute(() => import('./pages/Reports/Reports'));
const Users = lazyRoute(() => import('./pages/Admin/Users'));
const Facility = lazyRoute(() => import('./pages/Admin/Facility'));
const Settings = lazyRoute(() => import('./pages/Admin/Settings'));
const AuditLog = lazyRoute(() => import('./pages/Admin/AuditLog'));
const NotFound = lazyRoute(() => import('./pages/NotFound'));

// Patient portal
const PortalLogin = lazyRoute(() => import('./pages/Portal/PortalLogin'));
const PortalRegister = lazyRoute(() => import('./pages/Portal/PortalRegister'));
const PortalForgotPassword = lazyRoute(() => import('./pages/Portal/PortalForgotPassword'));
const PortalHome = lazyRoute(() => import('./pages/Portal/PortalHome'));
const PortalBook = lazyRoute(() => import('./pages/Portal/PortalBook'));
const PortalAppointments = lazyRoute(() => import('./pages/Portal/PortalAppointments'));
const PortalPrescriptions = lazyRoute(() => import('./pages/Portal/PortalPrescriptions'));
const PortalLabReports = lazyRoute(() => import('./pages/Portal/PortalLabReports'));
const PortalLabReport = lazyRoute(() => import('./pages/Portal/PortalLabReport'));
const PortalBills = lazyRoute(() => import('./pages/Portal/PortalBills'));
const PortalVisits = lazyRoute(() => import('./pages/Portal/PortalVisits'));
const PortalProfile = lazyRoute(() => import('./pages/Portal/PortalProfile'));

const PORTAL_ROUTES: { path: string; title: string; Page: React.ComponentType }[] = [
  { path: '/portal', title: 'Home', Page: PortalHome },
  { path: '/portal/book', title: 'Book appointment', Page: PortalBook },
  { path: '/portal/appointments', title: 'My appointments', Page: PortalAppointments },
  { path: '/portal/prescriptions', title: 'Prescriptions', Page: PortalPrescriptions },
  { path: '/portal/lab-reports', title: 'Lab reports', Page: PortalLabReports },
  { path: '/portal/lab-reports/:id', title: 'Lab report', Page: PortalLabReport },
  { path: '/portal/bills', title: 'Bills', Page: PortalBills },
  { path: '/portal/visits', title: 'Visit history', Page: PortalVisits },
  { path: '/portal/profile', title: 'My profile', Page: PortalProfile },
];

const PORTAL_PUBLIC: { path: string; title: string; Page: React.ComponentType }[] = [
  { path: '/portal/login', title: 'Patient sign in', Page: PortalLogin },
  { path: '/portal/register', title: 'Create account', Page: PortalRegister },
  { path: '/portal/forgot-password', title: 'Reset password', Page: PortalForgotPassword },
];

const ROUTES: { path: string; perm: Permission; title: string; Page: React.ComponentType }[] = [
  { path: '/dashboard', perm: 'dashboard.view', title: 'Dashboard', Page: Dashboard },
  { path: '/patients', perm: 'patients.view', title: 'Patients', Page: PatientList },
  { path: '/patients/:id', perm: 'patients.view', title: 'Patient record', Page: PatientProfile },
  { path: '/appointments', perm: 'appointments.view', title: 'Appointments', Page: Appointments },
  { path: '/queue', perm: 'queue.view', title: 'Queue board', Page: QueueBoard },
  { path: '/doctor', perm: 'encounters.write', title: 'Doctor workspace', Page: DoctorWorkspace },
  { path: '/encounters', perm: 'encounters.view', title: 'Encounters', Page: Encounters },
  { path: '/encounters/:id', perm: 'encounters.view', title: 'Encounter', Page: EncounterEditor },
  { path: '/admissions', perm: 'admissions.view', title: 'Admissions', Page: Admissions },
  { path: '/admissions/:id', perm: 'admissions.view', title: 'Admission', Page: AdmissionDetail },
  { path: '/beds', perm: 'admissions.view', title: 'Ward & beds', Page: BedMap },
  { path: '/nursing', perm: 'nursing.write', title: 'Nursing station', Page: NursingStation },
  { path: '/lab', perm: 'lab.view', title: 'Laboratory', Page: LabOrders },
  { path: '/lab/:id', perm: 'lab.view', title: 'Lab order', Page: LabOrderDetail },
  { path: '/pharmacy/prescriptions', perm: 'pharmacy.view', title: 'Prescription queue', Page: PrescriptionQueue },
  { path: '/pharmacy/stock', perm: 'pharmacy.view', title: 'Stock & batches', Page: Stock },
  { path: '/pharmacy/ledger', perm: 'pharmacy.view', title: 'Stock ledger', Page: Ledger },
  { path: '/pharmacy/purchasing', perm: 'inventory.purchase', title: 'Purchasing', Page: Purchasing },
  { path: '/billing', perm: 'billing.view', title: 'Invoices', Page: Invoices },
  { path: '/billing/new', perm: 'billing.collect', title: 'New invoice', Page: NewInvoice },
  { path: '/billing/invoices/:id', perm: 'billing.view', title: 'Invoice', Page: InvoiceDetail },
  { path: '/billing/closing', perm: 'finance.closing', title: 'Daily closing', Page: DailyClosing },
  { path: '/billing/expenses', perm: 'finance.closing', title: 'Expenses', Page: Expenses },
  { path: '/staff', perm: 'staff.view', title: 'Staff & roster', Page: Staff },
  { path: '/reports', perm: 'reports.view', title: 'Reports', Page: Reports },
  { path: '/admin/users', perm: 'admin.users', title: 'Users & roles', Page: Users },
  { path: '/admin/facility', perm: 'admin.config', title: 'Facility setup', Page: Facility },
  { path: '/admin/settings', perm: 'admin.config', title: 'Settings', Page: Settings },
  { path: '/admin/audit', perm: 'audit.view', title: 'Audit log', Page: AuditLog },
];

function App() {
  const { pathname } = useLocation();
  const isAuthenticated = useStore((s) => s.isAuthenticated);
  const loadLookups = useLookups((s) => s.load);
  const lookupsLoaded = useLookups((s) => s.loaded);
  const portalAuthenticated = usePortalStore((s) => s.isAuthenticated);
  const isPortal = pathname.startsWith('/portal');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (isAuthenticated) {
      loadLookups().catch(() => undefined);
      prefetchRoutes();
    }
  }, [isAuthenticated, loadLookups]);

  useEffect(() => {
    if (portalAuthenticated) prefetchRoutes();
  }, [portalAuthenticated]);

  // Name lookups are needed by almost every staff screen; wait for them once.
  // The patient portal does not use them.
  if (isAuthenticated && !lookupsLoaded && !isPortal) return <Loader />;

  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/" element={<Navigate to={isAuthenticated ? '/dashboard' : '/auth/signin'} replace />} />
        <Route
          path="/auth/signin"
          element={
            isAuthenticated ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <>
                <PageTitle title="Sign in" />
                <SignIn />
              </>
            )
          }
        />
        <Route
          path="/auth/forgot-password"
          element={
            <>
              <PageTitle title="Forgot password" />
              <ForgotPassword />
            </>
          }
        />
        <Route
          path="/auth/reset-password"
          element={
            <>
              <PageTitle title="Reset password" />
              <ResetPassword />
            </>
          }
        />
        {PORTAL_PUBLIC.map(({ path, title, Page }) => (
          <Route
            key={path}
            path={path}
            element={
              portalAuthenticated && path === '/portal/login' ? (
                <Navigate to="/portal" replace />
              ) : (
                <>
                  <PageTitle title={`${title} · Patient portal`} />
                  <Page />
                </>
              )
            }
          />
        ))}
        {PORTAL_ROUTES.map(({ path, title, Page }) => (
          <Route
            key={path}
            path={path}
            element={
              <PortalLayout title={title}>
                <Page />
              </PortalLayout>
            }
          />
        ))}
        <Route
          path="/portal/*"
          element={
            <PortalLayout title="Not found">
              <div className="py-16 text-center">
                <p className="text-lg font-semibold text-black">Page not found</p>
                <a href="/portal" className="mt-2 inline-block text-sm font-medium text-primary hover:underline">Go to portal home</a>
              </div>
            </PortalLayout>
          }
        />
        {ROUTES.map(({ path, perm, title, Page }) => (
          <Route
            key={path}
            path={path}
            element={
              <RouteGuard perm={perm} title={title}>
                <Page />
              </RouteGuard>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <RouteGuard perm="dashboard.view" title="Not found">
              <NotFound />
            </RouteGuard>
          }
        />
      </Routes>
    </Suspense>
  );
}

export default App;
