require("dotenv/config");
const app = require("./app");
const prisma = require("./config/db");

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, (err) => {
  if (err) {
    console.error(
      err.code === "EADDRINUSE"
        ? `Port ${PORT} is already in use. Stop the other server or change PORT in .env.`
        : err
    );
    process.exit(1);
  }
  console.log(`Server running on http://localhost:${PORT}`);
});

const shutdown = async () => {
  await prisma.$disconnect();
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
