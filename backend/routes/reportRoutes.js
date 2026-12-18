const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/reportController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/dashboard", requirePerm("dashboard.view"), c.dashboard);
router.get("/reports/visits", requirePerm("reports.view"), c.visits);
router.get("/reports/revenue", requirePerm("reports.view"), c.revenue);
router.get("/reports/inventory", requirePerm("reports.view"), c.inventory);
router.get("/reports/lab", requirePerm("reports.view"), c.lab);
router.post("/reports/export-log", requirePerm("reports.export"), c.exportLog);

module.exports = router;
