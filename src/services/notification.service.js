// Notifications: saved for the bell (GET /api/notifications) and pushed with Firebase Cloud Messaging.
// Apps and the admin panel register their FCM token after login (POST /api/devices) and remove it on logout.
//   Customer app: status changes of their bookings made by VMG or the driver.
//   Driver app:   trips assigned / reassigned / cancelled.
//   Admin panel:  trip events staff must act on or follow (users with the trips.assign permission).
import messaging from "../config/firebase.js";
import { Booking, Customer, User, DeviceToken, Notification } from "../models/index.model.js";
import { ApiError, getPagination, buildMeta } from "../utils/index.js";
import { BOOKING_STATUS as S, CUSTOMER_STATUS, CUSTOMER_TYPES, ROLE_SLUGS } from "../constants/index.js";
import { hasPermission } from "../middlewares/auth.middleware.js";

// Must match the Android channel the apps create.
const ANDROID_CHANNEL_ID = "trip-updates";

// Staff notifications go to every active user whose role has this permission (super admin always).
const DISPATCH_PERMISSION = "trips.assign";

// FCM errors that mean the token is dead (app uninstalled, browser data cleared...): delete it.
const DEAD_TOKEN_ERRORS = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/* ====================== Device tokens ====================== */

/** Saves this phone's / browser's token for the user. A token moves to the latest user who logs in there. */
const registerToken = async (userId, { token, platform }) => {
  await DeviceToken.upsert({
    where: { token },
    create: { userId, token, platform },
    update: { userId, platform },
  });
  return null;
};

const removeToken = async (userId, { token }) => {
  await DeviceToken.deleteMany({ where: { userId, token } });
  return null;
};

/* ====================== Live stream (SSE, admin panel) ====================== */

// Open GET /api/notifications/stream connections: userId -> Set of responses.
// In memory: fine with one backend process (ecosystem.config.cjs runs instances: 1).
const streams = new Map();

/** Keeps the response open as a Server-Sent Events stream until the browser disconnects. */
const openStream = (userId, req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  res.write(": connected\n\n");
  if (!streams.has(userId)) streams.set(userId, new Set());
  streams.get(userId).add(res);
  // Comment lines keep proxies from closing an idle connection.
  const ping = setInterval(() => res.write(": ping\n\n"), 25000);
  req.on("close", () => {
    clearInterval(ping);
    streams.get(userId)?.delete(res);
    if (!streams.get(userId)?.size) streams.delete(userId);
  });
};

const emit = (userId, notification) => {
  const set = streams.get(userId);
  if (!set) return;
  const chunk = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
  set.forEach((res) => res.write(chunk));
};

/* ====================== Sending ====================== */

/**
 * Pushes one notification to every registered device (phone or browser) of these users.
 * Never throws: push problems must not break the request that triggered them.
 */
const sendToUsers = async (userIds, { title, body, data = {} }) => {
  if (!messaging || !userIds.length) return;
  try {
    const rows = await DeviceToken.findMany({ where: { userId: { in: userIds } }, select: { token: true } });
    const tokens = rows.map((r) => r.token);
    if (!tokens.length) return;

    const res = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body },
      // FCM data values must be strings. The admin panel's service worker opens data.link on click.
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
      android: { priority: "high", notification: { channelId: ANDROID_CHANNEL_ID } },
    });

    const dead = tokens.filter((t, i) => DEAD_TOKEN_ERRORS.has(res.responses[i].error?.code));
    if (dead.length) await DeviceToken.deleteMany({ where: { token: { in: dead } } });
    if (res.failureCount > dead.length) {
      const other = res.responses.find((r) => r.error && !DEAD_TOKEN_ERRORS.has(r.error.code));
      console.warn(`[push] ${res.failureCount - dead.length} notification(s) failed: ${other?.error?.message}`);
    }
  } catch (err) {
    console.warn(`[push] Sending failed: ${err.message}`);
  }
};

/**
 * Saves a notification for each user (the bell) and pushes it to their devices.
 * `data` goes to both; `link` is the admin panel page to open. Never throws.
 */
const notify = async (userIds, { type, title, body, data = {}, link }) => {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  const payload = { ...data, ...(link && { link }) };
  try {
    const saved = await Promise.all(ids.map((userId) => Notification.create({ data: { userId, type, title, body, data: payload } })));
    saved.forEach((n) => emit(n.userId, format(n))); // open admin panels update right away
  } catch (err) {
    console.warn(`[notify] Saving "${type}" failed: ${err.message}`);
  }
  await sendToUsers(ids, { title, body, data: { type, ...payload } });
};

