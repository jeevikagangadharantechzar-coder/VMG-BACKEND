// Booking / trip request constants. Limits and code format live in settings (group "booking").

const BOOKING_STATUS = Object.freeze({
  PENDING_REVIEW: "PENDING_REVIEW",
  CONFIRMED: "CONFIRMED",
  ASSIGNED: "ASSIGNED",
  ACCEPTED: "ACCEPTED",
  IN_TRANSIT: "IN_TRANSIT",
  DELIVERED: "DELIVERED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  REJECTED: "REJECTED",
});

// Labels shown in the apps (status chip / timeline).
const BOOKING_STATUS_LABELS = Object.freeze({
  PENDING_REVIEW: "Planner review",
  CONFIRMED: "Confirmed",
  ASSIGNED: "Driver assigned",
  ACCEPTED: "Trip accepted",
  IN_TRANSIT: "In transit",
  DELIVERED: "Awaiting POD",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
});

const S = BOOKING_STATUS;
// Not finished yet: shown as "Active trip" on the customer home.
const OPEN_STATUSES = [S.PENDING_REVIEW, S.CONFIRMED, S.ASSIGNED, S.ACCEPTED, S.IN_TRANSIT];
const CLOSED_STATUSES = [S.DELIVERED, S.COMPLETED, S.CANCELLED, S.REJECTED];

// Status groups for the customer "Trips" tab: ?group=active|completed|cancelled
const STATUS_GROUPS = Object.freeze({
  active: OPEN_STATUSES,
  completed: [S.DELIVERED, S.COMPLETED],
  cancelled: [S.CANCELLED, S.REJECTED],
});

// A driver's decline is stored as a timeline note starting with this; the dispatch queue finds declined trips by it.
const DECLINE_NOTE_PREFIX = "Declined by ";

// Who can cancel when.
const CUSTOMER_CANCELLABLE = [S.PENDING_REVIEW, S.CONFIRMED, S.ASSIGNED];
const ADMIN_CANCELLABLE = [S.PENDING_REVIEW, S.CONFIRMED, S.ASSIGNED, S.ACCEPTED];
// Admin can still edit routes/load until the driver starts.
const ADMIN_EDITABLE = [S.PENDING_REVIEW, S.CONFIRMED, S.ASSIGNED, S.ACCEPTED];

// "What happens next" steps on Request submitted / Track request. A step is done once the booking reaches `doneAt`.
const PROGRESS_STEPS = [
  { key: "PLANNER_REVIEW", doneAt: S.CONFIRMED, title: "Planner review", description: "We verify your details, confirm the price and set the trip type." },
  { key: "DRIVER_ASSIGNED", doneAt: S.ASSIGNED, title: "Driver & truck assigned", description: "A planner assigns a driver and truck." },
  { key: "TRIP_ACCEPTED", doneAt: S.ACCEPTED, title: "Trip accepted", description: "You get the driver and truck details once the driver confirms." },
  { key: "IN_TRANSIT", doneAt: S.IN_TRANSIT, title: "In transit", description: "Your goods are on the way." },
  { key: "DELIVERED", doneAt: S.DELIVERED, title: "Delivered", description: "All drop-offs completed. Proof of delivery follows." },
];
// Order used to decide which steps are done.
const STATUS_ORDER = [S.PENDING_REVIEW, S.CONFIRMED, S.ASSIGNED, S.ACCEPTED, S.IN_TRANSIT, S.DELIVERED, S.COMPLETED];

const BOOKING_SETTINGS = [
  { key: "booking.code_prefix", value: "TRP-", type: "STRING", group: "booking", label: "Booking ID prefix" },
  { key: "booking.code_digits", value: "5", type: "NUMBER", group: "booking", label: "Booking ID number length" },
  { key: "booking.max_routes", value: "10", type: "NUMBER", group: "booking", label: "Max routes per booking", isPublic: true },
  { key: "booking.max_stops_per_route", value: "10", type: "NUMBER", group: "booking", label: "Max pickups / drop-offs per route", isPublic: true },
  { key: "booking.max_tonnage", value: "100", type: "NUMBER", group: "booking", label: "Max estimated tonnage", isPublic: true },
  { key: "booking.max_manpower", value: "20", type: "NUMBER", group: "booking", label: "Max manpower (workers)", isPublic: true },
  { key: "booking.min_lead_minutes", value: "60", type: "NUMBER", group: "booking", label: "Customer must book at least (minutes) before loading", isPublic: true },
];

export {
  BOOKING_STATUS, BOOKING_STATUS_LABELS, OPEN_STATUSES, CLOSED_STATUSES, STATUS_GROUPS,
  DECLINE_NOTE_PREFIX, CUSTOMER_CANCELLABLE, ADMIN_CANCELLABLE, ADMIN_EDITABLE, PROGRESS_STEPS, STATUS_ORDER, BOOKING_SETTINGS,
};
