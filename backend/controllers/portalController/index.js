// Patient portal API. Patients sign in with their own account (not a staff
// user) and every signed-in endpoint is scoped to req.portal.patient, which
// comes from the session, never from the request.
const { addDays, format } = require("date-fns");
const M = require("../../models");
const { portalAudit } = require("../../helpers/audit");
const { nextNo } = require("../../helpers/counters");
const { openSession, endAllSessions } = require("../../helpers/sessions");
const { toApi } = require("../../helpers/model");
const { runTxn } = require("../../helpers/txn");
const { digits } = require("../../helpers/patients");
const { escapeRegex } = require("../../helpers/query");
const { ApiError, notFound, str } = require("../../helpers/http");
const { today, nowHm, isYmd } = require("../../helpers/dates");
const { hashPassword, checkPassword, sha256, sameHash, sixDigitCode, makeThrottle } = require("../../helpers/security");
const { sendSms } = require("../../helpers/notify");
const { assertSlotFree, freeSlots, toMin, slotKeyOf, slotRace } = require("../../helpers/scheduling");
const { appConfig } = require("../../configs/app.config");
const R = require("../../constants/rules");

/* ---------------- helpers ---------------- */

const meOf = (patient, accountId) => ({
  accountId,
  patientId: patient._id ?? patient.id,
  mrn: patient.mrn,
  name: `${patient.firstName} ${patient.lastName}`,
  firstName: patient.firstName,
  phone: patient.phone,
});

const startsAt = (a) => new Date(`${a.date}T${a.time}:00`).getTime();
const canChange = (a) => a.status === "booked" && startsAt(a) - Date.now() > R.CHANGE_CUTOFF_MIN * 60_000;
const ACTIVE = ["booked", "checked_in", "in_consultation"];
const exactCi = (v) => new RegExp(`^${escapeRegex(v)}$`, "i");

/** Name lookups used to decorate portal responses. */
async function lookups() {
  const [users, departments, schedules, wards] = await Promise.all([
    M.User.find({}, { name: 1, departmentId: 1 }).lean(),
    M.Department.find({}, { name: 1 }).lean(),
    M.DoctorSchedule.find({}, { doctorId: 1, fee: 1 }).lean(),
    M.Ward.find({}, { name: 1 }).lean(),
  ]);
  const user = new Map(users.map((u) => [u._id, u]));
  const dept = new Map(departments.map((d) => [d._id, d.name]));
  const fee = new Map(schedules.map((s) => [s.doctorId, s.fee]));
  const ward = new Map(wards.map((w) => [w._id, w.name]));
  return {
    doctorName: (id) => user.get(id)?.name ?? "—",
    deptName: (id) => dept.get(id) ?? "—",
    doctorDept: (id) => dept.get(user.get(id)?.departmentId) ?? "—",
    fee: (id) => fee.get(id),
    wardName: (id) => ward.get(id) ?? "—",
  };
}

const toMyAppointment = (a, L) => ({
  ...toApi(a),
  doctorName: L.doctorName(a.doctorId),
  departmentName: L.deptName(a.departmentId),
  fee: L.fee(a.doctorId),
  changeable: canChange(a),
});

function toVisit(e, L, vitalsById, verifiedLab) {
  if (!e || e.status !== "finalized") return undefined;
  const v = e.vitalsId ? vitalsById.get(e.vitalsId) : undefined;
  return {
    id: e._id,
    number: e.number,
    date: e.finalizedAt ?? e.createdAt,
    doctorName: L.doctorName(e.doctorId),
    departmentName: L.doctorDept(e.doctorId),
    complaint: e.complaint,
    diagnoses: e.diagnoses,
    plan: e.plan,
    followUpDate: e.followUpDate,
    vitals: v && { temperature: v.temperature, pulse: v.pulse, systolic: v.systolic, diastolic: v.diastolic, spo2: v.spo2, weightKg: v.weightKg },
    hasPrescription: Boolean(e.prescriptionId),
    labReportIds: e.labOrderIds.filter((id) => verifiedLab.has(id)),
  };
}

