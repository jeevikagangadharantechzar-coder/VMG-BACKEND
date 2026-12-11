import { Router } from "express";
import { settingController as c } from "../controllers/index.controller.js";
import { settingValidator as v } from "../validators/index.validator.js";
import { authenticate, authorize, validate } from "../middlewares/index.middleware.js";

const router = Router();

// Public (login page: company name, password rules...)
router.get("/public", c.listPublic);
router.get("/password-policy", c.passwordPolicy);

router.use(authenticate);
router.get("/", authorize("settings.view"), validate(v.list), c.list);
router.put("/", authorize("settings.update"), validate(v.bulkUpdate), c.bulkUpdate);
router.post("/", authorize("settings.update"), validate(v.create), c.create);
router.get("/:key", authorize("settings.view"), validate(v.getByKey), c.getByKey);
router.put("/:key", authorize("settings.update"), validate(v.update), c.update);
router.delete("/:key", authorize("settings.update"), validate(v.remove), c.remove);

export default router;
