# Teknotize Healthcare — API

Node + Express + MongoDB (Mongoose) backend for the HMS. Same layout as the HVAC
backend: `routes/` → `controllers/<name>Controller/index.js` → `models/`, with
`middleware/authMiddleware.js` checking the `x-auth-token` header.

It implements every endpoint the frontend calls (`frontend/src/services/*.ts`),
with the same rules as the frontend's mock API, so switching the frontend from
mock to this server needs no page changes.

## Run it locally

```bash
cd backend
npm install
cp .env.example .env          # then set JWT_SECRET to a long random string

# Terminal 1: a local MongoDB (no install needed; data kept in backend/.mongo-data)
npm run db:local

# Terminal 2
npm run seed                  # loads the synthetic demo hospital (wipes the database!)
npm run dev                   # API on http://localhost:5000
```

Then in `frontend/.env.local`: `VITE_USE_MOCK=false`, `VITE_API_URL=http://localhost:5000/api/`,
`VITE_DEMO=true`, and restart the frontend.

`npm run db:local` downloads the `mongod` binary on first run and starts it as a
one-node replica set, so transactions work. With MongoDB Atlas or your own server
just set `MONGODB_URI` and skip it.

Demo sign-ins after `npm run seed`: all staff use password `demo123`
(`owner@demo.health`, `reception@demo.health`, `doctor@demo.health`, ...); two
patient-portal accounts also use `demo123` (listed on `/portal/login` when
`DEMO_MODE=true`).

## Environment

| Variable | Meaning |
|---|---|
| `APP_ENV` | `development`, `demo` (a hosted copy for showing clients, synthetic data only) or `production` |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Signs session tokens. Required outside development |
| `STAFF_SESSION_HOURS` / `PORTAL_SESSION_HOURS` | Session length (12 h / 24 h) |
| `CORS_ORIGINS` | Frontend addresses allowed to call the API |
| `FRONTEND_URL` | Used in the staff password-reset link |
| `APP_TZ` | Hospital timezone; "today" and daily cash closing use it (default Asia/Karachi) |
| `DEMO_MODE` | `true` enables `POST /api/demo/reset` and the demo patient list. Off in production |
| `SHOW_DEV_OTP` | `true` returns the portal verification code in the response (no SMS gateway yet). Off in production |

## Deploy a demo copy to Vercel

The frontend and the API are two Vercel projects from the same repository. The
database is MongoDB Atlas (the local `db:local` server only runs on your machine).

1. **Database.** Create a free M0 cluster on MongoDB Atlas. Add a database user,
   and under Network Access allow `0.0.0.0/0` (Vercel has no fixed IP addresses).
   Copy the connection string and add the database name: `.../teknotize_hms?retryWrites=true&w=majority`.
2. **Demo data.** From this folder, load the synthetic data into Atlas once:
   `MONGODB_URI="<atlas string>" npm run seed`.
3. **API project.** Import the repository on Vercel with Root Directory `backend`.
   `vercel.json` sends every request to `api/index.js`. Environment variables:
   `APP_ENV=demo`, `MONGODB_URI`, `JWT_SECRET` (a new long random string),
   `DEMO_MODE=true`, `SHOW_DEV_OTP=true`, and after step 4 `CORS_ORIGINS` and
   `FRONTEND_URL` set to the frontend address. Redeploy after changing them.
4. **Frontend project.** Import the same repository again with Root Directory
   `frontend`. Environment variables: `VITE_USE_MOCK=false`,
   `VITE_API_URL=https://<api project>.vercel.app/api/`, `VITE_DEMO=true`.
   They are read at build time, so redeploy after changing them.

`APP_ENV=demo` keeps the demo sign-ins and on-screen verification codes that
`production` turns off. Use it only with synthetic data. On Vercel, login
throttling is kept per server instance, so it is weaker than on a single server.

## How it works

- **Sessions.** Login creates a `Session` document and a JWT that points at it.
  Every request checks both, and that the user (or portal account) is still
  active. Logout, suspension, a role change, a password reset or turning off a
  patient's portal access ends the sessions at once. Staff and patient tokens are
  separate: a staff token is refused by `/api/portal/*` and the other way round.
- **Permissions.** `constants/permissions.js` is the same role → permission
  matrix as the frontend; every route checks it with `requirePerm(...)`.
- **Patient portal.** `/api/portal/*` takes the patient from the session, never
  from the request, so a patient can only see their own records. Only signed
  prescriptions and verified lab results are released. Verification codes are
  stored hashed, expire after 10 minutes, allow 5 tries and work once.
- **Consistency.** Numbers (MRN, invoice, receipt ...) come from atomic counters.
  Double bookings are stopped by a unique slot key; beds, stock, payments and
  closings use conditional updates, so two people acting at the same moment
  cannot both win. Multi-step writes (discharge + bill, dispense + invoice) run
  in a transaction. Payments and dispensing take an idempotency key, so a
  double click or retry does not charge or dispense twice.
- **Audit.** Logins, record views, every change and every portal action are
  written to `auditlogs`, which the API never edits or deletes.
- **Privacy.** Responses are `Cache-Control: no-store`; password hashes, reset
  tokens and internal fields never leave the server; errors return a plain
  message, never a stack trace.

## Not done yet

- SMS gateway and email server: messages are written to the server log
  (`helpers/notify.js` is the single place to plug a provider in).
- Login throttling is kept in memory, per server process. Running several API
  instances behind a load balancer needs a shared store (e.g. Redis).
- No automated test suite in the repo yet. The API was checked by running the
  frontend's own service functions against it, plus concurrency and security checks.

## Structure

```
app.js                    Express app: security headers, CORS, routes, error handler
configs/                  environment, MongoDB connection
constants/                permission matrix, portal rules
middleware/               staff auth + requirePerm, portal auth, error handler
routes/                   one router per area
controllers/              business rules, one folder per area
models/                   Mongoose schemas (one per collection)
helpers/                  sessions, audit, counters, scheduling, transactions, paging
data/seed.js              synthetic demo data (same generator as the frontend mock)
scripts/                  seed, local MongoDB
```
