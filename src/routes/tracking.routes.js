// Admin web: Live tracking. The driver app sends positions to /api/driver/trips/:id/location.
import { Router } from "express";
import { trackingController as c } from "../controllers/index.controller.js";
import { trackingValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, requireStaff, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate, requireStaff, authorize("trips.track"));

router.get("/", validate(v.list), c.list);
router.get("/:id", validate(v.byId), c.getById);

export default router;
