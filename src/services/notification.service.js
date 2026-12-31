// Notifications: saved for the bell (GET /api/notifications) and pushed with Firebase Cloud Messaging.
// Apps and the admin panel register their FCM token after login (POST /api/devices) and remove it on logout.
//   Customer app: status changes of their bookings made by VMG or the driver.
//   Driver app:   trips assigned / reassigned / cancelled, reminders to answer.
//   Admin panel:  trip events staff must act on or follow (users with the trips.assign permission).
import messaging from "../config/firebase.js";
import { Booking, User, Customer, DeviceToken, Notification } from "../models/index.model.js";
import { ApiError, getPagination, buildMeta } from "../utils/index.js";
import * as streamService from "./stream.service.js";
import { BOOKING_STATUS as S, CUSTOMER_TYPES, ROLE_SLUGS } from "../constants/index.js";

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
const registerToken = async(userId, { token, platform }) => {
    await DeviceToken.upsert({
        where: { token },
        create: { userId, token, platform },
        update: { userId, platform, lastSeenAt: new Date() },
    });
    return null;
};

const removeToken = async(userId, { token }) => {
    await DeviceToken.deleteMany({ where: { userId, token } });
    return null;
};

/* ====================== Sending ====================== */

/**
 * Pushes one notification to every registered device (phone or browser) of these users.
 * Never throws: push problems must not break the request that triggered them.
 */
