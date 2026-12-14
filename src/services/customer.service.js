// Customer onboarding: self-registration (customer app), admin review/approval (web), profile.
import { prisma, Customer, User, Role } from "../models/index.model.js";
import { ApiError, hashPassword, getPagination, buildMeta, getSort } from "../utils/index.js";
import { sendMail, customerRegisteredEmail, customerApprovedEmail, customerRejectedEmail, customerChangesRequestedEmail } from "../utils/mailer.js";
import { removeUpload } from "../middlewares/upload.middleware.js";
import { ROLE_SLUGS, CUSTOMER_STATUS, CUSTOMER_TYPES, CONTACT_TYPES } from "../constants/index.js";
import * as settingService from "./setting.service.js";

const { PENDING_APPROVAL, CHANGES_REQUESTED, ACTIVE, REJECTED, INACTIVE } = CUSTOMER_STATUS;
const notDeleted = { deletedAt: null };

const include = {
  contacts: { orderBy: [{ type: "asc" }, { priority: "asc" }] },
  users: {
    where: notDeleted,
    orderBy: { id: "asc" },
    select: { id: true, email: true, status: true, lastLoginAt: true },
  },
};

/* ====================== Mapping: API groups <-> DB columns ====================== */

const num = (d) => (d === null || d === undefined ? null : Number(d));
const displayName = (c) => (c.type === CUSTOMER_TYPES.COMPANY ? c.businessName : c.fullName);

const formatContact = ({ fullName, email, mobileNo, phoneNo, ext, faxNo }) => ({ fullName, email, mobileNo, phoneNo, ext, faxNo });

const formatContacts = (contacts = []) =>
  Object.fromEntries(
    CONTACT_TYPES.map((type) => {
      const of = (priority) => contacts.find((x) => x.type === type && x.priority === priority);
      return [type.toLowerCase(), { primary: of("PRIMARY") ? formatContact(of("PRIMARY")) : null, secondary: of("SECONDARY") ? formatContact(of("SECONDARY")) : null }];
    })
  );

const filled = (...v) => v.every((x) => x !== null && x !== undefined && x !== "");
const primaryOf = (contacts = [], type) => contacts.find((x) => x.type === type && x.priority === "PRIMARY");

/** "Complete" badges on the admin review page: every required field of the section is filled. */
const completeness = (c) => {
  const isCompany = c.type === CUSTOMER_TYPES.COMPANY;
  const address = filled(c.addressLine1, c.country, c.state, c.city, c.postalCode, c.primaryPhone);
  if (!isCompany) return { personal: filled(c.fullName, c.icPassportNo, c.primaryPhone), address };
  return {
    company: filled(c.businessName, c.companyRegistration),
    address,
    billing: filled(c.currency, c.creditTermsDays, c.invoiceFrequency, c.billingCycle, c.tinNumber, c.einvoiceIdType, c.einvoiceIdValue),
    contacts: CONTACT_TYPES.every((t) => primaryOf(c.contacts, t)),
  };
};

/** CUSTOMER_APP = self-registered in the app, ADMIN = keyed in by VMG staff. */
const sourceOf = (c) => (c.createdBy ? "ADMIN" : "CUSTOMER_APP");

