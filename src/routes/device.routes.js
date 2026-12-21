// Push notification device tokens (FCM). Any logged-in user (customer app, driver app, admin panel).
import { Router } from "express";
import { deviceController as c } from "../controllers/index.controller.js";
import { deviceValidator as v } from "../validators/index.validator.js";
import { authenticate, validate } from "../middlewares/index.middleware.js";

const router = Router();

router.use(authenticate);
router.post("/", validate(v.register), c.register);
router.delete("/", validate(v.remove), c.remove);
router.delete("/:token", validate(v.removeByParam), c.removeByParam);

export default router;
