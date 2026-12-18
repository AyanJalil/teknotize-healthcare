# Teknotize Healthcare — Frontend

Hospital Management System web app, built from the *Independent HMS Development
Blueprint (SRS)*. Same stack and layout as `HVAC_frontend`: Vite + React 18 +
TypeScript, Tailwind CSS 3 written as inline utility classes, React Router 6
with lazy routes, Zustand for auth state, axios `request()` helper, react-toastify,
Headless UI + Heroicons, ApexCharts.

## Run

```bash
npm install
npm run dev        # http://localhost:5174
npm run typecheck  # tsc --noEmit (strict)
npm run build
```

## Demo mode (no backend needed)

By default the app runs fully in the browser against a mock
API (`src/services/mock`). It is seeded with **synthetic data only** (45 patients,
4 doctors, wards/beds, medicines and batches, 30 days of visits, lab orders,
invoices) and stored in `localStorage`. Reset it from *Settings → Reset demo data*.

Every account's password is `demo123`. The sign-in page also lists them:

| Role | Email |
|---|---|
| Super Admin | owner@demo.health |
| Hospital Admin | admin@demo.health |
| Receptionist | reception@demo.health |
| Doctor | doctor@demo.health (also hamza@, sana@, bilal@) |
| Nurse | nurse@demo.health |
| Lab Technician | lab@demo.health |
| Pharmacist | pharmacy@demo.health |
| Accountant / Cashier | accounts@demo.health |
| Inventory Officer | inventory@demo.health |

**Patient portal** (`/portal/login`): two seeded patients have online accounts,
password `demo123`. The portal sign-in page lists them; sign in with either the
MRN or the mobile number. Staff and patients have separate sessions
(`auth-storage` and `portal-auth-storage`), so both can be open in one browser.
There is no SMS gateway yet, so in demo mode the 6-digit verification code for
sign-up and password reset is shown on screen.

### Switching to the real backend

Start the API first (see `../backend/README.md`), then create `.env.local`
(see `.env.example`) and restart `npm run dev`:

```
VITE_API_URL=http://localhost:5000/api/
VITE_USE_MOCK=false
# demo server only: show the demo sign-in buttons and "Reset demo data"
VITE_DEMO=true
```

No page changes are needed. Every service function in `src/services/*.ts` calls
`apiCall({ url, method, data }, mockFn)`: with the mock off, it sends the request to
`VITE_API_URL + url` with the `x-auth-token` header (the same convention as
HVAC). Portal calls send the patient's token instead, from `portal-auth-storage`. Each mock function is the reference for what the backend endpoint must do,
including validation, permission checks, numbering, audit entries and transactions.

## Structure

```
src/
  App.tsx                 routes table (path → permission → page), lazy-loaded
  main.tsx
  common/Loader/
  components/
    ui/                   Button, Input/Select/Textarea, Modal, DataTable, Badge, Card, Tabs, ConfirmDialog
    charts/SimpleChart    single-series chart + "view as table"
    Header/ Sidebar/      app shell (sidebar is filtered by permission)
    PatientPicker, PatientBanner (allergy alert), VitalsForm, VitalsSummary, RouteGuard
  constants/
    permissions.ts        role → permission matrix (SRS §3) — backend must mirror it
    navigation.ts
  hooks/                  useAsync, useDebounce, usePermission, fireToast
  layout/DefaultLayout.tsx
  pages/
    Authentication/ Dashboard/ Patients/ Appointments/ Clinical/ Admissions/
    Lab/ Pharmacy/ Billing/ Staff/ Reports/ Admin/
    Portal/               patient portal: own layout, sign-in/sign-up, booking, records
  services/
    config.ts             api base URL, request(), apiCall(), ApiError
    auth, patients, appointments, encounters, admissions, lab, pharmacy, billing, reports, admin
    portal.ts             patient-portal endpoints (everything scoped to the signed-in patient)
    mock/db.ts, mock/seed.ts, mock/scheduling.ts (slot rules shared by staff and portal booking)
  store/                  staff auth store ('auth-storage'), portal store ('portal-auth-storage'), lookup cache
  types/index.ts          domain model (SRS §7)
  utils/                  format (PKR, dates), exportCsv, lazyRoute
```

## Modules (SRS §4 / §9)

- **Dashboard**: role-specific cards, 14-day visit chart, recent activity (no patient names).
- **Patients**: search by MRN/phone/name/CNIC, registration with duplicate detection, a record with tabs for visits, notes, prescriptions, results, admissions and invoices. Allergies and alerts are clinical-only.
- **Appointments**: booking from the doctor's free slots (no double booking), walk-ins with queue tokens, check-in, reschedule, cancel, no-show. The **queue board** has a waiting-room display mode with masked names.
- **Doctor workspace and encounters**: notes, diagnoses (needed before signing), vitals, a prescription composer with an allergy warning, lab orders, sign-off that locks the note, and addenda for corrections.
- **Admissions**: admit to a free bed, transfer, discharge summary (the bed goes to cleaning and the room bill is raised), bed map, nursing notes, medication administration chart (held/refused needs a reason), nursing station.
- **Laboratory**: work queue with urgent orders first, sample collection and barcode, result entry with automatic low/high/critical flags, verification and release, versioned corrections, printable report.
- **Pharmacy**: prescription queue, dispensing (earliest expiry first, all-or-nothing, idempotent, never negative), stock and batches with expiry/low-stock alerts, adjustments that need a reason, an append-only ledger, suppliers, purchase orders and goods receipt.
- **Billing**: auto-raised invoices (consultation, pharmacy, room), an invoice builder from the price list, partial payments, refunds, voids and discounts that need permission and a reason, printable invoice and receipt, daily cash closing, expenses.
- **Staff**: directory and weekly duty roster.
- **Reports**: visits and admissions, revenue, inventory, lab. CSV export is permission-controlled and audited, and contains aggregates only.
- **Patient portal** (`/portal`): patients sign up in one of two ways. Returning patients link their existing record with MRN, mobile number and date of birth. New patients register and get an MRN straight away; if the mobile or CNIC already exists, they are sent to the "visited before" path. Both paths need a mobile verification code. After signing in, patients can:
  - book from a doctor's free slots, up to 30 days ahead, holding at most 3 upcoming bookings, and never two at the same time or two with the same doctor on one day;
  - reschedule or cancel until 60 minutes before the appointment;
  - see prescriptions from signed visits only, and lab reports once verified (unverified results are never shown);
  - see visit and discharge summaries, and bills with their payments; prescriptions, reports and bills can be printed;
  - edit contact details only (identity fields stay with reception) and change their password.

  Every portal action is written to the audit log as "(patient portal)". Online bookings show an **Online** badge in staff appointments. Reception can turn a patient's portal access off or on from the patient record; turning it off ends any open session. Logins are throttled after 5 failures, and password reset gives the same answer whether or not the account exists.
- **Admin**: users (temporary password, suspend, reset), role/permission matrix, departments, wards and beds, service price list, lab test catalogue, doctor schedules, settings, audit log.

## Not in this release (SRS Phase 8)

Radiology, SMS/WhatsApp gateway (portal verification codes are shown on screen in demo mode), online payment, insurance, payroll, multi-branch, MFA.
None of the clinical logic makes diagnosis or treatment decisions. Medication and
allergy data must be reviewed by qualified clinicians before any real-world use.
