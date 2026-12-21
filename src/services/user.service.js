import { prisma, User, Role } from "../models/index.model.js";
import { ApiError, hashPassword, getPagination, buildMeta, getSort } from "../utils/index.js";
import { ROLE_SLUGS } from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as driverService from "./driver.service.js";

// Never return the password hash.
const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  avatar: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  role: { select: { id: true, name: true, slug: true } },
};

const notDeleted = { deletedAt: null };

const findOrFail = async (id) => {
  const user = await User.findFirst({ where: { id, ...notDeleted }, select: userSelect });
  if (!user) throw ApiError.notFound("User not found");
  return user;
};

const assertRoleAssignable = async (roleId, actor) => {
  const role = await Role.findUnique({ where: { id: roleId } });
  if (!role) throw ApiError.badRequest("Role does not exist");
  if (!role.isActive) throw ApiError.badRequest("Role is disabled");
  if (role.slug === ROLE_SLUGS.SUPER_ADMIN && !actor.isSuperAdmin) {
    throw ApiError.forbidden("Only a Super Admin can assign the Super Admin role");
  }
  return role;
};

// Non-super-admins cannot modify a super admin account.
const assertCanManage = (target, actor) => {
  if (target.role.slug === ROLE_SLUGS.SUPER_ADMIN && !actor.isSuperAdmin) {
    throw ApiError.forbidden("Only a Super Admin can modify a Super Admin account");
  }
};

const assertNotLastSuperAdmin = async (target) => {
  if (target.role.slug !== ROLE_SLUGS.SUPER_ADMIN) return;
  const count = await User.count({ where: { ...notDeleted, status: "ACTIVE", role: { slug: ROLE_SLUGS.SUPER_ADMIN } } });
  if (count <= 1) throw ApiError.badRequest("Cannot remove or disable the last active Super Admin");
};

const list = async (query = {}) => {
  // Drivers page: the driver role also gets trip details, tab counts and ?availability=
  const slug = query.roleId
    ? (await Role.findUnique({ where: { id: query.roleId }, select: { slug: true } }))?.slug
    : query.role;
  if (slug === ROLE_SLUGS.DRIVER) {
    return driverService.list(query, { select: userSelect, searchIn: ["name", "email", "phone"], defaultSort: { createdAt: "desc" } });
  }
  const { page, limit, skip } = getPagination(query);
  const where = {
    ...notDeleted,
    ...(query.roleId ? { roleId: query.roleId } : query.role && { role: { slug: query.role } }),
    ...(query.status && { status: query.status }),
    ...(query.search && {
      OR: [{ name: { contains: query.search } }, { email: { contains: query.search } }, { phone: { contains: query.search } }],
    }),
  };
  const [items, total] = await prisma.$transaction([
    User.findMany({ where, select: userSelect, skip, take: limit, orderBy: getSort(query, ["name", "email", "createdAt", "lastLoginAt"]) }),
    User.count({ where }),
  ]);
  return { items, meta: buildMeta(total, page, limit) };
};

const getById = async (id) => {
  const user = await findOrFail(id);
  return user.role.slug === ROLE_SLUGS.DRIVER ? (await driverService.withTrips([user]))[0] : user;
};

const create = async (data, actor) => {
  await assertRoleAssignable(data.roleId, actor);
  await settingService.assertPasswordPolicy(data.password);

  const exists = await User.findUnique({ where: { email: data.email } });
  if (exists) throw ApiError.conflict("Email is already registered");

  return User.create({
    data: { ...data, password: await hashPassword(data.password), createdBy: actor?.id },
    select: userSelect,
  });
};

const update = async (id, data, actor) => {
  const target = await findOrFail(id);
  assertCanManage(target, actor);

  if (id === actor.id && (data.roleId !== undefined || data.status !== undefined)) {
    throw ApiError.badRequest("You cannot change your own role or status");
  }
  if (data.roleId && data.roleId !== target.role.id) {
    await assertRoleAssignable(data.roleId, actor);
    await assertNotLastSuperAdmin(target);
  }
  if (data.status && data.status !== "ACTIVE") await assertNotLastSuperAdmin(target);
  if (data.email && data.email !== target.email) {
    const exists = await User.findUnique({ where: { email: data.email } });
    if (exists) throw ApiError.conflict("Email is already registered");
  }

  return User.update({ where: { id }, data, select: userSelect });
};

const updateStatus = (id, status, actor) => update(id, { status }, actor);

/** Admin sets a new password for a user (no current password needed). Existing sessions are invalidated. */
const resetPassword = async (id, newPassword, actor) => {
  const target = await findOrFail(id);
  assertCanManage(target, actor);
  await settingService.assertPasswordPolicy(newPassword);
  await User.update({
    where: { id },
    data: { password: await hashPassword(newPassword), passwordChangedAt: new Date() },
  });
};

/** Soft delete. Email is freed so it can be registered again. */
const remove = async (id, actor) => {
  if (id === actor.id) throw ApiError.badRequest("You cannot delete your own account");
  const target = await findOrFail(id);
  assertCanManage(target, actor);
  await assertNotLastSuperAdmin(target);
  await User.update({
    where: { id },
    data: { deletedAt: new Date(), status: "INACTIVE", email: `deleted_${id}_${Date.now()}_${target.email}`.slice(0, 191) },
  });
};

export { userSelect, list, getById, create, update, updateStatus, resetPassword, remove };
