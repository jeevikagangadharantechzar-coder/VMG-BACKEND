// Counts for the sidebar badges and dashboard, in one call.
import { Customer, Booking } from "../models/index.model.js";
import { hasPermission, isStaff } from "../middlewares/auth.middleware.js";
import { BOOKING_STATUS, CUSTOMER_STATUS } from "../constants/index.js";
import messaging from "../config/firebase.js";
import * as customerService from "./customer.service.js";
import * as driverService from "./driver.service.js";
import * as truckService from "./truck.service.js";
import * as bookingService from "./booking.service.js";
import * as dispatchService from "./dispatch.service.js";
import * as notificationService from "./notification.service.js";
import * as podService from "./pod.service.js";
import * as billingService from "./billing.service.js";

const SECTIONS = {
  customers: { permission: "customers.view", load: () => customerService.countByStatus() },
  drivers: { permission: "drivers.view", load: () => driverService.countByAvailability() },
  trucks: {
    permission: "trucks.view",
    load: async () => {
      const { capacities, ...numbers } = await truckService.summary();
      return numbers;
    },
  },
  trips: { permission: "bookings.view", load: () => bookingService.countByStatus() },
  dispatch: { permission: "trips.view", load: async () => (await dispatchService.counts()).byStatus },
  pods: { permission: "pods.view", load: () => podService.counts() },
  billing: { permission: "invoices.view", load: () => billingService.counts() },
};

/** Only the modules this user may see. */
const all = async (user) => {
  const allowed = Object.entries(SECTIONS).filter(([, s]) => hasPermission(user, s.permission));
  return Object.fromEntries(await Promise.all(allowed.map(async ([name, s]) => [name, await s.load()])));
};

const BELL_LIMIT = 20;

/**
 * Everything the web layout needs in one call: the bell (unread count + latest unread notifications) and the
 * sidebar badges. Badges are 0 for app logins and roles without the permission.
 */
const notificationSummary = async (user) => {
  const can = (key) => isStaff(user) && hasPermission(user, key);
  const [{ items, meta }, pendingCustomers, pendingBookings, dispatch, inTransit, pods, billing] = await Promise.all([
    notificationService.list(user.id, { unread: true, limit: BELL_LIMIT }),
    can("customers.view") ? Customer.count({ where: { deletedAt: null, status: CUSTOMER_STATUS.PENDING_APPROVAL } }) : 0,
    can("bookings.view") ? Booking.count({ where: { status: BOOKING_STATUS.PENDING_REVIEW } }) : 0,
    can("trips.view") ? dispatchService.counts() : null,
    can("trips.track") ? Booking.count({ where: { status: BOOKING_STATUS.IN_TRANSIT } }) : 0,
    can("pods.view") ? podService.counts() : null,
    can("invoices.view") ? billingService.counts() : null,
  ]);
  return {
    unread: meta.unread,
    items,
    pendingCustomers,
    pendingBookings,
    dispatchWaiting: dispatch?.tabs.awaiting ?? 0, // no driver's yes yet
    inTransit, // trucks on the live map
    podReview: pods?.review ?? 0, // delivered trips with a POD waiting for review
    podWaiting: pods?.waiting ?? 0, // delivered trips waiting for the driver to upload
    unbilledTrips: billing?.unbilledTrips ?? 0, // completed trips not on an invoice yet (Billing badge)
    overdueInvoices: billing?.overdue ?? 0, // issued invoices past the due date (Invoices & payments badge)
    firebaseConfigured: Boolean(messaging),
  };
};

export { all, notificationSummary };
