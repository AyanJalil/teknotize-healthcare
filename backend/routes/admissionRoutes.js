const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/admissionController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/wards", c.wards);
router.get("/beds", requirePerm("admissions.view"), c.beds);
router.patch("/beds/:id", requirePerm("admissions.manage"), c.setBedStatus);
router.get("/admissions", requirePerm("admissions.view"), c.list);
router.post("/admissions", requirePerm("admissions.manage"), c.admit);
router.get("/admissions/:id", requirePerm("admissions.view"), c.get);
router.post("/admissions/:id/transfer", requirePerm("admissions.manage"), c.transfer);
router.post("/admissions/:id/discharge", requirePerm("admissions.manage"), c.discharge);
router.post("/admissions/:id/nursing-notes", requirePerm("nursing.write"), c.addNote);
router.post("/admissions/:id/vitals", requirePerm("vitals.write"), c.recordVitals);
router.post("/admissions/:id/mar", requirePerm("admissions.manage"), c.scheduleMedication);
router.patch("/mar/:id", requirePerm("nursing.write"), c.updateMedication);

module.exports = router;
