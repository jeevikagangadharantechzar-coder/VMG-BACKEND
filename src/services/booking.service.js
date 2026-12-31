// Booking workflow (customer app -> planner -> driver):
// PENDING_REVIEW -> CONFIRMED (price + trip type) -> ASSIGNED (driver & truck) -> ACCEPTED (driver)
//   -> IN_TRANSIT -> DELIVERED (awaiting POD) -> COMPLETED.   Side exits: REJECTED, CANCELLED.
import { prisma, Booking, Customer, User, Truck } from "../models/index.model.js";
import { ApiError, getPagination, buildMeta, getSort } from "../utils/index.js";
import {
  BOOKING_STATUS as S, BOOKING_STATUS_LABELS, OPEN_STATUSES, STATUS_GROUPS, CUSTOMER_CANCELLABLE, ADMIN_CANCELLABLE,
  ADMIN_EDITABLE, DECLINE_NOTE_PREFIX, PROGRESS_STEPS, STATUS_ORDER, CUSTOMER_STATUS, CUSTOMER_TYPES, ROLE_SLUGS,
} from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as locationService from "./location.service.js";
import * as truckService from "./truck.service.js";
import { notifyBookingStatus, notifyDriverTrip, notifyStaff } from "./notification.service.js";

/* ====================== Helpers ====================== */

const num = (d) => (d === null || d === undefined ? null : Number(d));
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const titleCase = (v = "") => v.toLowerCase().replace(/(^|[\s_])\w/g, (m) => m.toUpperCase()).replace(/_/g, " ");
const customerName = (c) => (c.type === CUSTOMER_TYPES.COMPANY ? c.businessName : c.fullName);

/** "Monthly, 60 days credit" / "Single (pay per trip)" */
const billingLabel = (cycle, days) =>
  cycle === "SINGLE" ? "Single (pay per trip)" : `${titleCase(cycle)}${days ? `, ${days} days credit` : ""}`;

/** UTC offset of a time zone in minutes, e.g. Asia/Kuala_Lumpur -> 480. */
const tzOffsetMinutes = (tz, at = new Date()) => {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
};
const timezone = () => settingService.get("general.timezone", "Asia/Kuala_Lumpur");
/** Start of a local calendar day (YYYY-MM-DD) in the app time zone, as a UTC Date. */
const localDayStart = (ymd, tz) => {
  const utc = new Date(`${ymd}T00:00:00Z`);
  return new Date(utc.getTime() - tzOffsetMinutes(tz, utc) * 60000);
};
const thisMonthRange = (tz) => {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" }).format(new Date()).split("-").map(Number);
  const pad = (n) => String(n).padStart(2, "0");
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { gte: localDayStart(`${y}-${pad(m)}-01`, tz), lt: localDayStart(next, tz) };
};

/** This calendar month in the app time zone, as a Prisma date filter. */
const currentMonth = async () => thisMonthRange(await timezone());

const actorOf = (user) => (user ? { actorId: user.id, actorName: user.name, actorRole: user.role?.slug ?? null } : {});

/* ====================== Formatting ====================== */

const stopsInclude = { stops: { orderBy: [{ type: "desc" }, { sequence: "asc" }] } }; // PICKUP before DROPOFF
const include = {
  routes: { orderBy: { sequence: "asc" }, include: stopsInclude },
  customer: { select: { id: true, customerCode: true, type: true, businessName: true, fullName: true, branchName: true, primaryPhone: true, profilePicture: true } },
  driver: { select: { id: true, name: true, phone: true, avatar: true } },
  truck: { select: { id: true, type: true, capacityTonnes: true } },
};
const detailInclude = { ...include, events: { orderBy: { id: "asc" } } };

const formatStop = (s) => ({
  id: s.id,
  type: s.type,
  sequence: s.sequence,
  label: `${s.type === "PICKUP" ? "Pickup" : "Drop-off"} ${s.sequence}`,
  locationName: s.locationName,
  address: s.address,
  city: s.city,
  state: s.state,
  postalCode: s.postalCode,
  latitude: num(s.latitude),
  longitude: num(s.longitude),
  contactName: s.contactName,
  contactPhone: s.contactPhone,
  completedAt: s.completedAt,
});

const formatRoute = (r) => {
  const pickups = r.stops.filter((s) => s.type === "PICKUP").map(formatStop);
  const dropoffs = r.stops.filter((s) => s.type === "DROPOFF").map(formatStop);
  return {
    id: r.id,
    sequence: r.sequence,
    label: `Route ${r.sequence}`,
    summary: `${plural(pickups.length, "pickup")} · ${plural(dropoffs.length, "drop-off")}`, // "2 pickups · 1 drop-off"
    pickups,
    dropoffs,
  };
};

