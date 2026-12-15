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

/* ====================== Map pin -> address (OpenStreetMap Nominatim) ====================== */
// Used by the app's "Choose on map". Nominatim's free service allows at most 1 request
// per second and asks for an identifying User-Agent: calls are queued 1.1 s apart and
// answers cached, so panning the map back and forth does not repeat requests.
// NOMINATIM_URL can point at a self-hosted / paid Nominatim for production;
// NOMINATIM_EMAIL (optional) is sent as the contact address Nominatim recommends.

const NOMINATIM_URL = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const NOMINATIM_EMAIL = process.env.NOMINATIM_EMAIL || "";
const USER_AGENT = "VMG-Logistics-Backend/1.0 (customer booking address lookup)";
const MIN_GAP_MS = 1100;
const TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 1000;

const cache = new Map(); // "lat,lng" (5 decimals ≈ 1 m) -> { at, value }
let queue = Promise.resolve();
let lastCallAt = 0;

/** Runs `fn` with at least MIN_GAP_MS between Nominatim calls (one at a time). */
const throttled = (fn) => {
  const run = queue.then(async () => {
    const wait = lastCallAt + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCallAt = Date.now();
    return fn();
  });
  queue = run.catch(() => {}); // a failed call must not block the next ones
  return run;
};

// OSM state names -> the state names used in the app (registration options).
const STATE_ALIASES = {
  PENANG: "PULAU PINANG",
  MALACCA: "MELAKA",
  "FEDERAL TERRITORY OF KUALA LUMPUR": "KUALA LUMPUR",
  "WILAYAH PERSEKUTUAN KUALA LUMPUR": "KUALA LUMPUR",
  "FEDERAL TERRITORY OF LABUAN": "LABUAN",
  "LABUAN FEDERAL TERRITORY": "LABUAN",
  "WILAYAH PERSEKUTUAN LABUAN": "LABUAN",
  "FEDERAL TERRITORY OF PUTRAJAYA": "PUTRAJAYA",
  "WILAYAH PERSEKUTUAN PUTRAJAYA": "PUTRAJAYA",
};
const FEDERAL_TERRITORIES = ["KUALA LUMPUR", "LABUAN", "PUTRAJAYA"];
const upper = (v) => (v ? String(v).trim().toUpperCase() : null);

/** Nominatim answer -> stop fields (upper-case city / state like the rest of the app). */
const toStop = (data, latitude, longitude) => {
  const a = data.address || {};
  const city = upper(a.city || a.town || a.village || a.municipality || a.suburb || a.county);
  let state = upper(a.state || a.state_district || a.region);
  state = STATE_ALIASES[state] ?? state;
  // Kuala Lumpur / Putrajaya / Labuan often come back as a city with no state.
  if (!state && FEDERAL_TERRITORIES.includes(city)) state = city;
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  const area = a.neighbourhood || a.quarter || a.suburb || a.industrial || a.hamlet;
  const address = [street, area && upper(area) !== city ? area : null].filter(Boolean).join(", ");
  // A name only for a building / business at the pin – not when the pin is on a road.
  const isPlace = data.name && data.category !== "highway" && data.name !== a.road;
  return {
    locationName: isPlace ? data.name : null,
    address: address || (data.display_name || "").split(",").slice(0, 2).join(",").trim() || null,
    city,
    state,
    postalCode: a.postcode ? String(a.postcode).slice(0, 10) : null,
    latitude,
    longitude,
    displayName: data.display_name || null,
  };
};

/** Address at a map position. Throws 400 outside Malaysia, 502 if the lookup service fails. */
const reverseGeocode = async (lat, lng) => {
  const latitude = Number(lat.toFixed(6));
  const longitude = Number(lng.toFixed(6));
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { ...hit.value, latitude, longitude };

  const params = new URLSearchParams({
    format: "jsonv2", lat: String(latitude), lon: String(longitude),
    addressdetails: "1", zoom: "18", "accept-language": "en",
  });
  if (NOMINATIM_EMAIL) params.set("email", NOMINATIM_EMAIL);

  let data;
  try {
    data = await throttled(async () => {
      const res = await fetch(`${NOMINATIM_URL}/reverse?${params}`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
      return res.json();
    });
  } catch (e) {
    console.error("Reverse geocode failed:", e.message);
    throw new ApiError(502, "Address lookup is not available right now. Enter the address manually");
  }

  if (data?.error || !data?.address) throw ApiError.badRequest("No address found here. Move the pin to a street or building");
  if (data.address.country_code !== "my") throw ApiError.badRequest("Choose a location in Malaysia");

  const value = toStop(data, latitude, longitude);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value); // drop the oldest
  cache.set(key, { at: Date.now(), value });
  return value;
};

export { list, create, update, remove, findManyOwn, rememberStops, reverseGeocode, STOP_FIELDS };
