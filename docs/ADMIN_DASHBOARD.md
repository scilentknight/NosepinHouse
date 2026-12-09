# Admin Dashboard

The admin panel lives under `/admin` (role ADMIN only, enforced by `proxy.js` and by `requireAdmin()` in
every admin API). Every figure on it comes from real orders, products, customers and interactions in the
database. Nothing is sample data.

## Layout (`app/admin/layout.jsx`)

| Feature | Behaviour |
|---|---|
| Sidebar navigation | Dashboard, Customers, Orders, Notifications, Categories, Materials, Material Rates, Products, Reviews, Inquiries, Home Banners, Activity Log, Settings |
| Responsive | From 1024 px up: a fixed sidebar that can collapse to icons (the choice is remembered in localStorage, `admin-sidebar`). Below that: an off-canvas drawer with a backdrop, body scroll lock and `inert` on hidden content. Escape closes it and returns focus to the menu button. It closes on navigation. |
| Breadcrumbs | Built from the URL (`lib/admin/breadcrumbs.js`), e.g. Dashboard › Products › Edit product. Mobile shows only the current page. |
| Dark mode | Toggle in the header, remembered (`admin-theme`). Tailwind `dark:` follows the `.dark` class (`@custom-variant` in `globals.css`). |
| Notification bell | Unread badge, a dropdown with the latest items, "mark all read", and a link to the notification centre. Polls every 15 s, pauses while the tab is hidden, and stops on 401/403. |

## Dashboard page (`app/admin/page.jsx`)

Data comes from `GET /api/admin/dashboard` → `DashboardController` → `DashboardService.getDashboard()` →
`DashboardRepository` (aggregations in SQL). Dates follow the store's time zone (`STORE_UTC_OFFSET`, Nepal +05:45).

**Period selector:** Today, Yesterday, Last 7 / 30 / 90 days, This month, Last month, This year, or a custom
range. Each KPI is compared with the previous period of the same length (shown as ▲/▼ %).

### Work queue (things that need action now; each one links to a filtered list)

| Tile | Source |
|---|---|
| To pack | Orders in PROCESSING → `/admin/orders?status=PROCESSING` |
| In transit | Orders in SHIPPED |
| COD to collect | Cash-on-delivery orders not yet paid → `/admin/orders?paymentMethod=COD&paymentStatus=PENDING` |
| Return requests | Orders with a return requested |
| Reviews to moderate | Reviews in PENDING |
| Low / out of stock | Published products with stock ≤ their low-stock alert (default 5) / with stock 0 |

### Insights

Short generated sentences, for example:

- "Revenue is up 12% on the previous 30 days."
- the best-selling day;
- the leading category's share of item revenue;
- the share of orders cancelled or returned;
- how much of revenue has known cost prices;
- out-of-stock products hidden from recommendations;
- cash-on-delivery orders still to collect.

Each insight is shown only when the data supports it.

### Key figures

| KPI | Definition |
|---|---|
| Revenue | Sum of `Order.total` for orders placed in the period that are not CANCELLED or RETURNED. The hint shows how much of it is *collected* (paymentStatus PAID). |
| Orders | Count of those orders |
| Average order value | Revenue ÷ orders |
| Gross profit (est.) | Σ (price − unitCost) × quantity over items whose cost was recorded at checkout. Shows the margin and the share of sales that have a known cost. |
| Lost to cancels & returns | Value of CANCELLED + RETURNED orders (lower is better, so the change arrow is inverted) |
| New customers | Accounts created in the period (total customers in the hint) |
| Visitor → buyer | Buyers ÷ visitors who viewed a product (from tracked interactions), or "—" when there are no tracked views |
| Products live | Published products (drafts and the retail value of stock in the hint) |

### Panels

| Panel | Content |
|---|---|
| Sales chart | Revenue and orders per day, week or month (depending on the period length), with an SVG chart that adapts to dark mode |
| Orders by status | PROCESSING / SHIPPED / DELIVERED / CANCELLED / RETURNED counts, plus a payment mix (COD vs eSewa, paid vs pending) |
| Top products | By revenue in the period |
| Revenue by category | Item revenue per category, with its share |
| Recent orders | Latest orders with status and payment badges |
| Stock to watch | Products with the lowest stock relative to their alert level |
| Recommendation analytics | `RecommendationAnalyticsCard`: impressions, CTR, conversion, strategy mix and interactions by type over 30 days (see [HYBRID_RECOMMENDATION_ALGORITHM.md](HYBRID_RECOMMENDATION_ALGORITHM.md) §18) |

## Other admin sections

| Section | Highlights |
|---|---|
| Products | Search and filters, bulk actions (publish, draft, delete), soft delete with Trash, restore, permanent delete, duplicate. Variants generated from attributes. Rate-based pricing from metal weights, plus making, labour and other charges. Gallery upload. SEO fields. |
| Categories / Brands | Tree with drag-to-reorder (categories), bulk actions, Trash |
| Materials / Material Rates | Metals and purities. Daily base rates, from which product prices are recalculated. |
| Orders | Filters (status, payment method, payment status, date range, search; all kept in the URL). Detail view with the status timeline. Status changes are limited to allowed transitions and email the customer. Returns and refunds. PDF invoice. |
| Customers | List and detail with order history. Edit, activate or deactivate. |
| Reviews | Approve or reject. Only approved reviews appear on the storefront and count in ratings. |
| Inquiries | Contact-form messages with a status workflow |
| Home Banners | Hero slides with ordering |
| Notifications | Full notification centre. Category tabs (Orders, Payments, Inventory, Customers, System) with unread counts, an unread-only filter, "load older" pagination, and "mark category as read". |
| Activity Log | Every admin change: who, what, when, IP. Filter by entity type. Links to the changed record. Stores changed field *names* (plus status and activation values), never field contents, so no personal data or passwords end up in the log. |
| Settings | Email (SMTP sender settings and a test email), payment (COD / eSewa), invoice (business details), shipping zones and municipality rates, tax rates |
| Profile | Name, avatar, password change |

## Admin notifications (sources)

| Event | Type | Created by |
|---|---|---|
| New order placed | ORDER_NEW | `CheckoutService` |
| eSewa payment received | PAYMENT_RECEIVED | `CheckoutService` |
| New verified customer | CUSTOMER_NEW | `AuthService.onAccountVerified` |
| Product low / out of stock | STOCK_LOW / STOCK_OUT | job `inventory.stock-alerts` (hourly) |
| Orders processing for more than 24 h | ORDER_PENDING | job `orders.pending-alerts` |
| Return requested | RETURN_REQUEST | `OrderService` |

Notifications are de-duplicated with `dedupeKey` (unique per user), so repeated job runs don't spam the bell.
The PAYMENT_FAILED, REVIEW_NEW and PRODUCT_NEW types exist in the schema and the category tabs, but nothing
creates them yet. Pending reviews show up in the dashboard work queue instead.