/** DB row -> response grouped like the app screens. */
const format = (c) => {
  const login = c.users?.[0] ?? null;
  const isCompany = c.type === CUSTOMER_TYPES.COMPANY;
  return {
    id: c.id,
    customerCode: c.customerCode,
    type: c.type,
    status: c.status,
    displayName: displayName(c),
    source: sourceOf(c),
    profilePicture: c.profilePicture,
    company: isCompany
      ? {
          businessName: c.businessName,
          branchName: c.branchName,
          natureOfBusiness: c.natureOfBusiness,
          companyRegistration: c.companyRegistration,
          website: c.website,
        }
      : null,
    personal: isCompany
      ? null
      : { fullName: c.fullName, icPassportNo: c.icPassportNo, email: login?.email ?? null, mobileNo: c.primaryPhone, alternatePhone: c.secondaryPhone },
    address: {
      addressLine1: c.addressLine1,
      addressLine2: c.addressLine2,
      country: c.country,
      zone: c.zone,
      state: c.state,
      city: c.city,
      postalCode: c.postalCode,
    },
    phone: { primaryPhone: c.primaryPhone, secondaryPhone: c.secondaryPhone, fax: c.fax },
    billing: {
      currency: c.currency,
      creditTermsDays: c.creditTermsDays,
      invoiceFrequency: c.invoiceFrequency,
      billingCycle: c.billingCycle,
      sstNumber: c.sstNumber,
      tinNumber: c.tinNumber,
      einvoiceIdType: c.einvoiceIdType,
      einvoiceIdValue: c.einvoiceIdValue,
      serviceTaxB2bExempted: c.serviceTaxB2bExempted,
      tonnage: num(c.tonnage),
    },
    contacts: isCompany ? formatContacts(c.contacts) : null,
    vmg: {
      customerCategory: c.customerCategory,
      isVendor: c.isVendor,
      invoicePrefix: c.invoicePrefix,
      salesCommission: num(c.salesCommission),
      fixedCommissionFee: num(c.fixedCommissionFee),
      podLocalHours: c.podLocalHours,
      podOutstationHours: c.podOutstationHours,
      podMailDetails: c.podMailDetails,
      sendPodAsLink: c.sendPodAsLink,
      sendInvoiceAsLink: c.sendInvoiceAsLink,
      sendCustomBondInPlanMail: c.sendCustomBondInPlanMail,
    },
    approval: {
      submittedAt: c.submittedAt,
      approvedAt: c.approvedAt,
      approvedBy: c.approvedBy,
      rejectedAt: c.rejectedAt,
      rejectionReason: c.rejectionReason,
      changesRequestedAt: c.changesRequestedAt,
      changesNote: c.changesNote,
    },
    completeness: completeness(c),
    // Tab counts on the customer page. Filled in when the trips / invoices / tickets modules are built.
    stats: { trips: 0, invoices: 0, tickets: 0, outstanding: 0 },
    login,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
};

/** Short row for lists. */
const formatListItem = (c) => ({
  id: c.id,
  customerCode: c.customerCode,
  type: c.type,
  status: c.status,
  displayName: displayName(c),
  branchName: c.branchName,
  customerCategory: c.customerCategory,
  source: sourceOf(c),
  profilePicture: c.profilePicture,
  city: c.city,
  state: c.state,
  zone: c.zone,
  primaryPhone: c.primaryPhone,
  billingCycle: c.billingCycle,
  creditTermsDays: c.creditTermsDays,
  operationContact: primaryOf(c.contacts, "OPERATION")?.fullName ?? (c.type === CUSTOMER_TYPES.INDIVIDUAL ? c.fullName : null),
  outstanding: 0, // filled in when the invoices module is built
  email: c.users?.[0]?.email ?? null,
  submittedAt: c.submittedAt,
  approvedAt: c.approvedAt,
  createdAt: c.createdAt,
});

/** API groups -> flat Prisma columns. Only keys that were sent are included. */
const toColumns = (input, type) => {
  const d = {};
  const copy = (src, keys) => keys.forEach((k) => src?.[k] !== undefined && (d[k] = src[k]));

  copy(input.company, ["businessName", "branchName", "natureOfBusiness", "companyRegistration", "website", "customerCategory"]);
  copy(input.address, ["addressLine1", "addressLine2", "country", "zone", "state", "city", "postalCode"]);
  copy(input.phone, ["primaryPhone", "secondaryPhone", "fax"]);
  copy(input.billing, [
    "currency", "creditTermsDays", "invoiceFrequency", "billingCycle", "sstNumber", "tinNumber",
    "einvoiceIdType", "einvoiceIdValue", "serviceTaxB2bExempted", "tonnage",
  ]);
  copy(input.vmg, [
    "customerCategory", "isVendor", "invoicePrefix", "salesCommission", "fixedCommissionFee", "podLocalHours",
    "podOutstationHours", "podMailDetails", "sendPodAsLink", "sendInvoiceAsLink", "sendCustomBondInPlanMail",
  ]);

  if (input.personal) {
    copy(input.personal, ["fullName", "icPassportNo"]);
    if (input.personal.mobileNo !== undefined) d.primaryPhone = input.personal.mobileNo;
    if (input.personal.alternatePhone !== undefined) d.secondaryPhone = input.personal.alternatePhone;
    // "Your IC or passport number is used for e-invoicing only."
    if (input.personal.icPassportNo) {
      d.einvoiceIdType = /^\d{6}-?\d{2}-?\d{4}$/.test(input.personal.icPassportNo) ? "NRIC" : "PASSPORT";
      d.einvoiceIdValue = input.personal.icPassportNo;
    }
  }
  if (type === CUSTOMER_TYPES.INDIVIDUAL) {
    // Figma: "Pay per trip - invoice after each trip" (locked for individuals)
    Object.assign(d, { billingCycle: "SINGLE", invoiceFrequency: "INDIVIDUAL", creditTermsDays: 0 });
  }
  return d;
};

const toContactRows = (contacts = {}) =>
  CONTACT_TYPES.flatMap((type) => {
    const group = contacts[type.toLowerCase()];
    if (!group) return [];
    return [
      group.primary && { type, priority: "PRIMARY", ...group.primary },
      group.secondary && { type, priority: "SECONDARY", ...group.secondary },
    ].filter(Boolean);
  });

/* ====================== Dynamic option checks (values from settings) ====================== */

const values = (list) => (list || []).map((o) => (typeof o === "object" ? o.value ?? o.name : o));

const getOptions = async () => {
  const g = (k) => settingService.get(`customer.${k}`, []);
  return {
    customerTypes: [
      { value: "COMPANY", label: "Company", description: "Businesses sending freight regularly" },
      { value: "INDIVIDUAL", label: "Individual", description: "Personal or one-off shipments" },
    ],
    currencies: await g("currencies"),
    creditTermsDays: await g("credit_terms_days"),
    invoiceFrequencies: await g("invoice_frequencies"),
    billingCycles: await g("billing_cycles"),
    einvoiceIdTypes: await g("einvoice_id_types"),
    countries: await g("countries"),
    zones: await g("zones"),
    states: await g("states"),
    customerCategories: await g("categories"),
    passwordPolicy: await settingService.getPasswordPolicy(),
  };
};

/** Rejects values not in the configured dropdowns; fills zone from state. Mutates `d`. */
const checkOptions = async (d) => {
  const o = await getOptions();
  const errors = [];
  const check = (field, group, allowed) => {
    if (d[field] === undefined || d[field] === null) return;
    const list = values(allowed);
    if (list.length && !list.map(String).includes(String(d[field]))) {
      errors.push({ field: `body.${group}.${field}`, message: `Must be one of: ${list.join(", ")}` });
    }
  };
  check("currency", "billing", o.currencies);
  check("creditTermsDays", "billing", o.creditTermsDays);
  check("invoiceFrequency", "billing", o.invoiceFrequencies);
  check("billingCycle", "billing", o.billingCycles);
  check("einvoiceIdType", "billing", o.einvoiceIdTypes);
  check("country", "address", o.countries);
  check("state", "address", o.states);
  check("zone", "address", o.zones);
  check("customerCategory", "company", o.customerCategories);
  if (errors.length) throw ApiError.badRequest("Validation failed", errors);

  if (d.state && !d.zone) d.zone = o.states.find((s) => s.name === d.state)?.zone ?? null;
};

/* ====================== Helpers ====================== */

const findOrFail = async (id) => {
  const c = await Customer.findFirst({ where: { id, ...notDeleted }, include });
  if (!c) throw ApiError.notFound("Customer not found");
  return c;
};

const assertEmailFree = async (email) => {
  if (await User.findUnique({ where: { email } })) throw ApiError.conflict("Email is already registered");
};

const customerRoleId = async () => {
  const role = await Role.findUnique({ where: { slug: ROLE_SLUGS.CUSTOMER } });
  if (!role) throw new Error("Customer role missing. Run `npm run seed`");
  return role.id;
};

/**
 * Next Customer ID, e.g. CID00051 (prefix and length come from settings).
 * The highest number is found numerically, not by sorting the code as text: text order breaks when
 * code_digits changes (CID00051 > CID000052) or the number outgrows the padding (CID99999 > CID100000),
 * which would hand out the same code forever. Only codes that are prefix + digits count, so prefix
 * "CI" ignores "CID00051". Deleted customers are included so their codes are never reused.
 */
const nextCustomerCode = async (tx) => {
  const prefix = String(await settingService.get("customer.code_prefix", "CID"));
  const digits = Number(await settingService.get("customer.code_digits", 5));
  const like = `${prefix.replace(/[\\%_]/g, "\\$&")}%`;
  const start = prefix.length + 1;
  const [row] = await tx.$queryRaw`
    SELECT MAX(CAST(SUBSTRING(customer_code, ${start}) AS UNSIGNED)) AS maxNo
    FROM customers
    WHERE customer_code LIKE ${like} AND SUBSTRING(customer_code, ${start}) REGEXP '^[0-9]+$'`;
  const n = Number(row?.maxNo ?? 0) + 1;
  return `${prefix}${String(n).padStart(digits, "0")}`;
};

/**
 * Moves a customer from one status to another only if it is still in `from` (checked in the same
 * UPDATE), so two admins acting at once cannot both succeed, e.g. one approving while another rejects.
 */
const transition = async (db, id, from, data) => {
  const { count } = await db.customer.updateMany({ where: { id, status: from, ...notDeleted }, data });
  if (!count) throw ApiError.conflict("Customer status was changed by someone else. Refresh and try again");
};

/** Runs fn, retrying if two approvals grabbed the same Customer ID at the same moment. */
const withCodeRetry = async (fn, tries = 3) => {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (e.code !== "P2002" || i >= tries) throw e;
    }
  }
};