function toStay(a, L) {
  if (!a || a.status === "cancelled" || a.status === "requested") return undefined;
  return {
    id: a._id,
    number: a.number,
    admittedAt: a.admittedAt,
    dischargedAt: a.dischargedAt,
    status: a.status,
    wardName: L.wardName(a.wardId),
    doctorName: L.doctorName(a.doctorId),
    reason: a.reason,
    diagnosis: a.diagnosis,
    discharge: a.discharge && {
      summary: a.discharge.summary,
      medications: a.discharge.medications,
      instructions: a.discharge.instructions,
      followUpDate: a.discharge.followUpDate,
    },
  };
}

const toReport = (o, L) => ({ ...toApi(o), doctorName: L.doctorName(o.doctorId) });
/** A report that is not verified yet: its results are never sent. */
const pendingReport = (o, L) => ({
  ...toReport(o, L),
  tests: o.tests.map((t) => ({ testId: t.testId, name: t.name, unit: t.unit, refText: t.refText })),
});

const audit = (req, action, entity, entityId, details, session) =>
  portalAudit(req.portal.account, req.portal.name, action, entity, entityId, details, session);

/* ---------------- public ---------------- */

exports.info = async (req, res) => {
  const s = (await M.Settings.findById("facility").lean()) ?? {};
  res.json({ facilityName: s.facilityName ?? "", phone: s.phone ?? "", email: s.email ?? "", address: s.address ?? "" });
};

/** Demo mode only: the seeded portal sign-ins, for the demo box on the login page. */
exports.demoLogins = async (req, res) => {
  if (!appConfig.demoMode) return res.json([]);
  const accounts = await M.PortalAccount.find({ _id: { $regex: /^pa-\d+$/ }, status: "active" }).sort({ _id: 1 }).lean();
  const patients = await M.Patient.find({ _id: { $in: accounts.map((a) => a.patientId) } }).lean();
  const byId = new Map(patients.map((p) => [p._id, p]));
  res.json(
    accounts
      .map((a) => byId.get(a.patientId))
      .filter(Boolean)
      .map((p) => ({ mrn: p.mrn, name: `${p.firstName} ${p.lastName}`, phone: p.phone })),
  );
};

// 5 failed sign-ins per identifier lock it for a minute; one generic message.
const throttle = makeThrottle(R.LOGIN_MAX_FAILURES, R.LOGIN_LOCK_MS);

async function findAccountByIdentifier(identifier) {
  const id = str(identifier).trim();
  if (!id) return null;
  const phone = digits(id);
  const or = [{ mrn: exactCi(id) }];
  if (phone.length >= 10) or.push({ phoneDigits: phone });
  const patients = await M.Patient.find({ $or: or }, { _id: 1 }).lean();
  if (!patients.length) return null;
  return M.PortalAccount.findOne({ patientId: { $in: patients.map((p) => p._id) } }).select("+passwordHash");
}

exports.login = async (req, res) => {
  const identifier = str(req.body.identifier);
  const password = str(req.body.password);
  const key = identifier.trim().toLowerCase();
  if (throttle.locked(key)) throw new ApiError(429, "Too many attempts. Please wait a minute and try again.");
  const acc = await findAccountByIdentifier(identifier);
  const passwordOk = acc ? await checkPassword(password, acc.passwordHash) : false;
  if (!acc || !passwordOk || acc.status !== "active") {
    throttle.fail(key);
    throw new ApiError(
      401,
      acc?.status === "disabled" && passwordOk
        ? "Online access for this account is turned off. Please contact the hospital reception."
        : "Invalid mobile number / MRN or password.",
    );
  }
  throttle.clear(key);
  acc.lastLoginAt = new Date();
  await acc.save();
  const patient = await M.Patient.findById(acc.patientId).lean();
  const token = await openSession("portal", acc.id, req);
  await portalAudit(acc, `${patient.firstName} ${patient.lastName}`, "login", "portal_session");
  res.json({ me: meOf(patient, acc.id), token });
};

