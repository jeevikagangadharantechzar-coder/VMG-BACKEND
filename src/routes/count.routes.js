// Admin web: badge counts of every module the user may view.
import { Router } from "express";
import { countController as c } from "../controllers/index.controller.js";
import { authenticate, requireStaff } from "../middlewares/index.middleware.js";

const router = Router();
router.get("/", authenticate, requireStaff, c.all);

export default router;
