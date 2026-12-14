/**
 * Idempotent seed: safe to run many times.
 * - Adds missing permissions, roles and settings (never overwrites values edited in the app).
 * - Default role permissions are applied only when a role is first created.
 * - Creates the first Super Admin from SEED_ADMIN_* env vars if none exists.
 */
import "dotenv/config";
import prisma from "../src/config/db.js";
import { hashPassword } from "../src/utils/password.js";
import { DEFAULT_PERMISSIONS, DEFAULT_ROLES, DEFAULT_ROLE_PERMISSIONS, DEFAULT_SETTINGS, ROLE_SLUGS } from "../src/constants/index.js";

async function seedPermissions() {
  const existing = new Set((await prisma.permission.findMany({ select: { key: true } })).map((p) => p.key));
  const toCreate = DEFAULT_PERMISSIONS.filter((p) => !existing.has(p.key));
  if (toCreate.length) await prisma.permission.createMany({ data: toCreate });
  console.log(`Permissions: ${toCreate.length} added, ${existing.size} already present`);
  return new Set(toCreate.map((p) => p.key));
}

/**
 * Creates missing default roles with their default permissions.
 * For roles that already exist, only permissions NEW in this run are granted (per the role defaults),
 * so permissions an admin removed on purpose are never added back.
 */
async function seedRoles(newKeys = new Set()) {
  const permissions = await prisma.permission.findMany({ select: { id: true, key: true } });
  const idByKey = new Map(permissions.map((p) => [p.key, p.id]));

  for (const r of DEFAULT_ROLES) {
    const found = await prisma.role.findUnique({ where: { slug: r.slug } });
    if (found) {
      const grant = (DEFAULT_ROLE_PERMISSIONS[r.slug] || []).filter((k) => newKeys.has(k) && idByKey.has(k));
      if (grant.length) {
        await prisma.rolePermission.createMany({
          data: grant.map((k) => ({ roleId: found.id, permissionId: idByKey.get(k) })),
          skipDuplicates: true,
        });
        console.log(`Role ${r.name}: granted new permissions ${grant.join(", ")}`);
      }
      continue;
    }
    const keys = DEFAULT_ROLE_PERMISSIONS[r.slug] || [];
    await prisma.role.create({
      data: {
        ...r,
        permissions: { create: [...new Set(keys)].filter((k) => idByKey.has(k)).map((k) => ({ permissionId: idByKey.get(k) })) },
      },
    });
    console.log(`Role created: ${r.name} (${keys.length} permissions)`);
  }
}

async function seedSettings() {
  const existing = new Set((await prisma.setting.findMany({ select: { key: true } })).map((s) => s.key));
  const toCreate = DEFAULT_SETTINGS.filter((s) => !existing.has(s.key));
  if (toCreate.length) await prisma.setting.createMany({ data: toCreate });
  console.log(`Settings: ${toCreate.length} added, ${existing.size} already present`);
}

async function seedSuperAdmin() {
  const role = await prisma.role.findUnique({ where: { slug: ROLE_SLUGS.SUPER_ADMIN } });
  const hasAdmin = await prisma.user.count({ where: { roleId: role.id, deletedAt: null } });
  if (hasAdmin) return console.log("Super Admin already exists");

  const { SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
  if (!SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD) {
    return console.warn("Skipped Super Admin: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env");
  }
  await prisma.user.create({
    data: {
      name: SEED_ADMIN_NAME || "Super Admin",
      email: SEED_ADMIN_EMAIL.toLowerCase(),
      password: await hashPassword(SEED_ADMIN_PASSWORD),
      roleId: role.id,
    },
  });
  console.log(`Super Admin created: ${SEED_ADMIN_EMAIL}`);
}

(async () => {
  try {
    const newKeys = await seedPermissions();
    await seedRoles(newKeys);
    await seedSettings();
    await seedSuperAdmin();
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();