/** First pickup + last drop-off: the "Taiping, Perak -> Shah Alam, Selangor" card. */
const endpoints = (routes) => {
  const first = routes[0]?.pickups[0];
  const lastRoute = routes[routes.length - 1];
  const last = lastRoute?.dropoffs[lastRoute.dropoffs.length - 1];
  const point = (s) => s && { title: `${titleCase(s.city)}, ${titleCase(s.state)}`, subtitle: s.locationName || s.address, city: s.city, state: s.state };
  return { from: point(first), to: point(last) };
};

/** "What happens next" steps with done / current / upcoming. */
const progress = (b) => {
  let reached = b.status;
  const closed = b.status === S.CANCELLED || b.status === S.REJECTED;
  if (closed) {
    // Last real stage reached before it was closed (from the history, if loaded).
    const hist = (b.events || []).map((e) => e.status).filter((st) => STATUS_ORDER.includes(st));
    reached = hist[hist.length - 1] ?? S.PENDING_REVIEW;
  }
  const at = STATUS_ORDER.indexOf(reached);
  let currentGiven = false;
  return PROGRESS_STEPS.map(({ key, title, description, doneAt }) => {
    const done = at >= STATUS_ORDER.indexOf(doneAt);
    let state = done ? "done" : "upcoming";
    if (!done && !currentGiven) {
      state = closed ? b.status.toLowerCase() : "current";
      currentGiven = true;
    }
    return { key, title, description, state };
  });
};

/** Drivers must not see the price, which confirm() writes as "Confirmed: One Way, MYR 1500.00". */
const hidePrice = (note) => note?.replace(/^((?:Confirmed|Price updated): .*), \S+ \d+\.\d{2}$/, "$1") ?? null;

const format = (b, { forDriver = false } = {}) => {
  const routes = (b.routes || []).map(formatRoute);
  const stopCount = routes.reduce((n, r) => n + r.pickups.length + r.dropoffs.length, 0);
  const out = {
    id: b.id,
    bookingCode: b.bookingCode,
    status: b.status,
    statusLabel: BOOKING_STATUS_LABELS[b.status],
    source: b.source,
    customer: b.customer && {
      id: b.customer.id,
      customerCode: b.customer.customerCode,
      displayName: customerName(b.customer),
      branchName: b.customer.branchName,
      phone: b.customer.primaryPhone,
      profilePicture: b.customer.profilePicture,
    },
    loadingAt: b.loadingAt,
    load: { tonnage: num(b.tonnage), goodsType: b.goodsType, manpower: b.manpower },
    notes: b.notes,
    counts: { routes: routes.length, stops: stopCount, label: `${plural(routes.length, "route")} · ${plural(stopCount, "stop")}` },
    ...endpoints(routes),
    routes,
    billing: { billingCycle: b.billingCycle, creditTermsDays: b.creditTermsDays, currency: b.currency, label: billingLabel(b.billingCycle, b.creditTermsDays) },
    tripType: b.tripType,
    tripTypeLabel: b.tripType ? titleCase(b.tripType) : null,
    pricing: forDriver ? undefined : { price: num(b.price), currency: b.currency, plannerNote: b.plannerNote },
    driver: b.driver ? { id: b.driver.id, name: b.driver.name, phone: b.driver.phone, avatar: b.driver.avatar } : null,
    truckNo: b.truckNo,
    truck: b.truck ? { id: b.truck.id, truckNo: b.truckNo, type: b.truck.type, capacityTonnes: num(b.truck.capacityTonnes) } : null,
    cancelReason: b.cancelReason,
    rejectionReason: b.rejectionReason,
    dates: {
      createdAt: b.createdAt,
      confirmedAt: b.confirmedAt,
      assignedAt: b.assignedAt,
      acceptedAt: b.acceptedAt,
      startedAt: b.startedAt,
      deliveredAt: b.deliveredAt,
      completedAt: b.completedAt,
      cancelledAt: b.cancelledAt,
      rejectedAt: b.rejectedAt,
    },
    progress: progress(b),
  };
  if (b.events) {
    out.timeline = b.events.map((e) => ({
      status: e.status,
      statusLabel: BOOKING_STATUS_LABELS[e.status],
      note: forDriver ? hidePrice(e.note) : e.note,
      by: e.actorName ? { id: e.actorId, name: e.actorName, role: e.actorRole } : null,
      at: e.createdAt,
    }));
  }
  return out;
};

/* ====================== Validation against settings ====================== */

const assertInList = async (key, fallback, value, label) => {
  const allowed = (await settingService.get(key, fallback)).map((v) => String(v).toUpperCase());
  if (!allowed.includes(value)) throw ApiError.badRequest(`${label} must be one of: ${allowed.join(", ")}`);
};

