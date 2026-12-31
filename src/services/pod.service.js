// Proof of delivery (POD).
//   Driver app:  after unloading at a drop-off, upload 1-5 photos (signed DO, goods) + receiver name.
//   Admin web:   POD review page: approve or reject each drop-off's POD. When every drop-off of a
//                delivered trip is approved, the trip becomes COMPLETED.
//   Customer app: sees the approved PODs of their trip.
// A rejected POD goes back to the driver (notification with the reason) to be uploaded again.
import { prisma, Booking, BookingStop, TripPod } from "../models/index.model.js";
import { ApiError } from "../utils/index.js";
import { removeUpload } from "../middlewares/upload.middleware.js";
import { BOOKING_STATUS as S, POD_STATUS as P, POD_STATUS_LABELS, POD_PHOTO_HARD_LIMIT } from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as bookingService from "./booking.service.js";
import { notifyBookingStatus, notifyDriverTrip, notifyStaff } from "./notification.service.js";

const UPLOAD_STATUSES = [S.IN_TRANSIT, S.DELIVERED]; // the driver can upload after unloading, also before the last stop

/* ====================== Helpers ====================== */

const maxPhotos = async () => Math.min(Math.max(1, Number(await settingService.get("pod.max_photos", 5)) || 5), POD_PHOTO_HARD_LIMIT);

const stopLabel = (s) => `Route ${s.route.sequence} drop-off ${s.sequence}`;
const stopPlace = (s) => s.locationName || s.address;

/** Drop-offs of these trips with their POD, in route order. */
const dropoffsOf = (bookingIds) =>
  BookingStop.findMany({
    where: { type: "DROPOFF", route: { bookingId: { in: bookingIds } } },
    include: { route: { select: { bookingId: true, sequence: true } }, pod: { include: { photos: { orderBy: { id: "asc" } } } } },
    orderBy: [{ route: { sequence: "asc" } }, { sequence: "asc" }],
  });

const formatPod = (p) =>
  p && {
    id: p.id,
    status: p.status,
    statusLabel: POD_STATUS_LABELS[p.status],
    receiverName: p.receiverName,
    note: p.note,
    attempts: p.attempts,
    photos: p.photos.map((ph) => ({ id: ph.id, url: ph.url })),
    submittedAt: p.submittedAt,
    reviewedBy: p.reviewedBy ? { id: p.reviewedBy, name: p.reviewerName } : null,
    reviewedAt: p.reviewedAt,
    rejectReason: p.rejectReason,
  };

const stateOf = (stop) => stop.pod?.status ?? "MISSING";

/** "2 of 3 approved": counts per POD state, and what the trip is waiting for. */
const summarize = (stops) => {
  const count = (st) => stops.filter((s) => stateOf(s) === st).length;
  const out = {
    dropoffs: stops.length,
    missing: count("MISSING"),
    pending: count(P.PENDING),
    approved: count(P.APPROVED),
    rejected: count(P.REJECTED),
  };
  out.allApproved = out.dropoffs > 0 && out.approved === out.dropoffs;
  // What happens next: REVIEW (staff), DRIVER (upload missing / rejected) or DONE
  out.waitingFor = out.allApproved ? "DONE" : out.pending ? "REVIEW" : "DRIVER";
  out.label = `${out.approved} of ${out.dropoffs} approved`;
  return out;
};

const groupByBooking = (stops) => {
  const map = new Map();
  for (const s of stops) {
    if (!map.has(s.route.bookingId)) map.set(s.route.bookingId, []);
    map.get(s.route.bookingId).push(s);
  }
  return map;
};

/* ====================== Driver app ====================== */

const driverTrip = async (driverId, id) => {
  const b = await Booking.findFirst({ where: { id: Number(id), driverId }, select: { id: true, bookingCode: true, status: true, driverId: true } });
  if (!b) throw ApiError.notFound("Trip not found");
  return b;
};

/** The trip's drop-offs and what the driver still has to upload. */
const driverPods = async (driverId, id) => {
  const b = await driverTrip(driverId, id);
  const [stops, max, receiverNameRequired] = await Promise.all([
    dropoffsOf([b.id]),
    maxPhotos(),
    settingService.get("pod.receiver_name_required", false),
  ]);
  const open = UPLOAD_STATUSES.includes(b.status);
  return {
    bookingId: b.id,
    bookingCode: b.bookingCode,
    status: b.status,
    rules: { maxPhotos: max, receiverNameRequired },
    summary: summarize(stops),
    dropoffs: stops.map((s) => ({
      stopId: s.id,
      label: stopLabel(s),
      locationName: s.locationName,
      address: s.address,
      city: s.city,
      state: s.state,
      completedAt: s.completedAt,
      podStatus: stateOf(s),
      podStatusLabel: POD_STATUS_LABELS[stateOf(s)],
      // Upload (again) once unloaded, until it is approved
      canUpload: open && Boolean(s.completedAt) && s.pod?.status !== P.APPROVED,
      pod: formatPod(s.pod),
    })),
  };
};

