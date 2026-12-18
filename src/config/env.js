import "dotenv/config";

const isProd = process.env.NODE_ENV === "production";

// DB settings come from DATABASE_HOST/... or, if those are missing, from DATABASE_URL.
const parseDbUrl = () => {
  try {
    const u = new URL(process.env.DATABASE_URL);
    return {
      host: u.hostname,
      port: Number(u.port) || 3306,
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, ""),
    };
  } catch {
    return {};
  }
};
const fromUrl = process.env.DATABASE_URL ? parseDbUrl() : {};

const db = {
  host: process.env.DATABASE_HOST || fromUrl.host,
  port: Number(process.env.DATABASE_PORT) || fromUrl.port || 3306,
  user: process.env.DATABASE_USER || fromUrl.user,
  password: process.env.DATABASE_PASSWORD ?? fromUrl.password,
  database: process.env.DATABASE_NAME || fromUrl.database,
  poolSize: Number(process.env.DATABASE_POOL_SIZE) || 10,
  ssl: process.env.DATABASE_SSL === "true",
};

const config = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd,
  port: Number(process.env.PORT) || 5000,
  corsOrigin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean) : "*",
  frontendUrl: (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, ""),
  db,
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || "1d",
  },
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 10,
  mail: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true", // true for port 465
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
  },
  // Push notifications. All three empty = push off (notifications are still saved for the bell).
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"), // .env keeps it on one line with \n
  },
};

// ---- Validation: fail fast on startup instead of breaking at runtime ----
const errors = [];
if (!db.host || !db.user || !db.database) errors.push("Database config (DATABASE_HOST/USER/NAME or DATABASE_URL)");
if (!config.jwt.secret) errors.push("JWT_SECRET");

if (isProd) {
  if (config.jwt.secret && config.jwt.secret.length < 32) errors.push("JWT_SECRET must be at least 32 characters in production");
  if (config.corsOrigin === "*") errors.push("CORS_ORIGIN (your frontend URL) must be set in production");
  if (!process.env.FRONTEND_URL) errors.push("FRONTEND_URL (used in password reset emails) must be set in production");
  if (!config.mail.host) console.warn("[env] SMTP_HOST is not set: password reset emails will NOT be sent.");
}

if (errors.length) {
  throw new Error(`Invalid environment configuration:\n  - ${errors.join("\n  - ")}\nSee .env.example`);
}

export const { nodeEnv, port, corsOrigin, frontendUrl, jwt, bcryptRounds, mail, firebase } = config;
export { isProd, db };
export default config;
