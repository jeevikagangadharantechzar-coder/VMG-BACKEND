import { podService as s } from "../services/index.service.js";
import { success } from "../utils/index.js";

/* ---------- Driver app ---------- */
const driverPods = async (req, res) => success(res, await s.driverPods(req.user.id, req.params.id), "PODs fetched");
const upload = async (req, res) =>
  success(res, await s.upload(req.user.id, req.params.id, req.params.stopId, req.body, req.files || [], req.user), "POD uploaded");

/* ---------- Customer app ---------- */
const myPods = async (req, res) => success(res, await s.myPods(req.user.customerId, req.params.id), "PODs fetched");

/* ---------- Admin web ---------- */
const list = async (req, res) => {
  const { items, meta } = await s.list(req.validatedQuery);
  success(res, items, "PODs fetched", 200, meta);
};
const counts = async (req, res) => success(res, await s.counts(), "POD counts fetched");
const getById = async (req, res) => success(res, await s.getById(req.params.id), "PODs fetched");
const approve = async (req, res) => {
  const trip = await s.approve(req.params.id, req.params.stopId, req.user);
  success(res, trip, trip.status === "COMPLETED" ? "POD approved. Trip completed" : "POD approved");
};
const approveAll = async (req, res) => {
  const trip = await s.approveAll(req.params.id, req.user);
  success(res, trip, trip.status === "COMPLETED" ? "PODs approved. Trip completed" : "PODs approved");
};
const reject = async (req, res) =>
  success(res, await s.reject(req.params.id, req.params.stopId, req.body.reason, req.user), "POD rejected. The driver will upload it again");

export { driverPods, upload, myPods, list, counts, getById, approve, approveAll, reject };
