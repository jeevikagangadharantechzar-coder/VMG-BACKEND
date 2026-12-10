const { userService } = require("../services/index.service");
const { success, created } = require("../utils");

const list = async (req, res) => {
  const { items, meta } = await userService.list(req.validatedQuery);
  success(res, items, "Users fetched", 200, meta);
};

const getById = async (req, res) => success(res, await userService.getById(req.params.id));

const create = async (req, res) => created(res, await userService.create(req.body, req.user), "User created");

const update = async (req, res) => success(res, await userService.update(req.params.id, req.body, req.user), "User updated");

const updateStatus = async (req, res) =>
  success(res, await userService.updateStatus(req.params.id, req.body.status, req.user), "User status updated");

const resetPassword = async (req, res) => {
  await userService.resetPassword(req.params.id, req.body.newPassword, req.user);
  success(res, null, "Password updated");
};

const remove = async (req, res) => {
  await userService.remove(req.params.id, req.user);
  success(res, null, "User deleted");
};

module.exports = { list, getById, create, update, updateStatus, resetPassword, remove };
