// Admin web: POD review. The driver app uploads at /api/driver/trips/:id/stops/:stopId/pod,
// the customer app reads at /api/bookings/me/:id/pods.
import { Router } from "express";
import { podController as c } from "../controllers/index.controller.js";
import { podValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, requireStaff, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate, requireStaff);

router.get("/", authorize("pods.view"), validate(v.list), c.list);
router.get("/counts", authorize("pods.view"), c.counts);
router.get("/:id", authorize("pods.view"), validate(v.byId), c.getById);
router.post("/:id/approve", authorize("pods.verify"), validate(v.byId), c.approveAll);
router.post("/:id/stops/:stopId/approve", authorize("pods.verify"), validate(v.stopAction), c.approve);
router.post("/:id/stops/:stopId/reject", authorize("pods.verify"), validate(v.reject), c.reject);

export default router;
