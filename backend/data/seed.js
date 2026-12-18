// Synthetic demo data. No real people, no real medical records.
// Same generator as frontend/src/services/mock/seed.ts, so the demo looks the
// same with or without the backend.
const { addDays, format, subDays, subYears } = require("date-fns");
const M = require("../models");
const { hashPassword } = require("../helpers/security");
const { slotKeyOf } = require("../helpers/scheduling");
const { digits } = require("../helpers/patients");

// Small deterministic RNG so every fresh seed looks the same.
let s = 42;
const rnd = () => {
  s = (s * 16807) % 2147483647;
  return (s - 1) / 2147483646;
};
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const int = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const ymd = (d) => format(d, "yyyy-MM-dd");
const at = (d, hh, mm = 0) => {
  const x = new Date(d);
  x.setHours(hh, mm, 0, 0);
  return x.toISOString();
};
const pad = (n, w = 5) => String(n).padStart(w, "0");

function buildSeed() {
  s = 42;
  const today = new Date();
  const created = subDays(today, 120).toISOString();

  /* ---------- departments ---------- */
  const departments = [
    { id: "dep-med", code: "MED", name: "General Medicine", type: "clinical" },
    { id: "dep-ped", code: "PED", name: "Pediatrics", type: "clinical" },
    { id: "dep-gyn", code: "GYN", name: "Gynecology & Obstetrics", type: "clinical" },
    { id: "dep-ort", code: "ORT", name: "Orthopedics", type: "clinical" },
    { id: "dep-lab", code: "LAB", name: "Laboratory", type: "support" },
    { id: "dep-pha", code: "PHA", name: "Pharmacy", type: "support" },
    { id: "dep-adm", code: "ADM", name: "Administration", type: "support" },
    { id: "dep-nur", code: "NUR", name: "Nursing", type: "support" },
  ];

  /* ---------- users (password for all demo accounts: demo123) ---------- */
  const u = (id, name, email, role, departmentId) => ({
    id, name, email, phone: `0300-${int(1000000, 9999999)}`, role, departmentId, status: "active", createdAt: created,
  });
  const users = [
    u("u-owner", "Imran Siddiqui", "owner@demo.health", "super_admin", "dep-adm"),
    u("u-admin", "Nadia Hussain", "admin@demo.health", "admin", "dep-adm"),
    u("u-recep", "Farah Javed", "reception@demo.health", "receptionist", "dep-adm"),
    u("u-doc1", "Dr. Ayesha Malik", "doctor@demo.health", "doctor", "dep-med"),
    u("u-doc2", "Dr. Hamza Qureshi", "hamza@demo.health", "doctor", "dep-ped"),
    u("u-doc3", "Dr. Sana Riaz", "sana@demo.health", "doctor", "dep-gyn"),
    u("u-doc4", "Dr. Bilal Ahmed", "bilal@demo.health", "doctor", "dep-ort"),
    u("u-nurse", "Rabia Khan", "nurse@demo.health", "nurse", "dep-nur"),
    u("u-lab", "Usman Tariq", "lab@demo.health", "lab_tech", "dep-lab"),
    u("u-pharm", "Zainab Akhtar", "pharmacy@demo.health", "pharmacist", "dep-pha"),
    u("u-acc", "Kamran Shah", "accounts@demo.health", "accountant", "dep-adm"),
    u("u-inv", "Adeel Butt", "inventory@demo.health", "inventory_officer", "dep-pha"),
  ];
  const doctors = users.filter((x) => x.role === "doctor");

  const schedules = [
    { doctorId: "u-doc1", days: [1, 2, 3, 4, 5, 6], start: "09:00", end: "14:00", slotMin: 15, fee: 2000 },
    { doctorId: "u-doc2", days: [1, 2, 3, 4, 5], start: "10:00", end: "15:00", slotMin: 15, fee: 2500 },
    { doctorId: "u-doc3", days: [1, 3, 5, 6], start: "11:00", end: "16:00", slotMin: 20, fee: 3000 },
    { doctorId: "u-doc4", days: [2, 4, 6], start: "14:00", end: "19:00", slotMin: 20, fee: 3000 },
  ];

  /* ---------- patients ---------- */
  const male = ["Ali", "Ahmed", "Hassan", "Usman", "Bilal", "Faisal", "Saad", "Zubair", "Omar", "Hamid", "Junaid", "Tariq", "Yasir", "Shahid", "Waqas"];
  const female = ["Fatima", "Ayesha", "Maryam", "Hina", "Sadia", "Amna", "Sana", "Iqra", "Nimra", "Rabia", "Mehwish", "Khadija", "Saba", "Asma", "Zara"];
  const last = ["Khan", "Malik", "Ahmed", "Hussain", "Qureshi", "Butt", "Chaudhry", "Sheikh", "Raza", "Iqbal", "Mirza", "Abbasi", "Siddiqui", "Awan"];
  const cities = ["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan"];
  const blood = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
  const histories = ["", "Hypertension", "Type 2 diabetes", "Asthma", "Hypothyroidism", "No significant history", "Previous appendectomy (2019)"];

  const patients = [];
  for (let i = 1; i <= 45; i++) {
    const sex = rnd() < 0.5 ? "male" : "female";
    const first = sex === "male" ? pick(male) : pick(female);
    const ln = pick(last);
    const age = i % 7 === 0 ? int(1, 12) : int(18, 78);
    const allergies =
      i % 6 === 0
        ? [{ substance: pick(["Penicillin", "Sulfa drugs", "Peanuts", "Aspirin"]), reaction: pick(["Rash", "Hives", "Swelling", "Breathlessness"]), severity: pick(["mild", "moderate", "severe"]) }]
        : [];
    patients.push({
      id: `p-${i}`,
      mrn: `MRN-${pad(i)}`,
      firstName: first,
      lastName: ln,
      dob: ymd(subDays(subYears(today, age), int(0, 360))),
      sex,
      phone: `03${int(0, 4)}${int(0, 9)}-${int(1000000, 9999999)}`,
      cnic: `3520${int(1, 9)}-${int(1000000, 9999999)}-${int(1, 9)}`,
      address: `House ${int(1, 400)}, Street ${int(1, 30)}`,
      city: pick(cities),
      bloodGroup: pick(blood),
      emergencyContact: { name: `${pick(male)} ${ln}`, phone: `0300-${int(1000000, 9999999)}`, relation: pick(["Father", "Brother", "Spouse", "Son"]) },
      allergies,
      alerts: i % 11 === 0 ? ["Fall risk"] : [],
      medicalHistory: pick(histories),
      createdAt: subDays(today, int(5, 110)).toISOString(),
      createdBy: "u-recep",
    });
  }

  /* ---------- lab catalog ---------- */
  const labTests = [
    { id: "t-cbc", code: "CBC", name: "Complete Blood Count (Hb)", category: "Hematology", specimen: "Whole blood (EDTA)", unit: "g/dL", refLow: 12, refHigh: 17, refText: "12 – 17 g/dL", price: 900, tatHours: 4, preparation: "None" },
    { id: "t-wbc", code: "WBC", name: "Total Leukocyte Count", category: "Hematology", specimen: "Whole blood (EDTA)", unit: "×10³/µL", refLow: 4, refHigh: 11, refText: "4 – 11 ×10³/µL", price: 500, tatHours: 4, preparation: "None" },
    { id: "t-fbs", code: "FBS", name: "Fasting Blood Sugar", category: "Chemistry", specimen: "Serum", unit: "mg/dL", refLow: 70, refHigh: 100, refText: "70 – 100 mg/dL", price: 350, tatHours: 2, preparation: "Fasting 8–10 hours" },
    { id: "t-hba1c", code: "HBA1C", name: "HbA1c", category: "Chemistry", specimen: "Whole blood (EDTA)", unit: "%", refLow: 4, refHigh: 5.6, refText: "4.0 – 5.6 %", price: 1800, tatHours: 24, preparation: "None" },
    { id: "t-cr", code: "CREA", name: "Serum Creatinine", category: "Chemistry", specimen: "Serum", unit: "mg/dL", refLow: 0.6, refHigh: 1.3, refText: "0.6 – 1.3 mg/dL", price: 600, tatHours: 6, preparation: "None" },
    { id: "t-alt", code: "ALT", name: "ALT (SGPT)", category: "Chemistry", specimen: "Serum", unit: "U/L", refLow: 7, refHigh: 56, refText: "7 – 56 U/L", price: 600, tatHours: 6, preparation: "None" },
    { id: "t-tsh", code: "TSH", name: "TSH", category: "Immunology", specimen: "Serum", unit: "mIU/L", refLow: 0.4, refHigh: 4.0, refText: "0.4 – 4.0 mIU/L", price: 1500, tatHours: 24, preparation: "None" },
    { id: "t-chol", code: "CHOL", name: "Total Cholesterol", category: "Chemistry", specimen: "Serum", unit: "mg/dL", refLow: 0, refHigh: 200, refText: "< 200 mg/dL", price: 700, tatHours: 6, preparation: "Fasting 12 hours" },
    { id: "t-crp", code: "CRP", name: "C-Reactive Protein", category: "Immunology", specimen: "Serum", unit: "mg/L", refLow: 0, refHigh: 10, refText: "< 10 mg/L", price: 1100, tatHours: 6, preparation: "None" },
    { id: "t-ua", code: "UA", name: "Urine Routine Examination", category: "Microbiology", specimen: "Urine", unit: "", refText: "See report", price: 400, tatHours: 3, preparation: "Mid-stream sample" },
  ];

  /* ---------- pharmacy ---------- */
  const suppliers = [
    { id: "s-1", name: "MediSupply Distributors", contactPerson: "Asif Raza", phone: "042-35761234", email: "orders@medisupply.example", address: "Main Boulevard, Lahore" },
    { id: "s-2", name: "PharmaLink Traders", contactPerson: "Saima Noor", phone: "021-34567890", email: "sales@pharmalink.example", address: "Saddar, Karachi" },
    { id: "s-3", name: "HealthLine Wholesale", contactPerson: "Naveed Akram", phone: "051-2876543", email: "info@healthline.example", address: "Blue Area, Islamabad" },
  ];
  const unitOf = (form) =>
    form === "syrup" ? "bottle" : form === "injection" ? "vial" : form === "cream" ? "tube" : form === "drops" ? "bottle" : form === "inhaler" ? "inhaler" : form;
  const med = (id, generic, brand, strength, form, category, price, reorderLevel = 50) => ({
    id, generic, brand, strength, form, unit: unitOf(form), category, price, reorderLevel, storage: form === "injection" ? "Store at 2–8 °C" : "Store below 30 °C",
  });
  const medicines = [
    med("m-1", "Paracetamol", "Panadol", "500 mg", "tablet", "Analgesic", 3),
    med("m-2", "Amoxicillin", "Amoxil", "500 mg", "capsule", "Antibiotic", 18),
    med("m-3", "Azithromycin", "Azomax", "250 mg", "tablet", "Antibiotic", 45, 30),
    med("m-4", "Metformin", "Glucophage", "500 mg", "tablet", "Antidiabetic", 7),
    med("m-5", "Amlodipine", "Norvasc", "5 mg", "tablet", "Antihypertensive", 12),
    med("m-6", "Omeprazole", "Risek", "20 mg", "capsule", "Antacid / PPI", 14),
    med("m-7", "Ibuprofen", "Brufen", "400 mg", "tablet", "NSAID", 6),
    med("m-8", "Cetirizine", "Zyrtec", "10 mg", "tablet", "Antihistamine", 8),
    med("m-9", "Salbutamol", "Ventolin", "100 mcg", "inhaler", "Bronchodilator", 450, 10),
    med("m-10", "ORS", "Peditral", "1 sachet", "tablet", "Rehydration", 25),
    med("m-11", "Paracetamol syrup", "Calpol", "120 mg/5 mL", "syrup", "Analgesic", 160, 20),
    med("m-12", "Ceftriaxone", "Rocephin", "1 g", "injection", "Antibiotic", 380, 20),
    med("m-13", "Insulin glargine", "Lantus", "100 IU/mL", "injection", "Antidiabetic", 3200, 5),
    med("m-14", "Atorvastatin", "Lipitor", "20 mg", "tablet", "Lipid-lowering", 22),
    med("m-15", "Losartan", "Cozaar", "50 mg", "tablet", "Antihypertensive", 15),
    med("m-16", "Folic acid", "Folvite", "5 mg", "tablet", "Supplement", 2),
    med("m-17", "Hydrocortisone", "Dermacort", "1%", "cream", "Topical steroid", 180, 10),
    med("m-18", "Ciprofloxacin eye drops", "Ciloxan", "0.3%", "drops", "Antibiotic", 220, 10),
  ];
  const batches = [];
  const stockTx = [];
  let bn = 1;
  medicines.forEach((m, i) => {
    const count = i % 3 === 0 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      // a few near-expiry and a few low-stock lines so the alerts have content
      const expiry = i === 1 && k === 0 ? addDays(today, 25) : i === 6 ? addDays(today, 50) : addDays(today, int(120, 700));
      const qty = i === 8 || i === 12 ? int(2, 4) : i === 2 ? 12 : int(80, 600);
      const id = `b-${bn}`;
      const receivedAt = subDays(today, int(20, 90)).toISOString();
      batches.push({ id, medicineId: m.id, batchNo: `BT${2026}${pad(bn, 3)}`, supplierId: pick(suppliers).id, receivedAt, expiry: ymd(expiry), cost: Math.round(m.price * 0.7 * 100) / 100, price: m.price, qty });
      stockTx.push({ id: `tx-${bn}`, medicineId: m.id, batchId: id, type: "receipt", qty, balanceAfter: qty, ref: "Opening stock", at: receivedAt, by: "u-inv" });
      bn++;
    }
  });

  /* ---------- service catalog ---------- */
  const services = [
    { id: "sv-1", code: "CON-GEN", name: "General consultation", category: "consultation", price: 2000, active: true },
    { id: "sv-2", code: "CON-SPL", name: "Specialist consultation", category: "consultation", price: 3000, active: true },
    { id: "sv-3", code: "CON-FU", name: "Follow-up visit", category: "consultation", price: 1000, active: true },
    { id: "sv-4", code: "PRC-DRS", name: "Wound dressing", category: "procedure", price: 800, active: true },
    { id: "sv-5", code: "PRC-INJ", name: "Injection administration", category: "procedure", price: 300, active: true },
    { id: "sv-6", code: "PRC-ECG", name: "ECG", category: "procedure", price: 1200, active: true },
    { id: "sv-7", code: "PRC-NEB", name: "Nebulization", category: "procedure", price: 500, active: true },
    { id: "sv-8", code: "OTH-CER", name: "Medical certificate", category: "other", price: 500, active: true },
  ];

  /* ---------- wards & beds ---------- */
  const wards = [
    { id: "w-gen", name: "General Ward", type: "general", floor: "Ground", dailyRate: 4000 },
    { id: "w-pvt", name: "Private Rooms", type: "private", floor: "1st", dailyRate: 12000 },
    { id: "w-icu", name: "ICU", type: "icu", floor: "1st", dailyRate: 35000 },
    { id: "w-mat", name: "Maternity", type: "maternity", floor: "2nd", dailyRate: 8000 },
  ];
  const beds = [];
  const bedCounts = { "w-gen": ["G", 10], "w-pvt": ["P", 6], "w-icu": ["ICU-", 4], "w-mat": ["M", 6] };
  wards.forEach((w) => {
    const [prefix, n] = bedCounts[w.id];
    for (let i = 1; i <= n; i++) beds.push({ id: `bed-${w.id}-${i}`, wardId: w.id, number: `${prefix}${i}`, status: "available" });
  });
  beds[3].status = "cleaning";
  beds[9].status = "blocked";

  /* ---------- appointments, encounters, invoices (30 days of history) ---------- */
  const appointments = [];
  const encounters = [];
  const prescriptions = [];
  const vitals = [];
  const invoices = [];
  const payments = [];
  const labOrders = [];
  const counters = { mrn: 45 };
  const next = (k) => (counters[k] = (counters[k] ?? 0) + 1);

  const complaints = ["Fever and body aches for 3 days", "Cough and sore throat", "Follow-up of blood pressure", "Abdominal pain", "Knee pain after fall", "Routine antenatal check", "Headache and dizziness", "Skin rash", "Diabetes review", "Child with loose motions"];
  const diagnoses = ["Viral fever", "Upper respiratory tract infection", "Essential hypertension", "Gastritis", "Knee sprain", "Normal pregnancy", "Tension-type headache", "Contact dermatitis", "Type 2 diabetes mellitus", "Acute gastroenteritis"];
  const methods = ["cash", "cash", "cash", "card", "bank"];

  const mkInvoice = (patientId, items, date, payFull, encounterId, admissionId) => {
    const subtotal = items.reduce((a, b) => a + b.amount, 0);
    const inv = {
      id: `inv-${next("invoice")}`,
      number: `INV-${pad(counters.invoice)}`,
      patientId, encounterId, admissionId, items, subtotal, discount: 0, tax: 0, total: subtotal,
      paid: 0, status: "unpaid", createdAt: date.toISOString(), createdBy: "u-recep",
    };
    if (payFull || rnd() < 0.85) {
      const amount = payFull || rnd() < 0.8 ? subtotal : Math.round(subtotal / 2);
      payments.push({ id: `pay-${next("receipt")}`, receiptNo: `RCT-${pad(counters.receipt)}`, invoiceId: inv.id, patientId, amount, method: pick(methods), at: date.toISOString(), by: pick(["u-recep", "u-acc"]) });
      inv.paid = amount;
      inv.status = amount >= subtotal ? "paid" : "partial";
    }
    invoices.push(inv);
    return inv;
  };

  for (let day = 30; day >= 0; day--) {
    const date = subDays(today, day);
    const dow = date.getDay();
    schedules.forEach((sch) => {
      if (!sch.days.includes(dow)) return;
      const n = day === 0 ? int(3, 5) : int(2, 6);
      const [sh] = sch.start.split(":").map(Number);
      for (let k = 0; k < n; k++) {
        const p = pick(patients);
        const doctor = doctors.find((d) => d.id === sch.doctorId);
        const minutes = k * sch.slotMin * 2;
        const time = `${String(sh + Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
        let status;
        if (day > 0) status = rnd() < 0.86 ? "completed" : rnd() < 0.6 ? "no_show" : "cancelled";
        else status = ["completed", "in_consultation", "checked_in", "checked_in", "booked", "booked"][Math.min(k, 5)];
        const appt = {
          id: `a-${next("appointment")}`,
          number: `APT-${pad(counters.appointment)}`,
          patientId: p.id, doctorId: doctor.id, departmentId: doctor.departmentId,
          date: ymd(date), time, durationMin: sch.slotMin,
          type: k % 4 === 3 ? "walk_in" : k % 3 === 2 ? "follow_up" : "consultation",
          status, reason: pick(complaints), createdAt: subDays(date, int(0, 5)).toISOString(),
        };
        if (status !== "booked" && status !== "cancelled" && status !== "no_show") appt.token = k + 1;
        appointments.push(appt);

        if (status === "completed" || status === "in_consultation") {
          const ci = int(0, complaints.length - 1);
          const encDate = new Date(at(date, sh, minutes));
          const v = { id: `v-${next("vitals")}`, patientId: p.id, temperature: Math.round((36.5 + rnd() * 2) * 10) / 10, pulse: int(68, 110), systolic: int(105, 160), diastolic: int(65, 100), respRate: int(14, 22), spo2: int(94, 100), weightKg: int(15, 95), heightCm: int(100, 185), painScore: int(0, 6), recordedAt: encDate.toISOString(), recordedBy: "u-nurse" };
          const enc = {
            id: `e-${next("encounter")}`, number: `ENC-${pad(counters.encounter)}`, patientId: p.id, doctorId: doctor.id, appointmentId: appt.id,
            status: status === "completed" ? "finalized" : "draft",
            complaint: complaints[ci], history: "Symptoms as described. No similar episodes in the past.", examination: "Alert and oriented. Chest clear. Abdomen soft, non-tender.",
            assessment: diagnoses[ci], diagnoses: status === "completed" ? [{ description: diagnoses[ci], type: "primary" }] : [],
            plan: "Symptomatic treatment, review if symptoms persist.", vitalsId: v.id, labOrderIds: [], addenda: [], createdAt: encDate.toISOString(),
            finalizedAt: status === "completed" ? encDate.toISOString() : undefined,
          };
          v.encounterId = enc.id;
          vitals.push(v);
          appt.encounterId = enc.id;
          if (status === "completed") {
            const m1 = pick(medicines);
            const rx = {
              id: `rx-${next("rx")}`, number: `RX-${pad(counters.rx)}`, encounterId: enc.id, patientId: p.id, doctorId: doctor.id,
              items: [{ medicineId: m1.id, medicineName: `${m1.brand} ${m1.strength}`, dose: "1", route: "Oral", frequency: "Twice daily", durationDays: 5, quantity: 10, instructions: "After meals", dispensedQty: day > 0 ? 10 : 0 }],
              status: day > 0 ? "dispensed" : "pending", createdAt: encDate.toISOString(),
            };
            prescriptions.push(rx);
            enc.prescriptionId = rx.id;
            if (rnd() < 0.3) {
              const t = pick(labTests);
              const lo = {
                id: `lo-${next("lab")}`, number: `LAB-${pad(counters.lab)}`, patientId: p.id, doctorId: doctor.id, encounterId: enc.id,
                priority: rnd() < 0.2 ? "urgent" : "routine", status: day > 1 ? "verified" : day === 1 ? "completed" : "ordered",
                tests: [{ testId: t.id, name: t.name, unit: t.unit, refText: t.refText }], orderedAt: encDate.toISOString(), revisions: [],
              };
              if (lo.status !== "ordered") {
                const val = t.refLow !== undefined && t.refHigh !== undefined ? Math.round((t.refLow + (t.refHigh - t.refLow) * (rnd() * 1.4 - 0.1)) * 10) / 10 : undefined;
                lo.tests[0].result = val !== undefined ? String(val) : "Within normal limits";
                lo.tests[0].flag = val === undefined ? "normal" : val > (t.refHigh ?? Infinity) ? "high" : val < (t.refLow ?? -Infinity) ? "low" : "normal";
                lo.sampleBarcode = `SMP${pad(counters.lab, 6)}`;
                lo.collectedAt = encDate.toISOString(); lo.collectedBy = "u-lab";
                lo.resultedAt = encDate.toISOString(); lo.resultedBy = "u-lab";
                if (lo.status === "verified") { lo.verifiedAt = encDate.toISOString(); lo.verifiedBy = "u-lab"; }
              }
              labOrders.push(lo);
              enc.labOrderIds.push(lo.id);
            }
            const fee = sch.fee;
            mkInvoice(p.id, [{ description: `Consultation — ${doctor.name}`, category: "consultation", qty: 1, unitPrice: fee, amount: fee }], encDate, day === 0 ? false : rnd() < 0.9, enc.id);
          }
          encounters.push(enc);
        }
      }
    });
  }

  // A few walk-in lab orders still waiting in the lab queue today
  ["p-3", "p-8", "p-15", "p-22"].forEach((pid, i) => {
    const t1 = labTests[i];
    const t2 = labTests[i + 4];
    labOrders.push({
      id: `lo-${next("lab")}`, number: `LAB-${pad(counters.lab)}`, patientId: pid, doctorId: doctors[i % doctors.length].id,
      priority: i === 0 ? "urgent" : "routine", status: ["ordered", "collected", "in_process", "ordered"][i],
      tests: [t1, t2].map((t) => ({ testId: t.id, name: t.name, unit: t.unit, refText: t.refText })),
      orderedAt: at(today, 9 + i, 15), revisions: [],
      ...(i === 1 || i === 2 ? { sampleBarcode: `SMP${pad(9000 + i, 6)}`, collectedAt: at(today, 10 + i), collectedBy: "u-lab" } : {}),
    });
  });

  /* ---------- admissions ---------- */
  const admissions = [];
  const nursingNotes = [];
  const mar = [];
  const admitReasons = [
    ["Severe dehydration", "Acute gastroenteritis"],
    ["Chest pain under observation", "Unstable angina (rule out)"],
    ["Post-operative care", "Right femur fracture — ORIF"],
    ["Labour", "Term pregnancy in labour"],
    ["High-grade fever", "Dengue fever (suspected)"],
    ["Uncontrolled blood sugar", "Diabetic ketoacidosis"],
  ];
  const occupyBeds = [beds[0], beds[1], beds[11], beds[16], beds[20], beds[4]];
  admitReasons.forEach(([reason, dx], i) => {
    const bed = occupyBeds[i];
    const p = patients[10 + i];
    const admittedAt = subDays(today, int(1, 6));
    const adm = {
      id: `ad-${next("admission")}`, number: `ADM-${pad(counters.admission)}`, patientId: p.id, doctorId: doctors[i % doctors.length].id,
      reason, diagnosis: dx, wardId: bed.wardId, bedId: bed.id, status: "admitted", admittedAt: at(admittedAt, 11), transfers: [],
    };
    bed.status = "occupied";
    bed.admissionId = adm.id;
    admissions.push(adm);
    nursingNotes.push({ id: `nn-${i}`, admissionId: adm.id, patientId: p.id, type: "observation", note: "Patient settled in ward. Vitals stable. IV line patent.", at: at(admittedAt, 13), by: "u-nurse" });
    vitals.push({ id: `v-${next("vitals")}`, patientId: p.id, admissionId: adm.id, temperature: 37.4, pulse: int(72, 104), systolic: int(110, 150), diastolic: int(70, 95), respRate: 18, spo2: int(95, 99), painScore: int(1, 5), recordedAt: at(today, 8), recordedBy: "u-nurse" });
    const m = pick(medicines);
    [8, 14, 20].forEach((h, k) => {
      const given = h < today.getHours();
      mar.push({ id: `mar-${i}-${k}`, admissionId: adm.id, patientId: p.id, medicineName: `${m.brand} ${m.strength}`, dose: "1", route: m.form === "injection" ? "IV" : "Oral", dueAt: at(today, h), status: given ? "administered" : "due", by: given ? "u-nurse" : undefined, at: given ? at(today, h, 10) : undefined });
    });
  });
  for (let i = 0; i < 4; i++) {
    const p = patients[30 + i];
    const admittedAt = subDays(today, int(10, 25));
    const dischargedAt = addDays(admittedAt, int(2, 5));
    const bed = beds[i + 5];
    const stayDays = Math.round((dischargedAt.getTime() - admittedAt.getTime()) / 86400000);
    const ward = wards.find((w) => w.id === bed.wardId);
    const adm = {
      id: `ad-${next("admission")}`, number: `ADM-${pad(counters.admission)}`, patientId: p.id, doctorId: doctors[i].id,
      reason: "Observation and IV therapy", diagnosis: pick(diagnoses), wardId: bed.wardId, bedId: bed.id, status: "discharged",
      admittedAt: admittedAt.toISOString(), dischargedAt: dischargedAt.toISOString(), transfers: [],
      discharge: { summary: "Improved with treatment. Afebrile for 48 hours.", medications: "Continue oral medicines as prescribed for 5 days.", instructions: "Plenty of fluids, rest. Return if fever recurs.", followUpDate: ymd(addDays(dischargedAt, 7)), dischargedBy: doctors[i].id },
    };
    const inv = mkInvoice(p.id, [{ description: `${ward.name} — ${stayDays} day(s)`, category: "room", qty: stayDays, unitPrice: ward.dailyRate, amount: stayDays * ward.dailyRate }], dischargedAt, true, undefined, adm.id);
    adm.invoiceId = inv.id;
    admissions.push(adm);
  }

  /* ---------- finance ---------- */
  const expenses = [];
  for (let i = 0; i < 14; i++) {
    expenses.push({ id: `ex-${i}`, category: pick(["Utilities", "Maintenance", "Supplies", "Housekeeping", "Transport"]), description: pick(["Electricity bill", "AC servicing", "Stationery", "Cleaning supplies", "Generator fuel", "Ambulance fuel"]), amount: int(2, 40) * 500, at: subDays(today, int(0, 28)).toISOString(), by: "u-acc" });
  }

  /* ---------- staff & roster ---------- */
  const designation = { super_admin: "Director", admin: "Hospital Administrator", receptionist: "Front Desk Officer", doctor: "Consultant", nurse: "Staff Nurse", lab_tech: "Lab Technologist", pharmacist: "Pharmacist", accountant: "Cashier / Accountant", inventory_officer: "Store Officer" };
  const staff = users.map((x) => ({
    id: `st-${x.id}`, name: x.name, designation: designation[x.role],
    departmentId: x.departmentId ?? "dep-adm", phone: x.phone, email: x.email, employmentStatus: x.role === "doctor" && x.id === "u-doc4" ? "visiting" : "permanent", joinedAt: ymd(subDays(today, int(200, 1500))), userId: x.id,
  }));
  ["Saima Bibi", "Naeem Akhtar", "Shazia Parveen"].forEach((name, i) => {
    staff.push({ id: `st-x${i}`, name, designation: i === 1 ? "Ward Attendant" : "Staff Nurse", departmentId: "dep-nur", phone: `0301-${int(1000000, 9999999)}`, email: "", employmentStatus: "contract", joinedAt: ymd(subDays(today, int(100, 600))) });
  });
  const shifts = [];
  const types = ["morning", "evening", "night", "off"];
  const weekStart = subDays(today, (today.getDay() + 6) % 7); // Monday
  staff.forEach((st, si) => {
    for (let d = 0; d < 7; d++) {
      shifts.push({ id: `sh-${si}-${d}`, staffId: st.id, date: ymd(addDays(weekStart, d)), shift: d === 6 ? "off" : types[(si + d) % 3] });
    }
  });

  const data = {
    users, departments, schedules, patients, appointments, encounters, prescriptions, vitals,
    wards, beds, admissions, nursingNotes, mar, labTests, labOrders, medicines, batches, stockTx, suppliers,
    purchaseOrders: [
      { id: "po-1", number: "PO-00001", supplierId: "s-1", items: [{ medicineId: "m-9", qty: 40, cost: 320 }, { medicineId: "m-13", qty: 20, cost: 2300 }], status: "ordered", createdAt: subDays(today, 2).toISOString(), createdBy: "u-inv" },
    ],
    services, invoices, payments, expenses, staff, shifts,
    audit: [{ id: "au-0", at: created, actorId: "system", actorName: "System", action: "seed", entity: "database", details: "Demo database created with synthetic data" }],
    settings: { facilityName: "Teknotize Healthcare", address: "12 Health Avenue, Lahore", phone: "042-111-000-111", email: "info@demo.health", currency: "PKR", timezone: "Asia/Karachi", taxRate: 0, mrnPrefix: "MRN-", invoicePrefix: "INV-" },
    counters: { ...counters, po: 1 },
    portalAccounts: [],
  };
  seedPortal(data);
  return data;
}

/**
 * Two demo patient-portal accounts (password demo123), given to the seeded
 * patients with the most history so every portal page has something to show.
 */
function seedPortal(d) {
  const score = (pid) =>
    d.encounters.filter((e) => e.patientId === pid && e.status === "finalized").length +
    2 * d.labOrders.filter((o) => o.patientId === pid && o.status === "verified").length +
    d.invoices.filter((i) => i.patientId === pid).length +
    (d.admissions.some((a) => a.patientId === pid && a.status === "discharged") ? 3 : 0);
  const ranked = [...d.patients].sort((a, b) => score(b.id) - score(a.id) || a.mrn.localeCompare(b.mrn));
  const created = subDays(new Date(), 20).toISOString();
  ranked.slice(0, 2).forEach((p, i) => {
    d.portalAccounts.push({ id: `pa-${i + 1}`, patientId: p.id, status: "active", createdAt: created });
  });

  // One upcoming online booking for the first demo patient.
  const pid = d.portalAccounts[0]?.patientId;
  const sch = d.schedules.find((x) => x.doctorId === "u-doc1");
  const doctor = d.users.find((x) => x.id === "u-doc1");
  if (!pid || !sch || !doctor) return;
  for (let k = 1; k <= 7; k++) {
    const day = addDays(new Date(), k);
    if (!sch.days.includes(day.getDay())) continue;
    const date = ymd(day);
    const time = "10:30";
    const busy = d.appointments.some((a) => a.doctorId === doctor.id && a.date === date && a.time === time && !["cancelled", "no_show"].includes(a.status));
    if (busy) continue;
    d.counters.appointment = (d.counters.appointment ?? 0) + 1;
    d.appointments.push({
      id: `a-portal-${d.counters.appointment}`,
      number: `APT-${pad(d.counters.appointment)}`,
      patientId: pid, doctorId: doctor.id, departmentId: doctor.departmentId ?? "",
      date, time, durationMin: sch.slotMin, type: "follow_up", status: "booked",
      reason: "Follow-up of previous visit", source: "portal", createdAt: created,
    });
    break;
  }
}

/* ---------------- writing it to MongoDB ---------------- */

const withId = ({ id, ...rest }) => ({ _id: id, ...rest });
/** Drop keys whose value is undefined (MongoDB would store them as null). */
const clean = (o) => JSON.parse(JSON.stringify(o));

/** Wipe every collection and load the demo data. */
async function seedDatabase({ password = "demo123" } = {}) {
  const d = buildSeed();
  // Sessions survive a reset: the seeded user ids do not change, so whoever reset the demo stays signed in.
  await Promise.all(Object.entries(M).filter(([name]) => name !== "Session").map(([, Model]) => Model.deleteMany({})));
  const hash = await hashPassword(password);
  const ins = (Model, rows) => (rows.length ? Model.insertMany(rows.map((r) => clean(withId(r))), { ordered: true }) : null);

  await ins(M.User, d.users.map((x) => ({ ...x, passwordHash: hash })));
  await ins(M.Department, d.departments);
  await ins(M.DoctorSchedule, d.schedules.map((x) => ({ ...x, id: x.doctorId })));
  await ins(M.Patient, d.patients.map((p) => ({ ...p, phoneDigits: digits(p.phone) })));
  await ins(M.Appointment, d.appointments.map((a) => ({ ...a, slotKey: slotKeyOf(a) })));
  await ins(M.Encounter, d.encounters);
  await ins(M.Prescription, d.prescriptions);
  await ins(M.Vitals, d.vitals);
  await ins(M.Ward, d.wards);
  await ins(M.Bed, d.beds);
  await ins(M.Admission, d.admissions);
  await ins(M.NursingNote, d.nursingNotes);
  await ins(M.MedicationAdministration, d.mar);
  await ins(M.LabTest, d.labTests);
  await ins(M.LabOrder, d.labOrders);
  await ins(M.Medicine, d.medicines);
  await ins(M.MedicineBatch, d.batches);
  await ins(M.StockTransaction, d.stockTx);
  await ins(M.Supplier, d.suppliers);
  await ins(M.PurchaseOrder, d.purchaseOrders);
  await ins(M.ServiceItem, d.services);
  await ins(M.Invoice, d.invoices);
  await ins(M.Payment, d.payments);
  await ins(M.Expense, d.expenses);
  await ins(M.StaffProfile, d.staff);
  await ins(M.Shift, d.shifts);
  await ins(M.AuditLog, d.audit);
  await ins(M.PortalAccount, d.portalAccounts.map((a) => ({ ...a, passwordHash: hash })));
  await M.Settings.create({ _id: "facility", ...d.settings });
  await M.Counter.insertMany(Object.entries(d.counters).map(([k, seq]) => ({ _id: k, seq })));
  return {
    users: d.users.length,
    patients: d.patients.length,
    appointments: d.appointments.length,
    portalAccounts: d.portalAccounts.length,
  };
}

module.exports = { buildSeed, seedDatabase };
