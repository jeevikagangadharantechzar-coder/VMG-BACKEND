// Billing: invoices from completed trips, and payments received.

const INVOICE_STATUS = Object.freeze({ DRAFT: "DRAFT", ISSUED: "ISSUED", PAID: "PAID", VOID: "VOID" });
const INVOICE_TYPE = Object.freeze({ SUMMARY: "SUMMARY", INDIVIDUAL: "INDIVIDUAL" });
const PAYMENT_METHODS = ["BANK_TRANSFER", "CHEQUE", "CASH", "ONLINE", "OTHER"];

const PAYMENT_METHOD_LABELS = Object.freeze({
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CASH: "Cash",
  ONLINE: "Online payment",
  OTHER: "Other",
});

// Label of an invoice, from its status + payment ("Partly paid", "Overdue").
const INVOICE_STATE_LABELS = Object.freeze({
  DRAFT: "Draft",
  UNPAID: "Unpaid",
  PARTLY_PAID: "Partly paid",
  OVERDUE: "Overdue",
  PAID: "Paid",
  VOID: "Void",
});

// Invoice list tabs (web): draft | unpaid (issued, not fully paid) | overdue | paid | void | all
const INVOICE_TABS = ["draft", "unpaid", "overdue", "paid", "void", "all"];

const BILLING_SETTINGS = [
  { key: "billing.invoice_prefix", value: "INV", type: "STRING", group: "billing", label: "Default invoice prefix (a customer's own prefix wins)" },
  { key: "billing.invoice_digits", value: "4", type: "NUMBER", group: "billing", label: "Invoice running number length (INV-2026-0001)" },
  { key: "billing.only_completed_trips", value: "true", type: "BOOLEAN", group: "billing", label: "Invoice only completed trips (POD approved). Off = delivered trips too" },
  { key: "billing.default_credit_terms_days", value: "30", type: "NUMBER", group: "billing", label: "Default credit terms (days)" },
  { key: "billing.service_tax_percent", value: "6", type: "NUMBER", group: "billing", label: "Service tax (SST) % on invoices (0 = no tax)" },
  { key: "billing.bank_details", value: "", type: "STRING", group: "billing", label: "Bank details printed on invoices" },
];

export {
  INVOICE_STATUS, INVOICE_TYPE, PAYMENT_METHODS, PAYMENT_METHOD_LABELS, INVOICE_STATE_LABELS, INVOICE_TABS, BILLING_SETTINGS,
};
