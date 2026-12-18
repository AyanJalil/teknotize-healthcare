const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/billingController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/invoices", requirePerm("billing.view"), c.list);
router.post("/invoices", requirePerm("billing.collect"), c.create);
router.get("/invoices/:id", requirePerm("billing.view"), c.get);
router.post("/invoices/:id/payments", requirePerm("billing.collect"), c.pay);
router.post("/invoices/:id/void", requirePerm("billing.refund"), c.void);
router.post("/payments/:id/refund", requirePerm("billing.refund"), c.refund);
router.get("/finance/daily-collection", requirePerm("billing.view"), c.dailyCollection);
router.post("/finance/cash-closings", requirePerm("finance.closing"), c.closeDay);
router.get("/expenses", requirePerm("finance.closing"), c.expenses);
router.post("/expenses", requirePerm("finance.closing"), c.addExpense);

module.exports = router;
