const { port, nodeEnv } = require("./config/env");
const app = require("./app");
const prisma = require("./config/db");

const server = app.listen(port, (err) => {
  if (err) {
    console.error(
      err.code === "EADDRINUSE"
        ? `Port ${port} is already in use. Stop the other server or change PORT in .env.`
        : err
    );
    process.exit(1);
  }
  console.log(`Server running on http://localhost:${port} (${nodeEnv})`);
});

let shuttingDown = false;
const shutdown = async (signal, code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);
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
