import { notificationService as s, countService, streamService } from "../services/index.service.js";
import { success } from "../utils/index.js";

const list = async (req, res) => {
  const { items, meta } = await s.list(req.user.id, req.validatedQuery);
  success(res, items, "Notifications fetched", 200, meta);
};

const unreadCount = async (req, res) => success(res, await s.unreadCount(req.user.id));

const summary = async (req, res) => success(res, await countService.notificationSummary(req.user));

const stream = (req, res) => streamService.open(req.user.id, res);

const markRead = async (req, res) => success(res, await s.markRead(req.user.id, req.params.id), "Marked as read");

const markAllRead = async (req, res) => success(res, await s.markAllRead(req.user.id), "All marked as read");

export { list, unreadCount, summary, stream, markRead, markAllRead };
