const { PrismaClient } = require("@prisma/client");
const { PrismaMariaDb } = require("@prisma/adapter-mariadb");
const { db } = require("./env");

const adapter = new PrismaMariaDb({
  host: db.host,
  port: db.port,
  user: db.user,
  password: db.password,
  database: db.database,
  connectionLimit: db.poolSize,
  // Needed for MySQL 8's caching_sha2_password login over non-SSL connections
  allowPublicKeyRetrieval: !db.ssl,
  // Managed DBs (AWS RDS, DigitalOcean, Azure...) usually require SSL: set DATABASE_SSL=true
  ...(db.ssl && { ssl: { rejectUnauthorized: true } }),
});

const prisma = new PrismaClient({ adapter });

module.exports = prisma;
