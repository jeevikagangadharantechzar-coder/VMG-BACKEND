// Push tokens: the apps and the web panel register this phone/browser after login and remove it on logout.
import { Router } from "express";
import { notificationController as c } from "../controllers/index.controller.js";
import { notificationValidator as v } from "../validators/index.validator.js";
import { authenticate, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

router.post("/", validate(v.registerDevice), c.registerDevice);
router.delete("/:token", validate(v.removeDevice), c.removeDevice);

export default router;
