const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/pharmacyController"));
const { verifyToken, requirePerm } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(verifyToken);

router.get("/medicines", c.medicines);
router.post("/medicines", requirePerm("pharmacy.stock"), c.saveMedicine);
router.patch("/medicines/:id", requirePerm("pharmacy.stock"), c.saveMedicine);
router.get("/pharmacy/stock", requirePerm("pharmacy.view"), c.stock);
router.get("/pharmacy/ledger", requirePerm("pharmacy.view"), c.ledger);
router.post("/stock/adjustments", requirePerm("pharmacy.stock"), c.adjust);
router.get("/pharmacy/prescriptions", requirePerm("pharmacy.view"), c.prescriptionQueue);
router.post("/pharmacy/dispense", requirePerm("pharmacy.dispense"), c.dispense);
router.get("/suppliers", c.suppliers);
router.post("/suppliers", requirePerm("inventory.purchase"), c.saveSupplier);
router.patch("/suppliers/:id", requirePerm("inventory.purchase"), c.saveSupplier);
router.get("/purchase-orders", requirePerm("inventory.purchase"), c.purchaseOrders);
router.post("/purchase-orders", requirePerm("inventory.purchase"), c.createPurchaseOrder);
router.post("/purchase-orders/:id/cancel", requirePerm("inventory.purchase"), c.cancelPurchaseOrder);
router.post("/purchase-orders/:id/receive", requirePerm("pharmacy.stock"), c.receivePurchaseOrder);

module.exports = router;
