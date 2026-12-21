import { notificationService } from "../services/index.service.js";
import { success } from "../utils/index.js";

const register = async (req, res) =>
  success(res, await notificationService.registerToken(req.user.id, req.body), "Device registered");

const remove = async (req, res) =>
  success(res, await notificationService.removeToken(req.user.id, req.body), "Device removed");

const removeByParam = async (req, res) =>
  success(res, await notificationService.removeToken(req.user.id, req.params), "Device removed");

export { register, remove, removeByParam };
