const { User } = require("../models/index.model");
const { ApiError, verifyToken } = require("../utils");
const { ROLE_SLUGS } = require("../constants");

/**
 * Verifies the Bearer token and loads the user with role + permissions from the DB
 * on every request, so role/permission changes take effect immediately (no re-login).
 */
const authenticate = async (req, res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) throw ApiError.unauthorized("Authentication token missing");

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    throw ApiError.unauthorized(err.name === "TokenExpiredError" ? "Token expired" : "Invalid token");
  }

  const user = await User.findFirst({
    where: { id: payload.sub, deletedAt: null },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });

  if (!user) throw ApiError.unauthorized("User no longer exists");
  if (user.status !== "ACTIVE") throw ApiError.forbidden(`Account is ${user.status.toLowerCase()}`);
  if (!user.role.isActive) throw ApiError.forbidden("Your role is disabled");

  // Tokens issued before the last password change are rejected.
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
    throw ApiError.unauthorized("Password was changed. Please log in again");
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: { id: user.role.id, name: user.role.name, slug: user.role.slug },
    isSuperAdmin: user.role.slug === ROLE_SLUGS.SUPER_ADMIN,
    permissions: user.role.permissions.map((rp) => rp.permission.key),
  };
  next();
};

const hasPermission = (user, key) => user.isSuperAdmin || user.permissions.includes(key);

/** Require ALL given permissions. Usage: authorize("users.create") */
const authorize = (...keys) => (req, res, next) => {
  if (!req.user) throw ApiError.unauthorized();
  if (!keys.every((k) => hasPermission(req.user, k))) throw ApiError.forbidden();
  next();
};

/** Require ANY of the given permissions. */
const authorizeAny = (...keys) => (req, res, next) => {
  if (!req.user) throw ApiError.unauthorized();
  if (!keys.some((k) => hasPermission(req.user, k))) throw ApiError.forbidden();
  next();
};

/** Restrict by role slug. Usage: allowRoles("admin", "planner") */
const allowRoles = (...slugs) => (req, res, next) => {
  if (!req.user) throw ApiError.unauthorized();
  if (!req.user.isSuperAdmin && !slugs.includes(req.user.role.slug)) throw ApiError.forbidden();
  next();
};

module.exports = { authenticate, authorize, authorizeAny, allowRoles, hasPermission };
