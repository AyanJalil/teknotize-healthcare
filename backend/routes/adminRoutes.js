const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/adminController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/users/directory", c.directory);
router.get("/users", requirePerm("admin.users"), c.users);
router.post("/users", requirePerm("admin.users"), c.createUser);
router.patch("/users/:id", requirePerm("admin.users"), c.updateUser);
router.post("/users/:id/reset-password", requirePerm("admin.users"), c.resetUserPassword);

router.get("/departments", c.departments);
router.post("/departments", requirePerm("admin.config"), c.saveDepartment);
router.patch("/departments/:id", requirePerm("admin.config"), c.saveDepartment);
router.post("/wards", requirePerm("admin.config"), c.saveWard);
router.patch("/wards/:id", requirePerm("admin.config"), c.saveWard);
router.post("/beds", requirePerm("admin.config"), c.addBed);
router.get("/services", c.services);
router.post("/services", requirePerm("admin.config"), c.saveService);
router.patch("/services/:id", requirePerm("admin.config"), c.saveService);
router.put("/doctor-schedules/:doctorId", requirePerm("admin.config"), c.saveSchedule);
router.get("/settings", c.settings);
router.put("/settings", requirePerm("admin.config"), c.saveSettings);
router.get("/audit-logs", requirePerm("audit.view"), c.auditLogs);
router.post("/demo/reset", requirePerm("admin.config"), c.resetDemo);

router.get("/staff", requirePerm("staff.view"), c.staff);
router.post("/staff", requirePerm("staff.manage"), c.saveStaff);
router.patch("/staff/:id", requirePerm("staff.manage"), c.saveStaff);
router.get("/shifts", requirePerm("staff.view"), c.shifts);
router.put("/shifts", requirePerm("staff.manage"), c.setShift);

module.exports = router;
