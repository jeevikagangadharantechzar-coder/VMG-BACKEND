// Trucks master data: admin adds trucks, the planner picks one when assigning a booking.
import { Truck } from "../models/index.model.js";
import { ApiError, getPagination, buildMeta, getSort } from "../utils/index.js";
import { BOOKING_STATUS as B, TRUCK_STATUS, TRUCK_STATUS_LABELS, DEFAULT_TRUCK_TYPES } from "../constants/index.js";
import * as settingService from "./setting.service.js";

const notDeleted = { deletedAt: null };
/** "WXA 1234", "wxa-1234" and "WXA1234" are the same truck. */
const keyOf = (truckNo) => truckNo.toUpperCase().replace(/[^A-Z0-9]/g, "");

// Trips this truck is currently given to.
const OPEN = [B.ASSIGNED, B.ACCEPTED, B.IN_TRANSIT];
const include = { _count: { select: { bookings: { where: { status: { in: OPEN } } } } } };

const toDate = (ymd) => (ymd ? new Date(`${ymd}T00:00:00Z`) : ymd); // undefined = unchanged, null = clear
const ymd = (d) => (d ? d.toISOString().slice(0, 10) : null);
const today = async () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: await settingService.get("general.timezone", "Asia/Kuala_Lumpur") }).format(new Date());

const format = (t, now) => ({
  id: t.id,
  truckNo: t.truckNo,
  type: t.type,
  capacityTonnes: Number(t.capacityTonnes),
  roadTaxExpiry: ymd(t.roadTaxExpiry),
  roadTaxExpired: Boolean(t.roadTaxExpiry) && ymd(t.roadTaxExpiry) < now,
  insuranceExpiry: ymd(t.insuranceExpiry),
  insuranceExpired: Boolean(t.insuranceExpiry) && ymd(t.insuranceExpiry) < now,
  notes: t.notes,
  status: t.status,
  statusLabel: TRUCK_STATUS_LABELS[t.status],
  openTrips: t._count?.bookings ?? 0,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
});

const findOrFail = async (id) => {
  const t = await Truck.findFirst({ where: { id, ...notDeleted }, include });
  if (!t) throw ApiError.notFound("Truck not found");
  return t;
};

const assertType = async (type) => {
  const allowed = (await settingService.get("truck.types", DEFAULT_TRUCK_TYPES)).map((v) => String(v).toUpperCase().replace(/[\s-]+/g, "_"));
  if (!allowed.includes(type)) throw ApiError.badRequest(`Truck type must be one of: ${allowed.join(", ")}`);
};

/** Turns the unique-index error into a readable 409. */
const uniqueTruck = async (fn) => {
  try {
    return await fn();
  } catch (e) {
    if (e.code === "P2002") throw ApiError.conflict("A truck with this number already exists");
    throw e;
  }
};

/** Whole fleet, whatever the filters: the cards above the Trucks list. */
const summary = async () => {
  const onTrip = { bookings: { some: { status: { in: OPEN } } } };
  const [grouped, inUse, sizes] = await Promise.all([
    Truck.groupBy({ by: ["status"], where: notDeleted, _count: { _all: true } }),
    Truck.count({ where: { ...notDeleted, status: TRUCK_STATUS.ACTIVE, ...onTrip } }),
    Truck.findMany({ where: notDeleted, distinct: ["capacityTonnes"], select: { capacityTonnes: true }, orderBy: { capacityTonnes: "asc" } }),
  ]);
  const of = (status) => grouped.find((g) => g.status === status)?._count._all ?? 0;
  return {
    fleet: grouped.reduce((n, g) => n + g._count._all, 0),
    inUse,
    available: of(TRUCK_STATUS.ACTIVE) - inUse,
    maintenance: of(TRUCK_STATUS.MAINTENANCE),
    inactive: of(TRUCK_STATUS.INACTIVE),
    capacities: sizes.map((s) => Number(s.capacityTonnes)),
  };
};

