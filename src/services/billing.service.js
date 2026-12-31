// Billing: invoices raised from completed trips, and the payments received against them.
//   Billing page:             completed trips not invoiced yet (grouped by customer) -> draft -> issue -> send.
//   Invoices & payments page: invoice ledger (unpaid / overdue / paid), record payments.
//   Customer app:             its issued invoices.
// A trip is on at most one live invoice (bookings.invoice_id). Deleting a draft or voiding an
// invoice frees its trips, so they can be invoiced again.
import { prisma, Booking, Customer, CustomerContact, Invoice, InvoicePayment, User } from "../models/index.model.js";
import { ApiError } from "../utils/index.js";
import { sendMail, escapeHtml } from "../utils/mailer.js";
import {
  BOOKING_STATUS as S, INVOICE_STATUS as I, INVOICE_TYPE, INVOICE_STATE_LABELS, PAYMENT_METHOD_LABELS,
} from "../constants/index.js";
import * as settingService from "./setting.service.js";
import * as bookingService from "./booking.service.js";
import { notifyCustomer } from "./notification.service.js";

/* ====================== Money + dates ====================== */

const num = (d) => (d == null ? 0 : Number(d));
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const DAY_MS = 86400000;
/** Today in the app time zone as "YYYY-MM-DD". */
const todayYmd = async () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: await bookingService.timezone(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/** A DATE column value ("YYYY-MM-DD" at UTC midnight). */
const asDate = (ymd) => new Date(`${ymd}T00:00:00Z`);
const ymdOf = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const addDays = (ymd, days) => ymdOf(new Date(asDate(ymd).getTime() + days * DAY_MS));

/** Local calendar days (YYYY-MM-DD) -> a DateTime range in the app time zone. */
const localRange = async (from, to) => {
  if (!from && !to) return undefined;
  const tz = await bookingService.timezone();
  const range = {};
  if (from) range.gte = bookingService.localDayStart(from, tz);
  if (to) range.lt = new Date(bookingService.localDayStart(to, tz).getTime() + DAY_MS);
  return range;
};

/* ====================== Shared pieces ====================== */

const customerSelect = {
  id: true, customerCode: true, type: true, businessName: true, fullName: true, branchName: true,
  billingCycle: true, invoiceFrequency: true, creditTermsDays: true, currency: true, invoicePrefix: true,
  serviceTaxB2bExempted: true,
};
const tripInclude = {
  routes: { orderBy: { sequence: "asc" }, include: { stops: { orderBy: [{ type: "desc" }, { sequence: "asc" }] } } },
};

/** Trips that can be invoiced: completed (or also delivered, if the billing setting allows). */
const billableStatuses = async () =>
  (await settingService.get("billing.only_completed_trips", true)) ? [S.COMPLETED] : [S.COMPLETED, S.DELIVERED];
/** Billable, priced trips that are on no invoice yet. */
const unbilledWhere = async () => ({ status: { in: await billableStatuses() }, invoiceId: null, price: { not: null } });

const titleCase = (s) => (s ? s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : s);

/** "TRP-00046 · Taiping → Klang · One Way · 29 Dec 2026" */
const tripLine = (b) => {
  const { from, to } = bookingService.endpoints((b.routes || []).map(bookingService.formatRoute));
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(b.completedAt ?? b.loadingAt));
  return [b.bookingCode, from && to ? `${titleCase(from.city)} → ${titleCase(to.city)}` : null, b.tripType ? titleCase(b.tripType.replace(/_/g, " ")) : null, date]
    .filter(Boolean)
    .join(" · ");
};

const formatTrip = (b) => {
  const { from, to } = bookingService.endpoints((b.routes || []).map(bookingService.formatRoute));
  return {
    id: b.id,
    bookingCode: b.bookingCode,
    completedAt: b.completedAt,
    loadingAt: b.loadingAt,
    from,
    to,
    tripType: b.tripType,
    truckNo: b.truckNo,
    price: num(b.price),
    currency: b.currency,
    description: tripLine(b),
  };
};

const customerBrief = (c) =>
  c && {
    id: c.id,
    customerCode: c.customerCode,
    displayName: bookingService.customerName(c),
    branchName: c.branchName,
    billingCycle: c.billingCycle,
    invoiceFrequency: c.invoiceFrequency ?? INVOICE_TYPE.SUMMARY,
    creditTermsDays: c.creditTermsDays,
  };

