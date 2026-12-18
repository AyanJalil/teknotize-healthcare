const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/portalController"));
const verifyPortal = require("../middleware/portalMiddleware");

const router = express.Router();

// Public
router.get("/info", c.info);
router.get("/demo-logins", c.demoLogins);
router.post("/auth/login", c.login);
router.post("/auth/register", c.registerStart);
router.post("/auth/register/verify", c.registerVerify);
router.post("/auth/forgot-password", c.forgotStart);
router.post("/auth/reset-password", c.forgotVerify);

// Signed-in patient: everything below is scoped to the patient in the session.
router.use(verifyPortal);
router.post("/auth/logout", c.logout);
router.post("/auth/change-password", c.changePassword);
router.get("/me", c.me);
router.get("/home", c.home);
router.get("/doctors", c.doctors);
router.get("/slots", c.slots);
router.get("/appointments", c.appointments);
router.post("/appointments", c.book);
router.patch("/appointments/:id", c.reschedule);
router.post("/appointments/:id/cancel", c.cancel);
router.get("/prescriptions", c.prescriptions);
router.get("/lab-reports", c.labReports);
router.get("/lab-reports/:id", c.labReport);
router.get("/bills", c.bills);
router.get("/visits", c.visits);
router.get("/profile", c.profile);
router.patch("/profile", c.updateProfile);

module.exports = router;