const companyName = () => settingService.get("general.company_name", "VMG Transport");

const notify = async (customer, template, extra = {}) => {
  const to = customer.users?.[0]?.email;
  if (to) await sendMail({ to, ...template({ company: await companyName(), name: displayName(customer), ...extra }) });
};

/* ====================== Public: registration (customer app) ====================== */

const registrationOptions = () => getOptions();

const checkEmail = async (email) => ({ email, available: !(await User.findUnique({ where: { email } })) });

/**
 * Customer self-registration. Creates the customer (Pending approval) and its login.
 * The customer can sign in right away; booking unlocks after VMG approves.
 */
const register = async (input, pictureUrl) => {
  await assertEmailFree(input.email);
  await settingService.assertPasswordPolicy(input.password);

  const data = toColumns(input, input.customerType);
  await checkOptions(data);
  const roleId = await customerRoleId();

  const customer = await prisma.$transaction(async (tx) => {
    const c = await tx.customer.create({
      data: {
        ...data,
        type: input.customerType,
        status: PENDING_APPROVAL,
        profilePicture: pictureUrl ?? null,
        submittedAt: new Date(),
        contacts: { create: toContactRows(input.contacts) },
      },
    });
    await tx.user.create({
      data: {
        name: displayName(c),
        email: input.email,
        phone: c.primaryPhone,
        password: await hashPassword(input.password),
        avatar: pictureUrl ?? null,
        roleId,
        customerId: c.id,
      },
    });
    return tx.customer.findUnique({ where: { id: c.id }, include });
  });

  await notify(customer, customerRegisteredEmail);
  return format(customer);
};