/** The customer's billing address and tax IDs, frozen on the invoice when it is issued. */
const billToOf = async (customerId) => {
  const c = await Customer.findUnique({ where: { id: customerId }, include: { contacts: true } });
  const finance = c.contacts.find((x) => x.type === "FINANCE" && x.priority === "PRIMARY") ?? c.contacts.find((x) => x.type === "FINANCE");
  return {
    name: bookingService.customerName(c),
    customerCode: c.customerCode,
    branchName: c.branchName,
    attention: finance?.fullName ?? null,
    addressLines: [c.addressLine1, c.addressLine2, [c.postalCode, titleCase(c.city)].filter(Boolean).join(" "), [titleCase(c.state), titleCase(c.country)].filter(Boolean).join(", ")].filter(Boolean),
    phone: c.primaryPhone,
    email: finance?.email ?? null,
    companyRegistration: c.companyRegistration,
    sstNumber: c.sstNumber,
    tinNumber: c.tinNumber,
    einvoiceIdType: c.einvoiceIdType,
    einvoiceIdValue: c.einvoiceIdValue,
  };
};

/** "Overdue", "Partly paid"...: the status plus what has been paid and the due date. */
const stateOf = (inv, today) => {
  if (inv.status !== I.ISSUED) return inv.status;
  if (inv.dueDate && ymdOf(inv.dueDate) < today) return "OVERDUE";
  return num(inv.amountPaid) > 0 ? "PARTLY_PAID" : "UNPAID";
};

const formatPayment = (p) => ({
  id: p.id,
  invoiceId: p.invoiceId,
  amount: num(p.amount),
  method: p.method,
  methodLabel: PAYMENT_METHOD_LABELS[p.method],
  reference: p.reference,
  paidAt: ymdOf(p.paidAt),
  note: p.note,
  recordedBy: p.recordedBy ? { id: p.recordedBy, name: p.recorderName } : null,
  createdAt: p.createdAt,
  ...(p.invoice && {
    invoice: { id: p.invoice.id, invoiceNo: p.invoice.invoiceNo, customer: customerBrief(p.invoice.customer) },
  }),
});

const format = (inv, today, { forCustomer = false } = {}) => {
  const state = stateOf(inv, today);
  const balance = inv.status === I.VOID ? 0 : round2(num(inv.total) - num(inv.amountPaid));
  const due = ymdOf(inv.dueDate);
  const out = {
    id: inv.id,
    invoiceNo: inv.invoiceNo,
    status: inv.status,
    state,
    stateLabel: INVOICE_STATE_LABELS[state],
    type: inv.type,
    currency: inv.currency,
    customer: customerBrief(inv.customer),
    billTo: inv.billTo,
    periodFrom: inv.periodFrom,
    periodTo: inv.periodTo,
    creditTermsDays: inv.creditTermsDays,
    issueDate: ymdOf(inv.issueDate),
    dueDate: due,
    daysOverdue: state === "OVERDUE" ? Math.round((asDate(today) - asDate(due)) / DAY_MS) : 0,
    subtotal: num(inv.subtotal),
    taxRate: num(inv.taxRate),
    taxAmount: num(inv.taxAmount),
    total: num(inv.total),
    amountPaid: num(inv.amountPaid),
    balance,
    notes: inv.notes,
    tripCount: inv._count?.bookings ?? inv.items?.filter((x) => x.bookingId).length ?? 0,
    issuedAt: inv.issuedAt,
    sentAt: inv.sentAt,
    sentTo: forCustomer ? undefined : inv.sentTo,
    paidAt: inv.paidAt,
    voidedAt: inv.voidedAt,
    voidReason: inv.voidReason,
    createdAt: inv.createdAt,
  };
  if (inv.items) {
    out.items = inv.items.map((x) => ({
      id: x.id,
      bookingId: x.bookingId,
      bookingCode: x.booking?.bookingCode ?? null,
      description: x.description,
      amount: num(x.amount),
      isExtra: !x.bookingId,
    }));
  }
  if (inv.payments) out.payments = inv.payments.map(formatPayment);
  return out;
};

const detailInclude = {
  customer: { select: customerSelect },
  items: { orderBy: [{ sequence: "asc" }, { id: "asc" }], include: { booking: { select: { bookingCode: true } } } },
  payments: { orderBy: [{ paidAt: "asc" }, { id: "asc" }] },
};

const load = async (id, db = prisma) => {
  const inv = await db.invoice.findUnique({ where: { id: Number(id) }, include: detailInclude });
  if (!inv) throw ApiError.notFound("Invoice not found");
  return inv;
};

const taxRateFor = async (customer) =>
  customer.serviceTaxB2bExempted ? 0 : Math.max(0, num(await settingService.get("billing.service_tax_percent", 6)));

/** Item lines -> subtotal, tax, total. */
const totalsOf = (amounts, taxRate) => {
  const subtotal = round2(amounts.reduce((a, n) => a + num(n), 0));
  const taxAmount = round2((subtotal * num(taxRate)) / 100);
  return { subtotal, taxAmount, total: round2(subtotal + taxAmount) };
};

