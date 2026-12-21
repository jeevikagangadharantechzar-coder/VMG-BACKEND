import { dispatchService as s } from "../services/index.service.js";
import { success } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await s.list(req.validatedQuery);
  success(res, items, "Dispatch queue fetched", 200, meta);
};
const counts = async (req, res) => success(res, await s.counts(), "Dispatch counts fetched");
const getById = async (req, res) => success(res, await s.getById(req.params.id));
const remind = async (req, res) => success(res, await s.remind(req.params.id), "Reminder sent to the driver");
const assignConsole = async (req, res) => {
  const trips = await s.assignConsole(req.body, req.user);
  success(res, trips, `${trips.length} trip${trips.length === 1 ? "" : "s"} sent to ${trips[0].driver.name}`);
};

export { list, counts, getById, remind, assignConsole };