/**
 * Saves the POD of one drop-off (photos already stored by the upload middleware).
 * Uploading again replaces the photos; allowed while waiting for review or after a rejection.
 */
const upload = async (driverId, id, stopId, { receiverName, note }, files, user) => {
  const b = await driverTrip(driverId, id);
  if (!UPLOAD_STATUSES.includes(b.status)) {
    throw ApiError.badRequest(b.status === S.COMPLETED ? "This trip is already completed" : "Upload the POD after unloading at the drop-off");
  }
  const stop = await BookingStop.findFirst({
    where: { id: stopId, route: { bookingId: b.id } },
    include: { route: { select: { sequence: true } }, pod: { include: { photos: true } } },
  });
  if (!stop) throw ApiError.notFound("Stop not found on this trip");
  if (stop.type !== "DROPOFF") throw ApiError.badRequest("POD is only for drop-offs");
  if (!stop.completedAt) throw ApiError.badRequest("Mark this drop-off as unloaded first");
  if (stop.pod?.status === P.APPROVED) throw ApiError.badRequest("This POD is already approved");

  const [max, nameRequired] = await Promise.all([maxPhotos(), settingService.get("pod.receiver_name_required", false)]);
  if (!files.length) throw ApiError.badRequest("Add at least 1 photo", [{ field: "body.photos", message: "Add at least 1 photo" }]);
  if (files.length > max) throw ApiError.badRequest(`At most ${max} photos`, [{ field: "body.photos", message: `At most ${max} photos` }]);
  if (nameRequired && !receiverName) throw ApiError.badRequest("Validation failed", [{ field: "body.receiverName", message: "Enter the receiver's name" }]);

  const now = new Date();
  const fields = { receiverName, note, submittedBy: user.id, submittedAt: now, reviewedBy: null, reviewerName: null, reviewedAt: null, rejectReason: null };
  const photos = { create: files.map((f) => ({ url: f.url })) };
  const label = `${stopLabel(stop)} (${stopPlace(stop)})`;
  const old = stop.pod;

  await prisma.$transaction(async (tx) => {
    if (old) {
      // Only if nobody approved it in the meantime
      const r = await tx.tripPod.updateMany({
        where: { id: old.id, status: { in: [P.PENDING, P.REJECTED] } },
        data: { ...fields, status: P.PENDING, attempts: old.status === P.REJECTED ? old.attempts + 1 : old.attempts },
      });
      if (!r.count) throw ApiError.conflict("This POD was just reviewed. Refresh and try again");
      await tx.tripPodPhoto.deleteMany({ where: { podId: old.id } });
      await tx.tripPod.update({ where: { id: old.id }, data: { photos } });
    } else {
      await tx.tripPod.create({ data: { ...fields, bookingId: b.id, stopId: stop.id, photos } });
    }
    await tx.bookingEvent.create({
      data: { bookingId: b.id, status: b.status, note: `POD ${old ? "uploaded again" : "uploaded"} for ${label}`, ...bookingService.actorOf(user) },
    });
  });

  old?.photos.forEach((ph) => removeUpload(ph.url)); // replaced
  if (b.status === S.DELIVERED) notifyStaff("POD_SUBMITTED", b.id, { by: user, stop: stopLabel(stop) });
  return driverPods(driverId, b.id);
};

/* ====================== Admin web ====================== */

const TAB_WHERE = {
  review: { status: S.DELIVERED, pods: { some: { status: P.PENDING } } },
  waiting: { status: S.DELIVERED, pods: { none: { status: P.PENDING } } },
  rejected: { status: S.DELIVERED, pods: { some: { status: P.REJECTED } } },
  approved: { status: S.COMPLETED, pods: { some: {} } },
  all: { OR: [{ status: S.DELIVERED }, { status: S.COMPLETED, pods: { some: {} } }] },
};

/** Trips per tab, with the same filters as the list (for the tab badges and the sidebar). */
const counts = async (filters = {}) => {
  const entries = await Promise.all(
    Object.entries(TAB_WHERE).map(async ([tab, where]) => [tab, await Booking.count({ where: { AND: [filters, where] } })])
  );
  return Object.fromEntries(entries);
};

