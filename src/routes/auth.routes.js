const { Router } = require("express");
const { authController: c } = require("../controllers/index.controller");
const { authValidator: v } = require("../validators/index.validator");
const { authenticate, validate, authLimiter } = require("../middlewares/index.middleware");

const router = Router();

// Public
router.post("/login", authLimiter, validate(v.login), c.login);
router.post("/forgot-password", authLimiter, validate(v.forgotPassword), c.forgotPassword);
router.post("/reset-password", authLimiter, validate(v.resetPassword), c.resetPassword);

// Logged-in user (any role)
router.use(authenticate);
router.post("/logout", c.logout);
router.get("/me", c.me);
router.put("/me", validate(v.updateProfile), c.updateProfile);
router.put("/change-password", validate(v.changePassword), c.changePassword);

module.exports = router;
