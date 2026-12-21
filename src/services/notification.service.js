// Push notifications (Firebase Cloud Messaging).
// Apps register their FCM token after login (POST /api/devices) and remove it on logout.
// Booking status changes made by VMG or the driver notify the customer's logins.
import messaging from "../config/firebase.js";
import { Booking, User, DeviceToken } from "../models/index.model.js";
import { BOOKING_STATUS as S } from "../constants/index.js";

// Must match the Android channel the customer app creates (notifications/channel id).
const ANDROID_CHANNEL_ID = "trip-updates";

// FCM errors that mean the token is dead (app uninstalled, data cleared...): delete it.
const DEAD_TOKEN_ERRORS = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/* ====================== Device tokens ====================== */

/** Saves this install's token for the user. A token moves to the latest user who logs in on that phone. */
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

/* ====================== Sending ====================== */

/**
 * Sends one notification to every registered device of these users.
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
      // FCM data values must be strings.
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
    const b = await Booking.findUnique({
      where: { id: bookingId },
      select: { id: true, bookingCode: true, customerId: true, status: true, cancelReason: true, rejectionReason: true },
    });
    const message = b && BOOKING_MESSAGES[b.status]?.(b);
    if (!message) return;

    const users = await User.findMany({ where: { customerId: b.customerId, deletedAt: null, status: "ACTIVE" }, select: { id: true } });
    await sendToUsers(users.map((u) => u.id), {
      ...message,
      data: { type: "BOOKING_STATUS", bookingId: b.id, status: b.status },
    });
  } catch (err) {
    console.warn(`[push] Booking ${bookingId} notification failed: ${err.message}`);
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
    const b = await Booking.findUnique({ where: { id: bookingId }, select: { id: true, bookingCode: true, cancelReason: true } });
    if (!b || !driverId) return;
    await sendToUsers([driverId], {
      ...DRIVER_MESSAGES[event](b),
      data: { type: `TRIP_${event}`, bookingId: b.id },
    });
  } catch (err) {
    console.warn(`[push] Driver ${driverId} notification failed: ${err.message}`);
  }
};

export { registerToken, removeToken, sendToUsers, notifyBookingStatus, notifyDriverTrip };
