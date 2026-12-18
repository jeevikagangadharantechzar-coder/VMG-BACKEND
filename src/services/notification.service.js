// Notifications for every module. notify() saves the bell notification and pushes it via Firebase
// to the user's phones and browsers. Other modules only call notify(); the rest is the bell APIs.
import { User, Notification, DeviceToken } from "../models/index.model.js";
import { ApiError, getPagination, buildMeta } from "../utils/index.js";
import { ROLE_SLUGS, NOTIFICATION_PREF_KEYS } from "../constants/index.js";
import { messaging } from "../config/firebase.js";
import { frontendUrl } from "../config/env.js";
import * as settingService from "./setting.service.js";

/* ====================== Who receives it ====================== */

const active = { deletedAt: null, status: "ACTIVE" };

/** Staff whose role has the permission. Super Admin bypasses permissions, so is always included. */
const staffWith = async (permission) =>
  (
    await User.findMany({
      where: { ...active, role: { OR: [{ slug: ROLE_SLUGS.SUPER_ADMIN }, { permissions: { some: { permission: { key: permission } } } }] } },
      select: { id: true },
    })
  ).map((u) => u.id);

/** Every login of a customer company (owner + any staff logins). */
const customerLogins = async (customerId) =>
  (await User.findMany({ where: { ...active, customerId }, select: { id: true } })).map((u) => u.id);

/* ====================== Quiet hours (Settings > Notifications) ====================== */

const inQuietHours = (prefs, tz) => {
  if (!prefs?.quietHoursEnabled || !prefs.quietHoursStart || !prefs.quietHoursEnd) return false;
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const { quietHoursStart: start, quietHoursEnd: end } = prefs;
  return start < end ? now >= start && now < end : now >= start || now < end; // 22:00-07:00 crosses midnight
};

/* ====================== Firebase push ====================== */

// Tokens Firebase says will never work again (app uninstalled, browser data cleared): removed.
const DEAD_TOKEN = ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"];

const push = async (userIds, { type, title, body, data }) => {
  if (!messaging) return;
  const tokens = (await DeviceToken.findMany({ where: { userId: { in: userIds } }, select: { token: true } })).map((d) => d.token);
  if (!tokens.length) return;

  // FCM data values must be strings.
  const strData = Object.fromEntries(
    Object.entries({ type, ...data }).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, String(v)])
  );
  for (let i = 0; i < tokens.length; i += 500) {
    const batch = tokens.slice(i, i + 500); // FCM limit per call
    const res = await messaging.sendEachForMulticast({
      tokens: batch,
      notification: { title, body },
      data: strData,
      android: { priority: "high" },
      // Firebase accepts only https links. On http://localhost the web service worker opens data.link itself.
      ...(data.link && frontendUrl.startsWith("https://") && { webpush: { fcmOptions: { link: `${frontendUrl}${data.link}` } } }),
    });
    const dead = batch.filter((_, j) => DEAD_TOKEN.includes(res.responses[j].error?.code));
    if (dead.length) await DeviceToken.deleteMany({ where: { token: { in: dead } } });
    if (res.failureCount > dead.length) {
      const other = res.responses.find((r) => r.error && !DEAD_TOKEN.includes(r.error.code));
      console.error(`[notify] push ${type}: ${res.failureCount - dead.length} failed (${other?.error?.code}: ${other?.error?.message})`);
    }
  }
};

/**
 * Send a notification. Call it after the action has been saved.
 *   to:   { userIds?: number[], permission?: "trips.assign", customerId?: number } (combined, no duplicates)
 *   type: NOTIFICATION_TYPES.X: the apps use it to pick the icon / screen to open
 *   data: small ids for the apps, e.g. { bookingId, bookingCode }
 *   link: web path opened on click (staff), e.g. "/orders/12"
 *   excludeUserId: the person who did the action does not notify themselves
 * Never throws: a failed notification must not fail the action that caused it.
 */
const notify = async ({ to, type, title, body, data = {}, link, excludeUserId }) => {
  try {
    const prefKey = NOTIFICATION_PREF_KEYS[type];
    const prefs = prefKey ? await settingService.get("notification.preferences", null) : null;
    if (prefKey && prefs?.events?.[prefKey]?.inApp === false) return; // switched off in Settings

    const ids = new Set(to.userIds ?? []);
    if (to.permission) (await staffWith(to.permission)).forEach((id) => ids.add(id));
    if (to.customerId) (await customerLogins(to.customerId)).forEach((id) => ids.add(id));
    ids.delete(excludeUserId);
    if (!ids.size) return;

    const payload = { type, title: title.slice(0, 150), body: body.slice(0, 500), data: { ...data, ...(link && { link }) } };
    await Notification.createMany({ data: [...ids].map((userId) => ({ userId, ...payload })) });

    // Quiet hours hold back the push only; the notification is still in the bell.
    const quiet = prefKey && inQuietHours(prefs, await settingService.get("general.timezone", "Asia/Kuala_Lumpur"));
    if (!quiet) push([...ids], payload).catch((e) => console.error(`[notify] push ${type} failed:`, e.message));
  } catch (e) {
    console.error(`[notify] ${type} failed:`, e.message);
  }
};

/* ====================== Bell APIs (always the logged-in user's own) ====================== */

const format = (n) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  data: n.data,
  link: n.data?.link ?? null,
  read: Boolean(n.readAt),
  readAt: n.readAt,
  createdAt: n.createdAt,
});

const list = async (userId, q) => {
  const { page, limit, skip } = getPagination(q);
  const where = { userId, ...(q.unread && { readAt: null }) };
  const [rows, total, unread] = await Promise.all([
    Notification.findMany({ where, orderBy: { id: "desc" }, skip, take: limit }),
    Notification.count({ where }),
    Notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items: rows.map(format), meta: { ...buildMeta(total, page, limit), unread } };
};

const unreadCount = async (userId) => ({ unread: await Notification.count({ where: { userId, readAt: null } }) });

const findOwn = async (userId, id) => {
  const n = await Notification.findFirst({ where: { id, userId } });
  if (!n) throw ApiError.notFound("Notification not found");
  return n;
};

const markRead = async (userId, id) => {
  const n = await findOwn(userId, id);
  return format(n.readAt ? n : await Notification.update({ where: { id }, data: { readAt: new Date() } }));
};

const markAllRead = async (userId) => ({
  updated: (await Notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } })).count,
});

const remove = async (userId, id) => {
  await findOwn(userId, id);
  await Notification.delete({ where: { id } });
};

/* ====================== Devices (push tokens) ====================== */

/** A token is one phone/browser: if someone else logs in there, the token moves to them. */
const registerDevice = async (userId, { token, platform }) => {
  await DeviceToken.upsert({
    where: { token },
    create: { userId, token, platform },
    update: { userId, platform, lastSeenAt: new Date() },
  });
};

const removeDevice = async (userId, token) => {
  await DeviceToken.deleteMany({ where: { token, userId } });
};

export { notify, list, unreadCount, markRead, markAllRead, remove, registerDevice, removeDevice };