/** Loads the trips to bill and checks they can be billed for this customer (optionally already on this draft). */
const billableTrips = async (db, customerId, bookingIds, invoiceId = null) => {
  const ids = [...new Set(bookingIds.map(Number))];
  const statuses = await billableStatuses();
  const trips = await db.booking.findMany({ where: { id: { in: ids } }, include: tripInclude, orderBy: [{ completedAt: "asc" }, { id: "asc" }] });
  const byId = new Map(trips.map((b) => [b.id, b]));
  for (const id of ids) {
    const b = byId.get(id);
    if (!b) throw ApiError.notFound(`Trip ${id} not found`);
    if (b.customerId !== customerId) throw ApiError.badRequest(`${b.bookingCode} belongs to another customer`);
    if (!statuses.includes(b.status)) throw ApiError.badRequest(`${b.bookingCode} is not ${statuses.length > 1 ? "delivered" : "completed"} yet`);
    if (b.price == null) throw ApiError.badRequest(`${b.bookingCode} has no price`);
    if (b.invoiceId && b.invoiceId !== invoiceId) throw ApiError.conflict(`${b.bookingCode} is already on another invoice`);
  }
  return trips;
};

/** Writes the lines of a draft (trips first, then extra charges) and its totals. */
const writeLines = async (tx, invoice, trips, extraItems) => {
  const lines = [
    ...trips.map((b) => ({ bookingId: b.id, description: tripLine(b), amount: round2(num(b.price)) })),
    ...extraItems.map((x) => ({ bookingId: null, description: x.description, amount: round2(x.amount) })),
  ].map((x, i) => ({ ...x, sequence: i + 1 }));
  const dates = trips.map((b) => b.completedAt ?? b.loadingAt).sort((a, b) => a - b);

  await tx.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });
  await tx.booking.updateMany({ where: { invoiceId: invoice.id, id: { notIn: trips.map((b) => b.id) } }, data: { invoiceId: null } });
  if (trips.length) {
    // Only trips that are still free (or already on this draft): two people billing the same trip get a conflict.
    const r = await tx.booking.updateMany({
      where: { id: { in: trips.map((b) => b.id) }, OR: [{ invoiceId: null }, { invoiceId: invoice.id }] },
      data: { invoiceId: invoice.id },
    });
    if (r.count !== trips.length) throw ApiError.conflict("A trip was just invoiced by someone else. Refresh and try again");
  }
  await tx.invoiceItem.createMany({ data: lines.map((x) => ({ ...x, invoiceId: invoice.id })) });
  await tx.invoice.update({
    where: { id: invoice.id },
    data: {
      ...totalsOf(lines.map((x) => x.amount), invoice.taxRate),
      type: trips.length === 1 && !extraItems.length ? INVOICE_TYPE.INDIVIDUAL : INVOICE_TYPE.SUMMARY,
      periodFrom: dates[0] ?? null,
      periodTo: dates[dates.length - 1] ?? null,
    },
  });
};

/** New draft for one customer from these trips (+ extra charges). Returns its id. */
const createDraft = async (customer, trips, { extraItems = [], notes = null } = {}, user) =>
  prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.create({
      data: {
        customerId: customer.id,
        currency: customer.currency ?? "MYR",
        creditTermsDays: customer.creditTermsDays ?? 0,
        taxRate: await taxRateFor(customer),
        notes,
        createdBy: user.id,
      },
    });
    await writeLines(tx, invoice, trips, extraItems);
    return invoice.id;
  });

const assertStatus = (inv, statuses, action) => {
  if (statuses.includes(inv.status)) return;
  const why = {
    [I.DRAFT]: "This invoice is still a draft. Issue it first",
    [I.ISSUED]: "This invoice is already issued",
    [I.PAID]: "This invoice is already paid",
    [I.VOID]: "This invoice is void",
  }[inv.status];
  throw ApiError.badRequest(why ?? `Cannot ${action} this invoice`);
};

/* ====================== Billing page: unbilled trips ====================== */