/** Checks limits from settings and resolves savedLocationId -> address. Returns plain route data. */
const prepareBody = async (customerId, body, { checkLeadTime }) => {
  const [maxRoutes, maxStops, maxTonnage, maxManpower, leadMinutes] = await Promise.all([
    settingService.get("booking.max_routes", 10),
    settingService.get("booking.max_stops_per_route", 10),
    settingService.get("booking.max_tonnage", 100),
    settingService.get("booking.max_manpower", 20),
    settingService.get("booking.min_lead_minutes", 60),
  ]);

  const errors = [];
  if (body.routes.length > maxRoutes) errors.push({ field: "body.routes", message: `At most ${maxRoutes} routes per booking` });
  body.routes.forEach((r, i) => {
    if (r.pickups.length > maxStops) errors.push({ field: `body.routes.${i}.pickups`, message: `At most ${maxStops} pickups per route` });
    if (r.dropoffs.length > maxStops) errors.push({ field: `body.routes.${i}.dropoffs`, message: `At most ${maxStops} drop-offs per route` });
  });
  if (body.load.tonnage > maxTonnage) errors.push({ field: "body.load.tonnage", message: `Estimated tonnage cannot exceed ${maxTonnage}` });
  if (body.load.manpower > maxManpower) errors.push({ field: "body.load.manpower", message: `Manpower cannot exceed ${maxManpower}` });
  if (checkLeadTime && body.loadingAt.getTime() < Date.now() + leadMinutes * 60000) {
    errors.push({ field: "body.loadingAt", message: `Loading time must be at least ${leadMinutes} minutes from now` });
  }
  if (errors.length) throw ApiError.badRequest("Validation failed", errors);

  await assertInList("trip.goods_types", ["LOOSE", "PALLET", "BAG"], body.load.goodsType, "Goods type");

  const all = body.routes.flatMap((r) => [...r.pickups, ...r.dropoffs]);
  const saved = await locationService.findManyOwn(customerId, [...new Set(all.map((s) => s.savedLocationId).filter(Boolean))]);
  const resolve = (s) => {
    const base = s.savedLocationId ? saved.get(s.savedLocationId) : {};
    const out = {};
    for (const f of locationService.STOP_FIELDS) out[f] = s[f] ?? base[f] ?? null;
    return out;
  };
  return body.routes.map((r) => ({ pickups: r.pickups.map(resolve), dropoffs: r.dropoffs.map(resolve) }));
};

/** Nested create for routes + stops. */
const routesCreate = (routes) => ({
  create: routes.map((r, i) => ({
    sequence: i + 1,
    stops: {
      create: [
        ...r.pickups.map((s, j) => ({ ...s, type: "PICKUP", sequence: j + 1 })),
        ...r.dropoffs.map((s, j) => ({ ...s, type: "DROPOFF", sequence: j + 1 })),
      ],
    },
  })),
});

/* ====================== Booking ID ====================== */

// How many of the latest bookings with the prefix are checked for the highest number.
const CODE_LOOKBACK = 50;

/** Highest number among codes like "<prefix>00042" (other codes are ignored); 0 when none. */
const highestCodeNumber = (codes, prefix) =>
  codes.reduce((max, code) => {
    const rest = code.slice(prefix.length);
    return /^\d+$/.test(rest) ? Math.max(max, Number(rest)) : max;
  }, 0);

/**
 * Next booking ID, e.g. "TRP-00043".
 *
 * Codes are not compared as text: after the "Booking ID number length"
 * setting grows, "TRP-99999" sorts after "TRP-100000" and the same number
 * would be handed out again. Numbers only ever go up, so the highest one is
 * among the most recently created bookings with this prefix (by id).
 */
const nextBookingCode = async (tx) => {
  const prefix = await settingService.get("booking.code_prefix", "TRP-");
  const digits = await settingService.get("booking.code_digits", 5);
  const recent = await tx.booking.findMany({
    where: { bookingCode: { startsWith: prefix } },
    orderBy: { id: "desc" },
    take: CODE_LOOKBACK,
    select: { bookingCode: true },
  });
  const n = highestCodeNumber(recent.map((b) => b.bookingCode), prefix) + 1;
  return `${prefix}${String(n).padStart(digits, "0")}`;
};

/** Retries if two bookings grabbed the same code at the same moment. */
const withCodeRetry = async (fn, tries = 3) => {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (e.code !== "P2002" || i >= tries) throw e;
    }
  }
};

const createBooking = async ({ customer, body, routes, user, source, extra = {} }) =>
  withCodeRetry(() =>
    prisma.$transaction(async (tx) => {
      const status = extra.status ?? S.PENDING_REVIEW;
      const b = await tx.booking.create({
        data: {
          bookingCode: await nextBookingCode(tx),
          customerId: customer.id,
          source,
          loadingAt: body.loadingAt,
          tonnage: body.load.tonnage,
          goodsType: body.load.goodsType,
          manpower: body.load.manpower,
          notes: body.notes,
          billingCycle: customer.billingCycle,
          creditTermsDays: customer.creditTermsDays,
          currency: customer.currency,
          createdBy: user.id,
          ...extra,
          status,
          routes: routesCreate(routes),
          events: {
            create: [
              { status: S.PENDING_REVIEW, note: source === "ADMIN" ? "Trip created by VMG" : "Booking submitted", ...actorOf(user) },
              ...(status === S.CONFIRMED ? [{ status, note: "Price and trip type set", ...actorOf(user) }] : []),
            ],
          },
        },
        select: { id: true },
      });
      await locationService.rememberStops(tx, customer.id, routes.flatMap((r) => [...r.pickups, ...r.dropoffs]));
      return b.id;
    })
  );