exports.logout = async (req, res) => {
  await M.Session.updateOne({ _id: req.session.id }, { isActive: false });
  await audit(req, "logout", "portal_session");
  res.json({ ok: true });
};

/* ---------- sign-up and password reset (verification code to the phone) ---------- */

const mask = (phone) => {
  const d = digits(phone);
  return d.length >= 4 ? `${d.slice(0, 4)}-•••${d.slice(-4)}` : "•••";
};

async function issueCode(fields, phone) {
  const code = sixDigitCode();
  const otp = await M.PortalOtp.create({ ...fields, codeHash: sha256(code), expiresAt: new Date(Date.now() + R.OTP_TTL_MIN * 60_000) });
  await sendSms(phone, `Your Teknotize Healthcare verification code is ${code}. It expires in ${R.OTP_TTL_MIN} minutes.`);
  return { requestId: otp.id, sentTo: mask(phone), ...(appConfig.showDevOtp ? { devCode: code } : {}) };
}

/** Check a code: single use, 5 attempts, expires after 10 minutes. */
async function takeCode(requestId, code, kind) {
  const p = await M.PortalOtp.findById(str(requestId));
  if (!p || p.kind !== kind || p.expiresAt < new Date()) {
    if (p) await p.deleteOne();
    throw new ApiError(422, "This code has expired. Please request a new one.");
  }
  if (!sameHash(p.codeHash, sha256(str(code).trim()))) {
    const after = await M.PortalOtp.findOneAndUpdate({ _id: p.id }, { $inc: { attempts: 1 } }, { new: true });
    if (!after || after.attempts >= R.OTP_MAX_ATTEMPTS) {
      await M.PortalOtp.deleteOne({ _id: p.id });
      throw new ApiError(422, "Too many wrong codes. Please request a new one.");
    }
    throw new ApiError(422, "That code is not correct.");
  }
  // Single use: only the request that deletes it may go on.
  const taken = await M.PortalOtp.findOneAndDelete({ _id: p.id }).lean();
  if (!taken) throw new ApiError(422, "This code has expired. Please request a new one.");
  return taken;
}

function checkPasswordRules(pw) {
  if (pw.length < R.MIN_PASSWORD) throw new ApiError(422, `Password must be at least ${R.MIN_PASSWORD} characters.`);
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new ApiError(422, "Use both letters and numbers in your password.");
}

const validMobile = (phone) => /^03\d{9}$/.test(digits(phone));

