import { CUSTOMER_SETTINGS } from "./customer.constant.js";
import { BOOKING_SETTINGS } from "./booking.constant.js";
import { TRUCK_SETTINGS } from "./truck.constant.js";
import { TRACKING_SETTINGS } from "./tracking.constant.js";

// Default application settings. Values are stored as strings and cast by `type`.
const DEFAULT_SETTINGS = [
  // General
  { key: "general.company_name", value: "VMG Transport", type: "STRING", group: "general", label: "Company name", isPublic: true },
  { key: "general.company_email", value: "", type: "STRING", group: "general", label: "Company email", isPublic: true },
  { key: "general.company_phone", value: "", type: "STRING", group: "general", label: "Company phone", isPublic: true },
  { key: "general.currency", value: "MYR", type: "STRING", group: "general", label: "Default currency", isPublic: true },
  { key: "general.timezone", value: "Asia/Kuala_Lumpur", type: "STRING", group: "general", label: "Timezone", isPublic: true },

  // Security / password policy (read by the auth + user services)
  { key: "security.password_min_length", value: "8", type: "NUMBER", group: "security", label: "Minimum password length", isPublic: true },
  { key: "security.password_require_uppercase", value: "true", type: "BOOLEAN", group: "security", label: "Require uppercase letter", isPublic: true },
  { key: "security.password_require_number", value: "true", type: "BOOLEAN", group: "security", label: "Require number", isPublic: true },
  { key: "security.password_require_symbol", value: "false", type: "BOOLEAN", group: "security", label: "Require symbol", isPublic: true },
  { key: "security.password_reset_expiry_minutes", value: "30", type: "NUMBER", group: "security", label: "Reset link expiry (minutes)" },

  // Trip rules from the flow document
  { key: "trip.pickup_early_minutes", value: "60", type: "NUMBER", group: "trip", label: "Driver must reach pickup before loading (minutes)" },
  { key: "trip.driver_reject_window_hours", value: "3", type: "NUMBER", group: "trip", label: "Driver can reject trip within (hours)" },
  { key: "trip.trip_types", value: '["ONE_WAY","TWO_WAY","CONSOLE"]', type: "JSON", group: "trip", label: "Trip types", isPublic: true },
  { key: "trip.goods_types", value: '["LOOSE","PALLET","BAG"]', type: "JSON", group: "trip", label: "Goods types", isPublic: true },

  // POD
  { key: "pod.reminder_interval_hours", value: "24", type: "NUMBER", group: "pod", label: "POD reminder interval (hours)" },
  { key: "pod.block_assignment_when_pending", value: "true", type: "BOOLEAN", group: "pod", label: "Block new trips while POD pending" },

  // Billing
  { key: "billing.invoice_prefix", value: "INV", type: "STRING", group: "billing", label: "Default invoice prefix" },
  { key: "billing.default_credit_terms_days", value: "30", type: "NUMBER", group: "billing", label: "Default credit terms (days)" },

  // Customer onboarding dropdowns + Customer ID format
  ...CUSTOMER_SETTINGS,

  // Booking ID format + booking form limits
  ...BOOKING_SETTINGS,

  // Truck type dropdown
  ...TRUCK_SETTINGS,

  // Live tracking: how often, how long
  ...TRACKING_SETTINGS,
];

export { DEFAULT_SETTINGS };
