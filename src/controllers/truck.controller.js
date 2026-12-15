import { truckService } from "../services/index.service.js";
import { success, created } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await truckService.list(req.validatedQuery);
  success(res, items, "Trucks fetched", 200, meta);
};
const getById = async (req, res) => success(res, await truckService.getById(req.params.id));
const create = async (req, res) => created(res, await truckService.create(req.body, req.user), "Truck added");
const update = async (req, res) => success(res, await truckService.update(req.params.id, req.body), "Truck updated");
const updateStatus = async (req, res) =>
  success(res, await truckService.updateStatus(req.params.id, req.body.status), "Truck status updated");
const remove = async (req, res) => {
  await truckService.remove(req.params.id);
  success(res, null, "Truck deleted");
};

export { list, getById, create, update, updateStatus, remove };
