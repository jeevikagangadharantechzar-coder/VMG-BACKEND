const { Setting } = require("../models/index.model");
const { ApiError } = require("../utils");

// Small in-memory cache so services can read settings (e.g. password policy) cheaply.
// Invalidated on every write through this service.
let cache = null;

const castValue = (raw, type) => {
  if (raw === null || raw === undefined) return null;
  switch (type) {
    case "NUMBER": return Number(raw);
    case "BOOLEAN": return raw === "true" || raw === "1";
    case "JSON":
      try { return JSON.parse(raw); } catch { return null; }
    default: return raw;
  }
};

const serializeValue = (value, type) => {
  if (value === null || value === undefined) return null;
  switch (type) {
    case "NUMBER":
      if (Number.isNaN(Number(value)) || value === "") throw ApiError.badRequest("Value must be a number");
      return String(Number(value));
    case "BOOLEAN":
      if (![true, false, "true", "false", 1, 0, "1", "0"].includes(value)) throw ApiError.badRequest("Value must be a boolean");
      return String(value === true || value === "true" || value === 1 || value === "1");
    case "JSON":
      if (typeof value === "string") {
        try { JSON.parse(value); return value; } catch { throw ApiError.badRequest("Value must be valid JSON"); }
      }
      return JSON.stringify(value);
    default:
      if (typeof value === "object") throw ApiError.badRequest("Value must be a string");
      return String(value);
  }
};

const inferType = (value) => {
  if (typeof value === "number") return "NUMBER";
  if (typeof value === "boolean") return "BOOLEAN";
  if (value !== null && typeof value === "object") return "JSON";
  return "STRING";
};

const format = (s) => ({
  id: s.id,
  key: s.key,
  value: castValue(s.value, s.type),
  type: s.type,
  group: s.group,
  label: s.label,
  description: s.description,
  isPublic: s.isPublic,
  updatedAt: s.updatedAt,
});

const loadCache = async () => {
  if (!cache) {
    const rows = await Setting.findMany();
    cache = new Map(rows.map((r) => [r.key, castValue(r.value, r.type)]));
  }
  return cache;
};
const clearCache = () => { cache = null; };

/** Read one setting value with a fallback. Used by other services. */
const get = async (key, fallback = null) => {
  const map = await loadCache();
  return map.has(key) && map.get(key) !== null ? map.get(key) : fallback;
};

const list = async ({ group } = {}) => {
  const rows = await Setting.findMany({ where: group ? { group } : undefined, orderBy: [{ group: "asc" }, { key: "asc" }] });
  return rows.map(format);
};

/** { general: { "general.company_name": "VMG" }, security: {...} } */
const listGrouped = async (where = {}) => {
  const rows = await Setting.findMany({ where, orderBy: { key: "asc" } });
  return rows.reduce((acc, s) => {
    (acc[s.group] ||= {})[s.key] = castValue(s.value, s.type);
    return acc;
  }, {});
};

const listPublic = () => listGrouped({ isPublic: true });

const getByKey = async (key) => {
  const s = await Setting.findUnique({ where: { key } });
  if (!s) throw ApiError.notFound(`Setting '${key}' not found`);
  return format(s);
};

const create = async (data, userId) => {
  const type = data.type || inferType(data.value);
  const s = await Setting.create({
    data: {
      key: data.key,
      value: serializeValue(data.value, type),
      type,
      group: data.group || data.key.split(".")[0] || "general",
      label: data.label,
      description: data.description,
      isPublic: data.isPublic ?? false,
      updatedBy: userId,
    },
  });
  clearCache();
  return format(s);
};

const update = async (key, data, userId) => {
  const existing = await Setting.findUnique({ where: { key } });
  if (!existing) throw ApiError.notFound(`Setting '${key}' not found`);
  const s = await Setting.update({
    where: { key },
    data: {
      value: serializeValue(data.value, existing.type),
      ...(data.label !== undefined && { label: data.label }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.isPublic !== undefined && { isPublic: data.isPublic }),
      updatedBy: userId,
    },
  });
  clearCache();
  return format(s);
};

/** Update many keys in one transaction. Unknown keys are rejected. */
const bulkUpdate = async (settings, userId) => {
  const keys = Object.keys(settings);
  const existing = await Setting.findMany({ where: { key: { in: keys } } });
  const byKey = new Map(existing.map((s) => [s.key, s]));
  const unknown = keys.filter((k) => !byKey.has(k));
  if (unknown.length) throw ApiError.badRequest(`Unknown setting keys: ${unknown.join(", ")}`);

  const ops = keys.map((k) =>
    Setting.update({ where: { key: k }, data: { value: serializeValue(settings[k], byKey.get(k).type), updatedBy: userId } })
  );
  const { prisma } = require("../models/index.model");
  const rows = await prisma.$transaction(ops);
  clearCache();
  return rows.map(format);
};

const remove = async (key) => {
  await Setting.delete({ where: { key } });
  clearCache();
};

/* ---------- Password policy (driven by settings) ---------- */

const getPasswordPolicy = async () => ({
  minLength: await get("security.password_min_length", 8),
  requireUppercase: await get("security.password_require_uppercase", true),
  requireNumber: await get("security.password_require_number", true),
  requireSymbol: await get("security.password_require_symbol", false),
});

const assertPasswordPolicy = async (password) => {
  const p = await getPasswordPolicy();
  const errors = [];
  if (password.length < p.minLength) errors.push(`at least ${p.minLength} characters`);
  if (p.requireUppercase && !/[A-Z]/.test(password)) errors.push("an uppercase letter");
  if (p.requireNumber && !/[0-9]/.test(password)) errors.push("a number");
  if (p.requireSymbol && !/[^A-Za-z0-9]/.test(password)) errors.push("a symbol");
  if (errors.length) {
    throw ApiError.badRequest(`Password must contain ${errors.join(", ")}`, [{ field: "body.password", message: errors.join(", ") }]);
  }
};

module.exports = {
  get, list, listGrouped, listPublic, getByKey, create, update, bulkUpdate, remove,
  getPasswordPolicy, assertPasswordPolicy, clearCache,
};
