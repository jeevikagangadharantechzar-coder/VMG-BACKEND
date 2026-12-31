// Single entry point for all routes, mounted at /api in app.js.
import { Router } from "express";
import prisma from "../config/db.js";
import authRoutes from "./auth.routes.js";
import userRoutes from "./user.routes.js";
import roleRoutes from "./role.routes.js";
import permissionRoutes from "./permission.routes.js";
import settingRoutes from "./setting.routes.js";
import customerRoutes from "./customer.routes.js";
import bookingRoutes from "./booking.routes.js";
import driverRoutes from "./driver.routes.js";
import truckRoutes from "./truck.routes.js";
import driverAdminRoutes from "./driver-admin.routes.js";
import deviceRoutes from "./device.routes.js";
import notificationRoutes from "./notification.routes.js";
import dispatchRoutes from "./dispatch.routes.js";
import countRoutes from "./count.routes.js";
import trackingRoutes from "./tracking.routes.js";
import podRoutes from "./pod.routes.js";
import billingRoutes from "./billing.routes.js";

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

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/roles", roleRoutes);
router.use("/permissions", permissionRoutes);
router.use("/settings", settingRoutes);
router.use("/customers", customerRoutes);
router.use("/bookings", bookingRoutes);
router.use("/driver", driverRoutes);
router.use("/trucks", truckRoutes);
router.use("/drivers", driverAdminRoutes);
router.use("/devices", deviceRoutes);
router.use("/notifications", notificationRoutes);
router.use("/dispatch", dispatchRoutes);
router.use("/counts", countRoutes);
router.use("/tracking", trackingRoutes);
router.use("/pods", podRoutes);
router.use("/billing", billingRoutes);

export default router;
