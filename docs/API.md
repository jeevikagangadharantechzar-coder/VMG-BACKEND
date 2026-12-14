# VMG Backend – API reference (auth, users, roles, permissions, settings, customers)

Base URL: `http://localhost:5000/api`
Auth: `Authorization: Bearer <token>` (from `POST /auth/login`).

Every response has the same shape:

```json
{ "success": true, "message": "…", "data": { }, "meta": { "total": 0, "page": 1, "limit": 10, "totalPages": 0 } }
{ "success": false, "message": "Validation failed", "errors": [{ "field": "body.email", "message": "Invalid email" }] }
```

List endpoints accept `?page=1&limit=10&search=…&sortBy=…&sortOrder=asc|desc`.

## Which app uses which API

### Mobile app (driver and customer)
Drivers and customers call the same endpoints. After login, read `data.user.role.slug`: `driver` opens the driver screens, `customer` opens the customer screens.

| Screen | API | Token |
|---|---|---|
| Splash / login config | `GET /settings/public`, `GET /settings/password-policy` | – |
| Login | `POST /auth/login` | – |
| Forgot / reset password | `POST /auth/forgot-password`, `POST /auth/reset-password` | – |
| App start (is the token still valid?) | `GET /auth/me` (401 → go to login) | ✓ |
| Profile | `GET /auth/me`, `PUT /auth/me` | ✓ |
| Change password | `PUT /auth/change-password` (save the new token it returns) | ✓ |
| Logout | `POST /auth/logout`, then delete the token on the device | ✓ |
| Create account: dropdowns | `GET /customers/registration-options` | – |
| Create account: email check (step 1) | `GET /customers/check-email?email=` | – |
| Create account: submit | `POST /customers/register` | – |
| Customer home (pending banner) | `data.user.customer` from login or `/auth/me` | ✓ |
| Customer profile / submitted details | `GET /customers/me`, `PUT /customers/me` | ✓ customer |
| Resubmit after "Request changes" | `POST /customers/me/resubmit` | ✓ customer |
| Profile picture | `PUT /customers/me/profile-picture` (file or base64) | ✓ customer |

Trip, booking, POD and ticket APIs for the mobile app are not built yet.

### Admin panel (web)
Includes the login, profile and password APIs above, plus the APIs below. Access depends on the role's permissions; driver and customer tokens get 403.

| Screen | API |
|---|---|
| Users (drivers, staff) | `/users` |
| Customers list (tabs Active / Pending approval / Inactive) | `GET /customers?status=` → `meta.counts` for tab badges |
| Customer Detail (Profile tab) | `GET /customers/:id`, `PUT /customers/:id`, `PUT /customers/:id/profile-picture` |
| Customer Approval (Reject / Request changes / Approve) | `POST /customers/:id/reject`, `/request-changes`, `/approve` |
| Roles and permission matrix | `/roles`, `/roles/:id/permissions`, `/permissions?grouped=true` |
| Settings | `/settings` |

## How permissions work

- Permission key = `<module>.<action>`, e.g. `users.create`. Stored in the `permissions` table.
- Roles get permissions through `role_permissions`. Admins edit them via `PUT /roles/:id/permissions`.
- The user's role and permissions are loaded from the DB on **every request**, so changes apply immediately without logging in again.
- The `super_admin` role passes every check. `/auth/me` returns `permissions: ["*"]` for it.
- The frontend should use `data.user.permissions` from login or `/auth/me` to show or hide menus and buttons.
- Tokens issued before a password change are rejected.

## Auth – `/auth`

| Method | Path | Auth | Body |
|---|---|---|---|
| POST | `/auth/login` | – | `{ email, password }` → `{ token, user }` |
| POST | `/auth/forgot-password` | – | `{ email }`: emails a link `FRONTEND_URL/reset-password?token=...` (in development without SMTP the token is returned in the response) |
| POST | `/auth/reset-password` | – | `{ token, newPassword, confirmPassword }` |
| GET | `/auth/me` | ✓ | – |
| PUT | `/auth/me` | ✓ | `{ name?, phone?, avatar? }` |
| PUT | `/auth/change-password` | ✓ | `{ currentPassword, newPassword, confirmPassword }` → new `token` |
| POST | `/auth/logout` | ✓ | – |

## Users – `/users`

| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/users` | users.view | `?roleId=&status=ACTIVE\|INACTIVE\|BLOCKED&search=` |
| POST | `/users` | users.create | `{ name, email, password, roleId, phone?, status?, avatar? }` |
| GET | `/users/:id` | users.view | |
| PUT | `/users/:id` | users.update | `{ name?, email?, phone?, roleId?, status?, avatar? }` |
| PATCH | `/users/:id/status` | users.update | `{ status }` |
| PUT | `/users/:id/password` | users.update | `{ newPassword, confirmPassword }` (admin reset) |
| DELETE | `/users/:id` | users.delete | soft delete |

Rules: you cannot change your own role or status, and you cannot delete yourself. Only a Super Admin can assign the Super Admin role or edit a Super Admin. The last active Super Admin cannot be removed or disabled.

## Roles – `/roles`

| Method | Path | Permission | Body |
|---|---|---|---|
| GET | `/roles` | roles.view | `?isActive=true` |
| POST | `/roles` | roles.create | `{ name, slug?, description?, isActive?, permissions?: [id \| "key"] }` |
| GET | `/roles/:id` | roles.view | includes `permissions` |
| PUT | `/roles/:id` | roles.update | `{ name?, description?, isActive?, permissions? }` |
| PUT | `/roles/:id/permissions` | roles.update | `{ permissions: ["users.view", 12, …] }` replaces the whole set |
| DELETE | `/roles/:id` | roles.delete | system roles and roles that still have users cannot be deleted |

Seeded roles: super_admin, admin, planner, driver, customer, finance, management.

## Permissions – `/permissions`

| Method | Path | Permission | Body |
|---|---|---|---|
| GET | `/permissions` | permissions.view | `?module=users`, `?grouped=true` for a permission matrix |
| POST | `/permissions` | permissions.create | `{ module, action, description? }` |
| GET | `/permissions/:id` | permissions.view | |
| PUT | `/permissions/:id` | permissions.update | `{ description }` |
| DELETE | `/permissions/:id` | permissions.delete | also removes it from all roles |

## Settings – `/settings`

| Method | Path | Permission | Body |
|---|---|---|---|
| GET | `/settings/public` | – | public settings, grouped |
| GET | `/settings/password-policy` | – | current password rules |
| GET | `/settings` | settings.view | `?group=security`, `?format=grouped` |
| GET | `/settings/:key` | settings.view | |
| PUT | `/settings` | settings.update | `{ settings: { "general.company_name": "VMG", "security.password_min_length": 10 } }` |
| PUT | `/settings/:key` | settings.update | `{ value, label?, description?, isPublic? }` |
| POST | `/settings` | settings.update | `{ key, value, type?, group?, label?, description?, isPublic? }` |
| DELETE | `/settings/:key` | settings.update | |

Values are typed (`STRING`, `NUMBER`, `BOOLEAN`, `JSON`) and returned already cast.
The `security.password_*` settings drive password validation for create user, change password and reset password.

## Customers – `/customers`

Fields follow the Figma screens *Customer App › 01 Onboarding & registration* and *Web › Customer Approval*.

### Lifecycle
```
Register (app) ──► PENDING_APPROVAL ──approve──► ACTIVE (Customer ID e.g. CID00051 assigned + emailed)
                     │       │   ▲                 │  ▲
                reject  request  resubmit     deactivate │ activate
                     │   changes │                 ▼  │
                     ▼       ▼   │              INACTIVE (cannot sign in)
                REJECTED   CHANGES_REQUESTED
               (final, sees    (sees the note, edits details, resubmits)
                the reason)
