import { port, nodeEnv } from "./config/env.js";
import app from "./app.js";
import prisma from "./config/db.js";
import { startJobs } from "./jobs/index.job.js";
import { closeAll } from "./services/stream.service.js";

const server = app.listen(port, async (err) => {
  if (err) {
    console.error(
      err.code === "EADDRINUSE"
        ? `Port ${port} is already in use. Stop the other server or change PORT in .env.`
        : err
    );
    process.exit(1);
  }
  console.log(`Server running on http://localhost:${port} (${nodeEnv})`);

  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("Database connected and running");
    startJobs();
  } catch (dbErr) {
    console.error("Database connection failed:", dbErr.message);
  }
});

let shuttingDown = false;
const shutdown = async (signal, code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);
  closeAll();
  server.close(async () => {
    await prisma.$disconnect().catch(() => {});
    process.exit(code);
  });
  setTimeout(() => process.exit(code), 10_000).unref(); // force exit if connections hang
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
// Log and exit on fatal errors; PM2 restarts the process.
process.on("unhandledRejection", (err) => { console.error("Unhandled rejection:", err); shutdown("unhandledRejection", 1); });
process.on("uncaughtException", (err) => { console.error("Uncaught exception:", err); shutdown("uncaughtException", 1); });
