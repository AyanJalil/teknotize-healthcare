// Domain types — mirror the entity inventory in the SRS (section 7).
// The backend will expose the same shapes, so keep these in step with it.

export type ID = string;

/** Minimal patient reference embedded in list responses. */
export interface PatientRef {
  id: ID;
  mrn: string;
  name: string;
  sex: Sex;
  dob: string;
}

export type Role =
  | 'super_admin'
  | 'admin'
  | 'receptionist'
  | 'doctor'
  | 'nurse'
  | 'lab_tech'
  | 'pharmacist'
  | 'accountant'
  | 'inventory_officer';

export interface User {
  id: ID;
  name: string;
  email: string;
  phone: string;
  role: Role;
  departmentId?: ID;
  status: 'active' | 'suspended';
  lastLoginAt?: string;
  createdAt: string;
}

export interface Department {
  id: ID;
  code: string;
  name: string;
  type: 'clinical' | 'support';
}

/* ---------------- Patients ---------------- */

export type Sex = 'male' | 'female' | 'other';

export interface Allergy {
  substance: string;
  reaction: string;
  severity: 'mild' | 'moderate' | 'severe';
}

export interface Patient {
  id: ID;
  mrn: string;
  firstName: string;
  lastName: string;
  dob: string; // yyyy-MM-dd
  sex: Sex;
  phone: string;
  cnic?: string;
  email?: string;
  address: string;
  city: string;
  bloodGroup?: string;
  emergencyContact: { name: string; phone: string; relation: string };
  allergies: Allergy[];
  alerts: string[];
  medicalHistory: string;
  createdAt: string;
  createdBy: ID;
}

export type PatientInput = Omit<Patient, 'id' | 'mrn' | 'createdAt' | 'createdBy'>;

/* ---------------- Scheduling ---------------- */

export type AppointmentStatus =
  | 'booked'
  | 'checked_in'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface Appointment {
  id: ID;
  patient?: PatientRef;
  number: string;
  patientId: ID;
  doctorId: ID;
  departmentId: ID;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm
  durationMin: number;
  type: 'consultation' | 'follow_up' | 'walk_in';
  status: AppointmentStatus;
  token?: number;
  reason: string;
  encounterId?: ID;
  /** desk = booked by staff; portal = booked by the patient online. */
  source?: 'desk' | 'portal';
  cancelReason?: string;
  createdAt: string;
}

export interface DoctorSchedule {
  doctorId: ID;
  days: number[]; // 0 = Sunday
  start: string; // HH:mm
  end: string;
  slotMin: number;
  fee: number;
}

/* ---------------- Clinical ---------------- */

export interface Vitals {
  id: ID;
  patientId: ID;
  encounterId?: ID;
  admissionId?: ID;
  temperature?: number; // °C
  pulse?: number;
  systolic?: number;
  diastolic?: number;
  respRate?: number;
  spo2?: number;
  heightCm?: number;
  weightKg?: number;
  painScore?: number;
  recordedAt: string;
  recordedBy: ID;
}

export type VitalsInput = Omit<Vitals, 'id' | 'recordedAt' | 'recordedBy'>;

export interface Diagnosis {
  code?: string;
  description: string;
  type: 'primary' | 'secondary';
}

export interface PrescriptionItem {
  medicineId: ID;
  medicineName: string;
  dose: string;
  route: string;
  frequency: string;
  durationDays: number;
  quantity: number;
  instructions: string;
  dispensedQty: number;
}

export interface Addendum {
  text: string;
  by: ID;
  at: string;
}

export interface Encounter {
  id: ID;
  patient?: PatientRef;
  number: string;
  patientId: ID;
  doctorId: ID;
  appointmentId?: ID;
  admissionId?: ID;
  status: 'draft' | 'finalized';
  complaint: string;
  history: string;
  examination: string;
  assessment: string;
  diagnoses: Diagnosis[];
  plan: string;
  followUpDate?: string;
  vitalsId?: ID;
  prescriptionId?: ID;
  labOrderIds: ID[];
  addenda: Addendum[];
  createdAt: string;
  finalizedAt?: string;
}

