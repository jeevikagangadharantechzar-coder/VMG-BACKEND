// Admin web: Dispatch. One trip is assigned with POST /api/bookings/:id/assign.
import { Router } from "express";
import { dispatchController as c } from "../controllers/index.controller.js";
import { dispatchValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, requireStaff, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate, requireStaff);

router.get("/", authorize("trips.view"), validate(v.list), c.list);
router.get("/counts", authorize("trips.view"), c.counts);
router.post("/console", authorize("trips.assign"), validate(v.assignConsole), c.assignConsole);
router.get("/:id", authorize("trips.view"), validate(v.byId), c.getById);
router.post("/:id/remind", authorize("trips.assign"), validate(v.byId), c.remind);

export default router;
