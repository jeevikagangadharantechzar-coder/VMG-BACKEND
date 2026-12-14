// Customer onboarding constants. Dropdown option lists live in settings (group "customer")
// so admins can change them without a deploy; these are the seeded defaults.

const CUSTOMER_TYPES = Object.freeze({ COMPANY: "COMPANY", INDIVIDUAL: "INDIVIDUAL" });
const CUSTOMER_STATUS = Object.freeze({
  PENDING_APPROVAL: "PENDING_APPROVAL",
  ACTIVE: "ACTIVE",
  CHANGES_REQUESTED: "CHANGES_REQUESTED",
  REJECTED: "REJECTED",
  INACTIVE: "INACTIVE",
});
const CONTACT_TYPES = ["OPERATION", "FINANCE", "POD"];
const CONTACT_PRIORITIES = ["PRIMARY", "SECONDARY"];

const MALAYSIA_STATES = [
  { name: "PERLIS", zone: "NORTH" },
  { name: "KEDAH", zone: "NORTH" },
  { name: "PULAU PINANG", zone: "NORTH" },
  { name: "PERAK", zone: "NORTH" },
  { name: "SELANGOR", zone: "CENTRAL" },
  { name: "KUALA LUMPUR", zone: "CENTRAL" },
  { name: "PUTRAJAYA", zone: "CENTRAL" },
  { name: "NEGERI SEMBILAN", zone: "CENTRAL" },
  { name: "MELAKA", zone: "SOUTH" },
  { name: "JOHOR", zone: "SOUTH" },
  { name: "PAHANG", zone: "EAST COAST" },
  { name: "TERENGGANU", zone: "EAST COAST" },
  { name: "KELANTAN", zone: "EAST COAST" },
  { name: "SABAH", zone: "EAST MALAYSIA" },
  { name: "SARAWAK", zone: "EAST MALAYSIA" },
  { name: "LABUAN", zone: "EAST MALAYSIA" },
];

const json = (v) => JSON.stringify(v);
const opt = (key, value, label) => ({ key: `customer.${key}`, value: json(value), type: "JSON", group: "customer", label, isPublic: true });

const CUSTOMER_SETTINGS = [
  opt("currencies", [{ value: "MYR", label: "MYR - Malaysian Ringgit" }], "Currencies"),
  opt("credit_terms_days", [0, 7, 14, 30, 45, 60, 90], "Credit terms (days)"),
  opt("invoice_frequencies", [{ value: "SUMMARY", label: "Summary" }, { value: "INDIVIDUAL", label: "Individual (per trip)" }], "Invoice frequency"),
  opt("billing_cycles", [
    { value: "SINGLE", label: "Single (pay per trip)" },
    { value: "WEEKLY", label: "Weekly" },
    { value: "MONTHLY", label: "Monthly" },
  ], "Billing cycle"),
  opt("einvoice_id_types", [
    { value: "BRN", label: "Business registration no (BRN)" },
    { value: "NRIC", label: "NRIC" },
    { value: "PASSPORT", label: "Passport" },
    { value: "ARMY", label: "Army ID" },
  ], "e-Invoice ID type"),
  opt("countries", ["MALAYSIA"], "Countries"),
  opt("zones", ["NORTH", "CENTRAL", "SOUTH", "EAST COAST", "EAST MALAYSIA"], "Zones"),
  opt("states", MALAYSIA_STATES, "States (with zone)"),
  opt("categories", ["QUOTED", "NON-QUOTED", "CONTRACT"], "Customer type / category (requested by customer, confirmed by VMG)"),
  { key: "customer.code_prefix", value: "CID", type: "STRING", group: "customer", label: "Customer ID prefix" },
  { key: "customer.code_digits", value: "5", type: "NUMBER", group: "customer", label: "Customer ID number length" },
  { key: "customer.default_pod_local_hours", value: "24", type: "NUMBER", group: "customer", label: "Default POD local (hrs)" },
  { key: "customer.default_pod_outstation_hours", value: "48", type: "NUMBER", group: "customer", label: "Default POD outstation (hrs)" },
];

export { CUSTOMER_TYPES, CUSTOMER_STATUS, CONTACT_TYPES, CONTACT_PRIORITIES, MALAYSIA_STATES, CUSTOMER_SETTINGS };
