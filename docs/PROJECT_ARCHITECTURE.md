# Project Architecture

NosepinHouse is a jewellery e-commerce system: a public storefront, a customer account area and an
admin panel, served by one Next.js application backed by MySQL/MariaDB.

| Layer | Technology |
|---|---|
| Framework | Next.js 16.3 (App Router, React 19.2, React Compiler), JavaScript only |
| Styling | Tailwind CSS v4 (+ `app/globals.css`) |
| Database | MySQL / MariaDB through Prisma ORM 6.19 |
| Authentication | NextAuth v4 (credentials provider, JWT sessions), bcrypt, email OTP |
| Email | Nodemailer over SMTP (server-side only) |
| Payments | Cash on delivery and eSewa (ePay v2, HMAC-signed) |
| PDF | `@react-pdf/renderer` (invoices) |
| Tests | Node's built-in test runner (`node --test`) with `tsx` for ESM path handling |

---

## Request flow

```
Browser
  │  page request                         │  fetch /api/...
  ▼                                       ▼
proxy.js  (route guard: /admin, /account, /checkout, guest-only pages)
  ▼                                       ▼
app/(shop)/…  app/admin/…  (pages)      app/api/…/route.js  (thin: delegates to a controller)
  │  server components call services       ▼
  │  directly for first render          Controller   parse request, auth/role check, HTTP status,
  │                                        ▼           cache headers, error → JSON
  └──────────────────────────────────►  Service      business rules, validation, orchestration,
                                           ▼           notifications, audit, recommendation events
                                        Repository   Prisma queries only
                                           ▼
                                        MySQL
```

Pure logic with no I/O (pricing, recommendation maths, validation rules, breadcrumb and audit
description helpers, date periods) lives in `lib/` and is unit-tested directly.

## Folder structure

```
app/
  (shop)/               storefront route group: home, jewellery listing, product/[slug], cart,
                        checkout (+ eSewa return), order success/failed, wishlist, account
                        (profile, orders, addresses), login, register, verify-otp,
                        forgot-password, reset-password, about, contact
  admin/                admin panel: dashboard, products (+ trash), categories, brands,
                        attributes, materials, material-rates, orders, customers, coupons,
                        reviews, banners, inquiries, notifications, activity log, profile,
                        settings (email, invoice, payment, shipping)
  api/                  route handlers (see API_DOCUMENTATION.md)
  layout.jsx, Providers.jsx, globals.css, error.js, not-found.js, loading.js
components/             UI by area: account, admin, auth, forms, home, layout, notifications,
                        orders, pdf, product, recommendation, shop, ui
context/                CartContext, WishlistContext, ToastContext
providers/              SessionProvider (NextAuth)
hooks/                  useFormValidation, useBrowserState (local preferences, media queries),
                        useCountdown, useAddressBookTree
core/errors/AppError.js error type carrying an HTTP status
modules/<domain>/       one folder per domain, each with
    controllers/        HTTP adapters
    services/           business logic
    repositories/       Prisma data access
    index.js            wires repository → service → controller (dependency injection)
  domains: address, attribute, audit, auth, banner, brand, cart, category, checkout, contact,
           coupon, dashboard, material, notification, order, product, recommendation, review,
           settings, upload, user, wishlist
lib/
  recommendation/       hybrid recommender (pure classes)
  validation/           shared client + server validation (rules, messages, phone rules,
                        Zod bridge, react-hook-form resolver)
  security/             PasswordHasher (bcrypt), RateLimiter (MySQL-backed)
  config/env.js         every environment variable, parsed once; assertEnv() at startup
  jobs/                 JobRunner (DB lease), scheduler, job definitions
  cache/invalidation.js recommender (and cache-tag) invalidation after catalogue edits
  audit/                admin audit-log wrapper and request description
  notifications/        notification categories and polling intervals
  jewellery/            metal-rate based price calculation
  dashboard/periods.js  store-timezone date ranges
  admin/breadcrumbs.js  admin breadcrumb trail
  api.js, session.js, auth.js, mail.js, esewa.js, invoice.js, pricing.js, tax.js, shipping.js, …
schemas/                Zod schemas for admin forms, orders and reviews
prisma/                 schema.prisma, migrations/, seed.js
tests/                  unit tests (*.test.js)
docs/                   this documentation
proxy.js                Next 16 request proxy (formerly middleware)
instrumentation.js      startup: environment validation + job scheduler
```