/** Completed trips not invoiced yet, grouped by customer, oldest first. */
const unbilled = async (q = {}) => {
  const where = await unbilledWhere();
  if (q.customerId) where.customerId = q.customerId;
  const completedAt = await localRange(q.from, q.to);
  if (completedAt) where.completedAt = completedAt;
  if (q.search) {
    where.OR = [
      { bookingCode: { contains: q.search } },
      { customer: { businessName: { contains: q.search } } },
      { customer: { fullName: { contains: q.search } } },
      { customer: { customerCode: { contains: q.search } } },
    ];
  }
  const LIMIT = 500;
  const trips = await Booking.findMany({
    where,
    include: { ...tripInclude, customer: { select: customerSelect } },
    orderBy: [{ completedAt: "asc" }, { id: "asc" }],
    take: LIMIT + 1,
  });
  const groups = new Map();
  for (const b of trips.slice(0, LIMIT)) {
    if (!groups.has(b.customerId)) groups.set(b.customerId, { customer: customerBrief(b.customer), currency: b.currency, trips: [] });
    groups.get(b.customerId).trips.push(formatTrip(b));
  }
  const customers = [...groups.values()].map((g) => ({
    ...g,
    tripCount: g.trips.length,
    total: round2(g.trips.reduce((a, t) => a + t.price, 0)),
    oldestCompletedAt: g.trips[0]?.completedAt ?? null,
  }));
  return {
    customers,
    meta: {
      customers: customers.length,
      trips: customers.reduce((a, g) => a + g.tripCount, 0),
      amount: round2(customers.reduce((a, g) => a + g.total, 0)),
      truncated: trips.length > LIMIT, // more than 500 trips: narrow the filters
    },
  };
};

/* ====================== Drafts ====================== */

/** One draft from chosen trips of one customer. */
const create = async ({ customerId, bookingIds, extraItems = [], notes }, user) => {
  const customer = await Customer.findFirst({ where: { id: customerId, deletedAt: null }, select: customerSelect });
  if (!customer) throw ApiError.notFound("Customer not found");
  const trips = await billableTrips(prisma, customer.id, bookingIds);
  const id = await createDraft(customer, trips, { extraItems, notes }, user);
  return getById(id);
};

/**
 * Drafts for every unbilled trip (optionally one customer, completed up to a day), following each
 * customer's invoice frequency: INDIVIDUAL = one invoice per trip, SUMMARY = one invoice for all its trips.
 */
const generate = async ({ customerId, to }, user) => {
  const where = await unbilledWhere();
  if (customerId) where.customerId = customerId;
  if (to) where.completedAt = await localRange(null, to);
  const trips = await Booking.findMany({ where, include: { ...tripInclude, customer: { select: customerSelect } }, orderBy: [{ completedAt: "asc" }, { id: "asc" }], take: 1000 });
  if (!trips.length) throw ApiError.badRequest("No completed trips waiting to be invoiced");

  const byCustomer = new Map();
  trips.forEach((b) => {
    if (!byCustomer.has(b.customerId)) byCustomer.set(b.customerId, { customer: b.customer, trips: [] });
    byCustomer.get(b.customerId).trips.push(b);
  });
  const ids = [];
  for (const { customer, trips: list } of byCustomer.values()) {
    const batches = customer.invoiceFrequency === INVOICE_TYPE.INDIVIDUAL ? list.map((b) => [b]) : [list];
    for (const batch of batches) {
      try {
        ids.push(await createDraft(customer, batch, {}, user));
      } catch (e) {
        if (e.statusCode !== 409) throw e; // a trip was billed meanwhile: skip it
      }
    }
  }
  const today = await todayYmd();
  const created = await Invoice.findMany({ where: { id: { in: ids } }, include: { customer: { select: customerSelect }, _count: { select: { bookings: true } } }, orderBy: { id: "asc" } });
  return { created: created.length, invoices: created.map((x) => format(x, today)) };
};

/** Edit a draft: notes, credit terms, the trips on it and the extra charges (both given as the full list). */
const update = async (id, body, user) => {
  const inv = await load(id);
  assertStatus(inv, [I.DRAFT], "edit");
  await prisma.$transaction(async (tx) => {
    const data = {};
    if (body.notes !== undefined) data.notes = body.notes;
    if (body.creditTermsDays !== undefined) data.creditTermsDays = body.creditTermsDays;
    if (Object.keys(data).length) await tx.invoice.update({ where: { id: inv.id }, data });
    if (body.bookingIds !== undefined || body.extraItems !== undefined) {
      const bookingIds = body.bookingIds ?? inv.items.filter((x) => x.bookingId).map((x) => x.bookingId);
      const extras = body.extraItems ?? inv.items.filter((x) => !x.bookingId).map((x) => ({ description: x.description, amount: num(x.amount) }));
      if (!bookingIds.length && !extras.length) throw ApiError.badRequest("An invoice needs at least 1 trip or charge");
      const trips = await billableTrips(tx, inv.customerId, bookingIds, inv.id);
      await writeLines(tx, inv, trips, extras);
    }
  });
  return getById(inv.id, user);
};

/** Delete a draft; its trips go back to "not invoiced". */
const remove = async (id) => {
  const inv = await load(id);
  assertStatus(inv, [I.DRAFT], "delete");
  await prisma.$transaction(async (tx) => {
    await tx.booking.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
    await tx.invoice.delete({ where: { id: inv.id } });
  });
  return { id: inv.id, deleted: true };
};