const list = async (q) => {
  const { page, limit, skip } = getPagination(q);
  const where = { ...notDeleted };
  if (q.type) where.type = q.type;
  if (q.minCapacity) where.capacityTonnes = { gte: q.minCapacity };
  if (q.search) {
    const key = keyOf(q.search);
    where.OR = [{ truckNo: { contains: q.search } }, { notes: { contains: q.search } }, ...(key ? [{ truckKey: { contains: key } }] : [])];
  }
  const listWhere = q.status ? { ...where, status: q.status } : where;
  const [rows, total, grouped, now, fleet] = await Promise.all([
    Truck.findMany({ where: listWhere, include, orderBy: getSort(q, ["truckNo", "type", "capacityTonnes", "status", "createdAt"]), skip, take: limit }),
    Truck.count({ where: listWhere }),
    Truck.groupBy({ by: ["status"], where, _count: { _all: true } }),
    today(),
    summary(),
  ]);
  // Tab badges: every filter except status.
  const counts = Object.fromEntries(Object.values(TRUCK_STATUS).map((s) => [s, 0]));
  grouped.forEach((g) => { counts[g.status] = g._count._all; });
  counts.ALL = Object.values(counts).reduce((a, n) => a + n, 0);
  return { items: rows.map((t) => format(t, now)), meta: { ...buildMeta(total, page, limit), counts, summary: fleet } };
};

const getById = async (id) => format(await findOrFail(id), await today());

const create = async (data, user) => {
  await assertType(data.type);
  const t = await uniqueTruck(() =>
    Truck.create({
      data: {
        ...data,
        truckKey: keyOf(data.truckNo),
        roadTaxExpiry: toDate(data.roadTaxExpiry),
        insuranceExpiry: toDate(data.insuranceExpiry),
        createdBy: user.id,
      },
    })
  );
  return getById(t.id);
};

const update = async (id, data) => {
  await findOrFail(id);
  if (data.type) await assertType(data.type);
  await uniqueTruck(() =>
    Truck.update({
      where: { id },
      data: {
        ...data,
        ...(data.truckNo && { truckKey: keyOf(data.truckNo) }),
        roadTaxExpiry: toDate(data.roadTaxExpiry),
        insuranceExpiry: toDate(data.insuranceExpiry),
      },
    })
  );
  return getById(id);
};

const updateStatus = async (id, status) => {
  await findOrFail(id);
  await Truck.update({ where: { id }, data: { status } });
  return getById(id);
};

/** Soft delete. The number is freed so the truck can be added again. */
const remove = async (id) => {
  const t = await findOrFail(id);
  if (t._count.bookings) throw ApiError.conflict("This truck is on an open trip. Assign another truck first");
  await Truck.update({ where: { id }, data: { deletedAt: new Date(), status: TRUCK_STATUS.INACTIVE, truckKey: `deleted_${id}_${t.truckKey}` } });
};

/** Truck chosen by id or number for a load. Throws if it cannot be assigned. */
const findAssignable = async ({ truckId, truckNo }, tonnage) => {
  const t = await Truck.findFirst({ where: { ...notDeleted, ...(truckId ? { id: truckId } : { truckKey: keyOf(truckNo) }) } });
  if (!t) throw ApiError.badRequest("Truck not found. Add it under Trucks first");
  if (t.status !== TRUCK_STATUS.ACTIVE) throw ApiError.badRequest(`Truck ${t.truckNo} is ${TRUCK_STATUS_LABELS[t.status].toLowerCase()}`);
  assertCapacity(t, tonnage);
  return t;
};

const assertCapacity = (truck, tonnage) => {
  if (Number(tonnage) > Number(truck.capacityTonnes)) {
    throw ApiError.badRequest(`Truck ${truck.truckNo} carries up to ${Number(truck.capacityTonnes)} tonnes, but this load is ${Number(tonnage)} tonnes`);
  }
};

export { list, summary, getById, create, update, updateStatus, remove, findAssignable, assertCapacity };