/* ====================== Customer self (customer app, logged in) ====================== */

const getMine = async (customerId) => format(await findOrFail(customerId));

// After approval these groups are locked for the customer ("Set by VMG" / verified data).
const LOCKED_WHEN_ACTIVE = ["company", "personal", "billing"];

const updateMine = async (customerId, input) => {
  const c = await findOrFail(customerId);
  if (c.status === INACTIVE) throw ApiError.forbidden("Customer account is inactive");
  if (c.status === REJECTED) throw ApiError.forbidden("This registration was rejected. Contact VMG for help");
  if (c.status === ACTIVE) {
    const locked = LOCKED_WHEN_ACTIVE.filter((g) => input[g] !== undefined);
    if (locked.length) {
      throw ApiError.forbidden(`${locked.join(", ")} details are verified. Contact VMG to change them`);
    }
  }
  return applyUpdate(c, input);
};

/** After "Request changes" the customer fixes their details and sends them for review again. */
const resubmit = async (customerId) => {
  const c = await findOrFail(customerId);
  if (c.status === REJECTED) throw ApiError.badRequest("This registration was rejected. Contact VMG for help");
  if (c.status !== CHANGES_REQUESTED) throw ApiError.badRequest("Only a registration with requested changes can be resubmitted");
  await transition(prisma, c.id, CHANGES_REQUESTED, { status: PENDING_APPROVAL, submittedAt: new Date() });
  return getMine(c.id);
};