/* ====================== Issue, send, void ====================== */

/** "INV-2026-0001": prefix (the customer's, else the billing setting), year of issue, running number per prefix + year. */
const nextInvoiceNo = async (tx, customer, issueYmd) => {
  const raw = (customer.invoicePrefix || (await settingService.get("billing.invoice_prefix", "INV")) || "INV").trim().replace(/[-/]+$/, "");
  const prefix = `${raw}-${issueYmd.slice(0, 4)}-`;
  const digits = Number(await settingService.get("billing.invoice_digits", 4)) || 4;
  const recent = await tx.invoice.findMany({
    where: { invoiceNo: { startsWith: prefix } },
    orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    take: 50,
    select: { invoiceNo: true },
  });
  const n = bookingService.highestCodeNumber(recent.map((x) => x.invoiceNo), prefix) + 1;
  return `${prefix}${String(n).padStart(digits, "0")}`;
};

/** Draft -> issued: gets its number, issue + due date, and the customer's details frozen on it. */
const issue = async (id, user) => {
  const inv = await load(id);
  assertStatus(inv, [I.DRAFT], "issue");
  if (!inv.items.length) throw ApiError.badRequest("An invoice needs at least 1 trip or charge");
  if (num(inv.total) <= 0) throw ApiError.badRequest("The invoice total must be more than 0");
  const today = await todayYmd();
  const billTo = await billToOf(inv.customerId);

  await bookingService.withCodeRetry(() =>
    prisma.$transaction(async (tx) => {
      const r = await tx.invoice.updateMany({
        where: { id: inv.id, status: I.DRAFT },
        data: {
          status: I.ISSUED,
          invoiceNo: await nextInvoiceNo(tx, inv.customer, today),
          issueDate: asDate(today),
          dueDate: asDate(addDays(today, inv.creditTermsDays)),
          billTo,
          issuedAt: new Date(),
          issuedBy: user.id,
        },
      });
      if (!r.count) throw ApiError.conflict("This invoice was just changed. Refresh and try again");
    })
  );
  const issued = await getById(inv.id);
  notifyCustomer(inv.customerId, {
    type: "INVOICE_ISSUED",
    title: "New invoice",
    body: `${issued.invoiceNo}: ${issued.currency} ${issued.total.toFixed(2)}, due ${issued.dueDate}.`,
    data: { invoiceId: String(issued.id), invoiceNo: issued.invoiceNo, route: "invoice" },
  });
  return issued;
};

/** Finance contacts' emails, else the customer's logins. */
const recipientsOf = async (customerId) => {
  const contacts = await CustomerContact.findMany({ where: { customerId, type: "FINANCE", email: { not: null } }, orderBy: { priority: "asc" } });
  const emails = contacts.map((c) => c.email).filter(Boolean);
  if (emails.length) return [...new Set(emails)];
  const users = await User.findMany({ where: { customerId, deletedAt: null }, select: { email: true } });
  return [...new Set(users.map((u) => u.email).filter(Boolean))];
};

const money = (cur, n) => `${cur} ${num(n).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const invoiceEmail = (inv, company, bank) => {
  const rows = inv.items.map((x) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${escapeHtml(x.description)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${money(inv.currency, x.amount)}</td></tr>`).join("");
  const sum = (label, value, bold) => `<tr><td style="padding:4px 8px;text-align:right">${label}</td><td style="padding:4px 8px;text-align:right">${bold ? `<b>${value}</b>` : value}</td></tr>`;
  return {
    subject: `${company} - Invoice ${inv.invoiceNo}`,
    text: [
      `Hi ${inv.billTo?.attention || inv.billTo?.name || ""},`,
      `Please find invoice ${inv.invoiceNo} dated ${inv.issueDate}.`,
      ...inv.items.map((x) => `- ${x.description}: ${money(inv.currency, x.amount)}`),
      `Subtotal: ${money(inv.currency, inv.subtotal)}`,
      inv.taxRate ? `Service tax ${inv.taxRate}%: ${money(inv.currency, inv.taxAmount)}` : "",
      `Total: ${money(inv.currency, inv.total)}`,
      `Balance due: ${money(inv.currency, inv.balance)} by ${inv.dueDate}`,
      bank ? `Payment to: ${bank}` : "",
      company,
    ].filter(Boolean).join("\n\n"),
    html: `
  <div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#222">
    <h2 style="color:#0B4DA2">${escapeHtml(company)}</h2>
    <p>Hi ${escapeHtml(inv.billTo?.attention || inv.billTo?.name || "")},</p>
    <p>Please find invoice <b>${escapeHtml(inv.invoiceNo)}</b> dated ${inv.issueDate}. Payment is due by <b>${inv.dueDate}</b>.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
      ${sum("Subtotal", money(inv.currency, inv.subtotal))}
      ${inv.taxRate ? sum(`Service tax ${inv.taxRate}%`, money(inv.currency, inv.taxAmount)) : ""}
      ${sum("Total", money(inv.currency, inv.total), true)}
      ${inv.amountPaid ? sum("Paid", money(inv.currency, inv.amountPaid)) : ""}
      ${sum("Balance due", money(inv.currency, inv.balance), true)}
    </table>
    ${bank ? `<p style="font-size:13px">Payment to: ${escapeHtml(bank)}</p>` : ""}
    <p style="font-size:12px;color:#666">${escapeHtml(company)}</p>
  </div>`,
  };
};