/* ====================== Loading + status changes ====================== */

/** inc = false loads the bare row (for status checks). */
const load = async (where, inc = detailInclude) => {
  const b = await Booking.findFirst({ where, ...(inc ? { include: inc } : {}) });
  if (!b) throw ApiError.notFound("Booking not found");
  return b;
};

const assertStatus = (b, allowed, action) => {
  if (!allowed.includes(b.status)) {
    throw ApiError.badRequest(`Cannot ${action}: booking status is "${BOOKING_STATUS_LABELS[b.status]}"`);
  }
};

/**
 * Changes status only if it is still one of `from` (safe against two people acting at once)
 * and writes a timeline event.
 */
const transition = async (id, from, data, event, tx = prisma, extraWhere = {}) => {
  const r = await tx.booking.updateMany({ where: { id, status: { in: from }, ...extraWhere }, data });
  if (!r.count) throw ApiError.conflict("This booking was just updated by someone else. Refresh and try again");
  await tx.bookingEvent.create({ data: { bookingId: id, ...event } });
};

const replaceRoutes = async (tx, id, routes) => {
  await tx.bookingRoute.deleteMany({ where: { bookingId: id } });
  await tx.booking.update({ where: { id }, data: { routes: routesCreate(routes) } });
};

/* ====================== Customer app ====================== */

const activeCustomer = async (customerId) => {
  const c = await Customer.findFirst({ where: { id: customerId, deletedAt: null } });
  if (!c) throw ApiError.notFound("Customer not found");
  return c;
};

const bookingBlockReason = (c) =>
  ({
    [CUSTOMER_STATUS.PENDING_APPROVAL]: "Your account is under review. You can book once VMG approves it",
    [CUSTOMER_STATUS.REJECTED]: "Your registration was rejected. Update your details and resubmit",
    [CUSTOMER_STATUS.INACTIVE]: "Your account is inactive. Please contact VMG",
  })[c.status] ?? null;

/** Everything the New booking form needs (dropdowns, limits, billing for the Review screen). */
const options = async (customerId) => {
  const c = await activeCustomer(customerId);
  const [goodsTypes, maxRoutes, maxStops, maxTonnage, maxManpower, leadMinutes] = await Promise.all([
    settingService.get("trip.goods_types", ["LOOSE", "PALLET", "BAG"]),
    settingService.get("booking.max_routes", 10),
    settingService.get("booking.max_stops_per_route", 10),
    settingService.get("booking.max_tonnage", 100),
    settingService.get("booking.max_manpower", 20),
    settingService.get("booking.min_lead_minutes", 60),
  ]);
  return {
    canBook: c.status === CUSTOMER_STATUS.ACTIVE,
    blockedReason: bookingBlockReason(c),
    goodsTypes: goodsTypes.map((v) => ({ value: v, label: titleCase(v) })),
    limits: { maxRoutes, maxStopsPerRoute: maxStops, maxTonnage, maxManpower, minLeadMinutes: leadMinutes, earliestLoadingAt: new Date(Date.now() + leadMinutes * 60000) },
    billing: { billingCycle: c.billingCycle, creditTermsDays: c.creditTermsDays, currency: c.currency, label: billingLabel(c.billingCycle, c.creditTermsDays) },
    defaults: { tonnage: 1, goodsType: goodsTypes[0] ?? null, manpower: 0 },
  };
};

/** Customer home: greeting, 3 stat tiles, active trip card. */
const home = async (customerId, user) => {
  const c = await activeCustomer(customerId);
  const month = await currentMonth();
  const mine = { customerId };
  const [tripsThisMonth, awaitingPod, openCount, active] = await Promise.all([
    Booking.count({ where: { ...mine, loadingAt: month, status: { notIn: [S.CANCELLED, S.REJECTED] } } }),
    Booking.count({ where: { ...mine, status: S.DELIVERED } }),
    Booking.count({ where: { ...mine, status: { in: OPEN_STATUSES } } }),
    Booking.findMany({ where: { ...mine, status: { in: OPEN_STATUSES } }, include, orderBy: { loadingAt: "asc" }, take: 20 }),
  ]);
  // In transit first, then the next one to load.
  const rank = (b) => (b.status === S.IN_TRANSIT ? 0 : 1);
  active.sort((a, b) => rank(a) - rank(b) || a.loadingAt - b.loadingAt);
  return {
    greetingName: user.name, // "Good morning, Chuan Sin"
    customer: { id: c.id, customerCode: c.customerCode, displayName: customerName(c), status: c.status, canBook: c.status === CUSTOMER_STATUS.ACTIVE, blockedReason: bookingBlockReason(c) },
    stats: { tripsThisMonth, awaitingPod, unpaidInvoices: 0 }, // invoices module not built yet
    activeTrip: active[0] ? format(active[0]) : null,
    activeTripCount: openCount,
  };
};

