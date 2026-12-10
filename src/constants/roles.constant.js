// Default roles from the VMG customer-trip flow. More can be created at runtime via /api/roles.
const ROLE_SLUGS = Object.freeze({
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  PLANNER: "planner",
  DRIVER: "driver",
  CUSTOMER: "customer",
  FINANCE: "finance",
  MANAGEMENT: "management",
});

const DEFAULT_ROLES = [
  { slug: ROLE_SLUGS.SUPER_ADMIN, name: "Super Admin", description: "Full access to everything", isSystem: true },
  { slug: ROLE_SLUGS.ADMIN, name: "Admin", description: "Administration, POD verification, invoicing, tickets", isSystem: true },
  { slug: ROLE_SLUGS.PLANNER, name: "Planner", description: "Order review, pricing, trip type and assignment", isSystem: true },
  { slug: ROLE_SLUGS.DRIVER, name: "Driver", description: "Accept trips, pickup/unloading, POD upload", isSystem: true },
  { slug: ROLE_SLUGS.CUSTOMER, name: "Customer", description: "Bookings, tracking, POD and invoices", isSystem: true },
  { slug: ROLE_SLUGS.FINANCE, name: "Finance", description: "Payments received and salary payout", isSystem: true },
  { slug: ROLE_SLUGS.MANAGEMENT, name: "Management", description: "Salary review and reports", isSystem: true },
];

module.exports = { ROLE_SLUGS, DEFAULT_ROLES };
