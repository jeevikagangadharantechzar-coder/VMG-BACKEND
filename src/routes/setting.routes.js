const { Router } = require("express");
const { settingController: c } = require("../controllers/index.controller");
const { settingValidator: v } = require("../validators/index.validator");
const { authenticate, authorize, validate } = require("../middlewares/index.middleware");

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

module.exports = router;
