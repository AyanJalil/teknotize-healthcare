const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/encounterController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/", requirePerm("encounters.view"), c.list);
router.post("/", requirePerm("encounters.write"), c.start);
router.get("/:id", requirePerm("encounters.view"), c.get);
router.patch("/:id", requirePerm("encounters.write"), c.save);
router.post("/:id/vitals", requirePerm("vitals.write"), c.recordVitals);
router.post("/:id/prescriptions", requirePerm("encounters.write"), c.savePrescription);
router.post("/:id/orders", requirePerm("encounters.write"), c.orderLab);
router.post("/:id/finalize", requirePerm("encounters.write"), c.finalize);
router.post("/:id/addenda", requirePerm("encounters.write"), c.addAddendum);

module.exports = router;