const listWhere = (base, q) => {
  const where = { ...base };
  if (q.status?.length) where.status = { in: q.status };
  else if (q.group) where.status = { in: STATUS_GROUPS[q.group] };
  if (q.search) {
    where.OR = [
      { bookingCode: { contains: q.search } },
      { truckNo: { contains: q.search } },
      { routes: { some: { stops: { some: { OR: [{ city: { contains: q.search } }, { locationName: { contains: q.search } }, { address: { contains: q.search } }] } } } } },
    ];
  }
  return where;
};

const SORTABLE = ["loadingAt", "createdAt", "bookingCode", "status"];

const paged = async (where, q, opts) => {
  const { page, limit, skip } = getPagination(q);
  const [rows, total] = await Promise.all([
    Booking.findMany({ where, include, orderBy: getSort(q, SORTABLE, { loadingAt: "desc" }), skip, take: limit }),
    Booking.count({ where }),
  ]);
  return { items: rows.map((b) => format(b, opts)), meta: buildMeta(total, page, limit) };
};

const myList = (customerId, q) => paged(listWhere({ customerId }, q), q);

const myGet = async (customerId, id) => format(await load({ id: Number(id), customerId }));

const create = async (customerId, body, user) => {
  const customer = await activeCustomer(customerId);
  const reason = bookingBlockReason(customer);
  if (reason) throw ApiError.forbidden(reason);
  const routes = await prepareBody(customerId, body, { checkLeadTime: true });
  const id = await createBooking({ customer, body, routes, user, source: "CUSTOMER_APP" });
  notifyStaff("NEW_TRIP", id, { by: user }); // admin panel (not awaited)
  return format(await load({ id }));
};

/** Customer can change the booking only while the planner has not reviewed it. */
const myUpdate = async (customerId, id, body, user) => {
  const b = await load({ id: Number(id), customerId }, false);
  assertStatus(b, [S.PENDING_REVIEW], "edit");
  const routes = await prepareBody(customerId, body, { checkLeadTime: true });
  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: b.id },
      data: { loadingAt: body.loadingAt, tonnage: body.load.tonnage, goodsType: body.load.goodsType, manpower: body.load.manpower, notes: body.notes },
    });
    await replaceRoutes(tx, b.id, routes);
    await tx.bookingEvent.create({ data: { bookingId: b.id, status: b.status, note: "Booking edited by customer", ...actorOf(user) } });
    await locationService.rememberStops(tx, customerId, routes.flatMap((r) => [...r.pickups, ...r.dropoffs]));
  });
  notifyStaff("CUSTOMER_EDITED", b.id, { by: user });
  return format(await load({ id: b.id }));
};

const myCancel = async (customerId, id, reason, user) => {
  const b = await load({ id: Number(id), customerId }, false);
  assertStatus(b, CUSTOMER_CANCELLABLE, "cancel");
  await prisma.$transaction((tx) =>
    transition(b.id, CUSTOMER_CANCELLABLE, { status: S.CANCELLED, cancelledAt: new Date(), cancelledBy: user.id, cancelReason: reason ?? "Cancelled by customer" },
      { status: S.CANCELLED, note: reason ?? "Cancelled by customer", ...actorOf(user) }, tx)
  );
  notifyStaff("CUSTOMER_CANCELLED", b.id, { by: user });
  if (b.driverId) notifyDriverTrip(b.driverId, "CANCELLED", b.id);
  return format(await load({ id: b.id }));
};

/* ====================== Admin web (Trips) ====================== */

/** Filters shared by the Trips page and the dispatch queue. */
const adminWhere = async (q) => {
  const base = {};
  if (q.customerId) base.customerId = q.customerId;
  if (q.driverId) base.driverId = q.driverId;
  if (q.source) base.source = q.source;
  if (q.from || q.to) {
    const tz = await timezone();
    base.loadingAt = {};
    if (q.from) base.loadingAt.gte = localDayStart(q.from, tz);
    if (q.to) base.loadingAt.lt = new Date(localDayStart(q.to, tz).getTime() + 86400000);
  }
  const where = listWhere(base, q);
  if (q.search) {
    where.OR.push(
      { customer: { businessName: { contains: q.search } } },
      { customer: { fullName: { contains: q.search } } },
      { customer: { customerCode: { contains: q.search } } }
    );
  }
  return where;
};

