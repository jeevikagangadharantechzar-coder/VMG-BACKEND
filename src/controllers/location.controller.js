import { locationService as s } from "../services/index.service.js";
import { success, created } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await s.list(req.user.customerId, req.validatedQuery);
  success(res, items, "Saved locations fetched", 200, meta);
};
const create = async (req, res) => created(res, await s.create(req.user.customerId, req.body), "Location saved");
const update = async (req, res) => success(res, await s.update(req.user.customerId, req.params.id, req.body), "Location updated");
const remove = async (req, res) => {
  await s.remove(req.user.customerId, req.params.id);
  success(res, null, "Location deleted");
};

export { list, create, update, remove };
