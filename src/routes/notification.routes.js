// The bell: every logged-in user (staff, customer, driver) sees only their own notifications.
import { Router } from "express";
import { notificationController as c } from "../controllers/index.controller.js";
import { notificationValidator as v } from "../validators/index.validator.js";
import { authenticate, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

router.get("/", validate(v.list), c.list);
router.get("/unread-count", c.unreadCount);
router.patch("/read-all", c.markAllRead);
router.patch("/:id/read", validate(v.byId), c.markRead);
router.delete("/:id", validate(v.byId), c.remove);

export default router;
