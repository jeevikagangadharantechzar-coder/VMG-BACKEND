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
| Resubmit after rejection | `POST /customers/me/resubmit` | ✓ customer |
| Profile picture | `PUT /customers/me/profile-picture` (file or base64) | ✓ customer |

Trip, booking, POD and ticket APIs for the mobile app are not built yet.

### Admin panel (web)
Includes the login, profile and password APIs above, plus the APIs below. Access depends on the role's permissions; driver and customer tokens get 403.

| Screen | API |
|---|---|
| Users (drivers, staff) | `/users` |
| Customers, Customer Detail, Customer Approval | `/customers` (see Customers below) |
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
                        │                          │  ▲
                      reject                deactivate │ activate
                        ▼                          ▼  │
                    REJECTED ──resubmit──►      INACTIVE (cannot sign in)
                 (sees reason)   (back to PENDING_APPROVAL)
```
- A pending or rejected customer **can sign in**. `data.user.customer` in login and `/auth/me` drives the app home:
  `{ id, customerCode, type, status, displayName, rejectionReason, canBook }`. `canBook` is `true` only when ACTIVE.
- After approval the customer can still edit `address`, `phone` and `contacts`. `company`, `personal` and `billing` are locked (403).
- An admin-created customer (`POST /customers`) is ACTIVE straight away.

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
               "companyRegistration": "197701001996", "website": "https://www.spritzer.com.my" },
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
- Individuals are always pay per trip (`billingCycle: SINGLE`), and their IC/passport becomes the e-invoice ID (`NRIC` or `PASSPORT`).

**Response.** The same shape is returned by register, `GET /customers/me` and `GET /customers/:id`:
```json
{ "id": 12, "customerCode": null, "type": "COMPANY", "status": "PENDING_APPROVAL", "displayName": "CHUAN SIN SDN BHD",
  "profilePicture": "/uploads/customers/1797....png",
  "company": { }, "personal": null, "address": { }, "phone": { }, "billing": { },
  "contacts": { "operation": { "primary": { }, "secondary": null }, "finance": { }, "pod": { } },
  "vmg": { "customerCategory": null, "isVendor": false, "invoicePrefix": null, "salesCommission": null, "fixedCommissionFee": null,
           "podLocalHours": null, "podOutstationHours": null, "podMailDetails": null,
           "sendPodAsLink": false, "sendInvoiceAsLink": false, "sendCustomBondInPlanMail": false },
  "approval": { "submittedAt": "...", "approvedAt": null, "approvedBy": null, "rejectedAt": null, "rejectionReason": null },
  "login": { "id": 40, "email": "idris@vmgtransport.com.my", "status": "ACTIVE", "lastLoginAt": null } }
```
Pictures are served from the backend host, e.g. `http://localhost:5000/uploads/customers/<file>`.

### Customer app (logged-in customer)
| Method | Path | Body |
|---|---|---|
| GET | `/customers/me` | – |
| PUT | `/customers/me` | Any of `company, personal, address, phone, billing, contacts` (partial). A contacts group that is sent replaces the old one |
| PUT | `/customers/me/profile-picture` | `{ "profilePicture": "data:image/jpeg;base64,..." }` or multipart file field `profilePicture` |
| POST | `/customers/me/resubmit` | – (only when REJECTED) |

### Admin web
| Method | Path | Permission | Body / query |
|---|---|---|---|
| GET | `/customers` | customers.view | `?status=PENDING_APPROVAL\|ACTIVE\|REJECTED\|INACTIVE&type=COMPANY\|INDIVIDUAL&zone=&state=&search=` |
| GET | `/customers/:id` | customers.view | |
| POST | `/customers` | customers.create | Registration payload + optional `vmg`. `email` + `password` are optional (they create the login). ACTIVE immediately |
| PUT | `/customers/:id` | customers.update | Any group, including `vmg` |
| PUT | `/customers/:id/profile-picture` | customers.update | base64 JSON or multipart file `profilePicture` (same as above) |
| POST | `/customers/:id/approve` | customers.approve | "Set by VMG" fields, all optional: `customerCategory, isVendor, invoicePrefix, salesCommission, fixedCommissionFee, podLocalHours, podOutstationHours, podMailDetails, sendPodAsLink, sendInvoiceAsLink, sendCustomBondInPlanMail` |
| POST | `/customers/:id/reject` | customers.approve | `{ "reason": "..." }` |
| PATCH | `/customers/:id/status` | customers.update | `{ "status": "ACTIVE" \| "INACTIVE" }`. The customer's logins follow |
| DELETE | `/customers/:id` | customers.delete | Soft delete; logins removed and emails freed |

Dropdown lists, the Customer ID format (`customer.code_prefix`, `customer.code_digits`) and the default POD hours are settings in group `customer`, editable via `/settings`.

## Setup

```bash
npm install
npx prisma migrate dev     # apply migrations
npm run seed               # permissions, roles, settings, first Super Admin (SEED_ADMIN_* in .env)
npm run dev
```
