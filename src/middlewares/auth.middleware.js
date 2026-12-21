import { User } from "../models/index.model.js";
import { ApiError, verifyToken, signToken, shouldRenew } from "../utils/index.js";
import { ROLE_SLUGS } from "../constants/index.js";

/**
 * Verifies the Bearer token and loads the user with role + permissions from the DB
 * on every request, so role/permission changes take effect immediately (no re-login).
 * Sliding session: an active user gets a fresh token in the X-New-Token response header; the client
 * must save it and use it from then on. Only someone away for JWT_EXPIRES_IN (7 days) is logged out.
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
    customerId: user.customerId, // set for customer logins
    role: { id: user.role.id, name: user.role.name, slug: user.role.slug },
    isSuperAdmin: user.role.slug === ROLE_SLUGS.SUPER_ADMIN,
    permissions: user.role.permissions.map((rp) => rp.permission.key),
  };

  res.set("Cache-Control", "no-store"); // private data, and a cached response must not replay an old token
  if (shouldRenew(payload)) res.set("X-New-Token", signToken({ sub: user.id, role: user.role.slug }));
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

/** Only logins linked to a customer account (customer app /customers/me endpoints). */
const requireCustomer = (req, res, next) => {
  if (!req.user?.customerId) throw ApiError.forbidden("Only customer accounts can use this endpoint");
  next();
};

/** VMG staff, i.e. not a mobile app login (customer or driver). */
const isStaff = ({ role, customerId }) =>
  !customerId && role.slug !== ROLE_SLUGS.CUSTOMER && role.slug !== ROLE_SLUGS.DRIVER;

/**
 * Blocks mobile app logins (customer, driver) from admin web endpoints. Needed on top of authorize():
 * the customer role has bookings.view/create/update for its own /bookings/me endpoints, and the same
 * keys guard the admin endpoints that reach every customer's bookings.
 */
const requireStaff = (req, res, next) => {
  if (!req.user) throw ApiError.unauthorized();
  if (!isStaff(req.user)) throw ApiError.forbidden("Only VMG staff accounts can use this endpoint");
  next();
};

export { authenticate, authorize, authorizeAny, allowRoles, hasPermission, isStaff, requireCustomer, requireStaff };
