import { Router } from "express";
import { authController as c } from "../controllers/index.controller.js";
import { authValidator as v } from "../validators/index.validator.js";
import { authenticate, validate, authLimiter } from "../middlewares/index.middleware.js";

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

export default router;
