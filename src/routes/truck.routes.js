// Admin web: Master data > Trucks.
import { Router } from "express";
import { truckController as c } from "../controllers/index.controller.js";
import { truckValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("trucks.view"), validate(v.list), c.list);
router.post("/", authorize("trucks.create"), validate(v.create), c.create);
router.get("/:id", authorize("trucks.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("trucks.update"), validate(v.update), c.update);
router.patch("/:id/status", authorize("trucks.update"), validate(v.updateStatus), c.updateStatus);
router.delete("/:id", authorize("trucks.delete"), validate(v.getById), c.remove);

export default router;
