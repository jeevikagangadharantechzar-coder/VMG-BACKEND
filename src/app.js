const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const { corsOrigin, isProd } = require("./config/env");
const routes = require("./routes/index.routes");
const { notFound, errorHandler } = require("./middlewares/index.middleware");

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

module.exports = app;
