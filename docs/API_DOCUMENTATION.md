# API Documentation

All endpoints are Next.js route handlers under `app/api/`. Each route forwards to a controller in
`modules/<domain>/controllers/`.

## Conventions

**Response envelope**

```json
{ "success": true,  "message": "", "data": { } }
{ "success": false, "message": "Human-readable reason", "data": null, "errors": { "field": ["…"] } }
```

`errors` appears only on validation failures (HTTP 400). Some list endpoints add `pagination`.

**Status codes**

| Code | Meaning |
|---|---|
| 200 / 201 | Success |
| 400 | Validation failure or bad id |
| 401 | Not signed in |
| 403 | Signed in without the required role |
| 404 | Not found (or not owned by the caller) |
| 409 | Conflict (e.g. job already running) |
| 415 | Wrong content type |
| 429 | Rate limited (the message says how long to wait) |
| 500 | Generic message. Details are only logged on the server. |

**Authentication.** NextAuth session cookie (JWT). Access levels used in the tables below:

- **Public**: anyone.
- **User**: a signed-in customer.
- **Admin**: role ADMIN.
- **Visitor**: works for guests through the `x-session-id` header or the `nh_session_id` cookie.

**Caching**

- Catalogue reads return `Cache-Control: public, max-age=60, stale-while-revalidate=300`.
- Anything personal (cart, account, notifications, personalised recommendations) returns `private, no-store`.

**Audit.** Every mutating `/api/admin/*` request is written to the activity log (`AuditLog`).

---

## Authentication and registration

| Method | Path | Access | Body / notes |
|---|---|---|---|
| POST | `/api/register` | Public | `{ name, email, phoneCountryCode, phone, password, confirmPassword }` → account plus email OTP. 5 per IP per hour. |
| POST | `/api/register/verify-otp` | Public | `{ email, otp }` → verifies the email. 10 per email per 15 min. |
| POST | `/api/register/resend-otp` | Public | `{ email }` → new code (30 s cooldown, 5 per hour). Same response for unknown emails. |
| GET/POST | `/api/auth/[...nextauth]` | Public | NextAuth: sign-in (`credentials`), sign-out, session, CSRF |
| POST | `/api/auth/forgot-password` | Public | `{ email }` → reset OTP if the account exists |
| POST | `/api/auth/verify-reset-otp` | Public | `{ email, otp }` → `{ resetToken, expiresInSeconds }` |
| POST | `/api/auth/reset-password` | Public | `{ email, resetToken, password, confirmPassword }` |

See [AUTHENTICATION_FLOW.md](AUTHENTICATION_FLOW.md).

## Catalogue (public)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/products` | Listing with filters `search`, `category`, `brand`, `minPrice`, `maxPrice`, `sort` (default `featured`), `page`, `pageSize` (≤ 48), or `ids=1,2,3`. Published products only. Summary view without cost, markup or internal fields. Cached 60 s. |
| GET | `/api/products/{slug}` | Product detail (public view). 404 for drafts or deleted products. |
| GET | `/api/products/feed` | Homepage discovery feed (shuffled, paginated) |
| POST | `/api/products/pricing` | Customer price calculation for a product/variant from the current metal rates |
| GET | `/api/categories` | Storefront category tree. Cached 60 s. |
| GET | `/api/payment-methods` | Enabled payment methods (COD, eSewa) |
| POST | `/api/shipping-estimate` | `{ country, subtotal, discount, municipalityId }` → shipping fee |
| POST | `/api/coupons/validate` | `{ code, subtotal }` → discount, or the reason the coupon is not valid |
| GET | `/api/address-book` | Nepal province → district → municipality tree for address forms |
| POST | `/api/contact` | Contact form. JSON only. 5 per IP per hour. |
| GET | `/uploads/…` (rewritten to `/api/media/[...path]`) | Serves uploaded images from `public/uploads`. Image extensions only, no path traversal. |

