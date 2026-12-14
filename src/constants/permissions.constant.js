// Permission key format: "<module>.<action>", e.g. "users.create".
// Seeded into the DB; new ones can be added at runtime via /api/permissions.
const ACTIONS = ["view", "create", "update", "delete"];

const MODULES = {
  dashboard: ["view"],
  users: ACTIONS,
  roles: ACTIONS,
  permissions: ACTIONS,
  settings: ["view", "update"],
  customers: [...ACTIONS, "approve"],
  bookings: [...ACTIONS, "submit"],
  trips: [...ACTIONS, "assign", "convert", "accept", "reject", "track"],
  pods: ["view", "upload", "verify"],
  invoices: [...ACTIONS, "send"],
  payments: ["view", "create", "update"],
  salaries: ["view", "generate", "review", "pay"],
  tickets: [...ACTIONS, "assign", "resolve"],
  vehicles: ACTIONS,
  drivers: ACTIONS,
  reports: ["view", "export"],
};

const permissionKey = (module, action) => `${module}.${action}`;

const DEFAULT_PERMISSIONS = Object.entries(MODULES).flatMap(([module, actions]) =>
  actions.map((action) => ({
    module,
    action,
    key: permissionKey(module, action),
    description: `${action[0].toUpperCase()}${action.slice(1)} ${module}`,
  }))
);

const all = (module) => MODULES[module].map((a) => permissionKey(module, a));
const only = (module, actions) => actions.map((a) => permissionKey(module, a));

// Default permission set per role slug. super_admin bypasses checks, so it is not listed.
const DEFAULT_ROLE_PERMISSIONS = {
  admin: DEFAULT_PERMISSIONS.map((p) => p.key).filter((k) => !k.startsWith("permissions.") || k === "permissions.view"),
  planner: [
    "dashboard.view",
    ...all("customers"),
    ...all("bookings"),
    ...all("trips"),
    ...only("pods", ["view", "verify"]),
    ...all("tickets"),
    ...only("vehicles", ["view"]),
    ...only("drivers", ["view"]),
  ],
  driver: [
    "dashboard.view",
    ...only("trips", ["view", "accept", "reject"]),
    ...only("pods", ["view", "upload"]),
    ...only("tickets", ["view", "create"]),
  ],
  customer: [
    "dashboard.view",
    ...only("bookings", ["view", "create", "update", "submit"]),
    ...only("trips", ["view", "track"]),
    ...only("pods", ["view"]),
    ...only("invoices", ["view"]),
    ...only("tickets", ["view", "create"]),
  ],
  finance: [
    "dashboard.view",
    ...only("invoices", ["view"]),
    ...all("payments"),
    ...only("salaries", ["view", "pay"]),
    ...all("reports"),
  ],
  management: [
    "dashboard.view",
    ...only("trips", ["view"]),
    ...only("invoices", ["view"]),
    ...only("payments", ["view"]),
    ...only("salaries", ["view", "review"]),
    ...all("reports"),
  ],
};

export { MODULES, DEFAULT_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, permissionKey };
