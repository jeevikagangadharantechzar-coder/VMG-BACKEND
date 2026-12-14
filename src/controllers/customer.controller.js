import { customerService } from "../services/index.service.js";
import { success, created } from "../utils/index.js";

/* ---------- Public (customer app, before login) ---------- */
const registrationOptions = async (req, res) => success(res, await customerService.registrationOptions());

const checkEmail = async (req, res) => success(res, await customerService.checkEmail(req.validatedQuery.email));

const register = async (req, res) =>
  created(
    res,
    await customerService.register(req.body, req.file?.url),
    "Registration submitted. We will email your Customer ID once your account is approved"
  );

/* ---------- Customer (logged in) ---------- */
const getMine = async (req, res) => success(res, await customerService.getMine(req.user.customerId));

const updateMine = async (req, res) =>
  success(res, await customerService.updateMine(req.user.customerId, req.body), "Profile updated");

const resubmit = async (req, res) =>
  success(res, await customerService.resubmit(req.user.customerId), "Registration resubmitted for review");

const setMyProfilePicture = async (req, res) =>
  success(res, await customerService.setProfilePicture(req.user.customerId, req.file?.url), "Profile picture updated");

/* ---------- Admin (web) ---------- */
const list = async (req, res) => {
  const { items, meta } = await customerService.list(req.validatedQuery);
  success(res, items, "Customers fetched", 200, meta);
};

const getById = async (req, res) => success(res, await customerService.getById(req.params.id));

const create = async (req, res) =>
  created(res, await customerService.create(req.body, req.user, req.file?.url), "Customer created. Pending approval");

const update = async (req, res) => success(res, await customerService.update(req.params.id, req.body), "Customer updated");

const setProfilePicture = async (req, res) =>
  success(res, await customerService.setProfilePicture(req.params.id, req.file?.url), "Profile picture updated");

const approve = async (req, res) =>
  success(res, await customerService.approve(req.params.id, req.body, req.user), "Customer approved");

const requestChanges = async (req, res) =>
  success(res, await customerService.requestChanges(req.params.id, req.body.note), "Changes requested from customer");

const reject = async (req, res) =>
  success(res, await customerService.reject(req.params.id, req.body.reason), "Customer rejected");

const updateStatus = async (req, res) =>
  success(res, await customerService.updateStatus(req.params.id, req.body.status), "Customer status updated");

const remove = async (req, res) => {
  await customerService.remove(req.params.id);
  success(res, null, "Customer deleted");
};

export {
  registrationOptions, checkEmail, register, getMine, updateMine, resubmit, setMyProfilePicture,
  list, getById, create, update, setProfilePicture, approve, requestChanges, reject, updateStatus, remove,
};
