import { Router } from "express";
import { userController as c } from "../controllers/index.controller.js";
import { userValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("users.view"), validate(v.list), c.list);
router.post("/", authorize("users.create"), validate(v.create), c.create);
router.get("/:id", authorize("users.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("users.update"), validate(v.update), c.update);
router.patch("/:id/status", authorize("users.update"), validate(v.updateStatus), c.updateStatus);
router.put("/:id/password", authorize("users.update"), validate(v.resetPassword), c.resetPassword);
router.delete("/:id", authorize("users.delete"), validate(v.remove), c.remove);

export default router;
