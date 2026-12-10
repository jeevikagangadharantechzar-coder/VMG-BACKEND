// Central access point for all Prisma models (schemas live in prisma/schema/*.prisma).
// Usage: const { User, Role } = require("../models/index.model");
const prisma = require("../config/db");

module.exports = {
  prisma,
  User: prisma.user,
  Role: prisma.role,
  Permission: prisma.permission,
  RolePermission: prisma.rolePermission,
  Setting: prisma.setting,
  PasswordReset: prisma.passwordReset,
};
