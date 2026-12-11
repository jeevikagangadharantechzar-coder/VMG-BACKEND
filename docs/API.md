# VMG Backend – API reference (auth, users, roles, permissions, settings)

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

Trip, booking, POD and ticket APIs for the mobile app are not built yet.

### Admin panel (web)
Includes the login, profile and password APIs above, plus the APIs below. Access depends on the role's permissions; driver and customer tokens get 403.

| Screen | API |
|---|---|
| Users (create drivers, customers, staff) | `/users` |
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

## Setup

```bash
npm install
npx prisma migrate dev     # apply migrations
npm run seed               # permissions, roles, settings, first Super Admin (SEED_ADMIN_* in .env)
npm run dev
```
