const { Router } = require("express");
const { permissionController: c } = require("../controllers/index.controller");
const { permissionValidator: v } = require("../validators/index.validator");
const { authenticate, authorize, validate } = require("../middlewares/index.middleware");

const router = Router();
router.use(authenticate);

router.get("/", authorize("permissions.view"), validate(v.list), c.list);
router.post("/", authorize("permissions.create"), validate(v.create), c.create);
router.get("/:id", authorize("permissions.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("permissions.update"), validate(v.update), c.update);
router.delete("/:id", authorize("permissions.delete"), validate(v.remove), c.remove);

module.exports = router;
