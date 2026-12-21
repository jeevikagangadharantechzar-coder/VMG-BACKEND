import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { corsOrigin, isProd } from "./config/env.js";
import routes from "./routes/index.routes.js";
import { notFound, errorHandler, UPLOAD_ROOT } from "./middlewares/index.middleware.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: corsOrigin, exposedHeaders: ["X-New-Token"] })); // browsers hide other headers from JS
app.use(express.json({ limit: "5mb" })); // allows a 2 MB image sent as base64
app.use(express.urlencoded({ extended: true }));
app.use(morgan(isProd ? "combined" : "dev"));

// Uploaded files (profile pictures, later photos/POD). cross-origin so the web app on another domain can show them.
app.use(
  "/uploads",
  express.static(UPLOAD_ROOT, {
    fallthrough: false,
    setHeaders: (res) => res.set("Cross-Origin-Resource-Policy", "cross-origin"),
  })
);

app.get("/", (req, res) => {
  res.json({
    message: "VMG Backend API is running",
    endpoints: ["/api/health", "/api/auth", "/api/users", "/api/roles", "/api/permissions", "/api/settings", "/api/customers"],
  });
});

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);

export default app;
