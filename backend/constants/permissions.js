// Least-privilege permission matrix (SRS section 3). Kept identical to
// frontend/src/constants/permissions.ts: the frontend uses it for the menu,
// the server enforces it on every request.
const PERMISSIONS = [
  "dashboard.view",
  "patients.view",
  "patients.create",
  "patients.edit",
  "patients.clinical",
  "appointments.view",
  "appointments.manage",
  "queue.view",
  "encounters.view",
  "encounters.write",
  "vitals.write",
  "admissions.view",
  "admissions.manage",
  "nursing.write",
  "lab.view",
  "lab.process",
  "lab.verify",
  "pharmacy.view",
  "pharmacy.dispense",
  "pharmacy.stock",
  "inventory.purchase",
  "billing.view",
  "billing.collect",
  "billing.refund",
  "finance.closing",
  "staff.view",
  "staff.manage",
  "reports.view",
  "reports.export",
  "admin.users",
  "admin.config",
  "audit.view",
];

const ROLES = [
  "super_admin",
  "admin",
  "receptionist",
  "doctor",
  "nurse",
  "lab_tech",
  "pharmacist",
  "accountant",
  "inventory_officer",
];

const ROLE_PERMISSIONS = {
  super_admin: [...PERMISSIONS],
  admin: PERMISSIONS.filter((p) => p !== "lab.verify" && p !== "encounters.write"),
  receptionist: [
    "dashboard.view", "patients.view", "patients.create", "patients.edit",
    "appointments.view", "appointments.manage", "queue.view", "admissions.view",
    "billing.view", "billing.collect",
  ],
  doctor: [
    "dashboard.view", "patients.view", "patients.clinical", "appointments.view",
    "queue.view", "encounters.view", "encounters.write", "vitals.write",
    "admissions.view", "admissions.manage", "nursing.write", "lab.view", "pharmacy.view",
  ],
  nurse: [
    "dashboard.view", "patients.view", "patients.clinical", "queue.view",
    "encounters.view", "vitals.write", "admissions.view", "nursing.write", "lab.view",
  ],
  lab_tech: ["dashboard.view", "patients.view", "lab.view", "lab.process", "lab.verify", "reports.view"],
  pharmacist: [
    "dashboard.view", "patients.view", "pharmacy.view", "pharmacy.dispense",
    "pharmacy.stock", "inventory.purchase", "reports.view",
  ],
  accountant: [
    "dashboard.view", "patients.view", "billing.view", "billing.collect",
    "billing.refund", "finance.closing", "reports.view", "reports.export",
  ],
  inventory_officer: ["dashboard.view", "pharmacy.view", "pharmacy.stock", "inventory.purchase", "reports.view"],
};

const can = (role, perm) => Boolean(role && ROLE_PERMISSIONS[role]?.includes(perm));

module.exports = { PERMISSIONS, ROLES, ROLE_PERMISSIONS, can };
