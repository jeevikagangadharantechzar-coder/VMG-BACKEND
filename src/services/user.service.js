const prisma = require("../config/db");

const getAllUsers = () =>
  prisma.user.findMany({ select: { id: true, name: true, email: true, createdAt: true } });

const createUser = (data) =>
  prisma.user.create({ data, select: { id: true, name: true, email: true } });

module.exports = { getAllUsers, createUser };