const loadBooking = (id) =>
  Booking.findUnique({
    where: { id },
    select: {
      id: true, bookingCode: true, customerId: true, status: true, cancelReason: true, rejectionReason: true,
      customer: { select: { type: true, businessName: true, fullName: true } },
    },
  });

const ref = (b) => ({ bookingId: b.id, bookingCode: b.bookingCode });

/* ====================== Booking status → customer ====================== */

// Customer-facing text per new status. Statuses not listed send nothing.
const BOOKING_MESSAGES = {
  [S.CONFIRMED]: (b) => ({ title: "Trip confirmed", body: `${b.bookingCode}: price and trip type are confirmed. A driver will be assigned soon.` }),
  [S.ASSIGNED]: (b) => ({ title: "Driver assigned", body: `A driver and truck are assigned to ${b.bookingCode}.` }),
  [S.ACCEPTED]: (b) => ({ title: "Trip accepted", body: `The driver accepted ${b.bookingCode}.` }),
  [S.IN_TRANSIT]: (b) => ({ title: "Trip started", body: `${b.bookingCode} is in transit. Your goods are on the way.` }),
  [S.DELIVERED]: (b) => ({ title: "Delivered", body: `All drop-offs for ${b.bookingCode} are done. Proof of delivery follows.` }),
  [S.COMPLETED]: (b) => ({ title: "Trip completed", body: `${b.bookingCode} is completed.` }),
  [S.CANCELLED]: (b) => ({ title: "Trip cancelled", body: `${b.bookingCode} was cancelled by VMG${b.cancelReason ? `: ${b.cancelReason}` : "."}` }),
  [S.REJECTED]: (b) => ({ title: "Request rejected", body: `${b.bookingCode} was rejected${b.rejectionReason ? `: ${b.rejectionReason}` : "."}` }),
};

/**
 * Tells the customer their booking has a new status. Call AFTER the status change is committed.
 * Fire and forget: `notifyBookingStatus(id)` without await.
 */
