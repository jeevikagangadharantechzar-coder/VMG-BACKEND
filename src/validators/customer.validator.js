// Field rules follow the Figma screens: Customer App > 01 Onboarding & registration.
import { z, idParam, listQuery, email, password, phone } from "./common.validator.js";

// Apps often send "" for untouched optional inputs: treat "" as "not provided".
const blank = (v) => (v === "" ? undefined : v);
const opt = (schema) => z.preprocess(blank, schema.optional().nullable());
const text = (max = 191) => z.string().trim().min(1).max(max);
const upper = (max = 100) => z.string().trim().min(1).max(max).toUpperCase();

/* ---------- Contacts (steps 4-6: Operation / Finance / POD) ---------- */
const contact = z.object({
  fullName: text(),
  email,
  mobileNo: phone,
  phoneNo: opt(phone),
  ext: opt(z.string().trim().max(10)),
  faxNo: opt(phone),
});
const isEmptyObject = (v) => v && typeof v === "object" && Object.values(v).every((x) => x === "" || x === null || x === undefined);
// Secondary contact is optional: an all-empty object counts as "not provided".
const secondaryContact = z.preprocess((v) => (isEmptyObject(v) ? undefined : v), contact.optional().nullable());
const contactGroup = z.object({ primary: contact, secondary: secondaryContact });
const contacts = z.object({ operation: contactGroup, finance: contactGroup, pod: contactGroup });

/* ---------- Step groups ---------- */
const company = z.object({
  businessName: text(191),
  branchName: opt(text(191)),
  natureOfBusiness: opt(text(191)),
  companyRegistration: text(50),
  website: opt(z.string().trim().max(255)),
  customerCategory: opt(upper(30)), // "Customer type (requested)": QUOTED / NON-QUOTED, confirmed by VMG on approval
});

const personal = z.object({
  fullName: text(),
  icPassportNo: text(30),
  mobileNo: phone,
  alternatePhone: opt(phone),
});

const address = z.object({
  addressLine1: text(191),
  addressLine2: opt(text(191)),
  country: upper(),
  zone: opt(upper(50)), // company form only; derived from state when missing
  state: upper(),
  city: upper(),
  postalCode: z.string().trim().regex(/^[0-9A-Za-z -]{3,10}$/, "Invalid postal code"),
});

const phoneGroup = z.object({
  primaryPhone: phone,
  secondaryPhone: opt(phone),
  fax: opt(phone),
});

const billing = z.object({
  currency: upper(10),
  creditTermsDays: z.coerce.number().int().min(0).max(365),
  invoiceFrequency: upper(30),
  billingCycle: upper(20),
  sstNumber: opt(z.string().trim().max(50)),
  tinNumber: text(50),
  einvoiceIdType: upper(20),
  einvoiceIdValue: text(50),
  serviceTaxB2bExempted: z.boolean().default(false),
  tonnage: opt(z.coerce.number().min(0).max(9999999999)),
});

// "Set by VMG" fields (Web > Customer Approval). Admin only.
const vmg = z.object({
  customerCategory: opt(upper(30)),
  isVendor: z.boolean().optional(),
  invoicePrefix: opt(z.string().trim().max(20)),
  salesCommission: opt(z.coerce.number().min(0)),
  fixedCommissionFee: opt(z.coerce.number().min(0)),
  podLocalHours: opt(z.coerce.number().int().min(0).max(8760)),
  podOutstationHours: opt(z.coerce.number().int().min(0).max(8760)),
  podMailDetails: opt(z.string().trim().max(2000)),
  sendPodAsLink: z.boolean().optional(),
  sendInvoiceAsLink: z.boolean().optional(),
  sendCustomBondInPlanMail: z.boolean().optional(),
});

/* ---------- Register (public, customer app) ---------- */
const companyRegistration = z.object({
  customerType: z.literal("COMPANY"),
  email,
  password,
  company,
  address,
  phone: phoneGroup,
  billing,
  contacts,
});

const individualRegistration = z.object({
  customerType: z.literal("INDIVIDUAL"),
  email,
  password,
  personal,
  address,
});

const register = { body: z.discriminatedUnion("customerType", [companyRegistration, individualRegistration]) };

const checkEmail = { query: z.object({ email }) };

/* ---------- Admin create: same groups, login optional, VMG fields allowed ---------- */
const adminExtras = { email: email.optional(), password: password.optional(), vmg: vmg.optional() };
const adminCreate = {
  body: z.discriminatedUnion("customerType", [
    companyRegistration.extend(adminExtras),
    individualRegistration.extend(adminExtras),
  ]),
};

/* ---------- Update: any group, partially ---------- */
const partialContacts = z.object({
  operation: contactGroup.optional(),
  finance: contactGroup.optional(),
  pod: contactGroup.optional(),
});
const updateBody = {
  company: company.partial().optional(),
  personal: personal.partial().optional(),
  address: address.partial().optional(),
  phone: phoneGroup.partial().optional(),
  billing: billing.partial().optional(),
  contacts: partialContacts.optional(),
};
const nonEmpty = (d) => Object.values(d).some((v) => v !== undefined);

const updateMe = { body: z.object(updateBody).strict().refine(nonEmpty, { message: "Nothing to update" }) };
const update = {
  params: idParam,
  body: z.object({ ...updateBody, vmg: vmg.partial().optional() }).strict().refine(nonEmpty, { message: "Nothing to update" }),
};

/* ---------- Admin actions ---------- */
const list = {
  query: listQuery.extend({
    status: z.enum(["PENDING_APPROVAL", "CHANGES_REQUESTED", "ACTIVE", "REJECTED", "INACTIVE"]).optional(),
    type: z.enum(["COMPANY", "INDIVIDUAL"]).optional(),
    zone: z.string().trim().toUpperCase().optional(),
    state: z.string().trim().toUpperCase().optional(),
  }),
};
const getById = { params: idParam };
// Status dropdown on the approval page: approve as ACTIVE (default) or approve but keep INACTIVE.
const approve = { params: idParam, body: vmg.partial().extend({ status: z.enum(["ACTIVE", "INACTIVE"]).optional() }).default({}) };
const requestChanges = { params: idParam, body: z.object({ note: z.string().trim().min(3).max(1000) }) };
const reject = { params: idParam, body: z.object({ reason: z.string().trim().min(3).max(500) }) };
const updateStatus = { params: idParam, body: z.object({ status: z.enum(["ACTIVE", "INACTIVE"]) }) };
const remove = getById;
const profilePicture = getById;

export { register, checkEmail, adminCreate, updateMe, update, list, getById, approve, requestChanges, reject, updateStatus, remove, profilePicture };
