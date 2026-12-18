import { notificationService as s } from "../services/index.service.js";
import { success } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await s.list(req.user.id, req.validatedQuery);
  success(res, items, "Notifications fetched", 200, meta);
};
const unreadCount = async (req, res) => success(res, await s.unreadCount(req.user.id));
const markRead = async (req, res) => success(res, await s.markRead(req.user.id, req.params.id), "Marked as read");
const markAllRead = async (req, res) => success(res, await s.markAllRead(req.user.id), "All marked as read");
const remove = async (req, res) => {
  await s.remove(req.user.id, req.params.id);
  success(res, null, "Notification deleted");
};

const registerDevice = async (req, res) => {
  await s.registerDevice(req.user.id, req.body);
  success(res, null, "Device registered");
};
const removeDevice = async (req, res) => {
  await s.removeDevice(req.user.id, req.params.token);
  success(res, null, "Device removed");
};

export { list, unreadCount, markRead, markAllRead, remove, registerDevice, removeDevice };
