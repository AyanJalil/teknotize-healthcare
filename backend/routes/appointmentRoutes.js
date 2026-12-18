const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/appointmentController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/queue", requirePerm("queue.view"), c.queue);
router.get("/doctor-schedules", c.schedules);
router.get("/appointments/slots", requirePerm("appointments.view"), c.slots);
router.get("/appointments", requirePerm("appointments.view"), c.list);
router.post("/appointments", requirePerm("appointments.manage"), c.book);
router.patch("/appointments/:id", requirePerm("appointments.manage"), c.reschedule);
// check-in and status changes: the permission depends on the target status (checked in the controller)
router.post("/appointments/:id/check-in", c.setStatus);
router.post("/appointments/:id/status", c.setStatus);

module.exports = router;