/** Bookings per status, plus ALL. */
const countByStatus = async (where = {}) => {
  const grouped = await Booking.groupBy({ by: ["status"], where, _count: { _all: true } });
  const counts = Object.fromEntries(Object.values(S).map((st) => [st, 0]));
  grouped.forEach((g) => { counts[g.status] = g._count._all; });
  counts.ALL = Object.values(counts).reduce((a, n) => a + n, 0);
  return counts;
};

const list = async (q) => {
  const where = await adminWhere(q);
  // Tab badges: count per status with every filter except status.
  const { status, ...countWhere } = where;
  const [result, counts] = await Promise.all([paged(where, q), countByStatus(countWhere)]);
  return { items: result.items, meta: { ...result.meta, counts } };
};

const getById = async (id) => format(await load({ id: Number(id) }));

/** Trip details without prices, for the live tracking page. */
const getForMap = async (id) => format(await load({ id: Number(id) }, include), { forDriver: true });

/** "New trip" from the customer detail page. With tripType + price it starts CONFIRMED. */
const adminCreate = async (body, user) => {
  const customer = await activeCustomer(body.customerId);
  if (customer.status !== CUSTOMER_STATUS.ACTIVE) throw ApiError.badRequest("Trips can only be created for active customers");
  const routes = await prepareBody(customer.id, body, { checkLeadTime: false });
  const priced = body.tripType !== undefined && body.price !== undefined;
  if ((body.tripType !== undefined) !== (body.price !== undefined)) throw ApiError.badRequest("Send tripType and price together");
  if (priced) await assertInList("trip.trip_types", ["ONE_WAY", "TWO_WAY", "CONSOLE"], body.tripType, "Trip type");
  const extra = priced
    ? { status: S.CONFIRMED, tripType: body.tripType, price: body.price, plannerNote: body.plannerNote, confirmedAt: new Date(), confirmedBy: user.id }
    : { plannerNote: body.plannerNote };
  const id = await createBooking({ customer, body, routes, user, source: "ADMIN", extra });
  return format(await load({ id }));
};

/** Planner edits routes / load / schedule until the driver starts. */
const adminUpdate = async (id, body, user) => {
  const b = await load({ id: Number(id) }, false);
  assertStatus(b, ADMIN_EDITABLE, "edit");
  const routes = await prepareBody(b.customerId, body, { checkLeadTime: false });
  if (b.truckId) truckService.assertCapacity(await Truck.findUnique({ where: { id: b.truckId } }), body.load.tonnage);
  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: b.id },
      data: { loadingAt: body.loadingAt, tonnage: body.load.tonnage, goodsType: body.load.goodsType, manpower: body.load.manpower, notes: body.notes },
    });
    await replaceRoutes(tx, b.id, routes);
    await tx.bookingEvent.create({ data: { bookingId: b.id, status: b.status, note: "Booking edited by VMG", ...actorOf(user) } });
  });
  return format(await load({ id: b.id }));
};

/** Planner review: set trip type + price. Allowed again later to correct the price. */
const confirm = async (id, { tripType, price, plannerNote }, user) => {
  const b = await load({ id: Number(id) }, false);
  const from = [S.PENDING_REVIEW, S.CONFIRMED, S.ASSIGNED, S.ACCEPTED];
  assertStatus(b, from, "confirm");
  await assertInList("trip.trip_types", ["ONE_WAY", "TWO_WAY", "CONSOLE"], tripType, "Trip type");
  const first = b.status === S.PENDING_REVIEW;
  await prisma.$transaction((tx) =>
    transition(b.id, [b.status],
      { status: first ? S.CONFIRMED : b.status, tripType, price, plannerNote: plannerNote ?? b.plannerNote, confirmedAt: first ? new Date() : b.confirmedAt, confirmedBy: user.id },
      { status: first ? S.CONFIRMED : b.status, note: `${first ? "Confirmed" : "Price updated"}: ${titleCase(tripType)}, ${b.currency} ${price.toFixed(2)}`, ...actorOf(user) }, tx)
  );
  if (first) notifyBookingStatus(b.id); // push to the customer (not awaited)
  return format(await load({ id: b.id }));
};

