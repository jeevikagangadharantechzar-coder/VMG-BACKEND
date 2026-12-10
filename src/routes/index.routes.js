// Single entry point for all routes, mounted at /api in app.js.
const { Router } = require("express");
const prisma = require("../config/db");

const router = Router();

// Health check for uptime monitors / load balancers: also verifies the DB connection.
router.get("/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, status: "ok", db: "up", uptime: Math.round(process.uptime()), time: new Date().toISOString() });
  } catch {
    res.status(503).json({ success: false, status: "error", db: "down", time: new Date().toISOString() });
  }
});

router.use("/auth", require("./auth.routes"));
router.use("/users", require("./user.routes"));
router.use("/roles", require("./role.routes"));
router.use("/permissions", require("./permission.routes"));
router.use("/settings", require("./setting.routes"));

module.exports = router;
