import { rateLimit } from "express-rate-limit";
import { isProd } from "../config/env.js";

// Brute-force protection for login / forgot-password.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isProd ? 20 : 1000, // relaxed in development so Postman runs are not blocked
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts. Please try again in 15 minutes" },
});

export { authLimiter };

// Public registration: limit sign-ups per IP.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: isProd ? 10 : 1000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many registrations from this network. Please try again later" },
});

export { registerLimiter };
