const { prisma, Role, Permission, User } = require("../models/index.model");
const { ApiError, getPagination, buildMeta, getSort } = require("../utils");
const { ROLE_SLUGS } = require("../constants");

const toSlug = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

const format = (role) => {
  const { permissions, _count, ...rest } = role;
  return {
    ...rest,
    ...(_count && { usersCount: _count.users, permissionsCount: _count.permissions }),
    ...(permissions && { permissions: permissions.map((rp) => rp.permission) }),
  };
};

/** Accepts permission ids and/or keys ("users.create"); returns ids. Rejects unknown ones. */
const resolvePermissionIds = async (refs = []) => {
  if (!refs.length) return [];
  const ids = refs.filter((r) => typeof r === "number");
  const keys = refs.filter((r) => typeof r === "string");
  const found = await Permission.findMany({ where: { OR: [{ id: { in: ids } }, { key: { in: keys } }] }, select: { id: true, key: true } });
  const unknown = refs.filter((r) => !found.some((p) => p.id === r || p.key === r));
  if (unknown.length) throw ApiError.badRequest(`Unknown permissions: ${unknown.join(", ")}`);
  return [...new Set(found.map((p) => p.id))];
};

const findOrFail = async (id) => {
  const role = await Role.findUnique({
    where: { id },
    include: {
      _count: { select: { users: { where: { deletedAt: null } }, permissions: true } },
      permissions: { include: { permission: { select: { id: true, key: true, module: true, action: true } } }, orderBy: { permissionId: "asc" } },
    },
  });
  if (!role) throw ApiError.notFound("Role not found");
  return role;
};

const list = async (query = {}) => {
  const { page, limit, skip } = getPagination(query);
  const where = {
    ...(query.isActive && { isActive: query.isActive === "true" }),
    ...(query.search && { OR: [{ name: { contains: query.search } }, { slug: { contains: query.search } }] }),
  };
  const [items, total] = await prisma.$transaction([
    Role.findMany({
      where,
      skip,
      take: limit,
      orderBy: getSort(query, ["name", "createdAt"], { id: "asc" }),
      include: { _count: { select: { users: { where: { deletedAt: null } }, permissions: true } } },
    }),
    Role.count({ where }),
  ]);
  return { items: items.map(format), meta: buildMeta(total, page, limit) };
};

const getById = async (id) => format(await findOrFail(id));

const create = async ({ permissions, ...data }) => {
  const slug = data.slug || toSlug(data.name);
  if (!slug) throw ApiError.badRequest("Could not build a slug from the name; pass `slug`");
  const permissionIds = await resolvePermissionIds(permissions);

  const role = await Role.create({
    data: {
      ...data,
      slug,
      isSystem: false,
      permissions: { create: permissionIds.map((permissionId) => ({ permissionId })) },
    },
  });
  return getById(role.id);
};

const update = async (id, { permissions, ...data }) => {
  const role = await findOrFail(id);
  if (role.slug === ROLE_SLUGS.SUPER_ADMIN && data.isActive === false) {
    throw ApiError.badRequest("Super Admin role cannot be disabled");
  }
  await prisma.$transaction(async (tx) => {
    await tx.role.update({ where: { id }, data });
    if (permissions) await syncPermissions(tx, id, await resolvePermissionIds(permissions));
  });
  return getById(id);
};

const syncPermissions = async (tx, roleId, permissionIds) => {
  await tx.rolePermission.deleteMany({ where: { roleId } });
  if (permissionIds.length) {
    await tx.rolePermission.createMany({ data: permissionIds.map((permissionId) => ({ roleId, permissionId })) });
  }
};

/** Replace the role's permission set (the "permission matrix" checkbox save). */
const setPermissions = async (id, permissions) => {
  await findOrFail(id);
  const ids = await resolvePermissionIds(permissions);
  await prisma.$transaction((tx) => syncPermissions(tx, id, ids));
  return getById(id);
};

const remove = async (id) => {
  const role = await findOrFail(id);
  if (role.isSystem) throw ApiError.badRequest("System roles cannot be deleted");
  const users = await User.count({ where: { roleId: id } });
  if (users) throw ApiError.badRequest(`Role is assigned to ${users} user(s). Reassign them first`);
  await Role.delete({ where: { id } });
};

module.exports = { list, getById, create, update, setPermissions, remove };
