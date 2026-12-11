import { permissionService } from "../services/index.service.js";
import { success, created } from "../utils/index.js";

const list = async (req, res) => success(res, await permissionService.list(req.validatedQuery));

const getById = async (req, res) => success(res, await permissionService.getById(req.params.id));

const create = async (req, res) => created(res, await permissionService.create(req.body), "Permission created");

const update = async (req, res) => success(res, await permissionService.update(req.params.id, req.body), "Permission updated");

const remove = async (req, res) => {
  await permissionService.remove(req.params.id);
  success(res, null, "Permission deleted");
};

export { list, getById, create, update, remove };
