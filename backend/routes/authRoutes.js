const express = require("express");
const c = require("../helpers/http").wrapAll(require("../controllers/authController"));
const verifyToken = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/login", c.login);
router.post("/forgot-password", c.forgotPassword);
router.post("/reset-password", c.resetPassword);
router.post("/logout", verifyToken, c.logout);
router.get("/me", verifyToken, c.me);
router.post("/change-password", verifyToken, c.changePassword);

module.exports = router;