const setProfilePicture = async (customerId, pictureUrl) => {
  if (!pictureUrl) throw ApiError.badRequest("Send the image in 'profilePicture': a multipart file, or a base64 data URL in JSON");
  const c = await findOrFail(customerId);
  await prisma.$transaction([
    Customer.update({ where: { id: c.id }, data: { profilePicture: pictureUrl } }),
    User.updateMany({ where: { customerId: c.id }, data: { avatar: pictureUrl } }),
  ]);
  removeUpload(c.profilePicture);
  return format(await findOrFail(c.id));
};

/* ====================== Admin (web) ====================== */

const list = async (query = {}) => {
  const { page, limit, skip } = getPagination(query);
  const s = query.search;
  const base = {
    ...notDeleted,
    ...(query.type && { type: query.type }),
    ...(query.zone && { zone: query.zone }),
    ...(query.state && { state: query.state }),
    ...(s && {
      OR: [
        { customerCode: { contains: s } },
        { businessName: { contains: s } },
        { branchName: { contains: s } },
        { fullName: { contains: s } },
        { companyRegistration: { contains: s } },
        { primaryPhone: { contains: s } },
        { city: { contains: s } },
        { users: { some: { email: { contains: s } } } },
      ],
    }),
  };
  const where = { ...base, ...(query.status && { status: query.status }) };
  const [items, total, byStatus] = await prisma.$transaction([
    Customer.findMany({
      where,
      include: { users: include.users, contacts: { where: { type: "OPERATION", priority: "PRIMARY" } } },
      skip,
      take: limit,
      orderBy: getSort(query, ["customerCode", "businessName", "fullName", "submittedAt", "approvedAt", "createdAt"]),
    }),
    Customer.count({ where }),
    Customer.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
  ]);
  // Tab badges (Active 38 · Pending approval 1 · Inactive 4), same search/filters, every status.
  const counts = Object.fromEntries(Object.values(CUSTOMER_STATUS).map((st) => [st, 0]));
  byStatus.forEach((r) => (counts[r.status] = r._count._all));
  counts.ALL = Object.values(counts).reduce((a, b) => a + b, 0);
  return { items: items.map(formatListItem), meta: { ...buildMeta(total, page, limit), counts } };
};

const getById = async (id) => {
  const c = format(await findOrFail(id));
  // "Customer ID - Auto-generated on approval": preview of the code approval will assign.
  c.vmg.nextCustomerCode = c.customerCode ? null : await nextCustomerCode(prisma);
  return c;
};

/**
 * Admin keys in a customer (Web > Add customer). Starts as PENDING_APPROVAL like an app registration:
 * the Customer ID is assigned only when it is approved (POST /customers/:id/approve). Login is optional.
 */
