import { isProd } from "../config/env.js";
import { removeUpload } from "./upload.middleware.js";

const notFound = (req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
};

// Maps Prisma known errors to HTTP responses.
const fromPrisma = (err) => {
  switch (err.code) {
    case "P2002": {
      const cause = err.meta?.driverAdapterError?.cause;
      let fields = err.meta?.target ?? cause?.constraint?.fields;
      // MySQL index names look like "roles_name_key" -> "name"
      if (!fields && cause?.constraint?.index) {
        fields = cause.constraint.index.replace(new RegExp(`^${cause.table}_`), "").replace(/_key$/, "");
      }
      const label = fields ? [].concat(fields).join(", ") : null;
      return { statusCode: 409, message: label ? `${label} already exists` : "Duplicate value" };
    }
    case "P2025":
      return { statusCode: 404, message: "Record not found" };
    case "P2034": // two requests changed the same rows at the same time (write conflict / deadlock)
      return { statusCode: 409, message: "Someone else changed this at the same moment. Refresh and try again" };
    case "P2003":
      return { statusCode: 409, message: "Operation violates a relation (record is in use or reference is invalid)" };
    default:
      return null;
  }
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // A failed request must not leave its uploaded file behind.
  if (req.file?.url) removeUpload(req.file.url);
  (req.files || []).forEach((f) => f?.url && removeUpload(f.url));

  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || "Internal Server Error";

  const prismaMapped = err.code?.startsWith?.("P") ? fromPrisma(err) : null;
  if (prismaMapped) ({ statusCode, message } = prismaMapped);

  if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Invalid JSON body";
  }

  if (statusCode >= 500) {
    console.error(err);
    if (isProd) message = "Internal Server Error";
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(err.errors && { errors: err.errors }),
    ...(!isProd && statusCode >= 500 && { stack: err.stack }),
  });
};

export { notFound, errorHandler };
