const success = (res, data = null, message = "Success", statusCode = 200, meta) =>
  res.status(statusCode).json({ success: true, message, data, ...(meta && { meta }) });

const created = (res, data, message = "Created successfully") => success(res, data, message, 201);

module.exports = { success, created };