export interface Prescription {
  id: ID;
  patient?: PatientRef;
  number: string;
  encounterId: ID;
  patientId: ID;
  doctorId: ID;
  items: PrescriptionItem[];
  status: 'pending' | 'partially_dispensed' | 'dispensed' | 'cancelled';
  createdAt: string;
}

/* ---------------- Admission / Ward ---------------- */

export type BedStatus = 'available' | 'occupied' | 'cleaning' | 'blocked';

export interface Ward {
  id: ID;
  name: string;
  type: 'general' | 'private' | 'icu' | 'maternity' | 'pediatric';
  floor: string;
  dailyRate: number;
}

export interface Bed {
  id: ID;
  wardId: ID;
  number: string;
  status: BedStatus;
  admissionId?: ID;
}

export interface WardTransfer {
  fromBedId: ID;
  toBedId: ID;
  reason: string;
  at: string;
  by: ID;
}

export interface DischargeSummary {
  summary: string;
  medications: string;
  instructions: string;
  followUpDate?: string;
  dischargedBy: ID;
}

export type AdmissionStatus = 'requested' | 'admitted' | 'discharged' | 'cancelled';

export interface Admission {
  id: ID;
  patient?: PatientRef;
  number: string;
  patientId: ID;
  doctorId: ID;
  reason: string;
  diagnosis: string;
  wardId: ID;
  bedId: ID;
  status: AdmissionStatus;
  admittedAt: string;
  transfers: WardTransfer[];
  dischargedAt?: string;
  discharge?: DischargeSummary;
  invoiceId?: ID;
}

export interface NursingNote {
  id: ID;
  admissionId: ID;
  patientId: ID;
  type: 'observation' | 'handover' | 'escalation';
  note: string;
  at: string;
  by: ID;
}

export type MarStatus = 'due' | 'administered' | 'held' | 'refused';

export interface MedicationAdministration {
  id: ID;
  admissionId: ID;
  patientId: ID;
  medicineName: string;
  dose: string;
  route: string;
  dueAt: string;
  status: MarStatus;
  reason?: string;
  by?: ID;
  at?: string;
}

/* ---------------- Laboratory ---------------- */

export interface LabTest {
  id: ID;
  code: string;
  name: string;
  category: string;
  specimen: string;
  unit: string;
  refLow?: number;
  refHigh?: number;
  refText: string;
  price: number;
  tatHours: number;
  preparation: string;
}

export type LabFlag = 'normal' | 'low' | 'high' | 'critical';

export interface LabOrderTest {
  testId: ID;
  name: string;
  unit: string;
  refText: string;
  result?: string;
  flag?: LabFlag;
  comment?: string;
}

export type LabOrderStatus =
  | 'ordered'
  | 'collected'
  | 'in_process'
  | 'completed'
  | 'verified'
  | 'rejected';

export interface LabOrder {
  id: ID;
  patient?: PatientRef;
  number: string;
  patientId: ID;
  doctorId: ID;
  encounterId?: ID;
  priority: 'routine' | 'urgent';
  status: LabOrderStatus;
  tests: LabOrderTest[];
  orderedAt: string;
  sampleBarcode?: string;
  collectedAt?: string;
  collectedBy?: ID;
  resultedAt?: string;
  resultedBy?: ID;
  verifiedAt?: string;
  verifiedBy?: ID;
  rejectionReason?: string;
  revisions: { at: string; by: ID; note: string }[];
}

/* ---------------- Pharmacy & Inventory ---------------- */

export interface Medicine {
  id: ID;
  generic: string;
  brand: string;
  strength: string;
  form: 'tablet' | 'capsule' | 'syrup' | 'injection' | 'cream' | 'drops' | 'inhaler';
  unit: string;
  category: string;
  reorderLevel: number;
  price: number; // selling price per unit
  storage: string;
}

