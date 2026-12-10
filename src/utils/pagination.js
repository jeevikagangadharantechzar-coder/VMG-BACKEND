const getPagination = (query = {}) => {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 10, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
};

const buildMeta = (total, page, limit) => ({ total, page, limit, totalPages: Math.ceil(total / limit) });

// Whitelisted sorting: ?sortBy=name&sortOrder=asc
const getSort = (query = {}, allowed = [], fallback = { createdAt: "desc" }) => {
  if (!allowed.includes(query.sortBy)) return fallback;
  return { [query.sortBy]: query.sortOrder === "asc" ? "asc" : "desc" };
};

module.exports = { getPagination, buildMeta, getSort };
