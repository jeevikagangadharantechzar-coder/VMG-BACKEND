import { Router } from "express";
import { permissionController as c } from "../controllers/index.controller.js";
import { permissionValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("permissions.view"), validate(v.list), c.list);
router.post("/", authorize("permissions.create"), validate(v.create), c.create);
router.get("/:id", authorize("permissions.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("permissions.update"), validate(v.update), c.update);
router.delete("/:id", authorize("permissions.delete"), validate(v.remove), c.remove);

export default router;
