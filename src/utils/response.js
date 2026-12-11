const success = (res, data = null, message = "Success", statusCode = 200, meta) =>
  res.status(statusCode).json({ success: true, message, data, ...(meta && { meta }) });

// All successful responses use 200 OK (including creates), as agreed for this project.
const created = (res, data, message = "Created successfully") => success(res, data, message, 200);

export { success, created };