/** Gives one or more trips to the same driver & truck, all or nothing. Each trip must then be accepted. */
const assignTrips = async (ids, { driverId, truckId, truckNo, tripType }, user) => {
  const trips = [];
  for (const id of ids) {
    const b = await load({ id: Number(id) }, false);
    assertStatus(b, [S.CONFIRMED, S.ASSIGNED, S.ACCEPTED], ids.length > 1 ? `assign a driver to ${b.bookingCode}` : "assign a driver");
    trips.push(b);
  }
  if (tripType) await assertInList("trip.trip_types", ["ONE_WAY", "TWO_WAY", "CONSOLE"], tripType, "Trip type");

  const driver = await User.findFirst({ where: { id: driverId, deletedAt: null }, include: { role: true } });
  if (!driver || driver.role.slug !== ROLE_SLUGS.DRIVER) throw ApiError.badRequest("Driver not found");
  if (driver.status !== "ACTIVE") throw ApiError.badRequest(`Driver account is ${driver.status.toLowerCase()}`);

  // Flow rule: drivers with POD still pending get no new trips (settings pod.block_assignment_when_pending).
  if (await settingService.get("pod.block_assignment_when_pending", true)) {
    const pending = await Booking.count({ where: { driverId, status: S.DELIVERED } });
    if (pending) throw ApiError.badRequest(`${driver.name} has ${plural(pending, "trip")} awaiting POD. Assign another driver`);
  }

  // The truck must carry the loads of all these trips together (rounded: 0.1 + 0.2 is not 0.3 in JS).
  const tonnage = Math.round(trips.reduce((sum, b) => sum + Number(b.tonnage), 0) * 100) / 100;
  const truck = await truckService.findAssignable({ truckId, truckNo }, tonnage);

  const assignedAt = new Date();
  await prisma.$transaction(async (tx) => {
    for (const b of trips) {
      await transition(b.id, [b.status],
        { status: S.ASSIGNED, driverId, truckId: truck.id, truckNo: truck.truckNo, assignedAt, acceptedAt: null, ...(tripType && { tripType }) },
        { status: S.ASSIGNED, note: `${b.driverId ? "Reassigned" : "Assigned"} to ${driver.name} · ${truck.truckNo}`, ...actorOf(user) }, tx);
    }
  });
  for (const b of trips) {
    notifyBookingStatus(b.id);
    notifyDriverTrip(driverId, "ASSIGNED", b.id);
    if (b.driverId && b.driverId !== driverId) notifyDriverTrip(b.driverId, "REASSIGNED", b.id);
  }
  return Promise.all(trips.map(async (b) => format(await load({ id: b.id }))));
};

/** Assign (or reassign) driver & truck. Driver must then accept. */
const assign = async (id, body, user) => (await assignTrips([id], body, user))[0];

/** Console: several trips on one truck with one driver. */
const assignConsole = ({ bookingIds, ...body }, user) => assignTrips(bookingIds, { ...body, tripType: "CONSOLE" }, user);

const reject = async (id, reason, user) => {
  const b = await load({ id: Number(id) }, false);
  assertStatus(b, [S.PENDING_REVIEW, S.CONFIRMED], "reject");
  await prisma.$transaction((tx) =>
    transition(b.id, [S.PENDING_REVIEW, S.CONFIRMED], { status: S.REJECTED, rejectedAt: new Date(), rejectionReason: reason },
      { status: S.REJECTED, note: reason, ...actorOf(user) }, tx)
  );
  notifyBookingStatus(b.id);
  return format(await load({ id: b.id }));
};

const adminCancel = async (id, reason, user) => {
  const b = await load({ id: Number(id) }, false);
  assertStatus(b, ADMIN_CANCELLABLE, "cancel");
  await prisma.$transaction((tx) =>
    transition(b.id, ADMIN_CANCELLABLE, { status: S.CANCELLED, cancelledAt: new Date(), cancelledBy: user.id, cancelReason: reason },
      { status: S.CANCELLED, note: reason, ...actorOf(user) }, tx)
  );
  notifyBookingStatus(b.id);
  if (b.driverId) notifyDriverTrip(b.driverId, "CANCELLED", b.id);
  return format(await load({ id: b.id }));
};

/** Close a delivered trip (POD checked). The POD module will call this later. */
const complete = async (id, note, user) => {
  const b = await load({ id: Number(id) }, false);
  assertStatus(b, [S.DELIVERED], "complete");
  await prisma.$transaction((tx) =>
    transition(b.id, [S.DELIVERED], { status: S.COMPLETED, completedAt: new Date() }, { status: S.COMPLETED, note: note ?? "POD verified", ...actorOf(user) }, tx)
  );
  notifyBookingStatus(b.id);
  return format(await load({ id: b.id }));
};

/* ====================== Driver app ====================== */

const driverList = (driverId, q) => {
  const where = listWhere({ driverId }, q);
  if (!q.status?.length && !q.group) where.status = { notIn: [S.CANCELLED, S.REJECTED] };
  return paged(where, { sortBy: "loadingAt", sortOrder: "asc", ...q }, { forDriver: true });
};

const driverLoad = (driverId, id, inc) => load({ id: Number(id), driverId }, inc);

const driverGet = async (driverId, id) => format(await driverLoad(driverId, id), { forDriver: true });

const accept = async (driverId, id, user) => {
  const b = await driverLoad(driverId, id, false);
  assertStatus(b, [S.ASSIGNED], "accept");
  await prisma.$transaction((tx) =>
    transition(b.id, [S.ASSIGNED], { status: S.ACCEPTED, acceptedAt: new Date() }, { status: S.ACCEPTED, note: `Accepted by ${user.name}`, ...actorOf(user) }, tx, { driverId })
  );
  notifyBookingStatus(b.id);
  notifyStaff("DRIVER_ACCEPTED", b.id, { by: user });
  return format(await driverLoad(driverId, b.id), { forDriver: true });
};