const create = async (input, actor, pictureUrl) => {
  if (Boolean(input.email) !== Boolean(input.password)) {
    throw ApiError.badRequest("Send both email and password to create a login, or neither");
  }
  if (input.email) {
    await assertEmailFree(input.email);
    await settingService.assertPasswordPolicy(input.password);
  }
  const data = toColumns(input, input.customerType);
  await checkOptions(data);
  const roleId = input.email ? await customerRoleId() : null;

  const id = await prisma.$transaction(async (tx) => {
    const c = await tx.customer.create({
      data: {
        ...data,
        type: input.customerType,
        status: PENDING_APPROVAL,
        profilePicture: pictureUrl ?? null,
        submittedAt: new Date(),
        createdBy: actor.id,
        contacts: { create: toContactRows(input.contacts) },
      },
    });
    if (input.email) {
      await tx.user.create({
        data: {
          name: displayName(c),
          email: input.email,
          phone: c.primaryPhone,
          password: await hashPassword(input.password),
          avatar: pictureUrl ?? null,
          roleId,
          customerId: c.id,
          createdBy: actor.id,
        },
      });
    }
    return c.id;
  });
  return getById(id);
};

const update = async (id, input) => applyUpdate(await findOrFail(id), input);

/** Shared by admin update and customer self-update. Contacts groups that are sent replace the old ones. */
const applyUpdate = async (c, input) => {
  if (c.type === CUSTOMER_TYPES.COMPANY && input.personal) throw ApiError.badRequest("Company customers have no personal details");
  if (c.type === CUSTOMER_TYPES.INDIVIDUAL && (input.company || input.contacts)) {
    throw ApiError.badRequest("Individual customers have no company profile or contacts");
  }
  const data = toColumns(input, c.type);
  if (c.type === CUSTOMER_TYPES.INDIVIDUAL && !input.billing) {
    // keep "pay per trip" defaults only on create
    delete data.billingCycle;
    delete data.invoiceFrequency;
    delete data.creditTermsDays;
  }
  if (input.address?.state && input.address.zone === undefined) data.zone = undefined; // re-derive zone from new state
  await checkOptions(data);

  const replaceTypes = CONTACT_TYPES.filter((t) => input.contacts?.[t.toLowerCase()]);
  await prisma.$transaction(async (tx) => {
    await tx.customer.update({ where: { id: c.id }, data });
    if (replaceTypes.length) {
      await tx.customerContact.deleteMany({ where: { customerId: c.id, type: { in: replaceTypes } } });
      await tx.customerContact.createMany({ data: toContactRows(input.contacts).map((r) => ({ ...r, customerId: c.id })) });
    }
    // keep the login's display name / phone in step with the customer profile
    const name = data.businessName ?? data.fullName;
    if (name || data.primaryPhone) {
      await tx.user.updateMany({
        where: { customerId: c.id },
        data: { ...(name && { name }), ...(data.primaryPhone && { phone: data.primaryPhone }) },
      });
    }
  });
  return getById(c.id);
};

/** Fills POD hours / invoice prefix from settings when admin left them empty. */
const withVmgDefaults = async (d) => ({
  ...d,
  podLocalHours: d.podLocalHours ?? (await settingService.get("customer.default_pod_local_hours", 24)),
  podOutstationHours: d.podOutstationHours ?? (await settingService.get("customer.default_pod_outstation_hours", 48)),
  invoicePrefix: d.invoicePrefix ?? (await settingService.get("billing.invoice_prefix", "INV")),
});