/** Emails the invoice to the customer (a draft is issued first). */
const send = async (id, user) => {
  let inv = await load(id);
  assertStatus(inv, [I.DRAFT, I.ISSUED, I.PAID], "send");
  if (inv.status === I.DRAFT) await issue(inv.id, user);
  const recipients = await recipientsOf(inv.customerId);
  if (!recipients.length) throw ApiError.badRequest("This customer has no email. Add a finance contact email first");

  const invoice = await getById(inv.id);
  const [company, bank] = await Promise.all([
    settingService.get("general.company_name", "VMG Transport"),
    settingService.get("billing.bank_details", ""),
  ]);
  const mail = invoiceEmail(invoice, company, bank);
  const emailed = await sendMail({ to: recipients.join(", "), ...mail });
  if (emailed) await Invoice.update({ where: { id: inv.id }, data: { sentAt: new Date(), sentTo: recipients.join(", ").slice(0, 500) } });
  inv = await getById(inv.id);
  return { invoice: inv, emailed, recipients };
};

/** Cancel an issued invoice (no payments on it). Its trips can be invoiced again; the number stays used. */
const voidInvoice = async (id, reason, user) => {
  const inv = await load(id);
  if (inv.status === I.DRAFT) throw ApiError.badRequest("A draft is not issued yet. Delete it instead");
  assertStatus(inv, [I.ISSUED], "void");
  if (num(inv.amountPaid) > 0) throw ApiError.badRequest("This invoice has payments. Remove them first");
  await prisma.$transaction(async (tx) => {
    const r = await tx.invoice.updateMany({
      where: { id: inv.id, status: I.ISSUED, amountPaid: 0 },
      data: { status: I.VOID, voidedAt: new Date(), voidedBy: user.id, voidReason: reason },
    });
    if (!r.count) throw ApiError.conflict("This invoice was just changed. Refresh and try again");
    await tx.booking.updateMany({ where: { invoiceId: inv.id }, data: { invoiceId: null } });
  });
  return getById(inv.id);
};

/* ====================== Invoice list + detail ====================== */

const TAB_WHERE = (tab, today) =>
  ({
    draft: { status: I.DRAFT },
    unpaid: { status: I.ISSUED },
    overdue: { status: I.ISSUED, dueDate: { lt: asDate(today) } },
    paid: { status: I.PAID },
    void: { status: I.VOID },
    all: {},
  })[tab];

const listFilters = async (q) => {
  const where = {};
  if (q.customerId) where.customerId = q.customerId;
  if (q.from || q.to) {
    where.issueDate = {};
    if (q.from) where.issueDate.gte = asDate(q.from);
    if (q.to) where.issueDate.lte = asDate(q.to);
  }
  if (q.search) {
    where.OR = [
      { invoiceNo: { contains: q.search } },
      { customer: { businessName: { contains: q.search } } },
      { customer: { fullName: { contains: q.search } } },
      { customer: { customerCode: { contains: q.search } } },
      { items: { some: { booking: { bookingCode: { contains: q.search } } } } },
    ];
  }
  return where;
};

const tabCounts = async (filters, today) => {
  const tabs = ["draft", "unpaid", "overdue", "paid", "void", "all"];
  const values = await Promise.all(tabs.map((t) => Invoice.count({ where: { AND: [filters, TAB_WHERE(t, today)] } })));
  return Object.fromEntries(tabs.map((t, i) => [t, values[i]]));
};

const ORDER = {
  draft: [{ createdAt: "desc" }],
  overdue: [{ dueDate: "asc" }, { id: "asc" }],
  unpaid: [{ dueDate: "asc" }, { id: "asc" }],
};