```
- A pending, changes-requested or rejected customer **can sign in**. `data.user.customer` in login and `/auth/me` drives the app home:
  `{ id, customerCode, type, status, displayName, billingCycle, rejectionReason, changesNote, canResubmit, canBook, submittedAt, approvedAt, rejectedAt, changesRequestedAt }`.
  `canBook` is `true` only when ACTIVE; `canResubmit` only when CHANGES_REQUESTED. A REJECTED customer cannot edit or resubmit.
- After approval the customer can still edit `address`, `phone` and `contacts`. `company`, `personal` and `billing` are locked (403).
- A customer added by an admin (`POST /customers`) also starts as PENDING_APPROVAL. The Customer ID is assigned on approve.

### Public (customer app, before login)
| Method | Path | Body / query |
|---|---|---|
| GET | `/customers/registration-options` | Dropdowns: customerTypes, currencies, creditTermsDays, invoiceFrequencies, billingCycles, einvoiceIdTypes, countries, zones, states (with zone), passwordPolicy |
| GET | `/customers/check-email?email=` | `{ email, available }` |
| POST | `/customers/register` | Company or individual payload (below). Optional `profilePicture` (JPG/PNG/WEBP, max 2 MB), sent either as a base64 data URL inside the JSON (`"profilePicture": "data:image/png;base64,..."`) or as `multipart/form-data` (JSON in a `data` text field + `profilePicture` file) |

**Company (6 steps).** Each group is one screen:
```json
{
  "customerType": "COMPANY",
  "email": "idris@vmgtransport.com.my",
  "password": "Chuan@1234",
  "company": { "businessName": "CHUAN SIN SDN BHD", "branchName": "TAIPING", "natureOfBusiness": "BOTTLED WATER SUPPLIER",
               "companyRegistration": "197701001996", "website": "https://www.spritzer.com.my",
               "customerCategory": "QUOTED" },
  "address": { "addressLine1": "LOT 898, JALAN RESERVOIR", "addressLine2": "OFF JALAN AIR KUNING", "country": "MALAYSIA",
               "zone": "NORTH", "state": "PERAK", "city": "TAIPING", "postalCode": "34000" },
  "phone":   { "primaryPhone": "6058012663", "secondaryPhone": "", "fax": "" },
  "billing": { "currency": "MYR", "creditTermsDays": 60, "invoiceFrequency": "SUMMARY", "billingCycle": "MONTHLY",
               "sstNumber": "A11-1808-22000010", "tinNumber": "C884925000", "einvoiceIdType": "BRN",
               "einvoiceIdValue": "C884925000", "serviceTaxB2bExempted": false, "tonnage": 400 },
  "contacts": {
    "operation": { "primary": { "fullName": "Catherine", "email": "idris@vmgtransport.com.my", "mobileNo": "60162112117",
                                "phoneNo": "60162112117", "ext": "", "faxNo": "" },
                   "secondary": null },
    "finance":   { "primary": { "...": "same fields" }, "secondary": { "...": "optional" } },
    "pod":       { "primary": { "...": "same fields" }, "secondary": null }
  }
}
```
**Individual (2 steps):**
```json
{
  "customerType": "INDIVIDUAL",
  "email": "aisyah.rahman@gmail.com",
  "password": "Aisyah@123",
  "personal": { "fullName": "Aisyah binti Rahman", "icPassportNo": "900514-08-5522", "mobileNo": "0123456789", "alternatePhone": "" },
  "address":  { "addressLine1": "No. 12, Jalan Kenanga 3", "addressLine2": "Taman Kenanga", "country": "MALAYSIA",
                "state": "PERAK", "city": "IPOH", "postalCode": "30010" }
}
```
Rules:
- Empty strings (`""`) mean "not filled". A secondary contact with every field empty is ignored.
- Dropdown values must be one of the options from `registration-options`; otherwise 400 lists the allowed values.
- `zone` is filled from the state when not sent.
- `company.customerCategory` is the customer type the customer **requests** (`QUOTED`, `NON-QUOTED`, `CONTRACT`; optional). VMG confirms or changes it on approval.
- Individuals are always pay per trip (`billingCycle: SINGLE`), and their IC/passport becomes the e-invoice ID (`NRIC` or `PASSPORT`).

**Response.** The same shape is returned by register, `GET /customers/me` and `GET /customers/:id`:
```json
{ "id": 12, "customerCode": null, "type": "COMPANY", "status": "PENDING_APPROVAL", "displayName": "CHUAN SIN SDN BHD",
  "source": "CUSTOMER_APP",
  "profilePicture": "/uploads/customers/1797....png",
  "company": { }, "personal": null, "address": { }, "phone": { }, "billing": { },
  "contacts": { "operation": { "primary": { }, "secondary": null }, "finance": { }, "pod": { } },
  "vmg": { "customerCategory": null, "isVendor": false, "invoicePrefix": null, "salesCommission": null, "fixedCommissionFee": null,
           "podLocalHours": null, "podOutstationHours": null, "podMailDetails": null,
           "sendPodAsLink": false, "sendInvoiceAsLink": false, "sendCustomBondInPlanMail": false,
           "nextCustomerCode": "CID00044" },
  "approval": { "submittedAt": "...", "approvedAt": null, "approvedBy": null, "rejectedAt": null, "rejectionReason": null,
                "changesRequestedAt": null, "changesNote": null },
  "completeness": { "company": true, "address": true, "billing": true, "contacts": true },
  "stats": { "trips": 0, "invoices": 0, "tickets": 0, "outstanding": 0 },
  "login": { "id": 40, "email": "idris@vmgtransport.com.my", "status": "ACTIVE", "lastLoginAt": null } }
