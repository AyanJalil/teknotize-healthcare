const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/labController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/tests", c.tests);
router.post("/tests", requirePerm("admin.config"), c.saveTest);
router.patch("/tests/:id", requirePerm("admin.config"), c.saveTest);
router.get("/orders", requirePerm("lab.view"), c.orders);
router.post("/orders", requirePerm("lab.process"), c.createOrder);
router.get("/orders/:id", requirePerm("lab.view"), c.order);
router.post("/orders/:id/collect", requirePerm("lab.process"), c.collect);
router.post("/orders/:id/process", requirePerm("lab.process"), c.process);
router.post("/orders/:id/reject", requirePerm("lab.process"), c.reject);
router.post("/orders/:id/results", requirePerm("lab.process"), c.results);
router.post("/results/:id/verify", requirePerm("lab.verify"), c.verify);

module.exports = router;
