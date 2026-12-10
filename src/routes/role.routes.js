const { Router } = require("express");
const { roleController: c } = require("../controllers/index.controller");
const { roleValidator: v } = require("../validators/index.validator");
const { authenticate, authorize, validate } = require("../middlewares/index.middleware");

const router = Router();
router.use(authenticate);

router.get("/", authorize("roles.view"), validate(v.list), c.list);
router.post("/", authorize("roles.create"), validate(v.create), c.create);
router.get("/:id", authorize("roles.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("roles.update"), validate(v.update), c.update);
router.put("/:id/permissions", authorize("roles.update"), validate(v.setPermissions), c.setPermissions);
router.delete("/:id", authorize("roles.delete"), validate(v.remove), c.remove);

module.exports = router;