const sendToUsers = async(userIds, { title, body, data = {} }) => {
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
 * Saves a notification for each user (the bell), shows it in their open tabs and pushes it to their devices.
 * `data` goes to both; `link` is the admin panel page to open. Never throws.
 */
const notify = async(userIds, { type, title, body, data = {}, link }) => {
    const ids = [...new Set(userIds.filter(Boolean))];
    if (!ids.length) return;
    const payload = {...data, ...(link && { link }) };
    try {
        const saved = await Promise.all(ids.map((userId) => Notification.create({ data: { userId, type, title, body, data: payload } })));
        saved.forEach((n) => streamService.send([n.userId], format(n))); // open tabs get the saved row (with id)
    } catch (err) {
        console.warn(`[notify] Saving "${type}" failed: ${err.message}`);
    }
    await sendToUsers(ids, { title, body, data: { type, ...payload } });
};

const loadBooking = (id) =>
    Booking.findUnique({
        where: { id },
        select: {
            id: true,
            bookingCode: true,
            customerId: true,
            status: true,
            cancelReason: true,
            rejectionReason: true,
            customer: { select: { type: true, businessName: true, fullName: true } },
        },
    });

const ref = (b) => ({ bookingId: b.id, bookingCode: b.bookingCode });

/* ====================== Booking status → customer ====================== */

// Customer-facing text per new status. Statuses not listed send nothing.
const BOOKING_MESSAGES = {
        [S.CONFIRMED]: (b) => ({ type: "BOOKING_CONFIRMED", title: "Trip confirmed", body: `${b.bookingCode}: price and trip type are confirmed. A driver will be assigned soon.` }),
        [S.ASSIGNED]: (b) => ({ type: "BOOKING_ASSIGNED", title: "Driver assigned", body: `A driver and truck are assigned to ${b.bookingCode}.` }),
        [S.ACCEPTED]: (b) => ({ type: "BOOKING_STATUS_CHANGED", title: "Trip accepted", body: `The driver accepted ${b.bookingCode}.` }),
        [S.IN_TRANSIT]: (b) => ({ type: "BOOKING_STATUS_CHANGED", title: "Trip started", body: `${b.bookingCode} is in transit. Your goods are on the way.` }),
        [S.DELIVERED]: (b) => ({ type: "BOOKING_STATUS_CHANGED", title: "Delivered", body: `All drop-offs for ${b.bookingCode} are done. Proof of delivery follows.` }),
        [S.COMPLETED]: (b) => ({ type: "BOOKING_STATUS_CHANGED", title: "Trip completed", body: `${b.bookingCode} is completed.` }),
        [S.CANCELLED]: (b) => ({ type: "BOOKING_CANCELLED", title: "Trip cancelled", body: `${b.bookingCode} was cancelled by VMG${b.cancelReason ? `: ${b.cancelReason}` : "."}` }),
  [S.REJECTED]: (b) => ({ type: "BOOKING_REJECTED", title: "Request rejected", body: `${b.bookingCode} was rejected${b.rejectionReason ? `: ${b.rejectionReason}` : "."}` }),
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
    const { type, ...content } = message;

    const users = await User.findMany({ where: { customerId: b.customerId, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
    await notify(users.map((u) => u.id), {
      type,
      ...content,
      data: { ...ref(b), customerId: b.customerId, status: b.status },
    });
  } catch (err) {
    console.warn(`[notify] Booking ${bookingId} customer notification failed: ${err.message}`);
  }
};

/* ====================== Trip events → driver ====================== */

// Driver-facing text per event (driver app).
const DRIVER_MESSAGES = {
  ASSIGNED: (b) => ({ type: "BOOKING_ASSIGNED", title: "New trip request", body: `${b.bookingCode} is assigned to you. Please accept or reject.` }),
  REASSIGNED: (b) => ({ type: "BOOKING_ASSIGNED", title: "Trip reassigned", body: `${b.bookingCode} was reassigned to another driver.` }),
  CANCELLED: (b) => ({ type: "BOOKING_CANCELLED", title: "Trip cancelled", body: `${b.bookingCode} was cancelled by VMG${b.cancelReason ? `: ${b.cancelReason}` : "."}` }),
  REMINDER: (b) => ({ type: "BOOKING_STATUS_CHANGED", title: "Trip waiting for your answer", body: `${b.bookingCode} is still waiting. Please accept or reject.` }),
  POD_REJECTED: (b, { reason, stop }) => ({ type: "POD_REJECTED", title: "Upload the POD again", body: `${b.bookingCode}${stop ? ` ${stop}` : ""}: ${reason}` }),
  POD_APPROVED: (b) => ({ type: "POD_APPROVED", title: "POD approved", body: `All PODs for ${b.bookingCode} are approved. The trip is completed.` }),
  POD_REMINDER: (b, { count }) => ({ type: "POD_REMINDER", title: "POD still missing", body: `${b.bookingCode}: upload the POD for ${count === 1 ? "1 drop-off" : `${count} drop-offs`}.` }),
};

/**
 * Tells a driver about a trip event (ASSIGNED | REASSIGNED | CANCELLED | REMINDER | POD_*). Call AFTER the change is committed.
 * Fire and forget: `notifyDriverTrip(driverId, "ASSIGNED", bookingId)` without await.
 * `extra`: { reason, stop } for POD_REJECTED, { count } for POD_REMINDER.
 */
const notifyDriverTrip = async (driverId, event, bookingId, extra = {}) => {
  try {
    const b = await loadBooking(bookingId);
    if (!b || !driverId) return;
    const message = DRIVER_MESSAGES[event]?.(b, extra);
    if (!message) return;
    const { type, ...content } = message;
    await notify([driverId], { type, ...content, data: ref(b) });
  } catch (err) {
    console.warn(`[notify] Driver ${driverId} notification failed: ${err.message}`);
  }
};

/* ====================== Customer onboarding → admin / customer ====================== */

const customerName = (c) => (c?.type === CUSTOMER_TYPES.COMPANY ? c.businessName : c?.fullName) || "a customer";

/** Active staff with a permission (default: those who dispatch trips): super admin + roles that have it. */
const staffIds = async (excludeUserId, permission = DISPATCH_PERMISSION) => {
  const users = await User.findMany({
    where: {
      deletedAt: null,
      status: "ACTIVE",
      ...(excludeUserId && { id: { not: excludeUserId } }),
      role: {
        isActive: true,
        OR: [{ slug: ROLE_SLUGS.SUPER_ADMIN }, { permissions: { some: { permission: { key: permission } } } }],
      },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
};

/** Tells admin panel staff a customer registration/resubmission is waiting for approval. */
const notifyCustomerPending = async (customerId) => {
  try {
    const c = await Customer.findUnique({
      where: { id: customerId },
      select: { id: true, type: true, businessName: true, fullName: true },
    });
    if (!c) return;
    await notify(await staffIds(), {
      type: "CUSTOMER_REGISTRATION_PENDING",
      title: "New customer registration",
      body: `${customerName(c)} is waiting for approval.`,
      data: { customerId: c.id },
      link: `/customers/approvals/${c.id}`,
    });
  } catch (err) {
    console.warn(`[notify] Customer ${customerId} pending notification failed: ${err.message}`);
  }
};

const customerLoginIds = async (customerId) => {
  const users = await User.findMany({ where: { customerId, deletedAt: null }, select: { id: true } });
  return users.map((u) => u.id);
};

/** Any message to all logins of a customer (e.g. a new invoice). Never throws. */
const notifyCustomer = async (customerId, message) => {
  try {
    await notify(await customerLoginIds(customerId), message);
  } catch (err) {
    console.warn(`[notify] Customer ${customerId} "${message.type}" failed: ${err.message}`);
  }
};

/** Tells the customer's login(s) their registration was approved. */
const notifyCustomerApproved = async (customerId) => {
  try {
    const c = await Customer.findUnique({
      where: { id: customerId },
      select: { id: true, customerCode: true, type: true, businessName: true, fullName: true },
    });
    if (!c) return;
    await notify(await customerLoginIds(c.id), {
      type: "CUSTOMER_APPROVED",
      title: "Account approved",
      body: `Your VMG customer account is active${c.customerCode ? ` (${c.customerCode})` : ""}. You can now book trips.`,
      data: { customerId: c.id, ...(c.customerCode && { customerCode: c.customerCode }) },
    });
  } catch (err) {
    console.warn(`[notify] Customer ${customerId} approved notification failed: ${err.message}`);
  }
};

/** Tells the customer's login(s) their registration was rejected and why. */
const notifyCustomerRejected = async (customerId, reason) => {
  try {
    const c = await Customer.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!c) return;
    await notify(await customerLoginIds(c.id), {
      type: "CUSTOMER_REJECTED",
      title: "Registration needs changes",
      body: reason ? `Your registration was rejected: ${reason}` : "Your registration was rejected. Update your details and resubmit.",
      data: { customerId: c.id },
    });
  } catch (err) {
    console.warn(`[notify] Customer ${customerId} rejected notification failed: ${err.message}`);
  }
};

/* ====================== Trip events → admin panel staff ====================== */

// Staff-facing text per event. `by` = the customer user or driver who did it.
const STAFF_MESSAGES = {
  NEW_TRIP: (b) => ({ type: "BOOKING_PENDING_REVIEW", title: "New booking received", body: `${b.bookingCode} from ${customerName(b.customer)}. Review and confirm the price.` }),
  CUSTOMER_EDITED: (b) => ({ type: "BOOKING_PENDING_REVIEW", title: "Booking edited by customer", body: `${customerName(b.customer)} changed ${b.bookingCode}. Check the details.` }),
  CUSTOMER_CANCELLED: (b) => ({ type: "BOOKING_CANCELLED", title: "Booking cancelled by customer", body: `${b.bookingCode}: ${b.cancelReason || "No reason given"}` }),
  DRIVER_ACCEPTED: (b, { by }) => ({ type: "BOOKING_STATUS_CHANGED", title: "Driver accepted a trip", body: `${by?.name ?? "The driver"} accepted ${b.bookingCode}.` }),
  DRIVER_DECLINED: (b, { by, reason }) => ({ type: "BOOKING_STATUS_CHANGED", title: "Driver declined a trip", body: `${by?.name ?? "The driver"} declined ${b.bookingCode}: ${reason}. Assign another driver.` }),
  TRIP_STARTED: (b, { by }) => ({ type: "BOOKING_STATUS_CHANGED", title: "Trip started", body: `${b.bookingCode} is in transit (${by?.name ?? "driver"}).` }),
  TRIP_DELIVERED: (b) => ({ type: "BOOKING_STATUS_CHANGED", title: "Trip delivered", body: `${b.bookingCode} is delivered. Proof of delivery is pending.` }),
  POD_SUBMITTED: (b, { by, stop }) => ({
    type: "POD_SUBMITTED",
    title: "POD to review",
    body: `${by?.name ?? "The driver"} uploaded the POD for ${b.bookingCode}${stop ? ` ${stop}` : ""}.`,
    permission: "pods.verify",
    link: `/pods/${b.id}`,
  }),
};

/**
 * Tells admin panel staff about a trip event. Call AFTER the change is committed.
 * Fire and forget: `notifyStaff("NEW_TRIP", bookingId, { by: user })` without await.
 * `by` (who did it) is not notified; `reason` is used by DRIVER_DECLINED.
 */
const notifyStaff = async (event, bookingId, { by, reason, stop } = {}) => {
  try {
    const b = await loadBooking(bookingId);
    if (!b) return;
    const message = STAFF_MESSAGES[event]?.(b, { by, reason, stop });
    if (!message) return;
    const { type, permission, link = `/orders/${b.id}`, ...content } = message;
    await notify(await staffIds(by?.id, permission), {
      type,
      ...content,
      data: { ...ref(b), customerId: b.customerId },
      link,
    });
  } catch (err) {
    console.warn(`[notify] Staff "${event}" notification failed: ${err.message}`);
  }
};

/* ====================== The bell (GET /api/notifications) ====================== */

const format = (n) => {
  const read = Boolean(n.isRead || n.readAt);
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    data: n.data,
    link: n.data?.link ?? null,
    read,
    isRead: read,
    readAt: n.readAt,
    createdAt: n.createdAt,
  };
};

const unreadCountOf = (userId) => Notification.count({ where: { userId, readAt: null } });

/**
 * The user's own notifications, newest first. meta.unread = badge count.
 * Read ones are left out (apps and web), so a notification goes away once read; ?unread=false returns the full history.
 */
const list = async (userId, q = {}) => {
  const { page, limit, skip } = getPagination(q);
  const where = { userId, ...(q.unread !== false && { readAt: null }) };
  const [rows, total, unread] = await Promise.all([
    Notification.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: limit }),
    Notification.count({ where }),
    unreadCountOf(userId),
  ]);
  return { items: rows.map(format), meta: { ...buildMeta(total, page, limit), unread } };
};

const unreadCount = async (userId) => ({ unread: await unreadCountOf(userId) });

const markRead = async (userId, id) => {
  const n = await Notification.findFirst({ where: { id: Number(id), userId } });
  if (!n) throw ApiError.notFound("Notification not found");
  if (n.readAt) return format(n);
  const updated = await Notification.update({
    where: { id: n.id },
    data: { isRead: true, readAt: new Date() },
  });
  streamService.refresh(userId); // other open tabs
  return format(updated);
};

const markAllRead = async (userId) => {
  const r = await Notification.updateMany({
    where: { userId, OR: [{ readAt: null }, { isRead: false }] },
    data: { isRead: true, readAt: new Date() },
  });
  if (r.count) streamService.refresh(userId);
  return { updated: r.count };
};

export {
  registerToken, removeToken, sendToUsers, notify,
  notifyBookingStatus, notifyDriverTrip, notifyStaff,
  notifyCustomerPending, notifyCustomerApproved, notifyCustomerRejected, notifyCustomer,
  list, unreadCount, markRead, markAllRead,
};