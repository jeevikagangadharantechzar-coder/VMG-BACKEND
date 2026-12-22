import { z, idParam, listQuery, phone } from "./common.validator.js";
import { BOOKING_STATUS } from "../constants/index.js";

// Goods type / trip type are checked against settings in the service (lists are editable by admins).
const code = z.string().trim().min(1).max(30).transform((v) => v.toUpperCase().replace(/[\s-]+/g, "_"));
const optText = (max) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const coord = (min, max) => z.coerce.number().min(min).max(max).optional().nullable();

/** One pickup or drop-off point. Either pick a saved place (savedLocationId) or send the address. */
const stop = z
  .object({
    savedLocationId: z.coerce.number().int().positive().optional(),
    locationName: optText(191),
    address: z.string().trim().max(500).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    postalCode: optText(10),
    latitude: coord(-90, 90),
    longitude: coord(-180, 180),
    contactName: optText(100),
    contactPhone: phone.optional().nullable(),
  })
  .refine((s) => s.savedLocationId || (s.address && s.city && s.state), {
    message: "Give savedLocationId, or address + city + state",
  });

const route = z.object({
  pickups: z.array(stop).min(1, "Each route needs at least one pickup"),
  dropoffs: z.array(stop).min(1, "Each route needs at least one drop-off"),
});

const load = z.object({
  tonnage: z.coerce.number().positive("Estimated tonnage must be more than 0"),
  goodsType: code,
  manpower: z.coerce.number().int().min(0).default(0),
});

const bookingBody = z.object({
  loadingAt: z.coerce.date({ error: "loadingAt must be a date-time, e.g. 2026-12-18T09:00:00+08:00" }),
  routes: z.array(route).min(1, "Add at least one route"),
  load,
  notes: optText(1000),
});

const statusList = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))
  .pipe(z.array(z.enum(Object.values(BOOKING_STATUS))));

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/* ---------- Customer app ---------- */
const myList = {
  query: listQuery.extend({
    group: z.enum(["active", "completed", "cancelled"]).optional(),
    status: statusList.optional(),
  }),
};
const create = { body: bookingBody };
const getById = { params: idParam };
const update = { params: idParam, body: bookingBody };
const cancel = { params: idParam, body: z.object({ reason: optText(500) }).default({}) };

/* ---------- Admin web ---------- */
const list = {
  query: listQuery.extend({
    status: statusList.optional(),
    customerId: z.coerce.number().int().positive().optional(),
    driverId: z.coerce.number().int().positive().optional(),
    source: z.enum(["CUSTOMER_APP", "ADMIN"]).optional(),
    from: dateOnly.optional(), // loading date from (inclusive)
    to: dateOnly.optional(),   // loading date to (inclusive)
  }),
};
const adminCreate = {
  body: bookingBody.extend({
    customerId: z.coerce.number().int().positive(),
    // Optional: planner can price it straight away -> status CONFIRMED
    tripType: code.optional(),
    price: z.coerce.number().min(0).optional(),
    plannerNote: optText(1000),
  }),
};
const confirm = {
  params: idParam,
  body: z.object({
    tripType: code,
    price: z.coerce.number().min(0),
    plannerNote: optText(1000),
  }),
};
const assign = {
  params: idParam,
  // Truck from the Trucks list, by id (preferred) or by number
  body: z
    .object({
      driverId: z.coerce.number().int().positive(),
      truckId: z.coerce.number().int().positive().optional(),
      truckNo: z.string().trim().min(1).max(20).optional(),
      tripType: code.optional(), // change the type set at price confirmation
    })
    .refine((b) => b.truckId || b.truckNo, { message: "Choose a truck (truckId)", path: ["truckId"] }),
};
const reject = { params: idParam, body: z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }) };
const adminCancel = { params: idParam, body: z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }) };
const complete = { params: idParam, body: z.object({ note: optText(1000) }).default({}) };

/* ---------- Driver app ---------- */
const driverList = {
  query: listQuery.extend({
    group: z.enum(["active", "completed"]).optional(),
    status: statusList.optional(),
  }),
};
const decline = { params: idParam, body: z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }) };
const stopAction = {
  params: z.object({ id: z.coerce.number().int().positive(), stopId: z.coerce.number().int().positive() }),
};

/* ---------- Saved locations (customer) ---------- */
const location = z.object({
  locationName: optText(191),
  address: z.string().trim().min(1).max(500),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  postalCode: optText(10),
  latitude: coord(-90, 90),
  longitude: coord(-180, 180),
  contactName: optText(100),
  contactPhone: phone.optional().nullable(),
  isFavorite: z.boolean().optional(),
});
const locationList = { query: listQuery.extend({ favorite: z.enum(["true", "false"]).transform((v) => v === "true").optional() }) };
const locationCreate = { body: location };
const locationUpdate = { params: idParam, body: location.partial() };
const locationId = { params: idParam };
const reverseGeocode = {
  query: z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  }),
};

export {
  myList, create, getById, update, cancel,
  list, adminCreate, confirm, assign, reject, adminCancel, complete,
  driverList, decline, stopAction,
  locationList, locationCreate, locationUpdate, locationId, reverseGeocode,
};
