import { trackingService as s } from "../services/index.service.js";
import { success } from "../utils/index.js";

/* ---------- Driver app ---------- */
const record = async (req, res) => success(res, await s.record(req.user.id, req.params.id, req.body.points), "Location saved");

/* ---------- Customer app ---------- */
const myTrip = async (req, res) => success(res, await s.myTrip(req.user.customerId, req.params.id));

/* ---------- Admin web ---------- */
const list = async (req, res) => {
  const { items, meta } = await s.list(req.validatedQuery);
  success(res, items, "Running trips fetched", 200, meta);
};
const getById = async (req, res) => success(res, await s.getById(req.params.id));

export { record, myTrip, list, getById };