/** Driver declines within the allowed window: the trip goes back to the planner (CONFIRMED). */
const decline = async (driverId, id, reason, user) => {
  const b = await driverLoad(driverId, id, false);
  assertStatus(b, [S.ASSIGNED, S.ACCEPTED], "decline");
  const hours = await settingService.get("trip.driver_reject_window_hours", 3);
  if (b.assignedAt && Date.now() - b.assignedAt.getTime() > hours * 3600000) {
    throw ApiError.badRequest(`Trips can only be declined within ${hours} hours of assignment. Please contact the planner`);
  }
  await prisma.$transaction((tx) =>
    transition(b.id, [S.ASSIGNED, S.ACCEPTED], { status: S.CONFIRMED, driverId: null, truckId: null, truckNo: null, assignedAt: null, acceptedAt: null },
      { status: S.CONFIRMED, note: `${DECLINE_NOTE_PREFIX}${user.name}: ${reason}`, ...actorOf(user) }, tx, { driverId })
  );
  notifyStaff("DRIVER_DECLINED", b.id, { by: user, reason });
  return { id: b.id, bookingCode: b.bookingCode, status: S.CONFIRMED, message: "Trip returned to the planner" };
};

const start = async (driverId, id, user) => {
  const b = await driverLoad(driverId, id, false);
  assertStatus(b, [S.ACCEPTED], "start");
  await prisma.$transaction((tx) =>
    transition(b.id, [S.ACCEPTED], { status: S.IN_TRANSIT, startedAt: new Date() }, { status: S.IN_TRANSIT, note: "Trip started", ...actorOf(user) }, tx, { driverId })
  );
  notifyBookingStatus(b.id);
  notifyStaff("TRIP_STARTED", b.id, { by: user });
  return format(await driverLoad(driverId, b.id), { forDriver: true });
};

/** Mark one pickup (loaded) or drop-off (unloaded) done. The last stop marks the trip DELIVERED. */
const completeStop = async (driverId, id, stopId, user) => {
  const b = await driverLoad(driverId, id, { routes: { include: { stops: true } } });
  assertStatus(b, [S.IN_TRANSIT], "update stops");
  const stops = b.routes.flatMap((r) => r.stops.map((s) => ({ ...s, routeSeq: r.sequence })));
  const stop = stops.find((s) => s.id === stopId);
  if (!stop) throw ApiError.notFound("Stop not found on this trip");
  if (stop.completedAt) throw ApiError.badRequest("This stop is already completed");

  const label = `Route ${stop.routeSeq} ${stop.type === "PICKUP" ? "pickup" : "drop-off"} ${stop.sequence} (${stop.locationName || stop.address})`;
  const allDone = stops.every((s) => s.id === stopId || s.completedAt);
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.bookingStop.update({ where: { id: stopId }, data: { completedAt: now } });
    await tx.bookingEvent.create({ data: { bookingId: b.id, status: S.IN_TRANSIT, note: `${stop.type === "PICKUP" ? "Loaded" : "Unloaded"} at ${label}`, ...actorOf(user) } });
    if (allDone) {
      await transition(b.id, [S.IN_TRANSIT], { status: S.DELIVERED, deliveredAt: now }, { status: S.DELIVERED, note: "All stops completed", ...actorOf(user) }, tx, { driverId });
    }
  });
  if (allDone) notifyBookingStatus(b.id);
  if (allDone) notifyStaff("TRIP_DELIVERED", b.id, { by: user });
  return format(await driverLoad(driverId, b.id), { forDriver: true });
};

/** Finish the trip in one go (marks any remaining stops done). */
const deliver = async (driverId, id, user) => {
  const b = await driverLoad(driverId, id, false);
  assertStatus(b, [S.IN_TRANSIT], "mark delivered");
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.bookingStop.updateMany({ where: { route: { bookingId: b.id }, completedAt: null }, data: { completedAt: now } });
    await transition(b.id, [S.IN_TRANSIT], { status: S.DELIVERED, deliveredAt: now }, { status: S.DELIVERED, note: "Delivered", ...actorOf(user) }, tx, { driverId });
  });
  notifyBookingStatus(b.id);
  notifyStaff("TRIP_DELIVERED", b.id, { by: user });
  return format(await driverLoad(driverId, b.id), { forDriver: true });
};

export {
  options, home, myList, myGet, create, myUpdate, myCancel,
  adminWhere, paged, countByStatus, currentMonth, transition, actorOf,
  timezone, localDayStart, thisMonthRange, highestCodeNumber, withCodeRetry, customerName, endpoints, formatRoute,
  list, getById, getForMap, adminCreate, adminUpdate, confirm, assign, assignConsole, reject, adminCancel, complete,
  driverList, driverGet, accept, decline, start, completeStop, deliver,
};