/** Does any patient already have this CNIC (dashes or not)? */
async function cnicTaken(cnic) {
  const d = digits(cnic);
  const formatted = `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
  return Boolean(await M.Patient.exists({ cnic: { $in: [cnic, d, formatted] } }));
}

exports.registerStart = async (req, res) => {
  const b = req.body ?? {};
  const password = str(b.password);
  checkPasswordRules(password);
  if (!validMobile(b.phone)) throw new ApiError(422, "Enter a valid mobile number, e.g. 0300-1234567.");
  if (!isYmd(b.dob) || b.dob > today()) throw new ApiError(422, "Enter a valid date of birth.");

  if (b.mode === "existing") {
    const mrn = str(b.mrn).trim();
    const p = mrn ? await M.Patient.findOne({ mrn: exactCi(mrn), phoneDigits: digits(b.phone), dob: b.dob }).lean() : null;
    if (!p) {
      throw new ApiError(422, "We could not match these details to a patient record. Check your MRN, mobile number and date of birth, or ask the reception desk.");
    }
    if (await M.PortalAccount.exists({ patientId: p._id })) {
      throw new ApiError(409, 'An online account already exists for this patient. Sign in, or use "Forgot password".');
    }
    const register = { mode: "existing", passwordHash: await hashPassword(password) };
    return res.json(await issueCode({ kind: "register", register, patientId: p._id }, p.phone));
  }

  if (b.mode !== "new") throw new ApiError(422, "Choose how you want to register.");
  const input = {
    mode: "new",
    firstName: str(b.firstName).trim(),
    lastName: str(b.lastName).trim(),
    dob: b.dob,
    sex: ["male", "female", "other"].includes(b.sex) ? b.sex : "other",
    phone: str(b.phone).trim(),
    cnic: str(b.cnic).trim() || undefined,
    email: str(b.email).trim() || undefined,
    city: str(b.city).trim(),
    address: str(b.address).trim(),
  };
  if (!input.firstName || !input.lastName) throw new ApiError(422, "Enter your first and last name.");
  if (!input.city) throw new ApiError(422, "Enter your city.");
  if (input.cnic && !/^\d{5}-?\d{7}-?\d$/.test(input.cnic)) throw new ApiError(422, "Enter CNIC as 12345-1234567-1.");
  if (input.email && !/^\S+@\S+\.\S+$/.test(input.email)) throw new ApiError(422, "Enter a valid email address.");
  const phoneTaken = await M.Patient.exists({ phoneDigits: digits(input.phone) });
  if (phoneTaken || (input.cnic && (await cnicTaken(input.cnic)))) {
    throw new ApiError(409, 'These details match a patient already registered with us. Choose "I have visited before" and use your MRN (printed on your card or receipt), or ask the reception desk.');
  }
  input.passwordHash = await hashPassword(password);
  res.json(await issueCode({ kind: "register", register: input }, input.phone));
};

exports.registerVerify = async (req, res) => {
  const p = await takeCode(req.body.requestId, req.body.code, "register");
  const input = p.register;
  const settings = (await M.Settings.findById("facility").lean()) ?? { mrnPrefix: "MRN-" };
  const { patient, acc } = await runTxn(async (session) => {
    let patient;
    if (input.mode === "existing") {
      patient = await M.Patient.findById(p.patientId).session(session ?? null).lean();
      if (!patient) throw new ApiError(422, "Patient record not found.");
    } else {
      // Re-check: someone may have registered the same phone meanwhile.
      if (await M.Patient.exists({ phoneDigits: digits(input.phone) }).session(session ?? null)) {
        throw new ApiError(409, 'A patient with this mobile number is already registered. Choose "I have visited before".');
      }
      const [created] = await M.Patient.create(
        [
          {
            mrn: await nextNo("mrn", settings.mrnPrefix, 5, session),
            firstName: input.firstName,
            lastName: input.lastName,
            dob: input.dob,
            sex: input.sex,
            phone: input.phone,
            phoneDigits: digits(input.phone),
            cnic: input.cnic,
            email: input.email,
            address: input.address,
            city: input.city,
            emergencyContact: { name: "", phone: "", relation: "" },
            createdBy: "portal",
          },
        ],
        { session },
      );
      patient = created.toObject();
    }
    let acc;
    try {
      [acc] = await M.PortalAccount.create(
        [{ patientId: patient._id, status: "active", lastLoginAt: new Date(), passwordHash: input.passwordHash }],
        { session },
      );
    } catch (err) {
      if (err?.code === 11000) throw new ApiError(409, "An online account already exists for this patient.");
      throw err;
    }
    const name = `${patient.firstName} ${patient.lastName}`;
    if (input.mode === "new") await portalAudit(acc, name, "self_register", "patient", patient._id, patient.mrn, session);
    await portalAudit(acc, name, "create_account", "portal_account", acc.id, patient.mrn, session);
    return { patient, acc };
  });
  const token = await openSession("portal", acc.id, req);
  res.status(201).json({ me: meOf(patient, acc.id), token });
};

/** Same answer whether or not an account exists (no account enumeration). */
exports.forgotStart = async (req, res) => {
  const message = "If an account exists, a verification code has been sent to its registered mobile number.";
  const acc = await findAccountByIdentifier(req.body.identifier);
  const patient = acc && (await M.Patient.findById(acc.patientId).lean());
  if (!acc || !patient || acc.status !== "active") {
    // A request id that looks real but matches nothing.
    return res.json({ requestId: `otp-${sha256(Math.random()).slice(0, 24)}`, sentTo: "your registered mobile", message });
  }
  res.json({ ...(await issueCode({ kind: "reset", accountId: acc.id }, patient.phone)), message });
};

exports.forgotVerify = async (req, res) => {
  const password = str(req.body.password);
  checkPasswordRules(password);
  const p = await takeCode(req.body.requestId, req.body.code, "reset");
  const acc = await M.PortalAccount.findById(p.accountId);
  if (!acc) throw new ApiError(422, "This code has expired. Please request a new one.");
  acc.passwordHash = await hashPassword(password);
  await acc.save();
  await endAllSessions("portal", acc.id);
  const patient = await M.Patient.findById(acc.patientId).lean();
  await portalAudit(acc, patient ? `${patient.firstName} ${patient.lastName}` : "Patient", "reset_password", "portal_account", acc.id);
  res.json({ message: "Password updated. You can sign in now." });
};

/* ---------------- signed in ---------------- */

exports.me = async (req, res) => res.json(meOf(req.portal.patient, req.portal.account.id));

exports.doctors = async (req, res) => {
  const [schedules, users, departments] = await Promise.all([
    M.DoctorSchedule.find().lean(),
    M.User.find({ role: "doctor", status: "active" }, { name: 1, departmentId: 1 }).lean(),
    M.Department.find().lean(),
  ]);
  const dept = new Map(departments.map((d) => [d._id, d.name]));
  const docs = schedules
    .map((s) => {
      const u = users.find((x) => x._id === s.doctorId);
      return u
        ? { id: u._id, name: u.name, departmentId: u.departmentId ?? "", departmentName: dept.get(u.departmentId) ?? "—", days: s.days, start: s.start, end: s.end, slotMin: s.slotMin, fee: s.fee }
        : undefined;
    })
    .filter(Boolean)
    .sort((a, b) => a.departmentName.localeCompare(b.departmentName) || a.name.localeCompare(b.name));
  const depIds = new Set(docs.map((x) => x.departmentId));
  res.json({ departments: departments.filter((x) => depIds.has(x._id)).map((x) => ({ id: x._id, name: x.name })), doctors: docs });
};

function assertBookableDate(date) {
  const last = format(addDays(new Date(), R.BOOKING_WINDOW_DAYS), "yyyy-MM-dd");
  if (!isYmd(date) || date < today()) throw new ApiError(422, "Choose today or a later date.");
  if (date > last) throw new ApiError(422, `Online booking is open up to ${R.BOOKING_WINDOW_DAYS} days ahead.`);
}

async function bookableSlots(doctorId, date, ignoreId) {
  const slots = await freeSlots(doctorId, date, ignoreId);
  return date === today() ? slots.filter((s) => s > nowHm()) : slots;
}

/** Only the patient's own appointment may be left out when listing reschedule slots. */
async function ownAppointmentId(req, id) {
  if (!id) return undefined;
  return (await M.Appointment.exists({ _id: str(id), patientId: req.portal.patient.id })) ? str(id) : undefined;
}

exports.slots = async (req, res) => {
  const date = str(req.query.date);
  assertBookableDate(date);
  res.json(await bookableSlots(str(req.query.doctorId), date, await ownAppointmentId(req, req.query.rescheduleId)));
};

/** The patient cannot hold two visits at once, or two with one doctor on a day. */
async function assertPatientFree(patientId, doctorId, date, time, duration, ignoreId) {
  const mine = await M.Appointment.find({ patientId, date, status: { $in: ACTIVE }, ...(ignoreId ? { _id: { $ne: ignoreId } } : {}) }).lean();
  const sameDoctor = mine.find((a) => a.doctorId === doctorId);
  if (sameDoctor) {
    const L = await lookups();
    throw new ApiError(409, `You already have an appointment with ${L.doctorName(doctorId)} on this day (${sameDoctor.time}).`);
  }
  const start = toMin(time);
  const overlap = mine.find((a) => a.type !== "walk_in" && start < toMin(a.time) + a.durationMin && toMin(a.time) < start + duration);
  if (overlap) {
    const L = await lookups();
    throw new ApiError(409, `This time overlaps your appointment with ${L.doctorName(overlap.doctorId)} at ${overlap.time}.`);
  }
}

exports.book = async (req, res) => {
  const patient = req.portal.patient;
  const b = req.body ?? {};
  const doctor = await M.User.findOne({ _id: str(b.doctorId), role: "doctor", status: "active" }).lean();
  const sch = doctor && (await M.DoctorSchedule.findOne({ doctorId: doctor._id }).lean());
  if (!doctor || !sch) throw new ApiError(422, "Choose a doctor.");
  if (!["consultation", "follow_up"].includes(b.type)) throw new ApiError(422, "Choose the visit type.");
  const reason = str(b.reason).trim();
  if (!reason) throw new ApiError(422, "Tell us briefly why you are visiting.");
  const date = str(b.date);
  const time = str(b.time);
  assertBookableDate(date);
  if (!time || !(await bookableSlots(doctor._id, date)).includes(time)) {
    throw new ApiError(409, "That slot is no longer available. Please pick another time.");
  }
  const upcoming = (await M.Appointment.find({ patientId: patient.id, status: "booked" }, { date: 1, time: 1 }).lean()).filter(
    (a) => startsAt(a) > Date.now(),
  );
  if (upcoming.length >= R.MAX_UPCOMING) {
    throw new ApiError(422, `You can hold up to ${R.MAX_UPCOMING} upcoming appointments online. Cancel one, or call the hospital.`);
  }
  await assertPatientFree(patient.id, doctor._id, date, time, sch.slotMin);
  await assertSlotFree(doctor._id, date, time, sch.slotMin);
  const a = new M.Appointment({
    number: await nextNo("appointment", "APT-"),
    patientId: patient.id,
    doctorId: doctor._id,
    departmentId: doctor.departmentId ?? "",
    date,
    time,
    durationMin: sch.slotMin,
    type: b.type,
    status: "booked",
    reason: reason.slice(0, 300),
    source: "portal",
  });
  a.slotKey = slotKeyOf(a);
  try {
    await a.save();
  } catch (err) {
    throw slotRace(err);
  }
  await audit(req, "book", "appointment", a.id, `${a.number} ${a.date} ${a.time}`);
  res.status(201).json(toMyAppointment(a.toObject(), await lookups()));
};

async function myAppointment(req, id) {
  const a = await M.Appointment.findOne({ _id: str(id), patientId: req.portal.patient.id });
  if (!a) notFound("Appointment");
  return a;
}

function assertChangeable(a) {
  if (a.status !== "booked") throw new ApiError(422, "Only upcoming booked appointments can be changed.");
  if (!canChange(a)) {
    throw new ApiError(422, `Online changes close ${R.CHANGE_CUTOFF_MIN} minutes before the appointment. Please call the hospital.`);
  }
}

exports.cancel = async (req, res) => {
  const a = await myAppointment(req, req.params.id);
  assertChangeable(a);
  a.status = "cancelled";
  a.cancelReason = str(req.body.reason).trim().slice(0, 300) || "Cancelled by patient online";
  a.slotKey = slotKeyOf(a);
  await a.save();
  await audit(req, "cancel", "appointment", a.id, a.number);
  res.json(toMyAppointment(a.toObject(), await lookups()));
};

exports.reschedule = async (req, res) => {
  const date = str(req.body.date);
  const time = str(req.body.time);
  const a = await myAppointment(req, req.params.id);
  assertChangeable(a);
  assertBookableDate(date);
  if (!time || !(await bookableSlots(a.doctorId, date, a.id)).includes(time)) {
    throw new ApiError(409, "That slot is no longer available. Please pick another time.");
  }
  await assertPatientFree(req.portal.patient.id, a.doctorId, date, time, a.durationMin, a.id);
  await assertSlotFree(a.doctorId, date, time, a.durationMin, a.id);
  const was = `${a.date} ${a.time}`;
  a.date = date;
  a.time = time;
  a.slotKey = slotKeyOf(a);
  try {
    await a.save();
  } catch (err) {
    throw slotRace(err);
  }
  await audit(req, "reschedule", "appointment", a.id, `${a.number}: ${was} → ${date} ${time}`);
  res.json(toMyAppointment(a.toObject(), await lookups()));
};

exports.appointments = async (req, res) => {
  const rows = await M.Appointment.find({ patientId: req.portal.patient.id }).sort({ date: -1, time: -1 }).lean();
  const L = await lookups();
  res.json(rows.map((a) => toMyAppointment(a, L)));
};

exports.prescriptions = async (req, res) => {
  const pid = req.portal.patient.id;
  // A prescription is shown once the doctor has signed the visit.
  const signed = await M.Encounter.find({ patientId: pid, status: "finalized" }, { number: 1, diagnoses: 1 }).lean();
  const enc = new Map(signed.map((e) => [e._id, e]));
  const rows = await M.Prescription.find({ patientId: pid, status: { $ne: "cancelled" }, encounterId: { $in: [...enc.keys()] } })
    .sort({ createdAt: -1 })
    .lean();
  const L = await lookups();
  res.json(
    rows.map((rx) => ({
      ...toApi(rx),
      doctorName: L.doctorName(rx.doctorId),
      encounterNumber: enc.get(rx.encounterId)?.number ?? "",
      diagnoses: enc.get(rx.encounterId)?.diagnoses ?? [],
    })),
  );
};

exports.labReports = async (req, res) => {
  const mine = await M.LabOrder.find({ patientId: req.portal.patient.id }).lean();
  const L = await lookups();
  // Only verified results are released to the patient; others show as "in progress".
  res.json({
    reports: mine
      .filter((o) => o.status === "verified")
      .sort((a, b) => (b.verifiedAt ?? 0) - (a.verifiedAt ?? 0))
      .map((o) => toReport(o, L)),
    pending: mine
      .filter((o) => !["verified", "rejected"].includes(o.status))
      .sort((a, b) => b.orderedAt - a.orderedAt)
      .map((o) => pendingReport(o, L)),
  });
};

exports.labReport = async (req, res) => {
  const o = await M.LabOrder.findOne({ _id: str(req.params.id), patientId: req.portal.patient.id, status: "verified" }).lean();
  if (!o) notFound("Report");
  await audit(req, "view", "lab_report", o._id, o.number);
  res.json(toReport(o, await lookups()));
};

exports.bills = async (req, res) => {
  const invoices = await M.Invoice.find({ patientId: req.portal.patient.id }).sort({ createdAt: -1 }).lean();
  const payments = await M.Payment.find({ invoiceId: { $in: invoices.map((i) => i._id) } }).sort({ at: 1 }).lean();
  res.json(invoices.map((i) => ({ ...toApi(i), payments: toApi(payments.filter((p) => p.invoiceId === i._id)) })));
};

async function visitParts(pid) {
  const [encounters, admissions, verified, L] = await Promise.all([
    M.Encounter.find({ patientId: pid, status: "finalized", admissionId: { $exists: false } }).lean(),
    M.Admission.find({ patientId: pid }).lean(),
    M.LabOrder.find({ patientId: pid, status: "verified" }, { _id: 1 }).lean(),
    lookups(),
  ]);
  const vitals = await M.Vitals.find({ _id: { $in: encounters.map((e) => e.vitalsId).filter(Boolean) } }).lean();
  return { encounters, admissions, verifiedLab: new Set(verified.map((o) => o._id)), vitalsById: new Map(vitals.map((v) => [v._id, v])), L };
}

exports.visits = async (req, res) => {
  const { encounters, admissions, verifiedLab, vitalsById, L } = await visitParts(req.portal.patient.id);
  res.json({
    visits: encounters
      .map((e) => toVisit(e, L, vitalsById, verifiedLab))
      .filter(Boolean)
      .sort((a, b) => b.date - a.date),
    stays: admissions
      .map((a) => toStay(a, L))
      .filter(Boolean)
      .sort((a, b) => b.admittedAt - a.admittedAt),
  });
};

exports.home = async (req, res) => {
  const patient = req.portal.patient;
  const pid = patient.id;
  const t = today();
  const hm = nowHm();
  const [appts, labs, bills, parts] = await Promise.all([
    M.Appointment.find({ patientId: pid, status: { $in: ACTIVE }, date: { $gte: t } }).lean(),
    M.LabOrder.find({ patientId: pid }).lean(),
    M.Invoice.find({ patientId: pid, status: { $in: ["unpaid", "partial"] } }).lean(),
    visitParts(pid),
  ]);
  const { L } = parts;
  const upcoming = appts
    .filter((a) => a.date > t || a.status !== "booked" || a.time >= hm)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const owing = bills.filter((i) => i.total > i.paid);
  const stay = parts.admissions.find((a) => a.status === "admitted");
  const lastEnc = parts.encounters.sort((a, b) => (b.finalizedAt ?? 0) - (a.finalizedAt ?? 0))[0];
  res.json({
    me: meOf(patient, req.portal.account.id),
    nextAppointment: upcoming[0] ? toMyAppointment(upcoming[0], L) : undefined,
    upcomingCount: upcoming.length,
    recentReports: labs
      .filter((o) => o.status === "verified")
      .sort((a, b) => (b.verifiedAt ?? 0) - (a.verifiedAt ?? 0))
      .slice(0, 3)
      .map((o) => toReport(o, L)),
    pendingReports: labs.filter((o) => !["verified", "rejected"].includes(o.status)).length,
    balanceDue: owing.reduce((s, i) => s + i.total - i.paid, 0),
    unpaidBills: owing.length,
    currentStay: stay ? toStay(stay, L) : undefined,
    allergies: patient.allergies,
    lastVisit: lastEnc ? toVisit(lastEnc, L, parts.vitalsById, parts.verifiedLab) : undefined,
  });
};

/* ---------------- profile ---------------- */

exports.profile = async (req, res) => {
  const acc = req.portal.account;
  res.json({ patient: toApi(req.portal.patient), account: { createdAt: acc.createdAt, lastLoginAt: acc.lastLoginAt } });
};

/**
 * Patients may update contact details only. Name, date of birth, mobile number
 * (the sign-in) and CNIC are identity fields: the reception desk changes those.
 */
exports.updateProfile = async (req, res) => {
  const patient = req.portal.patient;
  const b = req.body ?? {};
  const email = str(b.email).trim();
  const ec = b.emergencyContact ?? {};
  if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new ApiError(422, "Enter a valid email address.");
  if (!str(b.city).trim()) throw new ApiError(422, "Enter your city.");
  if (str(ec.phone) && digits(ec.phone).length < 10) throw new ApiError(422, "Enter a valid emergency contact number.");
  patient.email = email || undefined;
  patient.address = str(b.address).trim();
  patient.city = str(b.city).trim();
  patient.emergencyContact = { name: str(ec.name).trim(), phone: str(ec.phone).trim(), relation: str(ec.relation).trim() };
  await patient.save();
  await audit(req, "update_contact", "patient", patient.id, "email, address, city, emergency contact");
  res.json(toApi(patient));
};

exports.changePassword = async (req, res) => {
  const acc = await M.PortalAccount.findById(req.portal.account.id).select("+passwordHash");
  if (!(await checkPassword(str(req.body.current), acc.passwordHash))) throw new ApiError(422, "Current password is incorrect.");
  const next = str(req.body.next);
  checkPasswordRules(next);
  acc.passwordHash = await hashPassword(next);
  await acc.save();
  // Sign out the patient's other devices; keep this session.
  await M.Session.updateMany({ kind: "portal", subjectId: acc.id, isActive: true, _id: { $ne: req.session.id } }, { isActive: false });
  await audit(req, "change_password", "portal_account", acc.id);
  res.json({ message: "Password changed." });
};