## Recommendations

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/api/recommendations/personalized?limit=8&context=HOME` | Visitor | Hybrid list (or cold start). `context` ∈ HOME, CART, API. `private, no-store`. |
| GET | `/api/recommendations/similar/{productId}?limit=8` | Visitor | Product-page list. 400 if the id is not a positive integer. |
| GET | `/api/recommendations/trending` | Public | Time-decayed 14-day momentum. Cached 60 s. |
| GET | `/api/recommendations/most-viewed` | Public | |
| GET | `/api/recommendations/bestsellers` | Public | |
| GET | `/api/recommendations/new-arrivals` | Public | |
| POST | `/api/recommendations/track` | Visitor | `{ productId, eventType: "VIEW" \| "RECOMMENDATION_CLICK", metadata?: { strategy } }`. Duplicates within 10 min are ignored. |

Each item includes `score`, `scores { content, collaborative, alpha, beta }`, `strategy` and `reason`. See
[ALGORITHM_IMPLEMENTATION.md](ALGORITHM_IMPLEMENTATION.md).

## Cart, wishlist, checkout

| Method | Path | Access | Notes |
|---|---|---|---|
| GET / POST / PATCH / DELETE | `/api/cart` | User | Read, add `{ productId, variantId?, quantity }`, update quantity, remove |
| POST | `/api/cart/merge` | User | Merge the guest (localStorage) cart after sign-in |
| GET / POST / DELETE | `/api/wishlist` | User | List, add, remove |
| POST | `/api/checkout` | User | Place an order (address, payment method, coupon). Re-prices on the server, checks stock, writes inventory movements. |
| POST | `/api/checkout/esewa/initiate` | User | Signed eSewa form fields for an order |
| POST | `/api/checkout/esewa/complete` | User | Verifies the eSewa response signature and checks the transaction status with eSewa before marking the order paid |

## Customer account

| Method | Path | Access | Notes |
|---|---|---|---|
| GET / PUT | `/api/profile` | User | Profile (name, phone, image) |
| GET / POST | `/api/addresses` | User | Saved addresses |
| PUT / PATCH / DELETE | `/api/addresses/{id}` | User | Update, set default, delete (own addresses only) |
| GET | `/api/orders` | User | Own orders |
| POST | `/api/orders/{id}/cancel` | User | Cancel while PROCESSING (stock restored) |
| POST | `/api/orders/{id}/return` | User | Return request for a delivered order |
| GET | `/api/orders/{id}/invoice` | User | PDF invoice (own orders only) |
| POST | `/api/reviews` | User | Review a purchased item (one per order item, moderated) |
| POST | `/api/upload` | User | Avatar upload (image, ≤ 10 MB) |
| GET | `/api/notifications?cursor=&limit=&unread=1&category=` | User | Paginated notifications plus unread counts per category |
| PATCH | `/api/notifications` | User | `{ ids?: number[] (≤100), category? }`. Marks as read (all if no ids or category). |
| GET | `/api/notifications/poll?after={id}` | User | New notifications since `after`, plus the unread summary (polled every 60 s by customers, every 15 s by admins) |

## Admin

All endpoints below require **Admin** and are audited when they change data.

| Area | Endpoints |
|---|---|
| Dashboard | `GET /api/admin/dashboard?period=30d` (or `period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD`) (KPIs, sales chart, order and payment status, top products, low stock), `GET /api/admin/recommendations/analytics?days=30` |
| Products | `GET, POST /api/admin/products`; `GET, PUT, DELETE /api/admin/products/{id}` (DELETE = soft delete); `POST …/{id}/restore`; `DELETE …/{id}/permanent`; `POST …/{id}/duplicate`; `POST /api/admin/products/bulk`; `POST /api/admin/products/pricing` (recalculate from metal rates) |
| Variants | `GET, POST /api/admin/products/{id}/variants`; `POST …/variants/generate` (from attribute combinations); `POST …/variants/bulk`; `PUT, DELETE /api/admin/variants/{id}`; `POST /api/admin/variants/{id}/restore` |
| Categories | `GET, POST /api/admin/categories`; `GET, PUT, DELETE …/{id}`; `POST …/{id}/restore`; `DELETE …/{id}/permanent`; `POST …/bulk`; `POST …/reorder` |
| Brands | `GET, POST /api/admin/brands`; `GET, PUT, DELETE …/{id}`; `POST …/{id}/restore`; `DELETE …/{id}/permanent`; `POST …/bulk` |
| Attributes | `GET, POST /api/admin/attributes`; `PUT, DELETE …/{id}`; `POST …/{id}/values`; `PUT, DELETE /api/admin/attribute-values/{id}` |
| Materials and rates | `GET, POST /api/admin/materials`; `GET, PUT, DELETE …/{id}`; `GET, POST /api/admin/material-rates`; also `GET, POST /api/materials` and `/api/material-rates` (admin-only despite the path) |
| Orders | `GET /api/admin/orders?status=&paymentMethod=&paymentStatus=&from=&to=&search=&page=&pageSize=`; `GET …/{id}`; `PATCH …/{id}/status` (allowed transitions only, emails the customer); `PATCH …/{id}/return`; `GET …/{id}/invoice` |
| Customers | `GET /api/admin/customers`; `GET, PUT, PATCH /api/admin/customers/{id}` (edit, activate or deactivate) |
| Coupons | `GET, POST /api/admin/coupons`; `GET, PUT, PATCH, DELETE …/{id}` |
| Reviews | `GET /api/admin/reviews`; `PATCH, DELETE …/{id}` (approve or reject) |
| Banners | `GET, POST /api/admin/banners`; `GET, PUT, DELETE …/{id}`; `POST …/reorder` |
| Inquiries | `GET /api/contact`; `GET, PATCH, DELETE /api/contact/{id}` (admin only) |
| Settings | `GET, PUT /api/admin/settings/email`; `POST …/email/test`; `GET, PUT …/invoice`; `GET, PUT …/payment`; `GET, POST …/shipping-zones` and `PUT, DELETE …/{id}`; `GET, POST …/municipality-shipping-rates` and `PUT, DELETE …/{id}`; `GET, POST …/tax-rates` and `PUT, PATCH, DELETE …/{id}` |
| Profile | `GET, PUT /api/admin/profile`; `POST /api/admin/profile/password` |
| Uploads | `POST /api/admin/upload` (multipart; folders: categories, brands, products, variants, banners, invoices, payment, avatars) |
| Activity log | `GET /api/admin/audit-logs?entityType=&cursor=&limit=` |

## Jobs

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/cron/{job}` | `Authorization: Bearer $CRON_SECRET` or Admin | Runs `recommendations.refresh`, `inventory.stock-alerts`, `orders.pending-alerts` or `maintenance.cleanup`. 409 if the job is already running. The secret is compared in constant time. |

## Example

```bash
curl -s "http://localhost:3000/api/recommendations/personalized?limit=4" -H "x-session-id: guest_abc12345"
```

```json
{ "success": true, "message": "", "data": [
  { "id": 12, "name": "…", "slug": "…", "price": 18500, "strategy": "POPULARITY",
    "reason": "Popular with our customers", "score": 0.93,
    "scores": { "content": 0, "collaborative": 0, "alpha": 1, "beta": 0 } } ] }
```
