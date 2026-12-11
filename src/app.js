import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { corsOrigin, isProd } from "./config/env.js";
import routes from "./routes/index.routes.js";
import { notFound, errorHandler } from "./middlewares/index.middleware.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(isProd ? "combined" : "dev"));

app.get("/", (req, res) => {
  res.json({
    message: "VMG Backend API is running",
    endpoints: ["/api/health", "/api/auth", "/api/users", "/api/roles", "/api/permissions", "/api/settings"],
  });
});

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);

export default app;
