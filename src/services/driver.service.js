// Driver lists: the planner's assign dropdown (/drivers) and the Drivers page (/users?role=driver).
// Only drivers are returned, never other staff or customer logins.
import { User, Booking } from "../models/index.model.js";
import { getPagination, buildMeta, getSort } from "../utils/index.js";
import { BOOKING_STATUS as B, DRIVER_AVAILABILITY, ROLE_SLUGS } from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as bookingService from "./booking.service.js";

const OPEN = [B.ASSIGNED, B.ACCEPTED, B.IN_TRANSIT];
const drivers = { deletedAt: null, role: { slug: ROLE_SLUGS.DRIVER } };

// The three groups never overlap. A pending POD comes first: it blocks new trips.
// Drivers in none of them are inactive or blocked ("offline").
const AVAILABILITY_WHERE = {
  pod_pending: { driverBookings: { some: { status: B.DELIVERED } } },
  on_trip: { driverBookings: { some: { status: { in: OPEN } }, none: { status: B.DELIVERED } } },
  available: { status: "ACTIVE", driverBookings: { none: { status: { in: [...OPEN, B.DELIVERED] } } } },
};

/** Drivers per tab, plus all. */
const countByAvailability = async (where = drivers) => {
  const [all, ...rest] = await Promise.all([
    User.count({ where }),
    ...DRIVER_AVAILABILITY.map((a) => User.count({ where: { AND: [where, AVAILABILITY_WHERE[a]] } })),
  ]);
  return { all, ...Object.fromEntries(DRIVER_AVAILABILITY.map((a, i) => [a, rest[i]])) };
};

/** All drivers, whatever the filters: the cards above the Drivers list. */
const summary = async () => {
  const [counts, activeDrivers, oldest] = await Promise.all([
    countByAvailability(),
    User.count({ where: { ...drivers, status: "ACTIVE" } }),
    Booking.findFirst({
      where: { status: B.DELIVERED, driver: drivers },
      orderBy: { deliveredAt: "asc" },
      select: { bookingCode: true, driver: { select: { name: true } } },
    }),
  ]);
  return {
    activeDrivers,
    available: counts.available,
    onTrip: counts.on_trip,
    podPending: counts.pod_pending,
    firstPodPending: oldest && { driverName: oldest.driver.name, bookingCode: oldest.bookingCode },
  };
};

/** Adds trip details to driver rows (rows need id + status). */
const withTrips = async (rows) => {
  const driverId = { in: rows.map((d) => d.id) };
  const [trips, monthly, blockOnPod] = await Promise.all([
    Booking.findMany({
      where: { driverId, status: { in: [...OPEN, B.DELIVERED] } },
      select: { id: true, bookingCode: true, status: true, driverId: true, truckNo: true, loadingAt: true, deliveredAt: true },
      orderBy: { loadingAt: "asc" },
    }),
    Booking.groupBy({
      by: ["driverId"],
      where: { driverId, loadingAt: await bookingService.currentMonth(), status: { notIn: [B.CANCELLED, B.REJECTED] } },
      _count: { _all: true },
    }),
    settingService.get("pod.block_assignment_when_pending", true),
  ]);

  return rows.map((d) => {
    const mine = trips.filter((t) => t.driverId === d.id).map(({ driverId: _, ...t }) => t);
    const open = mine.filter((t) => t.status !== B.DELIVERED);
    const delivered = mine.filter((t) => t.status === B.DELIVERED);
    const currentTrip = open.find((t) => t.status === B.IN_TRANSIT) ?? open[0] ?? null; // else the next to load
    const pendingPodTrip = delivered[0] ?? null;

    let availability = "offline";
    if (pendingPodTrip) availability = "pod_pending";
    else if (currentTrip) availability = "on_trip";
    else if (d.status === "ACTIVE") availability = "available";

    // Same rules as POST /bookings/:id/assign
    let blockedReason = null;
    if (d.status !== "ACTIVE") blockedReason = `Driver account is ${d.status.toLowerCase()}`;
    else if (blockOnPod && delivered.length) blockedReason = `${delivered.length} trip${delivered.length === 1 ? "" : "s"} awaiting POD`;

    return {
      ...d,
      availability,
      truckNo: (currentTrip ?? pendingPodTrip)?.truckNo ?? null,
      currentTrip,
      pendingPodTrip,
      tripsThisMonth: monthly.find((m) => m.driverId === d.id)?._count._all ?? 0,
      openTrips: open.length,
      awaitingPod: delivered.length,
      canAssign: !blockedReason,
      blockedReason,
    };
  });
};

const plannerSelect = { id: true, name: true, phone: true, avatar: true, status: true };

const list = async (q, { select = plannerSelect, searchIn = ["name", "phone"], defaultSort = { name: "asc" } } = {}) => {
  const { page, limit, skip } = getPagination(q);
  const base = { ...drivers };
  if (q.status) base.status = q.status;
  if (q.search) base.OR = searchIn.map((field) => ({ [field]: { contains: q.search } }));
  const where = q.availability ? { AND: [base, AVAILABILITY_WHERE[q.availability]] } : base;

  const [rows, total, counts, cards] = await Promise.all([
    User.findMany({ where, select, orderBy: getSort(q, ["name", "email", "createdAt", "lastLoginAt"], defaultSort), skip, take: limit }),
    User.count({ where }),
    countByAvailability(base), // tab badges: every filter except availability
    summary(),
  ]);
  return { items: await withTrips(rows), meta: { ...buildMeta(total, page, limit), counts, summary: cards } };
};

export { list, summary, countByAvailability, withTrips };
