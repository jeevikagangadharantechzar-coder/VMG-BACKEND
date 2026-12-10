const { Permission } = require("../models/index.model");
const { ApiError } = require("../utils");
const { permissionKey } = require("../constants");

const list = async ({ module, grouped } = {}) => {
  const items = await Permission.findMany({
    where: module ? { module } : undefined,
    orderBy: [{ module: "asc" }, { id: "asc" }],
  });
  if (grouped !== "true") return items;

  // [{ module: "users", permissions: [...] }] — handy for a role permission matrix UI.
  const map = items.reduce((acc, p) => ((acc[p.module] ||= []).push(p), acc), {});
  return Object.entries(map).map(([mod, permissions]) => ({ module: mod, permissions }));
};

const getById = async (id) => {
  const p = await Permission.findUnique({ where: { id } });
  if (!p) throw ApiError.notFound("Permission not found");
  return p;
};

const create = ({ module, action, description }) =>
  Permission.create({ data: { module, action, key: permissionKey(module, action), description } });

const update = async (id, { description }) => {
  await getById(id);
  return Permission.update({ where: { id }, data: { description } });
};

// Removing a permission also removes it from every role (cascade).
const remove = async (id) => {
  await getById(id);
  await Permission.delete({ where: { id } });
};

module.exports = { list, getById, create, update, remove };
