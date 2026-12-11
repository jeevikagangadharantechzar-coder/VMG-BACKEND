import { roleService } from "../services/index.service.js";
import { success, created } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await roleService.list(req.validatedQuery);
  success(res, items, "Roles fetched", 200, meta);
};

const getById = async (req, res) => success(res, await roleService.getById(req.params.id));

const create = async (req, res) => created(res, await roleService.create(req.body), "Role created");

const update = async (req, res) => success(res, await roleService.update(req.params.id, req.body), "Role updated");

const setPermissions = async (req, res) =>
  success(res, await roleService.setPermissions(req.params.id, req.body.permissions), "Role permissions updated");

const remove = async (req, res) => {
  await roleService.remove(req.params.id);
  success(res, null, "Role deleted");
};

export { list, getById, create, update, setPermissions, remove };
