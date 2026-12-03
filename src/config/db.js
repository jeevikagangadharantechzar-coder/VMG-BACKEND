const { PrismaClient } = require("@prisma/client");
const { PrismaMariaDb } = require("@prisma/adapter-mariadb");

const adapter = new PrismaMariaDb({
  host: process.env.DATABASE_HOST,
  port: Number(process.env.DATABASE_PORT) || 3306,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,
  connectionLimit: 5,
  // Needed for MySQL 8's caching_sha2_password login over non-SSL connections
  allowPublicKeyRetrieval: true,
});

const prisma = new PrismaClient({ adapter });

module.exports = prisma;
