const { Router } = require("express");
const { userController: c } = require("../controllers/index.controller");
const { userValidator: v } = require("../validators/index.validator");
const { authenticate, authorize, validate } = require("../middlewares/index.middleware");

const router = Router();
router.use(authenticate);

router.get("/", authorize("users.view"), validate(v.list), c.list);
router.post("/", authorize("users.create"), validate(v.create), c.create);
router.get("/:id", authorize("users.view"), validate(v.getById), c.getById);
router.put("/:id", authorize("users.update"), validate(v.update), c.update);
router.patch("/:id/status", authorize("users.update"), validate(v.updateStatus), c.updateStatus);
router.put("/:id/password", authorize("users.update"), validate(v.resetPassword), c.resetPassword);
router.delete("/:id", authorize("users.delete"), validate(v.remove), c.remove);

module.exports = router;