```
- `source`: `CUSTOMER_APP` (registered via customer app) or `ADMIN` (added by admin).
- `vmg.nextCustomerCode`: only in `GET /customers/:id` before approval. It is a preview of the Customer ID for the "Auto-generated on approval" field; the real ID is assigned when approving.
- `completeness`: the "Complete" badges on the approval page (individuals: `personal`, `address`).
- `stats`: tab counts (Trips, Invoices, Tickets) and outstanding amount. Always 0 until the trips, invoices and tickets modules are built.

Pictures are served from the backend host, e.g. `http://localhost:5000/uploads/customers/<file>`.

### Customer app (logged-in customer)
| Method | Path | Body |
|---|---|---|
| GET | `/customers/me` | – |
| PUT | `/customers/me` | Any of `company, personal, address, phone, billing, contacts` (partial). A contacts group that is sent replaces the old one |
| PUT | `/customers/me/profile-picture` | `{ "profilePicture": "data:image/jpeg;base64,..." }` or multipart file field `profilePicture` |
| POST | `/customers/me/resubmit` | – (only when CHANGES_REQUESTED) |

### Admin web
| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/customers` | customers.view | `?status=ACTIVE\|PENDING_APPROVAL\|INACTIVE\|CHANGES_REQUESTED\|REJECTED&type=COMPANY\|INDIVIDUAL&zone=&state=&search=&page=&limit=` |
| GET | `/customers/:id` | customers.view | |
| POST | `/customers` | customers.create | Registration payload + optional `vmg`. `email` + `password` are optional (they create the login). Starts PENDING_APPROVAL; approve to assign the Customer ID |
| PUT | `/customers/:id` | customers.update | Any group, including `vmg` |
| PUT | `/customers/:id/profile-picture` | customers.update | base64 JSON or multipart file `profilePicture` (same as above) |
| POST | `/customers/:id/approve` | customers.approve | "Set by VMG" panel, all optional: `status` (`ACTIVE` default \| `INACTIVE`), `customerCategory, isVendor, invoicePrefix, salesCommission, fixedCommissionFee, podLocalHours, podOutstationHours, podMailDetails, sendPodAsLink, sendInvoiceAsLink, sendCustomBondInPlanMail` |
| POST | `/customers/:id/request-changes` | customers.approve | `{ "note": "IC number does not match the name" }`. The customer edits and resubmits |
| POST | `/customers/:id/reject` | customers.approve | `{ "reason": "..." }`. Final: the customer cannot resubmit |
| PATCH | `/customers/:id/status` | customers.update | `{ "status": "ACTIVE" \| "INACTIVE" }`. The customer's logins follow |
| DELETE | `/customers/:id` | customers.delete | Soft delete; logins removed and emails freed |

**List response** (Customers page). One row per customer, with the tab badges in `meta.counts`:
```json
{ "data": [ { "id": 7, "displayName": "CHUAN SIN SDN BHD", "customerCode": "CID00007", "branchName": "TAIPING",
              "customerCategory": "NON-QUOTED", "billingCycle": "MONTHLY", "creditTermsDays": 60,
              "operationContact": "Catherine", "outstanding": 0, "status": "ACTIVE", "source": "CUSTOMER_APP", "..." : "" } ],
  "meta": { "total": 38, "page": 1, "limit": 10, "totalPages": 4,
            "counts": { "ACTIVE": 38, "PENDING_APPROVAL": 1, "INACTIVE": 4, "CHANGES_REQUESTED": 0, "REJECTED": 0, "ALL": 43 } } }
```
`meta.counts` uses the same search and filters as the list, but covers every status. `counts.PENDING_APPROVAL` is also the sidebar badge.

Dropdown lists, the Customer ID format (`customer.code_prefix`, `customer.code_digits`) and the default POD hours are settings in group `customer`, editable via `/settings`.
Changing `customer.code_digits` only changes the padding of new IDs; numbering continues from the highest existing number (e.g. `CID00051` → `CID000052`).

**Status errors** for approve, request-changes, reject and resubmit:
- `400`: the customer is not in the required status (approve / request-changes / reject need `PENDING_APPROVAL`, resubmit needs `CHANGES_REQUESTED`).
- `409` `"Customer status was changed by someone else. Refresh and try again"`: another request changed the status at the same moment (e.g. two admins approving and rejecting together). Nothing was changed; reload the customer and show its current status.

## Setup

```bash
npm install
npx prisma migrate dev     # apply migrations
npm run seed               # permissions, roles, settings, first Super Admin (SEED_ADMIN_* in .env)
npm run dev
```
