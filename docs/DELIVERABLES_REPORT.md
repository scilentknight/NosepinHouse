# NosepinHouse — Final Deliverables Report

The final report for the 18-phase master development prompt. It covers the 17 required deliverables, in the order the
prompt lists them. Detailed references live in the other files of `docs/`; this report summarises them and adds the
results of the work itself.

- **Branch:** `claude/nosepinhouse-analysis-4d1568` (nothing committed yet).
- **Baseline:** commit `4c409e6` ("update").
- **Scale of the change:** 395 tracked files changed (+3,943 / −9,581 lines), plus new modules, tests, migrations and docs.

| Status at a glance | |
|---|---|
| Production build (`next build`) | passes (111 pages) |
| Unit tests (`npm test`) | 63 / 63 pass |
| Lint (`npx eslint .`) | 0 errors, 0 warnings (was 16 errors, 8 warnings) |
| Browser QA | signed-out and signed-in flows pass on the production build |
| Database | dev database only (`nosepinhouse_db`, local MariaDB); backed up before the reset |

---

## 1. Analysis of the original project

The baseline was a working Next.js 16.3 / Prisma / MySQL shop, already in JavaScript and already split into
`modules/<domain>/{controllers,services,repositories}`. Most storefront and admin features worked, so the brief was to
improve and complete it, not rewrite it. The analysis found:

**Data and migrations**
- The migration history was tangled: five migrations in `prisma/migrations`, eleven more in `prisma/migrations_backup`, and
  helper scripts (`check.js`, `scratch/*`, `scripts/apply-recommendation-migration.js`) that patched the schema by hand.
- The dev database was empty (no tables), so no data was at risk.
- `public/uploads/products` held 394 files (≈504 MB). 192 of them were leftover pictures from an unrelated product line
  (coffee, shampoo, supplements) that nothing referenced.

**Recommendations**
- A recommender existed (`modules/recommendation/services/*FilteringService.js`), but its maths was not the required hybrid
  (no normalised feature vectors, no TF-IDF, no shrinkage, no dynamic α/β, no diversity step). Its test file used a custom
  runner.

**Auth and validation**
- There was no shared validation layer. Each route used its own Zod schema and returned only the first error message.
- OTP codes were stored on the `User` row, unhashed. There was no rate limiting or account lockout.
- SMTP settings came only from the database. There was no `.env.example`, and no check of required environment variables at start-up.

**Admin**
- The dashboard computed KPIs in JavaScript from fetched orders, with fixed ranges only.
- The notification bell marked everything read when opened, polled even when signed out (401 errors), and crashed because it treated the response as an array.
- There was no audit trail.

**Bugs and security holes found in the original code**
- The storefront product list accepted a `status` parameter, so anyone could list draft products.
- The public product API exposed cost price and markup.
- The contact-inquiry API had no authentication, so anyone could list, read, change or delete customer messages.
- 44 `new AppError(400, msg)` calls had their arguments reversed, which produced wrong status codes.
- A manual discount silently overwrote the product's cost price with its gross price.
- Error handlers returned internal error messages to the client.
- 16 lint errors and 8 warnings, plus about 1,020 lines of commented-out old code.

## 2. Architectural improvements

- **Layering kept and enforced.** Route handlers are one-line delegations. Controllers own HTTP concerns, services own the
  business rules, and repositories are the only Prisma callers. Wiring happens in each `modules/<domain>/index.js`
  ([PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md)).
- **Pure logic moved to `lib/`.** It has no I/O and is unit-tested:
  - `lib/recommendation/` (the recommender);
  - `lib/validation/` (shared rules);
  - `lib/dashboard/periods.js`;
  - `lib/shuffle.js`;
  - `lib/admin/breadcrumbs.js`;
  - `lib/audit/`.
- **One configuration module.** `lib/config/env.js` parses every variable once. `assertEnv()` runs at start-up from
  `instrumentation.js`.
- **A uniform error contract.** Every response has the shape `{ success, message, data }`. A `ValidationError` adds a per-field
  `errors` map. Unknown errors return a generic 500 message.
- **Background jobs** (`lib/jobs`): an in-process scheduler with a database lease (`JobRun`), retries, and a
  `POST /api/cron/[job]` trigger protected by `CRON_SECRET`.
