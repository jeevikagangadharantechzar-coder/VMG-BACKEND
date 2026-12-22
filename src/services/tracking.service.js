// Live tracking: the driver app sends GPS points while a trip is running (Start trip -> Deliver).
// Planners see every running trip on the map; customers see only their own.
import { Booking, TripLocation } from "../models/index.model.js";
import { ApiError } from "../utils/index.js";
import { hasPermission, isStaff } from "../middlewares/auth.middleware.js";
import { BOOKING_STATUS as S } from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as bookingService from "./booking.service.js";
import * as streamService from "./stream.service.js";

const MINUTE = 60_000;
const CLOCK_SKEW_MS = 2 * MINUTE; // phone clocks are never exact
const MAX_PATH_POINTS = 1000;     // enough to draw a line, small enough to send

const canTrack = (user) => isStaff(user) && hasPermission(user, "trips.track");

const formatPosition = (p, liveMinutes) => {
  const minutesAgo = Math.max(0, Math.floor((Date.now() - p.recordedAt) / MINUTE));
  return {
    latitude: Number(p.latitude),
    longitude: Number(p.longitude),
    accuracy: p.accuracy,
    speedKmh: p.speed === null ? null : Math.round(p.speed * 3.6),
    heading: p.heading,
    recordedAt: p.recordedAt,
    minutesAgo,
    isLive: minutesAgo < liveMinutes,
  };
};

/** Latest position per booking id. */
const latestPositions = async (ids) => {
  if (!ids.length) return new Map();
  const [newest, liveMinutes] = await Promise.all([
    TripLocation.groupBy({ by: ["bookingId"], where: { bookingId: { in: ids } }, _max: { recordedAt: true } }),
    settingService.get("tracking.live_minutes", 5),
  ]);
  if (!newest.length) return new Map();
  const rows = await TripLocation.findMany({
    where: { OR: newest.map((n) => ({ bookingId: n.bookingId, recordedAt: n._max.recordedAt })) },
  });
  return new Map(rows.map((p) => [p.bookingId, formatPosition(p, liveMinutes)]));
};

/* ====================== Driver app ====================== */

/**
 * Saves GPS points of the driver's own running trip. Points saved on the phone without signal may arrive after
 * delivery: they are accepted if they were recorded during the trip. Other points are ignored, not refused, so
 * one bad point cannot block the phone's queue.
 */
const record = async (driverId, id, points) => {
  const b = await Booking.findFirst({
    where: { id, driverId },
    select: { id: true, status: true, startedAt: true, deliveredAt: true },
  });
  if (!b) throw ApiError.notFound("Trip not found");
  if (!b.startedAt) throw ApiError.badRequest("Start the trip before sending its location");

  const from = b.startedAt.getTime() - CLOCK_SKEW_MS;
  const to = (b.deliveredAt?.getTime() ?? Date.now()) + CLOCK_SKEW_MS;
  const valid = points.filter((p) => p.recordedAt >= from && p.recordedAt <= to);
  if (valid.length) {
    await TripLocation.createMany({ data: valid.map((p) => ({ ...p, bookingId: b.id })), skipDuplicates: true });
  }

  const running = b.status === S.IN_TRANSIT;
  if (running && valid.length) {
    const position = (await latestPositions([b.id])).get(b.id);
    streamService.broadcast("location", { bookingId: b.id, position }, canTrack);
  }
  return {
    accepted: valid.length,
    ignored: points.length - valid.length,
    keepTracking: running, // false: the trip is over, stop the GPS
    intervalSeconds: await settingService.get("tracking.interval_seconds", 20),
  };
};

/* ====================== Admin web ====================== */

/** Running trips with their latest position (null until the phone sends one). */
const list = async (q) => {
  const filters = await bookingService.adminWhere(q);
  const { items, meta } = await bookingService.paged(
    { AND: [filters, { status: S.IN_TRANSIT }] },
    { sortBy: "loadingAt", sortOrder: "asc", ...q },
    { forDriver: true } // no prices on the map page
  );
  const positions = await latestPositions(items.map((b) => b.id));
  return { items: items.map((b) => ({ ...b, position: positions.get(b.id) ?? null })), meta };
};

/** One started trip (running or finished) with the path it travelled. */
const getById = async (id) => {
  const b = await bookingService.getForMap(id);
  if (!b.dates.startedAt) throw ApiError.badRequest(`${b.bookingCode} has not started yet`);
  const [positions, points] = await Promise.all([
    latestPositions([b.id]),
    TripLocation.findMany({
      where: { bookingId: b.id },
      orderBy: { recordedAt: "asc" },
      select: { latitude: true, longitude: true, recordedAt: true },
    }),
  ]);
  // Long trips: keep evenly spaced points, and always the last one.
  const step = Math.ceil(points.length / MAX_PATH_POINTS) || 1;
  const path = points
    .filter((_, i) => i % step === 0 || i === points.length - 1)
    .map((p) => ({ latitude: Number(p.latitude), longitude: Number(p.longitude), recordedAt: p.recordedAt }));
  return { ...b, position: positions.get(b.id) ?? null, path };
};

/* ====================== Customer app ====================== */

/** Where the customer's own trip is. The position is shared only while the trip is running. */
const myTrip = async (customerId, id) => {
  const b = await Booking.findFirst({ where: { id, customerId }, select: { id: true, bookingCode: true, status: true } });
  if (!b) throw ApiError.notFound("Booking not found");
  const running = b.status === S.IN_TRANSIT;
  return {
    bookingId: b.id,
    bookingCode: b.bookingCode,
    status: b.status,
    isTracking: running,
    position: running ? (await latestPositions([b.id])).get(b.id) ?? null : null,
    intervalSeconds: await settingService.get("tracking.interval_seconds", 20), // how often to ask again
  };
};

/* ====================== Clean-up ====================== */

/** Deletes travel history older than tracking.keep_days. */
const removeOld = async () => {
  const days = Number(await settingService.get("tracking.keep_days", 90));
  if (!(days > 0)) return 0;
  return (await TripLocation.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - days * 24 * 60 * MINUTE) } } })).count;
};

export { record, list, getById, myTrip, removeOld };
