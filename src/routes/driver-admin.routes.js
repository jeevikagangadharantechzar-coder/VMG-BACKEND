// Admin web: driver list for planners (/api/drivers). The driver app uses /api/driver (driver.routes.js).
import { Router } from "express";
import { driverController as c } from "../controllers/index.controller.js";
import { driverValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.get("/", authenticate, authorize("drivers.view"), validate(v.list), c.list);

export default router;