- **Cross-cutting services:**
  - a MySQL-backed rate limiter;
  - a bcrypt password hasher;
  - a notification service that never throws and drops duplicates;
  - an audit-log wrapper that writes after the response is sent (`after()`);
  - cache invalidation hooks after catalogue edits.
- **Old code removed:** the old recommender services, unused dashboard charts and home sections, scratch scripts, and the
  old migrations (all verified unreferenced first).

## 3. Folder structure

The full annotated tree is in [PROJECT_ARCHITECTURE.md § Folder structure](PROJECT_ARCHITECTURE.md#folder-structure).
Top level:

```
app/            (shop)/ storefront · admin/ admin panel · api/ 106 route handlers
components/     UI by area (account, admin, auth, forms, home, layout, notifications, orders, pdf, product, recommendation, shop, ui)
context/        Cart, Wishlist, Toast
hooks/          useFormValidation, useBrowserState, useCountdown, useAddressBookTree
modules/        22 domains, each controllers/ services/ repositories/ index.js
lib/            recommendation/ validation/ security/ config/ jobs/ cache/ audit/ notifications/ dashboard/ admin/ jewellery/ …
schemas/        Zod schemas for admin forms, orders, reviews
prisma/         schema.prisma, migrations/, seed.js, data/demo-catalogue.json
tests/          8 test files, 63 tests
docs/           this report + 10 reference documents
proxy.js        route guard (Next 16 replacement for middleware)
instrumentation.js  start-up: env validation + job scheduler
```

## 4. Database schema and migration summary

Full reference: [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).

**Safety steps taken before the reset**
1. Inspected `DATABASE_URL`: `mysql://root@localhost:3306/nosepinhouse_db` on local XAMPP MariaDB 10.4.32. A development database, and empty.
2. Backed it up with `mysqldump` to `database-backup/nosepinhouse_db_2026-12-07_pre-reset.sql`. That folder is gitignored.
3. Did not use `prisma migrate reset`. Because the database was empty, `migrate dev` on it was enough. No other database was touched.

**Migrations now**

| Migration | Content |
|---|---|
| `20261207053512_init` | Fresh schema: 45 models (46 tables with `_prisma_migrations`), 26 enums, 51 foreign keys |
| `20261207104616_product_featured_sort_index` | Index `Product(status, deletedAt, isFeatured, createdAt)` for the default storefront sort |

**Schema changes**
- **Auth:**
  - `User` gained phone with country code (unique together), `isActive`, `lastLoginAt`, `failedLoginCount` and `lockedUntil`.
  - New `OtpToken` model, holding hashed, single-use codes with an attempt count.
  - New `RateLimitBucket` model.
- **Recommendations:** jewellery attributes on `Product` (`jewelleryType`, `metal`, `stoneType`, `style`, `occasion`,
  `colorway`). New `ProductPopularity`, `ProductSimilarity` and `RecommendationLog` models. `ProductInteraction` gained indexes.
- **Orders:** `OrderItem.unitCost` is a snapshot taken at order time, used for profit. New `Payment` and `InventoryMovement` (stock ledger) models.
- **Admin:** a typed `Notification` (type, entity, `dedupeKey`, `readAt`), plus new `AuditLog` and `JobRun` models.
- **Indexes** for every hot query (listings, featured sort, stock filters, orders by status/user/date, notifications,
  interactions, the audit log).

**Seed** (`prisma/seed.js`, idempotent):
- the Nepal address book (7 provinces / 77 districts / 753 municipalities);
- settings, a shipping zone (Rs 150, free over Rs 10,000) and 13% VAT;
- the admin account from `SEED_ADMIN_*`, validated, bcrypt-hashed and never logged;
- 202 jewellery products built from the real product photos.

It creates no fake orders, views or reviews.

## 5. Implemented features

| Phase | Delivered |
|---|---|
| 3 Hybrid recommender | Content-based and collaborative scoring, a dynamic α/β blend, MMR diversity, cold start, exclusions, a cached model snapshot, and precomputed popularity and similarity. Shown in: Recommended for you (home, product page, cart), Trending, Most viewed, Frequently bought, New arrivals. Real click and impression analytics in the admin. |
| 4 Homepage | Redesigned sections. Exactly 20 products first, then **Load More** adds 8 and disappears when there are no more. A session-seeded deterministic shuffle (mulberry32 + Fisher–Yates over a cached id list, no `ORDER BY RAND`) |
| 5 Admin dashboard | SQL-aggregated KPIs: revenue, collected, orders, AOV, new customers, estimated gross profit with cost coverage, lost revenue, conversion (only when views exist). Comparison with the previous period. Periods Today → This year plus a custom range, in the store time zone. Sales chart, status/payment mix, top products, category revenue, work queue, low stock, recent orders, and rule-based insights from real numbers |
| 6 Notification center | A bell with an unread count, categories, mark read and mark all read, a full history page, and click-through. Persistent in the database, deduplicated. Polling: 15 s for admins and 60 s for customers. It pauses while the tab is hidden and stops on 401 (described honestly as polling, not push) |
| 7 Validation | One rule set shared by browser and server (`formValidation(name, data)`). Structured field errors and a validation summary |
| 8 Auth | Register → email OTP → verify. Login with rate limit and lockout. Logout, forgot/reset password by OTP, resend with cooldown, a six-box OTP input, the password show/hide toggle, role-based redirects, 7-day JWT sessions |
| 9 Email | SMTP from env (Gmail-ready), sent server-side only, with a database fallback. Templates: registration OTP, reset OTP, account verified, order confirmation, payment confirmation, order status |
| 10 Schema/DB | See §4 |
| 11 Images | `next/image` everywhere with AVIF/WebP, sizes, and `preload` only for the first hero. Uploads are re-encoded with sharp (EXIF stripped, size capped). 192 unused images removed |
| 12 Performance | See §11 |
| 13 Admin UI | Responsive sidebar (expanded / collapsed / mobile drawer), breadcrumbs, dark mode, and an Activity Log page |
| 14 Jobs | Recommendation refresh (30 min), stock alerts (1 h), pending-order reminders (3 h), clean-up (6 h) |
| 15 Security | See §12 |
| 16 Docs | 10 reference documents in `docs/` |
| 17 Tests/QA | See §13 and §14 |
| 18 Cleanup | Lint clean, ≈1,020 lines of dead code removed, unused files and functions deleted, build passes |

## 6. Hybrid recommendation maths

Full derivation, worked example and comparison tables: [HYBRID_RECOMMENDATION_ALGORITHM.md](HYBRID_RECOMMENDATION_ALGORITHM.md).

- **Interaction strength.** r(u,i) = ln(1 + Σ w·2^(−age/45 days)).
  - Weights: view 1, recommendation click 1.5, wishlist 3, cart 4, purchase 5.
  - A rating counts as its 1–5 stars.
- **Content similarity.** The cosine of product vectors built from:
  - weighted one-hot attributes: jewellery type 3, category 2, metal 2, stone 1.8, style 1.5, occasion 1.2, brand 0.5;
  - a log-price angle, weight 1.5;
  - smoothed TF-IDF text, weight 1.5.

  The visitor's profile is the interaction-weighted sum of the vectors of items they've interacted with.
- **Collaborative similarity.** Item–item cosine over the interaction matrix, multiplied by a shrinkage factor n/(n+2) (n = co-users), keeping the top 20 neighbours.
  - The score is the similarity-weighted average of the visitor's own interaction strengths.
- **Blend.** Both scores are max-normalised to [0,1], then HybridScore = α·Content + β·CF.
  - β_eff = 0.6·min(1, |I(u)|/5) and α_eff = 1 − β_eff. The configured 0.4 / 0.6 applies once a visitor has interacted with 5 products; with less history the score leans on content.
  - Worked example: 0.4×0.85 + 0.6×0.70 = 0.34 + 0.42 = **0.76**.
- **Diversity.** MMR with λ = 0.75. In the documented example it turns the pure score order C, A, B, E, D into C, B, A, D, E, pushing A down because it is too similar to C.
- **Cold start.** 0.8·popularity + 0.2·freshness (30-day half-life).
- **Exclusions.** Unpublished, deleted and out-of-stock products; items already bought; the current product; duplicates.

## 7. Algorithm source-file mapping

Complete table with execution flows: [ALGORITHM_IMPLEMENTATION.md](ALGORITHM_IMPLEMENTATION.md).

| Concern | File |
|---|---|
| Vector maths (cosine, normalisation) | `lib/recommendation/SimilarityCalculator.js` |
| Weights and tunables | `lib/recommendation/RecommendationConfig.js` |
| Feature vectors, TF-IDF, price angle | `lib/recommendation/FeatureExtractor.js` |
| Interaction matrix, decay | `lib/recommendation/InteractionProcessor.js` |
| Content scoring | `lib/recommendation/ContentBasedRecommender.js` |
| Collaborative scoring | `lib/recommendation/CollaborativeRecommender.js` |
| Blend, dynamic weights, MMR | `lib/recommendation/HybridRecommender.js` |
| Popularity and trending | `lib/recommendation/PopularityCalculator.js` |
| Model cache | `lib/recommendation/RecommendationCache.js` |
| Orchestration, exclusions, logging | `modules/recommendation/services/RecommendationService.js` |
| Data access | `modules/recommendation/repositories/RecommendationRepository.js` |
| HTTP | `modules/recommendation/controllers/RecommendationController.js`, `app/api/recommendations/*` |
| Scheduled refresh | `lib/jobs/definitions.js` (`recommendations.refresh`) |

## 8. Validation details

Full reference: [VALIDATION_SYSTEM.md](VALIDATION_SYSTEM.md).

- **One source of rules** in `lib/validation/`, used by the React forms (`useFormValidation`, plus a react-hook-form
  resolver) and by every service (`validateOrThrow`). Admin Zod schemas reuse the same rules through `zodBridge.js`.
- **Name:** at least 2 letters and must contain a space. Normalised, e.g. `"ram thapa"` → `"Ram Thapa"`.
- **Phone:** a country selector with per-country rules. For Nepal, exactly 10 digits starting with 98, 97 or 96; separators and a single leading 0 are stripped.
- **Password:** 8–16 characters with an upper-case letter, a lower-case letter, a number and a special character, shown as a live checklist.
- **Email:** checked for format and stored in lower case.
- **Error shape:** `{ success: false, message: "Validation failed", errors: { field: [messages] } }`. Forms show the errors next to each field and a summary at the top.
- **Server-side business rules:**
  - allowed order status transitions;
  - coupon limits;
  - stock checks;
  - uploads: JPG/PNG/WEBP/GIF only, at most 10 MB, verified by decoding with sharp.

## 9. Auth and OTP details

Full reference: [AUTHENTICATION_FLOW.md](AUTHENTICATION_FLOW.md).

- **Codes:** 6 digits from `crypto.randomInt`, stored only as an HMAC-SHA256 hash keyed by `NEXTAUTH_SECRET`.
  - Lifetime 300 s, at most 5 attempts.
  - Single use; a new code invalidates older ones.
  - 30 s resend cooldown, compared in constant time.
- **Flows:** register → verify; resend; forgot password → verify code → short-lived reset token (600 s, stored hashed) → new password.
  - Forgot-password and resend answers are the same whether or not the account exists, so they can't be used to find out which emails are registered.
- **Login:** NextAuth credentials with JWT sessions (7 days).
  - Account lockout after 5 failures, for 15 minutes.
  - An unknown email is checked against a dummy bcrypt hash, so the response time doesn't reveal whether the account exists.
  - Disabled accounts and role changes take effect within 5 minutes.
- **Rate limits:** per IP and stored in MySQL.
  - login 10 per 15 min, register 5 per hour;
  - OTP verify 10 per 15 min, OTP resend 5 per hour;
  - forgot password 5 per hour, contact form 5 per hour.
- **Cookies:** httpOnly, SameSite=Lax, and `__Secure-`-prefixed and `Secure` in production.
  - `proxy.js` reads the same cookie, fixed during QA (see §12).
- **Logging:** OTPs are printed to the console only in development, and only when the email couldn't be sent.

## 10. Admin dashboard details

Full reference: [ADMIN_DASHBOARD.md](ADMIN_DASHBOARD.md).

- **Data:** `GET /api/admin/dashboard?period=…` is admin-only and returns `private, no-store`. All aggregation happens in SQL, with dates converted to the store time zone (`STORE_UTC_OFFSET`, default +05:45).
- **Comparisons:** each period is compared with the previous period of the same length. With no baseline the change shows "no prior data", never a made-up percentage.
- **Profit:** estimated from the `unitCost` captured at order time, with cost coverage shown, so the estimate is clearly marked as such.
- **Notifications:** created for new orders, payments received, new customers, low and out-of-stock items, orders pending over 24 h, and return requests. Deduplicated with `dedupeKey`.
- **Activity Log:** every mutating admin API call is recorded with who did it, what, which record, the IP and the time, and can be filtered by type and paged with a cursor.

## 11. Performance results

Measured on the production build on the development machine. These are not load tests. Details are in
[PERFORMANCE_OPTIMIZATION.md](PERFORMANCE_OPTIMIZATION.md).

| Target | Result |
|---|---|
| Homepage time to first byte | ≈ 52 ms |
| Homepage HTML transfer | ≈ 30 KB gzip |
| Catalogue and recommendation APIs (warm) | 4–20 ms server time |
| Admin APIs, signed-in QA (round trip from the browser) | 24–65 ms |
| First-load JavaScript | ≈ 329 KB gzip |
| Recommendation model build | ≈ 260–300 ms per refresh run (job log) |
| Image optimiser | a 1.47 MB original is served as an 11 KB AVIF at w=640 |

**What was done:**
- SQL aggregation and indexes for every hot query, including a new featured-sort index confirmed with `EXPLAIN`.
- `Promise.all` for independent reads, slim selects, and cursor pagination.
- A model snapshot cache that stops concurrent rebuilds.
- `public, max-age=60, stale-while-revalidate=300` on catalogue APIs, and `private, no-store` on all personal data.
- Long-lived caching for uploads.
- Audit logging moved off the request path.

## 12. Security audit summary

**Fixed holes**

| Issue | Fix |
|---|---|
| Contact-inquiry API had no authentication (customer names, emails and phone numbers readable and deletable) | `requireAdmin()` on list, read, update and delete; verified 401 when signed out |
| Storefront listed draft products when given `?status=DRAFT` | Status is forced to PUBLISHED on public lists |
| Public product API exposed cost price, markup and stock alerts | A public presenter strips them (tested) |
| Internal error messages reached clients | `handleApiError()` returns a generic 500 message; the details are logged on the server only |
| No brute-force protection | Rate limits plus account lockout |
| OTPs stored in plain text | Hashed, single use, with an attempt cap |
| `proxy.js` couldn't read the production session cookie, so admins were sent back to the login page in production builds | `secureCookie` now matches `useSecureCookies` (found and fixed in signed-in QA) |
| Media route | Guards against path traversal (`../` attempts return 404) |

**Controls in place**
- **Two layers of authorisation:** `proxy.js` for pages, and `requireUser()` / `requireAdmin()` in every controller.
- **Uploads:** checked by type and size, decoded and re-encoded (which also strips EXIF), with a 40-megapixel limit.
- **Secrets:** only in `.env`, which is gitignored. `.env.example` holds placeholders, the variables are validated at start-up, and only two non-secret values (OTP length and resend cooldown) reach the browser.
- **Security headers:** `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy` and `Permissions-Policy`; `X-Powered-By` removed.
- **CSRF:** NextAuth's CSRF token protects sign-in. API mutations rely on SameSite=Lax cookies plus JSON bodies.
- **Audit trail:** for all admin changes.

**Open items** are listed in §15.

## 13. Automated testing results

`npm test` (Node's built-in test runner; no test-only dependency added): **63 tests, 63 pass, 0 fail.**

| File | Tests | Covers |
|---|---|---|
| `recommendation.test.js` | 23 | Cosine and normalisation; price encoding; one-hot and TF-IDF; interaction weights, decay and ratings; collaborative shrinkage; the 0.76 worked example; dynamic weights; ranking; cold start; MMR; cache; popularity |
| `notifications.test.js` | 9 | Categories, normalisation, deduplication, polling |
| `validation.test.js` | 7 | Name normalisation, Nepal and other phone rules, password policy, register errors |
| `audit.test.js` | 6 | Audit descriptions and wrapping |
| `periods.test.js` | 6 | Dashboard periods in the store time zone, custom-range validation, percent change |
| `shuffle.test.js` | 5 | Deterministic shuffle; pages of 20 then 8 with no repeats; PRNG uniformity |
| `breadcrumbs.test.js` | 4 | Admin breadcrumb trails |
| `publicProduct.test.js` | 3 | Cost fields removed from public products |

Also passing: `npx eslint .` (0 problems) and `next build` (111 pages).

## 14. Browser QA results

Most checks ran in a real browser; the final round ran against the production build on port 3100. Rows marked *(API)* were
checked with direct HTTP requests and unit tests rather than by clicking through the page.

| Area | Result |
|---|---|
| Registration / OTP / login / reset *(API)* | Field errors and summary shown; name normalised; resend cooldown; wrong-code attempts counted; reset token single use |
| Homepage | Sections render with "Showing 20 of 202". The feed API returns 8 more per page with no repeats and the same order for the same session seed *(API, tests)* |
| Recommendations *(API)* | Cold start → new arrivals; content-led results with reasons after views; forged client "purchase" events rejected |
| Header search | Suggestions per term; clears correctly |
| Mobile menu | Submenus collapse when the menu is closed and reopened |
| Links | Crawl of internal links: no dead links (8 `/shop` links fixed, `/shop` redirects permanently to `/jewellery`; dead `/faq` links removed) |
| Access control | `/admin`, `/account` and `/checkout` redirect guests to login; admin and personal APIs return 401 to guests; signed-in users are sent away from `/login` |
| Admin dashboard | Real figures, period switching, custom range; desktop and phone widths; light and dark |
| Notification center | Unread count, mark read and mark all read, history, click-through; picks up new rows by polling |
| Admin layout | Phone, tablet and desktop widths; drawer; breadcrumbs |
| Admin products | 20 rows; 40 `next/image` thumbnails, none broken |
| Admin customers | List and detail (orders, summary) |
| Inquiries, Material rates, Activity log | Load correctly (inquiries empty, rate history empty) |
| Shipping settings | Province → district → city cascade in the municipality dialog; resets on province change |
| Product edit, pricing tab | Loads; the saved price is kept |
| Cart | An unticked item stays unticked after another item's quantity changes and after a reload; subtotal counts ticked items only |
| Checkout | Only ticked items; the shipping estimate shows "…" then the fee; total correct (Rs 13,200 + 13% VAT = Rs 14,916, free shipping over Rs 10,000); the four address selects cascade and reset |
| Account addresses | Province → district → city → ward cascade and reset |
| Test COD order *(API + database)* | Unit cost captured; payment and stock-ledger rows written; stock decremented; admin notified; dashboard profit matched a hand calculation (Rs 30,720, 35.4%) |

All test changes made in the signed-in session were undone, apart from the existing test user and test order noted in §15.

## 15. Remaining limitations

**Security**
1. **Product descriptions are rendered as raw HTML.** The admin's rich-text description is displayed with
   `dangerouslySetInnerHTML` without sanitising. Only admins can write it, but sanitising on save would remove the risk.
2. **No Content-Security-Policy header.**
3. **The proxy must overwrite `X-Forwarded-For`.** `clientIp()` trusts the first entry of that header (rate limits, audit IP), so the reverse proxy must replace it, not append to it ([DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)).
4. **Audit-log rows are kept forever;** there is no retention rule.

**Not exercised or not wired up**
5. **Three notification types are never created:** `PAYMENT_FAILED`, `REVIEW_NEW` and `PRODUCT_NEW` are defined but never sent.
6. **Material-based pricing wasn't exercised.** The development database has no materials or rates.
7. **Pricing summary shows NPR 0.00 for manually priced products.** The "Current Selling Price" in the summary reads NPR 0.00 for products priced by hand (no materials). This was already the case before this work.
8. **Storefront page caching isn't on.** The cache tags in `lib/cache/invalidation.js` are revalidated, but no read uses `"use cache"` yet, so pages render on every request.
9. **API JSON isn't compressed by Next.js;** the deployment guide enables it in nginx.
10. **One recommender snapshot per server process.** With several instances it should move to a shared cache.
11. **Polling, not push.** Notifications are polled, not pushed (15 s / 60 s).

**Unused or missing pieces**
12. `components/layout/NavigationProgress.jsx` is not mounted anywhere.
13. There is no FAQ page; the dead links were removed.

**Owner to confirm**
14. **Email can't send yet.** `MAIL_PASSWORD` in `.env` is a placeholder and needs a real Gmail App Password; until then, development prints OTPs to the server console.
15. **Unverifiable content.** The homepage Google-reviews carousel (151 static reviews) and the "50K+ clients / 10K+ designs" figures are static text that can't be checked against data.
16. **Test data in the dev database:** user `sita.test@example.com` and order `NPH-20261207-SWPLVO`.
17. **Large images.** The 202 remaining product photos are large originals (≈2.4 MB each). They are served optimised, but compressing the originals would save disk space and backup time.
18. **Nothing is committed** on the branch.

## 16. Environment variable documentation

Full table with defaults: [DEPLOYMENT_GUIDE.md § 3](DEPLOYMENT_GUIDE.md#3-environment-variables). `.env.example` lists
every key with placeholder values.

| Group | Variables |
|---|---|
| Database | `DATABASE_URL` |
| App / auth | `NEXTAUTH_URL`, `NEXTAUTH_SECRET` (≥ 32 chars), `NEXT_PUBLIC_APP_URL` |
| OTP | `REQUIRE_EMAIL_VERIFICATION`, `EMAIL_OTP_TTL`, `EMAIL_OTP_RESEND_COOLDOWN`, `EMAIL_OTP_LENGTH` (+ optional `EMAIL_OTP_MAX_ATTEMPTS`, `PASSWORD_RESET_SESSION_TTL`) |
| Mail | `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_ENCRYPTION`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` |
| Payments | `ESEWA_PRODUCT_CODE`, `ESEWA_SECRET_KEY`, `ESEWA_PAYMENT_URL`, `ESEWA_STATUS_URL` |
| Seed | `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PHONE_CODE`, `SEED_ADMIN_PHONE`, `SEED_ADMIN_PASSWORD`, optional `SEED_DEMO_CATALOGUE` |
| Jobs | `JOBS_ENABLED`, `CRON_SECRET` |
| Store | `STORE_UTC_OFFSET` (default `+05:45`) |
| Optional tuning | `BCRYPT_ROUNDS`, `AUTH_MAX_FAILED_LOGINS`, `AUTH_LOCKOUT_MINUTES`, `AUTH_SESSION_MAX_AGE_DAYS`, `RECO_ALPHA`, `RECO_WEIGHT_*`, `RECO_SIMILARITY_TOP_K`, `RECO_CACHE_TTL`, `RECO_HALF_LIFE_DAYS` |

In production, a missing `DATABASE_URL`, a short `NEXTAUTH_SECRET`, or missing SMTP settings while verification is on
stop the server at start-up with a clear message.

## 17. Setup and deployment instructions

Full guide, with nginx, PM2, backups and a post-deployment checklist: [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

**Local development**

```bash
npm install                      # also runs prisma generate
cp .env.example .env             # fill in real values
# create the database nosepinhouse_db (utf8mb4)
npx prisma migrate dev           # creates all tables
npx prisma db seed               # address book, settings, VAT, admin, catalogue
npm run dev                      # http://localhost:3000
npm test && npm run lint && npm run build
```

**Production (Linux VPS)**

```bash
npm ci
cp .env.example .env             # production values; https URLs
mysqldump … > backup.sql         # always back up an existing database first
npx prisma migrate deploy        # never migrate dev / reset in production
npx prisma db seed               # first deployment only
npm run build
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
pm2 start .next/standalone/server.js --name nosepinhouse
```

Behind nginx:
- terminate TLS;
- **overwrite** `X-Forwarded-For` with `$remote_addr`;
- enable gzip for `application/json`;
- keep `public/uploads` on persistent storage;
- set `CRON_SECRET` if jobs are triggered externally.