const list = async (q = {}) => {
  const tab = q.tab ?? "all";
  const today = await todayYmd();
  const page = q.page ?? 1;
  const limit = q.limit ?? 20;
  const filters = await listFilters(q);
  const where = { AND: [filters, TAB_WHERE(tab, today)] };
  const [rows, total, counts] = await Promise.all([
    Invoice.findMany({
      where,
      include: { customer: { select: customerSelect }, _count: { select: { bookings: true } } },
      orderBy: ORDER[tab] ?? [{ issueDate: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    Invoice.count({ where }),
    tabCounts(filters, today),
  ]);
  return { items: rows.map((x) => format(x, today)), meta: { total, page, limit, totalPages: Math.ceil(total / limit), tab, counts } };
};

/** Who the invoice is from (printed on the invoice). */
const issuer = async () => {
  const [name, email, phone, bankDetails] = await Promise.all([
    settingService.get("general.company_name", "VMG Transport"),
    settingService.get("general.company_email", ""),
    settingService.get("general.company_phone", ""),
    settingService.get("billing.bank_details", ""),
  ]);
  return { name, email: email || null, phone: phone || null, bankDetails: bankDetails || null };
};

const getById = async (id) => ({ ...format(await load(id), await todayYmd()), issuer: await issuer() });

/** Money in one place: outstanding, overdue, collected this month, and what is waiting to be invoiced. */
const summary = async () => {
  const today = await todayYmd();
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const [open, overdue, paidMonth, drafts, unbilledAgg] = await Promise.all([
    Invoice.aggregate({ where: { status: I.ISSUED }, _sum: { total: true, amountPaid: true }, _count: { _all: true } }),
    Invoice.aggregate({ where: { status: I.ISSUED, dueDate: { lt: asDate(today) } }, _sum: { total: true, amountPaid: true }, _count: { _all: true } }),
    InvoicePayment.aggregate({ where: { paidAt: { gte: asDate(monthStart), lt: asDate(nextMonth) }, invoice: { status: { not: I.VOID } } }, _sum: { amount: true }, _count: { _all: true } }),
    Invoice.count({ where: { status: I.DRAFT } }),
    Booking.aggregate({ where: await unbilledWhere(), _sum: { price: true }, _count: { _all: true } }),
  ]);
  const owed = (a) => round2(num(a._sum.total) - num(a._sum.amountPaid));
  return {
    currency: await settingService.get("general.currency", "MYR"),
    outstanding: { amount: owed(open), invoices: open._count._all },
    overdue: { amount: owed(overdue), invoices: overdue._count._all },
    collectedThisMonth: { amount: round2(num(paidMonth._sum.amount)), payments: paidMonth._count._all },
    drafts,
    unbilled: { amount: round2(num(unbilledAgg._sum.price)), trips: unbilledAgg._count._all },
  };
};

/** Small counts for the sidebar badges and /api/counts. */
const counts = async () => {
  const today = await todayYmd();
  const [unbilledTrips, drafts, unpaid, overdue] = await Promise.all([
    Booking.count({ where: await unbilledWhere() }),
    Invoice.count({ where: { status: I.DRAFT } }),
    Invoice.count({ where: { status: I.ISSUED } }),
    Invoice.count({ where: { status: I.ISSUED, dueDate: { lt: asDate(today) } } }),
  ]);
  return { unbilledTrips, drafts, unpaid, overdue };
};

/* ====================== Payments ====================== */

const paymentInclude = { invoice: { select: { id: true, invoiceNo: true, customer: { select: customerSelect } } } };

/** Recomputes what is paid on the invoice and flips it between ISSUED and PAID. */
const settle = async (tx, invoiceId) => {
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
  const { _sum } = await tx.invoicePayment.aggregate({ where: { invoiceId }, _sum: { amount: true } });
  const paid = round2(num(_sum.amount));
  if (paid > num(inv.total) + 0.001) throw ApiError.badRequest(`More than the invoice total (${inv.currency} ${num(inv.total).toFixed(2)})`);
  const full = paid >= num(inv.total) - 0.001;
  await tx.invoice.update({
    where: { id: invoiceId },
    data: { amountPaid: paid, status: full ? I.PAID : I.ISSUED, paidAt: full ? inv.paidAt ?? new Date() : null },
  });
};

const assertPaidAt = async (paidAt) => {
  if (paidAt && paidAt > (await todayYmd())) throw ApiError.badRequest("Payment date cannot be in the future");
};

/** Record money received for an issued invoice (up to its balance). */
const addPayment = async (invoiceId, body, user) => {
  const inv = await load(invoiceId);
  assertStatus(inv, [I.ISSUED], "add a payment to");
  await assertPaidAt(body.paidAt);
  const balance = round2(num(inv.total) - num(inv.amountPaid));
  if (body.amount > balance + 0.001) throw ApiError.badRequest(`The balance is ${inv.currency} ${balance.toFixed(2)}`);
  await prisma.$transaction(async (tx) => {
    await tx.invoicePayment.create({
      data: {
        invoiceId: inv.id,
        amount: round2(body.amount),
        method: body.method,
        reference: body.reference,
        paidAt: asDate(body.paidAt ?? (await todayYmd())),
        note: body.note,
        recordedBy: user.id,
        recorderName: user.name,
      },
    });
    await settle(tx, inv.id);
  });
  return getById(inv.id);
};

const loadPayment = async (id) => {
  const p = await InvoicePayment.findUnique({ where: { id: Number(id) }, include: { invoice: true } });
  if (!p) throw ApiError.notFound("Payment not found");
  if (p.invoice.status === I.VOID) throw ApiError.badRequest("This invoice is void");
  return p;
};

const updatePayment = async (id, body) => {
  const p = await loadPayment(id);
  await assertPaidAt(body.paidAt);
  await prisma.$transaction(async (tx) => {
    await tx.invoicePayment.update({
      where: { id: p.id },
      data: {
        ...(body.amount !== undefined && { amount: round2(body.amount) }),
        ...(body.method !== undefined && { method: body.method }),
        ...(body.reference !== undefined && { reference: body.reference }),
        ...(body.paidAt !== undefined && { paidAt: asDate(body.paidAt) }),
        ...(body.note !== undefined && { note: body.note }),
      },
    });
    await settle(tx, p.invoiceId);
  });
  return getById(p.invoiceId);
};

const removePayment = async (id) => {
  const p = await loadPayment(id);
  await prisma.$transaction(async (tx) => {
    await tx.invoicePayment.delete({ where: { id: p.id } });
    await settle(tx, p.invoiceId);
  });
  return getById(p.invoiceId);
};

/** Payments received, newest first, with the total of the filter. */
const listPayments = async (q = {}) => {
  const page = q.page ?? 1;
  const limit = q.limit ?? 20;
  const where = { invoice: { status: { not: I.VOID } } };
  if (q.customerId) where.invoice.customerId = q.customerId;
  if (q.method) where.method = q.method;
  if (q.from || q.to) {
    where.paidAt = {};
    if (q.from) where.paidAt.gte = asDate(q.from);
    if (q.to) where.paidAt.lte = asDate(q.to);
  }
  if (q.search) {
    where.OR = [
      { reference: { contains: q.search } },
      { invoice: { invoiceNo: { contains: q.search } } },
      { invoice: { customer: { businessName: { contains: q.search } } } },
      { invoice: { customer: { fullName: { contains: q.search } } } },
      { invoice: { customer: { customerCode: { contains: q.search } } } },
    ];
  }
  const [rows, total, sum] = await Promise.all([
    InvoicePayment.findMany({ where, include: paymentInclude, orderBy: [{ paidAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit }),
    InvoicePayment.count({ where }),
    InvoicePayment.aggregate({ where, _sum: { amount: true } }),
  ]);
  return { items: rows.map(formatPayment), meta: { total, page, limit, totalPages: Math.ceil(total / limit), amount: round2(num(sum._sum.amount)) } };
};

/* ====================== Customer app ====================== */

const CUSTOMER_TABS = { unpaid: { status: I.ISSUED }, paid: { status: I.PAID }, all: { status: { in: [I.ISSUED, I.PAID, I.VOID] } } };

const myList = async (customerId, q = {}) => {
  const today = await todayYmd();
  const page = q.page ?? 1;
  const limit = q.limit ?? 20;
  const where = { customerId, ...CUSTOMER_TABS[q.tab ?? "all"] };
  const [rows, total, owed] = await Promise.all([
    Invoice.findMany({ where, include: { customer: { select: customerSelect }, _count: { select: { bookings: true } } }, orderBy: [{ issueDate: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit }),
    Invoice.count({ where }),
    Invoice.aggregate({ where: { customerId, status: I.ISSUED }, _sum: { total: true, amountPaid: true } }),
  ]);
  return {
    items: rows.map((x) => format(x, today, { forCustomer: true })),
    meta: { total, page, limit, totalPages: Math.ceil(total / limit), outstanding: round2(num(owed._sum.total) - num(owed._sum.amountPaid)) },
  };
};

const myGet = async (customerId, id) => {
  const inv = await Invoice.findFirst({ where: { id: Number(id), customerId, status: { not: I.DRAFT } }, include: detailInclude });
  if (!inv) throw ApiError.notFound("Invoice not found");
  const out = format(inv, await todayYmd(), { forCustomer: true });
  out.payments = out.payments.map(({ recordedBy, ...p }) => p); // staff names stay internal
  return { ...out, issuer: await issuer() };
};

export {
  unbilled, create, generate, update, remove, issue, send, voidInvoice, list, getById, summary, counts,
  addPayment, updatePayment, removePayment, listPayments, myList, myGet,
};
