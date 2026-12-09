# Performance Optimisation

What has been done to keep NosepinHouse fast, how it was measured, and what remains.

## Measured results

Measured on 2026-12-07 against the production build (`next build && next start`) on the development
machine (Windows 10, local MariaDB), with the real development catalogue.

| Target | Result |
|---|---|
| Homepage HTML, time to first byte | ≈ 52 ms |
| Homepage HTML transfer size | ≈ 30 KB gzip |
| Catalogue and recommendation APIs (`/api/products`, `/api/categories`, `/api/recommendations/*`) | 4–20 ms server time (warm) |
| Client JavaScript on first load | ≈ 329 KB gzip, mostly react-dom and the Next.js runtime |
| Recommendation model build (cold) | measured in `buildMs`, reported by the `recommendations.refresh` job; reused for 300 s afterwards |

These are single-machine figures, not load-test results. A production check should repeat them behind the real
proxy/CDN (see "Remaining opportunities").

## Database

- **Indexes for every hot query.** Examples (full list in [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)):
  - Product (`status`, `deletedAt`, `createdAt`) for listings;
  - (`status`, `deletedAt`, `isFeatured`, `createdAt`) for featured sorting, added in migration `20261207104616`;
  - (`status`, `deletedAt`, `stock`) for stock filters;
  - Order (`status`, `placedAt`) and (`userId`, `placedAt`);
  - Notification (`userId`, `read`, `createdAt`);
  - ProductInteraction (`productId`, `eventType`, `createdAt`);
  - AuditLog (`entityType`, `entityId`).
- **Aggregations in SQL.** Dashboard KPIs, the sales series, top products and category revenue are computed with
  `SUM`/`COUNT ... GROUP BY` in a few queries (`DashboardRepository`), not by loading orders into JavaScript.
- **Parallel queries.** Independent reads run with `Promise.all` (dashboard, recommendation snapshot,
  homepage rows).
- **Select only what is needed.** List queries use `select` / slim includes. The public product presenter also
  removes cost price, markup, stock alerts and the long description from listings.
- **Cursor pagination** for notifications and the activity log (no `OFFSET` scans). Admin lists cap
  `pageSize` at 100, storefront lists at 48.
- **Rate limiting in one statement.** `INSERT … ON DUPLICATE KEY UPDATE` keeps each limit check to a single round trip.

## Server caching

| Cache | Scope | TTL | Invalidation |
|---|---|---|---|
| Recommendation snapshot (vectors, CF table, popularity) | per server process | 300 s (`RECO_CACHE_TTL`) | `onCatalogueChanged()` after product, price, stock or category edits; `recommendations.refresh` job |
| Homepage discovery feed id list | per process | 60 s | `discoveryFeedService.invalidate()` on product changes |
| Address book tree (`/api/address-book`) | route | 1 day (`revalidate = 86400`) | static reference data |
| `ProductPopularity` / `ProductSimilarity` tables | database | rebuilt every 30 min | job |

Concurrent requests share one snapshot build (`this.building`), so an expired cache never causes a stampede of
heavy queries.

## HTTP caching

| Response | Cache-Control |
|---|---|
| Catalogue APIs (products, product detail, categories, trending, most viewed, bestsellers, new arrivals) | `public, max-age=60, stale-while-revalidate=300` (`publicCache()` in `lib/api.js`) |
| Anything personal (cart, wishlist, account, orders, notifications, personalised recommendations, admin) | `private, no-store` |
| Uploaded images (`/uploads/*`) | long-lived and immutable (file names are random UUIDs) |
| Optimised images (`next/image`) | `minimumCacheTTL` 30 days |

Personal data is never marked `public`, so a shared cache or CDN cannot serve one customer's data to another.

## Front end

- **Images:** `next/image` with AVIF/WebP, responsive `deviceSizes`/`imageSizes`. Only the first hero slide is
  preloaded; the rest load lazily.
- **Server components first:** storefront pages render on the server and call services directly (no extra hop through
  the app's own API). Only interactive islands ship JavaScript.
- **Personalised rows load after the page:** "Recommended for you" is fetched on the client, so the shared page HTML stays
  fast and cache-safe.
- **Polling is cheap and polite:**
  - notification polls send only `after=<lastId>` and return new rows plus counts;
  - polling pauses while the tab is hidden and stops on 401/403;
  - admins poll every 15 s, customers every 60 s.
- **Audit logging is off the hot path:** it runs in `after()`, once the response has been sent.
- **The React Compiler** handles memoisation automatically.

## Background work

Heavy or periodic work runs in jobs, not in requests:

- recommendation precomputation;
- stock alerts;
- pending-order reminders;
- clean-up of expired tokens and old logs.

The jobs run in-process on a timer. A database lease ensures that with several server instances only one runs each job.

## Remaining opportunities

1. **Compression.** Next.js compresses pages but not route-handler JSON responses. Enable gzip or brotli at the
   reverse proxy (nginx `gzip on; gzip_types application/json;`) or the CDN.
2. **Shared cache for several instances.** The recommendation snapshot is per process. With many instances, move it
   to Redis, or serve personalised lists from the precomputed tables.
3. **Storefront page caching.** Pages render per request. Next.js `"use cache"` with `cacheTag` could cache
   catalogue reads. `lib/cache/invalidation.js` already defines the tags (`products`, `categories`,
   `homepage`) and revalidates them on edits, but no read is tagged yet.
4. **CDN** for `/uploads` and `/_next/static`.
5. **Load testing** (e.g. k6 or autocannon) against a staging copy before launch.
