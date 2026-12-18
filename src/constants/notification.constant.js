// Notifications: types, who gets the staff ones, and which ones Settings > Notifications can switch off.

// Staff (web panel) notifications go to every active user whose role has this permission
// (admin, planner and super admin by default; also any custom role given it).
const DISPATCH_PERMISSION = "trips.assign";

const NOTIFICATION_TYPES = Object.freeze({
  // Staff
  NEW_TRIP: "NEW_TRIP",
  DRIVER_DECLINED: "DRIVER_DECLINED",
  CUSTOMER_CANCELLED: "CUSTOMER_CANCELLED",
  // Customer app
  BOOKING_CONFIRMED: "BOOKING_CONFIRMED",
  PRICE_UPDATED: "PRICE_UPDATED",
  BOOKING_REJECTED: "BOOKING_REJECTED",
  BOOKING_CANCELLED: "BOOKING_CANCELLED",
  DRIVER_ACCEPTED: "DRIVER_ACCEPTED",
  TRIP_STARTED: "TRIP_STARTED",
  TRIP_DELIVERED: "TRIP_DELIVERED",
  TRIP_COMPLETED: "TRIP_COMPLETED",
  // Driver app
  TRIP_ASSIGNED: "TRIP_ASSIGNED",
  TRIP_UNASSIGNED: "TRIP_UNASSIGNED",
  TRIP_UPDATED: "TRIP_UPDATED",
  TRIP_CANCELLED: "TRIP_CANCELLED",
});

// Types that Settings > Notifications can switch off: type -> key in notification.preferences.events
// (the keys the web settings page saves). Types not listed here are always sent.
const NOTIFICATION_PREF_KEYS = Object.freeze({
  NEW_TRIP: "newOrder",
  DRIVER_DECLINED: "driverRejected",
});

export { DISPATCH_PERMISSION, NOTIFICATION_TYPES, NOTIFICATION_PREF_KEYS };
