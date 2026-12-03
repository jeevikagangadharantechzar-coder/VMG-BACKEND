const { Router } = require("express");
const userRoutes = require("./user.routes");

const router = Router();

router.get("/health", (req, res) => res.json({ status: "ok" }));
router.use("/users", userRoutes);

module.exports = router;
