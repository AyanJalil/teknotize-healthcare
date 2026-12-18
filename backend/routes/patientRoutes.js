const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/patientController"));
const portal = require("../helpers/http").wrapAll(require("../controllers/portalController/staff"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/", requirePerm("patients.view"), c.list);
router.post("/duplicates", requirePerm("patients.view"), c.duplicates);
router.post("/", requirePerm("patients.create"), c.create);
router.get("/:id", requirePerm("patients.view"), c.get);
router.patch("/:id", requirePerm("patients.edit"), c.update);
router.patch("/:id/clinical", requirePerm("patients.clinical"), c.updateClinical);
router.get("/:id/timeline", requirePerm("patients.view"), c.timeline);
// Patient-portal access, as seen and managed by staff.
router.get("/:id/portal", requirePerm("patients.view"), portal.getAccess);
router.patch("/:id/portal", requirePerm("patients.edit"), portal.setAccess);

module.exports = router;
