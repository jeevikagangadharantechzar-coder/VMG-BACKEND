// Trucks master data. The type dropdown lives in settings so admins can change it without a deploy.
const TRUCK_STATUS = Object.freeze({ ACTIVE: "ACTIVE", MAINTENANCE: "MAINTENANCE", INACTIVE: "INACTIVE" });
const TRUCK_STATUS_LABELS = Object.freeze({ ACTIVE: "Active", MAINTENANCE: "Under maintenance", INACTIVE: "Inactive" });

const DEFAULT_TRUCK_TYPES = ["LORRY", "BOX_TRUCK", "CURTAIN_SIDER", "FLATBED", "TRAILER", "REFRIGERATED"];

const TRUCK_SETTINGS = [
  { key: "truck.types", value: JSON.stringify(DEFAULT_TRUCK_TYPES), type: "JSON", group: "truck", label: "Truck types", isPublic: true },
];

export { TRUCK_STATUS, TRUCK_STATUS_LABELS, DEFAULT_TRUCK_TYPES, TRUCK_SETTINGS };