## Architectural rules

1. **Route handlers are thin.** `app/api/**/route.js` only forwards to a controller method, for example
   `export async function GET(request) { return recommendationController.getPersonalized(request); }`.
2. **Controllers** own HTTP concerns: reading params and bodies, `requireAdmin()` / `getCurrentUser()`,
   status codes, `Cache-Control` and converting errors with `handleApiError()`.
3. **Services** own business rules and never touch `Request`/`Response`. They throw `AppError` (with a
   status) or `ValidationError` (field errors). Services that are unit-tested import with relative
   paths so they run under `node --test`.
4. **Repositories** are the only place that calls Prisma.
5. **Module wiring** happens in `modules/<domain>/index.js`, which creates singletons. A module that is needed
   by several others (notifications) exposes its service from a separate `service.js` to avoid
   import cycles.
6. **Uniform API envelope.** Every response has the shape `{ success, message, data }`, and validation failures also carry an
   `errors` field map. Unknown errors are logged on the server and return a generic 500 message. Stack traces never reach the client.
7. **Configuration** is read only in `lib/config/env.js`, never through `process.env` scattered across
   modules (NextAuth and Prisma read their own variables).

## Cross-cutting services

| Concern | Where | Notes |
|---|---|---|
| Route protection | `proxy.js` | `/admin/*` requires an ADMIN token. `/account/*` and `/checkout/*` require a session. `/login`, `/register` and `/verify-otp` redirect signed-in users. |
| API authorisation | `lib/session.js` | `getCurrentUser()`, `requireUser()`, `requireAdmin()` (checked again in every controller, not only in the proxy) |
| Admin audit trail | `lib/audit/index.js` | every mutating admin route is wrapped with `audited()`, and the entry is written after the response is sent (`after()`) |
| Notifications | `modules/notification` | `notifyUser` / `notifyAdmins` never throw. Duplicate-free via `dedupeKey`. Polled by the bell components. |
| Background jobs | `lib/jobs` | in-process scheduler plus `POST /api/cron/[job]`. A DB lease ensures only one instance runs each job. |
| Caching | `lib/cache/invalidation.js`, `lib/api.js` | recommender invalidation after catalogue edits, `publicCache()` for catalogue APIs, `private, no-store` for personal data (see PERFORMANCE_OPTIMIZATION.md) |
| Rate limiting | `lib/security/RateLimiter.js` | fixed window stored in MySQL, so it holds across instances and restarts |

## Rendering strategy

- **Storefront pages** are server components that call services directly for the first render (no
  HTTP round trip to the app's own API). Interactive parts (cart, wishlist, recommendations, filters) are client components.
- **Personalised content** (Recommended for you, cart, account) is fetched on the client with
  `Cache-Control: private, no-store`, so cached HTML never contains one customer's data.
- **Admin pages** are client components backed by the admin API. The admin layout adds a responsive
  sidebar and drawer, breadcrumbs, a dark mode and the notification bell.

## Scheduled jobs (`lib/jobs/definitions.js`)

| Job | Interval | Purpose |
|---|---|---|
| `recommendations.refresh` | 30 min | Rebuild the recommender and persist popularity and similarity tables |
| `inventory.stock-alerts` | 1 h | Notify admins about low-stock and out-of-stock products |
| `orders.pending-alerts` | 3 h | Remind admins about orders that have been processing for more than 24 hours |
| `maintenance.cleanup` | 6 h | Purge expired OTPs, reset tokens and rate-limit buckets, read notifications older than 90 days, and recommendation logs older than 180 days |