export interface MedicineBatch {
  id: ID;
  medicineId: ID;
  batchNo: string;
  supplierId: ID;
  receivedAt: string;
  expiry: string; // yyyy-MM-dd
  cost: number;
  price: number;
  qty: number;
}

export type StockTxType = 'receipt' | 'dispense' | 'adjustment' | 'return';

export interface StockTransaction {
  id: ID;
  medicineId: ID;
  batchId: ID;
  type: StockTxType;
  qty: number; // signed: + in, - out
  balanceAfter: number;
  ref?: string;
  reason?: string;
  at: string;
  by: ID;
}

export interface Supplier {
  id: ID;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
}

export interface PurchaseOrderItem {
  medicineId: ID;
  qty: number;
  cost: number;
}

export interface PurchaseOrder {
  id: ID;
  number: string;
  supplierId: ID;
  items: PurchaseOrderItem[];
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  createdAt: string;
  createdBy: ID;
  receivedAt?: string;
}

/* ---------------- Billing & Finance ---------------- */

export type ServiceCategory =
  | 'consultation'
  | 'lab'
  | 'room'
  | 'procedure'
  | 'pharmacy'
  | 'other';

export interface ServiceItem {
  id: ID;
  code: string;
  name: string;
  category: ServiceCategory;
  price: number;
  active: boolean;
}

export interface InvoiceItem {
  description: string;
  category: ServiceCategory;
  qty: number;
  unitPrice: number;
  amount: number;
}

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'void';

export interface Invoice {
  id: ID;
  patient?: PatientRef;
  number: string;
  patientId: ID;
  encounterId?: ID;
  admissionId?: ID;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  discountReason?: string;
  tax: number;
  total: number;
  paid: number;
  status: InvoiceStatus;
  voidReason?: string;
  createdAt: string;
  createdBy: ID;
}

export type PaymentMethod = 'cash' | 'card' | 'bank' | 'other';

export interface Payment {
  id: ID;
  receiptNo: string;
  invoiceId: ID;
  patientId: ID;
  amount: number; // negative = refund
  method: PaymentMethod;
  reference?: string;
  reason?: string; // required for refunds
  at: string;
  by: ID;
}

export interface Expense {
  id: ID;
  category: string;
  description: string;
  amount: number;
  at: string;
  by: ID;
}

export interface CashClosing {
  id: ID;
  date: string;
  expected: number;
  counted: number;
  variance: number;
  notes: string;
  at: string;
  by: ID;
}

/* ---------------- HR ---------------- */

export interface StaffProfile {
  id: ID;
  name: string;
  designation: string;
  departmentId: ID;
  phone: string;
  email: string;
  employmentStatus: 'permanent' | 'contract' | 'visiting' | 'resigned';
  joinedAt: string;
  userId?: ID;
}

export type ShiftType = 'morning' | 'evening' | 'night' | 'off';

export interface Shift {
  id: ID;
  staffId: ID;
  date: string;
  shift: ShiftType;
}

/* ---------------- Patient portal ---------------- */

/** A patient's own sign-in for the portal. Separate from staff users. */
export interface PortalAccount {
  id: ID;
  patientId: ID;
  status: 'active' | 'disabled';
  createdAt: string;
  lastLoginAt?: string;
}

/** The signed-in patient, as the portal sees them. */
export interface PortalMe {
  accountId: ID;
  patientId: ID;
  mrn: string;
  name: string;
  firstName: string;
  phone: string;
}

/* ---------------- Platform ---------------- */

export interface AuditLog {
  id: ID;
  at: string;
  actorId: ID;
  actorName: string;
  action: string;
  entity: string;
  entityId?: ID;
  details?: string;
}

export interface FacilitySettings {
  facilityName: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  timezone: string;
  taxRate: number; // percent
  mrnPrefix: string;
  invoicePrefix: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListQuery {
  search?: string;
  page?: number;
  pageSize?: number;
  status?: string;
  [key: string]: string | number | undefined;
}