const notifyBookingStatus = async (bookingId) => {
  try {
    const b = await loadBooking(bookingId);
    const message = b && BOOKING_MESSAGES[b.status]?.(b);
    if (!message) return;

    const users = await User.findMany({ where: { customerId: b.customerId, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
    await notify(users.map((u) => u.id), {
      type: "BOOKING_STATUS",
      ...message,
      data: { ...ref(b), status: b.status },
    });
  } catch (err) {
    console.warn(`[notify] Booking ${bookingId} customer notification failed: ${err.message}`);
  }
};

/* ====================== Trip events → driver ====================== */

// Driver-facing text per event (driver app).
const DRIVER_MESSAGES = {
  ASSIGNED: (b) => ({ title: "New trip request", body: `${b.bookingCode} is assigned to you. Please accept or reject.` }),
  REASSIGNED: (b) => ({ title: "Trip reassigned", body: `${b.bookingCode} was reassigned to another driver.` }),
  CANCELLED: (b) => ({ title: "Trip cancelled", body: `${b.bookingCode} was cancelled by VMG${b.cancelReason ? `: ${b.cancelReason}` : "."}` }),
};

/**
 * Tells a driver about a trip event (ASSIGNED | REASSIGNED | CANCELLED). Call AFTER the change is committed.
 * Fire and forget: `notifyDriverTrip(driverId, "ASSIGNED", bookingId)` without await.
 */
const notifyDriverTrip = async (driverId, event, bookingId) => {
  try {
    const b = await loadBooking(bookingId);
    if (!b || !driverId) return;
    await notify([driverId], { type: `TRIP_${event}`, ...DRIVER_MESSAGES[event](b), data: ref(b) });
  } catch (err) {
    console.warn(`[notify] Driver ${driverId} notification failed: ${err.message}`);
  }
};

/* ====================== Trip events → admin panel staff ====================== */

const customerName = (c) => (c?.type === CUSTOMER_TYPES.COMPANY ? c.businessName : c?.fullName) || "a customer";

// Staff-facing text per event. `by` = the customer user or driver who did it.
const STAFF_MESSAGES = {
  NEW_TRIP: (b) => ({ title: "New booking received", body: `${b.bookingCode} from ${customerName(b.customer)}. Review and confirm the price.` }),
  CUSTOMER_EDITED: (b) => ({ title: "Booking edited by customer", body: `${customerName(b.customer)} changed ${b.bookingCode}. Check the details.` }),
  CUSTOMER_CANCELLED: (b) => ({ title: "Booking cancelled by customer", body: `${b.bookingCode}: ${b.cancelReason || "No reason given"}` }),
  DRIVER_ACCEPTED: (b, { by }) => ({ title: "Driver accepted a trip", body: `${by?.name ?? "The driver"} accepted ${b.bookingCode}.` }),
  DRIVER_DECLINED: (b, { by, reason }) => ({ title: "Driver declined a trip", body: `${by?.name ?? "The driver"} declined ${b.bookingCode}: ${reason}. Assign another driver.` }),
  TRIP_STARTED: (b, { by }) => ({ title: "Trip started", body: `${b.bookingCode} is in transit (${by?.name ?? "driver"}).` }),
  TRIP_DELIVERED: (b) => ({ title: "Trip delivered", body: `${b.bookingCode} is delivered. Proof of delivery is pending.` }),
};

/** Active staff who dispatch trips: super admin + roles with trips.assign. */
const staffIds = async (excludeUserId) => {
  const users = await User.findMany({
    where: {
      deletedAt: null,
      status: "ACTIVE",
      ...(excludeUserId && { id: { not: excludeUserId } }),
      role: {
        isActive: true,
        OR: [{ slug: ROLE_SLUGS.SUPER_ADMIN }, { permissions: { some: { permission: { key: DISPATCH_PERMISSION } } } }],
      },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
};

/**
 * Tells admin panel staff about a trip event. Call AFTER the change is committed.
 * Fire and forget: `notifyStaff("NEW_TRIP", bookingId, { by: user })` without await.
 * `by` (who did it) is not notified; `reason` is used by DRIVER_DECLINED.
 */
const notifyStaff = async (event, bookingId, { by, reason } = {}) => {
  try {
    const b = await loadBooking(bookingId);
    if (!b) return;
    await notify(await staffIds(by?.id), {
      type: event,
      ...STAFF_MESSAGES[event](b, { by, reason }),
      data: ref(b),
      link: `/orders/${b.id}`,
    });
  } catch (err) {
    console.warn(`[notify] Staff "${event}" notification failed: ${err.message}`);
  }
};

/* ====================== The bell (GET /api/notifications) ====================== */

const format = (n) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  data: n.data,
  link: n.data?.link ?? null,
  read: Boolean(n.readAt),
  isRead: Boolean(n.readAt), // admin panel bell reads isRead
  readAt: n.readAt,
  createdAt: n.createdAt,
});

const unreadCountOf = (userId) => Notification.count({ where: { userId, readAt: null } });

/** The user's own notifications, newest first. meta.unread = badge count. */
const list = async (userId, q = {}) => {
  const { page, limit, skip } = getPagination(q);
  const where = { userId, ...(q.unread && { readAt: null }) };
  const [rows, total, unread] = await Promise.all([
    Notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: limit }),
    Notification.count({ where }),
    unreadCountOf(userId),
  ]);
  return { items: rows.map(format), meta: { ...buildMeta(total, page, limit), unread } };
};

const unreadCount = async (userId) => ({ unread: await unreadCountOf(userId) });

/**
 * Bell badge + admin panel counters. pendingCustomers / pendingBookings only for staff
 * who can act on them; firebaseConfigured = desktop push is available.
 */
const summary = async (user) => {
  const [unread, pendingCustomers, pendingBookings] = await Promise.all([
    unreadCountOf(user.id),
    hasPermission(user, "customers.approve")
      ? Customer.count({ where: { status: CUSTOMER_STATUS.PENDING_APPROVAL, deletedAt: null } })
      : undefined,
    hasPermission(user, DISPATCH_PERMISSION) ? Booking.count({ where: { status: S.PENDING_REVIEW } }) : undefined,
  ]);
  return { unread, pendingCustomers, pendingBookings, firebaseConfigured: Boolean(messaging) };
};

const markRead = async (userId, id) => {
  const n = await Notification.findFirst({ where: { id: Number(id), userId } });
  if (!n) throw ApiError.notFound("Notification not found");
  if (n.readAt) return format(n);
  return format(await Notification.update({ where: { id: n.id }, data: { readAt: new Date() } }));
};

const markAllRead = async (userId) => {
  const r = await Notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return { updated: r.count };
};

export {
  registerToken, removeToken, sendToUsers, notify,
  notifyBookingStatus, notifyDriverTrip, notifyStaff,
  list, unreadCount, summary, markRead, markAllRead, openStream,
};
