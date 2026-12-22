// Dispatch queue: worked out from bookings and their timeline, nothing extra is stored.
import { Booking, BookingEvent, Notification } from "../models/index.model.js";
import { ApiError } from "../utils/index.js";
import { BOOKING_STATUS as S, DECLINE_NOTE_PREFIX, DISPATCH_STATUS_LABELS, DISPATCH_TABS } from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as bookingService from "./booking.service.js";
import { notifyDriverTrip } from "./notification.service.js";

// Driver "reminder" notifications use BOOKING_STATUS_CHANGED (see notification.service.js).
const REMINDER_TYPE = "BOOKING_STATUS_CHANGED";

const MINUTE = 60000;

// A decline puts the trip back to CONFIRMED, and a new assignment moves it on to ASSIGNED.
// So a CONFIRMED trip with a decline on its timeline is one that still needs another driver.
const declined = { events: { some: { status: S.CONFIRMED, note: { startsWith: DECLINE_NOTE_PREFIX } } } };
const STATUS_WHERE = {
  unassigned: { status: S.CONFIRMED, NOT: declined },
  rejected: { status: S.CONFIRMED, ...declined },
  awaiting: { status: S.ASSIGNED },
  confirmed: { status: S.ACCEPTED },
};
const whereStatuses = (statuses) => ({ OR: statuses.map((s) => STATUS_WHERE[s]) });

/** byStatus = each queue status once; tabs = badges (a rejected trip shows under two tabs). */
const counts = async (where = {}) => {
  const statuses = Object.keys(STATUS_WHERE);
  const totals = await Promise.all(statuses.map((s) => Booking.count({ where: { AND: [where, STATUS_WHERE[s]] } })));
  const byStatus = Object.fromEntries(statuses.map((s, i) => [s, totals[i]]));
  const tabs = Object.fromEntries(Object.entries(DISPATCH_TABS).map(([tab, list]) => [tab, list.reduce((n, s) => n + byStatus[s], 0)]));
  return { tabs, byStatus };
};

/** Latest decline per booking id: who, why and how long after the assignment. */
const loadDeclines = async (ids) => {
  if (!ids.length) return new Map();
  const events = await BookingEvent.findMany({
    where: {
      bookingId: { in: ids },
      OR: [
        { status: S.CONFIRMED, note: { startsWith: DECLINE_NOTE_PREFIX } },
        { status: S.ASSIGNED, note: { startsWith: "Assigned to " } },
        { status: S.ASSIGNED, note: { startsWith: "Reassigned to " } },
      ],
    },
    orderBy: { id: "asc" },
  });
  const declines = new Map();
  const assignedAt = new Map();
  for (const e of events) {
    if (e.status === S.ASSIGNED) {
      assignedAt.set(e.bookingId, e.createdAt);
      continue;
    }
    const from = assignedAt.get(e.bookingId);
    declines.set(e.bookingId, {
      driverId: e.actorId,
      driverName: e.actorName,
      reason: e.note.slice(`${DECLINE_NOTE_PREFIX}${e.actorName}: `.length),
      rejectedAt: e.createdAt,
      afterMinutes: from ? Math.round((e.createdAt - from) / MINUTE) : null,
    });
  }
  return declines;
};

/** Last reminder per booking id, counting only reminders for the current assignment. */
const loadReminders = async (trips) => {
  if (!trips.length) return new Map();
  const rows = await Notification.findMany({
    where: {
      type: REMINDER_TYPE,
      userId: { in: trips.map((b) => b.driver.id) },
      createdAt: { gte: new Date(Math.min(...trips.map((b) => b.dates.assignedAt.getTime()))) },
    },
    orderBy: { id: "asc" },
    select: { userId: true, data: true, createdAt: true },
  });
  const reminders = new Map();
  for (const b of trips) {
    const last = rows.findLast((n) => n.userId === b.driver.id && n.data?.bookingId === b.id && n.createdAt >= b.dates.assignedAt);
    if (last) reminders.set(b.id, last.createdAt);
  }
  return reminders;
};

/** Formatted bookings -> the same bookings with a `dispatch` block for the queue table. */
const withDispatch = async (bookings) => {
  const waiting = bookings.filter((b) => b.status === S.ASSIGNED && b.driver);
  const [declines, reminders, hours] = await Promise.all([
    loadDeclines(bookings.filter((b) => b.status === S.CONFIRMED).map((b) => b.id)),
    loadReminders(waiting),
    settingService.get("trip.driver_reject_window_hours", 3),
  ]);
  return bookings.map((b) => {
    const rejection = declines.get(b.id) ?? null;
    let status = "unassigned";
    if (b.status === S.ACCEPTED) status = "confirmed";
    else if (b.status === S.ASSIGNED) status = "awaiting";
    else if (rejection) status = "rejected";

    let responseWindow = null;
    if (status === "awaiting") {
      const expiresAt = new Date(b.dates.assignedAt.getTime() + hours * 60 * MINUTE);
      const remainingMinutes = Math.max(0, Math.ceil((expiresAt - Date.now()) / MINUTE));
      responseWindow = { hours, expiresAt, remainingMinutes, expired: remainingMinutes === 0 };
    }
    return {
      ...b,
      dispatch: { status, statusLabel: DISPATCH_STATUS_LABELS[status], responseWindow, rejection, remindedAt: reminders.get(b.id) ?? null },
    };
  });
};

const list = async ({ tab = "all", status, ...q }) => {
  const filters = await bookingService.adminWhere(q);
  const where = { AND: [filters, whereStatuses(status ? [status] : DISPATCH_TABS[tab])] };
  const [{ items, meta }, { tabs, byStatus }] = await Promise.all([
    bookingService.paged(where, { sortBy: "loadingAt", sortOrder: "asc", ...q }), // next to load first
    counts(filters),
  ]);
  return { items: await withDispatch(items), meta: { ...meta, counts: tabs, statusCounts: byStatus } };
};

const getById = async (id) => {
  const b = await bookingService.getById(id);
  if (![S.CONFIRMED, S.ASSIGNED, S.ACCEPTED].includes(b.status)) {
    throw ApiError.badRequest(`${b.bookingCode} is not in the dispatch queue: its status is "${b.statusLabel}"`);
  }
  return (await withDispatch([b]))[0];
};

/** Nudges the driver to accept or reject. */
const remind = async (id) => {
  const trip = await getById(id);
  if (trip.dispatch.status !== "awaiting") throw ApiError.badRequest(`${trip.bookingCode} is not waiting for a driver's answer`);
  await notifyDriverTrip(trip.driver.id, "REMINDER", trip.id);
  return getById(id);
};

const assignConsole = async (body, user) => withDispatch(await bookingService.assignConsole(body, user));

export { list, counts, getById, remind, assignConsole };