/** Approve: assigns the Customer ID, saves the "Set by VMG" fields, emails the customer. */
const approve = async (id, { status = ACTIVE, ...vmgInput }, actor) => {
  const c = await findOrFail(id);
  if (c.status !== PENDING_APPROVAL) throw ApiError.badRequest(`Only pending customers can be approved (current: ${c.status})`);

  const vmgData = toColumns({ vmg: vmgInput }, c.type);
  await checkOptions(vmgData);
  const defaults = await withVmgDefaults({
    podLocalHours: vmgData.podLocalHours ?? c.podLocalHours,
    podOutstationHours: vmgData.podOutstationHours ?? c.podOutstationHours,
    invoicePrefix: vmgData.invoicePrefix ?? c.invoicePrefix,
  });

  await withCodeRetry(() =>
    prisma.$transaction(async (tx) => {
      await transition(tx, id, PENDING_APPROVAL, {
        ...vmgData,
        ...defaults,
        status,
        customerCode: c.customerCode ?? (await nextCustomerCode(tx)),
        approvedAt: new Date(),
        approvedBy: actor.id,
        rejectedAt: null,
        rejectionReason: null,
        changesRequestedAt: null,
        changesNote: null,
      });
      await tx.user.updateMany({ where: { customerId: id, ...notDeleted }, data: { status } });
    })
  );

  const approved = await findOrFail(id);
  await notify(approved, customerApprovedEmail, { customerCode: approved.customerCode });
  return format(approved);
};

const reject = async (id, reason) => {
  const c = await findOrFail(id);
  if (c.status !== PENDING_APPROVAL) throw ApiError.badRequest(`Only pending customers can be rejected (current: ${c.status})`);
  await transition(prisma, id, PENDING_APPROVAL, { status: REJECTED, rejectedAt: new Date(), rejectionReason: reason });
  const rejected = await findOrFail(id);
  await notify(rejected, customerRejectedEmail, { reason });
  return format(rejected);
};

/** "Request changes": customer is asked to correct details and resubmit (not a final rejection). */
const requestChanges = async (id, note) => {
  const c = await findOrFail(id);
  if (c.status !== PENDING_APPROVAL) throw ApiError.badRequest(`Only pending customers can be sent back (current: ${c.status})`);
  await transition(prisma, id, PENDING_APPROVAL, { status: CHANGES_REQUESTED, changesRequestedAt: new Date(), changesNote: note });
  const updated = await findOrFail(id);
  await notify(updated, customerChangesRequestedEmail, { note });
  return format(updated);
};

/** Activate / deactivate an approved customer. Their logins follow (INACTIVE users cannot sign in). */
const updateStatus = async (id, status) => {
  const c = await findOrFail(id);
  if (!c.customerCode) throw ApiError.badRequest("Approve or reject a pending customer instead");
  await prisma.$transaction([
    Customer.update({ where: { id }, data: { status } }),
    User.updateMany({ where: { customerId: id, ...notDeleted }, data: { status } }),
  ]);
  return getById(id);
};

/** Soft delete. Logins are removed too and their emails freed for re-registration. */
const remove = async (id) => {
  const c = await findOrFail(id);
  const now = new Date();
  await prisma.$transaction([
    Customer.update({ where: { id }, data: { deletedAt: now, status: INACTIVE } }),
    ...c.users.map((u) =>
      User.update({
        where: { id: u.id },
        data: { deletedAt: now, status: "INACTIVE", email: `deleted_${u.id}_${now.getTime()}_${u.email}`.slice(0, 191) },
      })
    ),
  ]);
};

/** Short summary for /auth/me and login (customer app home: pending banner, booking lock). */
const summaryFor = (c) =>
  c && {
    id: c.id,
    customerCode: c.customerCode,
    type: c.type,
    status: c.status,
    displayName: displayName(c),
    billingCycle: c.billingCycle,
    rejectionReason: c.rejectionReason,
    changesNote: c.changesNote,
    canResubmit: c.status === CHANGES_REQUESTED,
    canBook: c.status === ACTIVE,
    // Home timeline: Registration submitted -> VMG review -> Approved · Customer ID assigned
    submittedAt: c.submittedAt,
    approvedAt: c.approvedAt,
    rejectedAt: c.rejectedAt,
    changesRequestedAt: c.changesRequestedAt,
  };

export {
  registrationOptions, checkEmail, register,
  getMine, updateMine, resubmit, setProfilePicture,
  list, getById, create, update, approve, requestChanges, reject, updateStatus, remove,
  summaryFor,
};
