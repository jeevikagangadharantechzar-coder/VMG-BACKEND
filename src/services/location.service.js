// Customer address book for the booking "Destination" screen: favourites (star) + recently used places.
// Places used in a booking are remembered automatically (rememberStops), so "recent" fills itself.
import { SavedLocation } from "../models/index.model.js";
import { ApiError, getPagination, buildMeta } from "../utils/index.js";

const num = (d) => (d === null || d === undefined ? null : Number(d));

const format = (l) => ({
  id: l.id,
  locationName: l.locationName,
  address: l.address,
  city: l.city,
  state: l.state,
  postalCode: l.postalCode,
  latitude: num(l.latitude),
  longitude: num(l.longitude),
  contactName: l.contactName,
  contactPhone: l.contactPhone,
  isFavorite: l.isFavorite,
  useCount: l.useCount,
  lastUsedAt: l.lastUsedAt,
  // Two lines as on the Destination list: "Hicom Glenmarie Industrial Park" / "Jalan Pelukis U1/46, Shah Alam"
  title: l.locationName || l.address,
  subtitle: l.locationName ? `${l.address}, ${l.city}` : `${l.city}, ${l.state}`,
});

/** Favourites first, then most recently used. ?search= matches name, address, city, state. */
const list = async (customerId, query = {}) => {
  const { page, limit, skip } = getPagination(query);
  const where = { customerId };
  if (query.favorite !== undefined) where.isFavorite = query.favorite;
  if (query.search) {
    where.OR = ["locationName", "address", "city", "state", "postalCode"].map((f) => ({ [f]: { contains: query.search } }));
  }
  const [rows, total] = await Promise.all([
    SavedLocation.findMany({
      where,
      orderBy: [{ isFavorite: "desc" }, { lastUsedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      skip,
      take: limit,
    }),
    SavedLocation.count({ where }),
  ]);
  return { items: rows.map(format), meta: buildMeta(total, page, limit) };
};

const findOwn = async (customerId, id) => {
  const l = await SavedLocation.findFirst({ where: { id: Number(id), customerId } });
  if (!l) throw ApiError.notFound("Saved location not found");
  return l;
};

const create = async (customerId, data) => format(await SavedLocation.create({ data: { ...data, customerId } }));

const update = async (customerId, id, data) => {
  await findOwn(customerId, id);
  return format(await SavedLocation.update({ where: { id: Number(id) }, data }));
};

const remove = async (customerId, id) => {
  await findOwn(customerId, id);
  await SavedLocation.delete({ where: { id: Number(id) } });
};

/** Stop fields copied from a saved location (booking form sends savedLocationId). */
const STOP_FIELDS = ["locationName", "address", "city", "state", "postalCode", "latitude", "longitude", "contactName", "contactPhone"];

/** Loads the customer's saved locations by id; throws if any id is not theirs. */
const findManyOwn = async (customerId, ids) => {
  if (!ids.length) return new Map();
  const rows = await SavedLocation.findMany({ where: { customerId, id: { in: ids } } });
  const found = new Map(rows.map((r) => [r.id, r]));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw ApiError.badRequest(`Saved location not found: ${missing.join(", ")}`);
  return found;
};

/** After a booking is saved: add new places to the address book and bump "recent" on known ones. */
const rememberStops = async (tx, customerId, stops) => {
  const now = new Date();
  const seen = new Set();
  for (const s of stops) {
    const key = `${(s.locationName || "").toLowerCase()}|${s.address.toLowerCase()}|${s.city.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const existing = await tx.savedLocation.findFirst({
      where: { customerId, address: s.address, city: s.city, locationName: s.locationName ?? null },
      select: { id: true },
    });
    if (existing) {
      await tx.savedLocation.update({ where: { id: existing.id }, data: { useCount: { increment: 1 }, lastUsedAt: now } });
    } else {
      const data = Object.fromEntries(STOP_FIELDS.map((f) => [f, s[f] ?? null]));
      await tx.savedLocation.create({ data: { ...data, customerId, useCount: 1, lastUsedAt: now } });
    }
  }
};

export { list, create, update, remove, findManyOwn, rememberStops, STOP_FIELDS };
