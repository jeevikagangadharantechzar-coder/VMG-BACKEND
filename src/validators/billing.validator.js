import { z, idParam, listQuery } from "./common.validator.js";
import { INVOICE_TABS, PAYMENT_METHODS } from "../constants/index.js";

const optText = (max) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
// For edits: left out = unchanged (undefined), "" or null = cleared
const editText = (max) => z.string().trim().max(max).transform((v) => v || null).nullable().optional();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const id = z.coerce.number().int().positive();
const money = z.coerce.number().positive("Must be more than 0").max(99999999).multipleOf(0.01, "At most 2 decimals");

const extraItem = z.object({
  description: z.string().trim().min(2, "Describe the charge").max(500),
  amount: z.coerce.number().min(-99999999).max(99999999).multipleOf(0.01, "At most 2 decimals"), // negative = discount
});

/* ---------- Billing page ---------- */
const unbilled = {
  query: z.object({
    customerId: id.optional(),
    search: z.string().trim().optional(),
    from: dateOnly.optional(), // completed from (inclusive)
    to: dateOnly.optional(),
  }),
};

const create = {
  body: z.object({
    customerId: id,
    bookingIds: z.array(id).min(1, "Choose at least 1 trip").max(200),
    extraItems: z.array(extraItem).max(50).optional(),
    notes: optText(1000),
  }),
};

const generate = {
  body: z
    .object({
      customerId: id.optional(), // empty = every customer
      to: dateOnly.optional(), // trips completed up to this day (default: all)
    })
    .default({}),
};

const update = {
  params: idParam,
  body: z
    .object({
      notes: editText(1000),
      creditTermsDays: z.coerce.number().int().min(0).max(365).optional(),
      bookingIds: z.array(id).max(200).optional(), // full list of trips on the draft
      extraItems: z.array(extraItem).max(50).optional(), // full list of extra charges
    })
    .refine((b) => Object.values(b).some((v) => v !== undefined), "Nothing to update"),
};

const byId = { params: idParam };
const voidInvoice = { params: idParam, body: z.object({ reason: z.string().trim().min(3, "Give a reason").max(500) }) };

const list = {
  query: listQuery.extend({
    tab: z.enum(INVOICE_TABS).optional(),
    customerId: id.optional(),
    from: dateOnly.optional(), // issue date from (inclusive)
    to: dateOnly.optional(),
  }),
};

/* ---------- Payments ---------- */
const paymentFields = {
  amount: money,
  method: z.enum(PAYMENT_METHODS).default("BANK_TRANSFER"),
  reference: optText(100),
  paidAt: dateOnly.optional(), // default today
  note: optText(500),
};
const addPayment = { params: idParam, body: z.object(paymentFields) };
const updatePayment = {
  params: idParam,
  body: z
    .object({
      amount: money.optional(),
      method: z.enum(PAYMENT_METHODS).optional(),
      reference: editText(100),
      paidAt: dateOnly.optional(),
      note: editText(500),
    })
    .refine((b) => Object.values(b).some((v) => v !== undefined), "Nothing to update"),
};
const listPayments = {
  query: listQuery.extend({
    customerId: id.optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    from: dateOnly.optional(), // paid from (inclusive)
    to: dateOnly.optional(),
  }),
};

/* ---------- Customer app ---------- */
const myList = { query: listQuery.extend({ tab: z.enum(["unpaid", "paid", "all"]).optional() }) };

export { unbilled, create, generate, update, byId, voidInvoice, list, addPayment, updatePayment, listPayments, myList };