/** POD review list: trips with their POD summary. Oldest delivery first, except the Approved tab. */
const list = async (q) => {
  const tab = q.tab ?? "review";
  const filters = await bookingService.adminWhere(q);
  const sort = tab === "approved" ? { sortBy: "loadingAt", sortOrder: "desc" } : { sortBy: "loadingAt", sortOrder: "asc" };
  const [{ items, meta }, tabCounts] = await Promise.all([
    bookingService.paged({ AND: [filters, TAB_WHERE[tab]] }, { ...sort, ...q }, { forDriver: true }), // no prices on this page
    counts(filters),
  ]);
  const byBooking = groupByBooking(await dropoffsOf(items.map((b) => b.id)));
  return {
    items: items.map((b) => {
      const stops = byBooking.get(b.id) ?? [];
      const lastUpload = stops.map((s) => s.pod?.submittedAt).filter(Boolean).sort((x, y) => y - x)[0] ?? null;
      return { ...b, pod: { ...summarize(stops), lastUploadAt: lastUpload } };
    }),
    meta: { ...meta, tab, counts: tabCounts },
  };
};

/** One trip for the review drawer: each drop-off with its POD and photos. */
const getById = async (id) => {
  const trip = await bookingService.getById(id);
  const stops = await dropoffsOf([trip.id]);
  const byStop = new Map(stops.map((s) => [s.id, s]));
  const withPod = (d) => ({ ...d, podStatus: stateOf(byStop.get(d.id) ?? {}), pod: formatPod(byStop.get(d.id)?.pod) });
  return {
    ...trip,
    routes: trip.routes.map((r) => ({ ...r, dropoffs: r.dropoffs.map(withPod) })),
    podSummary: summarize(stops),
    canReview: trip.status === S.DELIVERED,
  };
};

const reviewable = async (id) => {
  const b = await Booking.findUnique({ where: { id: Number(id) }, select: { id: true, bookingCode: true, status: true, driverId: true } });
  if (!b) throw ApiError.notFound("Booking not found");
  if (b.status === S.COMPLETED) throw ApiError.badRequest("This trip is already completed");
  if (b.status !== S.DELIVERED) throw ApiError.badRequest("PODs can be reviewed after the trip is delivered");
  return b;
};

const podOfStop = async (bookingId, stopId) => {
  const stop = await BookingStop.findFirst({
    where: { id: stopId, route: { bookingId } },
    include: { route: { select: { sequence: true } }, pod: true },
  });
  if (!stop) throw ApiError.notFound("Stop not found on this trip");
  if (!stop.pod) throw ApiError.badRequest("No POD uploaded for this drop-off yet");
  return stop;
};

/** Inside the transaction: closes the trip when every drop-off is approved. Returns true if it did. */
const completeIfAllApproved = async (tx, b, user) => {
  const [dropoffs, approved] = await Promise.all([
    tx.bookingStop.count({ where: { type: "DROPOFF", route: { bookingId: b.id } } }),
    tx.tripPod.count({ where: { bookingId: b.id, status: P.APPROVED, stop: { type: "DROPOFF" } } }),
  ]);
  if (!dropoffs || approved < dropoffs) return false;
  await bookingService.transition(
    b.id, [S.DELIVERED],
    { status: S.COMPLETED, completedAt: new Date() },
    { status: S.COMPLETED, note: "All PODs approved", ...bookingService.actorOf(user) },
    tx
  );
  return true;
};

const reviewer = (user) => ({ reviewedBy: user.id, reviewerName: user.name, reviewedAt: new Date() });

const afterApprove = (b, completed) => {
  if (!completed) return;
  notifyBookingStatus(b.id); // customer: "Trip completed"
  notifyDriverTrip(b.driverId, "POD_APPROVED", b.id);
};

/** Approve one drop-off's POD. The last approval completes the trip. */
const approve = async (id, stopId, user) => {
  const b = await reviewable(id);
  const stop = await podOfStop(b.id, stopId);
  if (stop.pod.status === P.APPROVED) throw ApiError.badRequest("This POD is already approved");
  if (stop.pod.status === P.REJECTED) throw ApiError.badRequest("This POD was rejected. Wait for the driver to upload it again");

  const completed = await prisma.$transaction(async (tx) => {
    const r = await tx.tripPod.updateMany({ where: { id: stop.pod.id, status: P.PENDING }, data: { status: P.APPROVED, ...reviewer(user) } });
    if (!r.count) throw ApiError.conflict("This POD was just changed. Refresh and try again");
    await tx.bookingEvent.create({
      data: { bookingId: b.id, status: S.DELIVERED, note: `POD approved for ${stopLabel(stop)} (${stopPlace(stop)})`, ...bookingService.actorOf(user) },
    });
    return completeIfAllApproved(tx, b, user);
  });
  afterApprove(b, completed);
  return getById(b.id);
};

