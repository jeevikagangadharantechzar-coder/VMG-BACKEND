import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { db } from "./env.js";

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

export default prisma;
