import { Router } from "express";
import { roleController as c } from "../controllers/index.controller.js";
import { roleValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, validate } from "../middlewares/index.middleware.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("roles.view"), validate(v.list), c.list);
router.post("/", authorize("roles.create"), validate(v.create), c.create);
router.get("/:id", authorize("roles.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("roles.update"), validate(v.update), c.update);
router.put("/:id/permissions", authorize("roles.update"), validate(v.setPermissions), c.setPermissions);
router.delete("/:id", authorize("roles.delete"), validate(v.remove), c.remove);

export default router;