/** Approve every POD waiting for review on this trip. */
const approveAll = async (id, user) => {
  const b = await reviewable(id);
  const pending = await TripPod.count({ where: { bookingId: b.id, status: P.PENDING } });
  if (!pending) throw ApiError.badRequest("No POD is waiting for review on this trip");

  const completed = await prisma.$transaction(async (tx) => {
    const r = await tx.tripPod.updateMany({ where: { bookingId: b.id, status: P.PENDING }, data: { status: P.APPROVED, ...reviewer(user) } });
    await tx.bookingEvent.create({
      data: { bookingId: b.id, status: S.DELIVERED, note: `${r.count === 1 ? "1 POD" : `${r.count} PODs`} approved`, ...bookingService.actorOf(user) },
    });
    return completeIfAllApproved(tx, b, user);
  });
  afterApprove(b, completed);
  return getById(b.id);
};

/** Reject one drop-off's POD (also an approved one, until the trip is completed). The driver uploads it again. */
const reject = async (id, stopId, reason, user) => {
  const b = await reviewable(id);
  const stop = await podOfStop(b.id, stopId);
  if (stop.pod.status === P.REJECTED) throw ApiError.badRequest("This POD is already rejected");

  await prisma.$transaction(async (tx) => {
    const r = await tx.tripPod.updateMany({
      where: { id: stop.pod.id, status: { in: [P.PENDING, P.APPROVED] } },
      data: { status: P.REJECTED, rejectReason: reason, ...reviewer(user) },
    });
    if (!r.count) throw ApiError.conflict("This POD was just changed. Refresh and try again");
    await tx.bookingEvent.create({
      data: { bookingId: b.id, status: S.DELIVERED, note: `POD rejected for ${stopLabel(stop)}: ${reason}`, ...bookingService.actorOf(user) },
    });
  });
  notifyDriverTrip(b.driverId, "POD_REJECTED", b.id, { reason, stop: stopLabel(stop) });
  return getById(b.id);
};

/* ====================== Customer app ====================== */

/** The customer's own trip: approved PODs with photos; the others only show their state. */
const myPods = async (customerId, id) => {
  const b = await Booking.findFirst({ where: { id: Number(id), customerId }, select: { id: true, bookingCode: true, status: true } });
  if (!b) throw ApiError.notFound("Booking not found");
  const stops = await dropoffsOf([b.id]);
  const { dropoffs, approved, allApproved } = summarize(stops);
  return {
    bookingId: b.id,
    bookingCode: b.bookingCode,
    status: b.status,
    summary: { dropoffs, approved, allApproved, label: `${approved} of ${dropoffs} available` },
    dropoffs: stops.map((s) => {
      const ok = s.pod?.status === P.APPROVED;
      return {
        stopId: s.id,
        label: stopLabel(s),
        locationName: s.locationName,
        address: s.address,
        city: s.city,
        state: s.state,
        deliveredAt: s.completedAt,
        available: ok,
        statusLabel: ok ? "Available" : s.completedAt ? "Being verified" : "Not delivered yet",
        pod: ok ? { receiverName: s.pod.receiverName, photos: s.pod.photos.map((ph) => ({ id: ph.id, url: ph.url })), verifiedAt: s.pod.reviewedAt } : null,
      };
    }),
  };
};

/* ====================== Reminder job ====================== */

/**
 * Reminds drivers of delivered trips that still miss PODs (not uploaded or rejected),
 * every pod.reminder_interval_hours after delivery. Returns how many drivers were reminded.
 */
const remindMissing = async () => {
  const hours = Number(await settingService.get("pod.reminder_interval_hours", 24));
  if (!(hours > 0)) return 0;
  const cutoff = new Date(Date.now() - hours * 3600_000);
  const trips = await Booking.findMany({
    where: { status: S.DELIVERED, driverId: { not: null }, deliveredAt: { lte: cutoff }, OR: [{ podRemindedAt: null }, { podRemindedAt: { lte: cutoff } }] },
    select: { id: true, driverId: true },
    take: 500,
  });
  if (!trips.length) return 0;

  const byBooking = groupByBooking(await dropoffsOf(trips.map((t) => t.id)));
  let sent = 0;
  for (const t of trips) {
    const count = (byBooking.get(t.id) ?? []).filter((s) => ["MISSING", P.REJECTED].includes(stateOf(s))).length;
    if (count) {
      notifyDriverTrip(t.driverId, "POD_REMINDER", t.id, { count });
      sent++;
    }
  }
  // Also trips waiting only for staff: checked again after the next interval
  await Booking.updateMany({ where: { id: { in: trips.map((t) => t.id) } }, data: { podRemindedAt: new Date() } });
  return sent;
};

export { driverPods, upload, counts, list, getById, approve, approveAll, reject, myPods, remindMissing };
