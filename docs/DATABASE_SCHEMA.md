# Database Schema

- **Engine:** MySQL 8 / MariaDB 10.4+ (development uses XAMPP MariaDB).
- **ORM:** Prisma 6.19.
- **Source of truth:** `prisma/schema.prisma`.
- **Table names:** the same as the Prisma model names (PascalCase, e.g. `User`, `ProductInteraction`).
- **Money:** stored as `Decimal`. Timestamps are stored in UTC, and the store's local day (`STORE_UTC_OFFSET`, Nepal +05:45) is applied in queries that group by date.

## Migrations

| Migration | Contents |
|---|---|
| `20261207053512_init` | Baseline of the full schema: all tables, enums, indexes and foreign keys below |
| `20261207104616_product_featured_sort_index` | `Product (status, deletedAt, isFeatured, createdAt)` index used by the homepage and listings that sort by featured |

Commands:

```bash
npx prisma migrate dev        # development: apply and create migrations
npx prisma migrate deploy     # production: apply pending migrations only
npx prisma generate           # regenerate the client (also runs on npm install)
npx prisma db seed            # idempotent seed: admin user (+ demo catalogue if SEED_DEMO_CATALOGUE=true)
```

Before running a migration against an existing database: confirm that `DATABASE_URL` points to the intended
(non-production) database and take a backup (`mysqldump`). See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).

---

## Entity overview

```
User ─┬─< Address                 Category ─┬─< Category (parent/child)
      ├── Cart ──< CartItem >──┐            └─< Product
      ├── Wishlist ─< WishlistItem >─┐      Brand ─< Product
      ├─< Order ─┬─< OrderItem >─────┤
      │          ├─< OrderStatusHistory     Product ─┬─< ProductImage
      │          └─< Payment                         ├─< ProductVariant ─< ProductVariantValue >─ AttributeValue >─ Attribute
      ├─< Review >───────────────────┤               ├─< ProductMaterial >─ Material ─< MaterialPurity
      ├─< Notification               │               ├─< ProductRelation (related / up-sell / cross-sell)
      ├─< OtpToken                   │               ├─< InventoryMovement
      ├─< PasswordResetToken         │               ├── ProductPopularity
      ├─< ProductInteraction >───────┘               ├─< ProductSimilarity (product ↔ similar product)
      ├─< AuditLog (actor)                           └─< ProductInteraction
      └─< InventoryMovement (actor)         Material ─< MaterialRate (daily metal rates)
```

## Tables by domain

### Identity and security

| Model | Purpose | Key constraints and indexes |
|---|---|---|
| `User` | Customers and admins (`role`: USER, ADMIN). Stores `passwordHash` (bcrypt), `emailVerified`, `isActive`, `failedLoginCount`, `lockedUntil` and `lastLoginAt` | unique `email`; unique (`phoneCountryCode`, `phone`); index (`role`, `createdAt`) |
| `OtpToken` | Email OTPs (purpose EMAIL_VERIFICATION or PASSWORD_RESET). Stores only an HMAC-SHA256 `codeHash`, plus `attempts`, `expiresAt` and `consumedAt` | index (`email`, `purpose`, `createdAt`), (`expiresAt`) |
| `PasswordResetToken` | Short-lived reset session issued after a verified reset OTP. Stores only a SHA-256 `tokenHash` | unique `tokenHash` |
| `RateLimitBucket` | Fixed-window counters for login, register, OTP and contact limits | primary key `key`; index `expiresAt` |
| `AuditLog` | Admin activity: `actorId`, `action` (e.g. `product.update`), `entityType`, `entityId`, `metadata` (field names, never values), `ip` | index (`entityType`, `entityId`), (`actorId`, `createdAt`), (`createdAt`) |
| `JobRun` | Background job lease and last run status (`lockedUntil`, `lastStatus`, `runCount`, `failCount`) | primary key `name` |

### Catalogue

| Model | Purpose |
|---|---|
| `Category` | Tree of categories (`parentCategoryId`), soft delete (`deletedAt`), status, sort order |
| `Brand` | Brands, soft delete |
| `Product` | Core product. Pricing: `price`, `compareAtPrice`, `costPrice`, discounts, `labourCharge`, `makingCharge`, `otherCharge`, `markupType`, `markupValue`, `pricingStrategy`. Stock: `stock`, `stockStatus`, `lowStockAlert`. Jewellery attributes used by the recommender: `jewelleryType`, `metal`, `stoneType`, `style`, `occasion`, `tags`. Merchandising flags: `isFeatured`, `isBestSeller`, `isNewArrival` and others. Lifecycle: `status` (DRAFT, PUBLISHED, ARCHIVED), `publishedAt`, `deletedAt`. SEO meta fields. |
| `ProductImage` | Gallery images with sort order |
| `ProductRelation` | Manually curated related / up-sell / cross-sell links |
| `Attribute`, `AttributeValue` | Variant dimensions (size, colour, …) |
| `ProductVariant`, `ProductVariantValue` | Variants with their own SKU, price, stock and soft delete |
| `Material`, `MaterialPurity`, `MaterialRate` | Metals and stones, purities (e.g. 24K/22K), dated rates (unique per material + purity + date) |
| `ProductMaterial` | Weight of each material in a product. Drives rate-based pricing (`lib/jewellery`). |
| `HomeBannerSlide` | Homepage hero slides |

Product indexes: unique `slug`, unique `sku`, (`categoryId`, `status`), (`brandId`),
(`status`, `deletedAt`, `createdAt`), (`status`, `deletedAt`, `isFeatured`, `createdAt`),
(`status`, `deletedAt`, `stock`), (`deletedAt`), (`jewelleryType`).

### Shopping and orders

| Model | Purpose |
|---|---|
| `Cart`, `CartItem` | One cart per user, with item quantities and variants |
| `Wishlist`, `WishlistItem` | One wishlist per user |
| `Address` | Saved customer addresses (Nepal province / district / municipality) |
| `AddressBook` | Reference tree of provinces, districts and municipalities (`AddressBookLevel`, `MunicipalityType`) |
| `Coupon` | Discount codes (PERCENT / FIXED), limits, validity window. Unique `code`. |
| `ShippingZone`, `MunicipalityShippingRate` | Shipping fees by zone, overridable per municipality |
| `TaxRate` | Tax rules |
| `Order` | Unique `orderNumber`, customer snapshot (name, phone, email, address), money totals (`subtotal`, `discount`, `shippingFee`, `tax`, `total`), `paymentMethod` (COD, ONLINE), `paymentStatus` (PENDING, PAID, FAILED), `status` (PROCESSING, SHIPPED, DELIVERED, RETURNED, CANCELLED), tracking, return and refund flags |
| `OrderItem` | Line items with a price snapshot taken at purchase time |
| `OrderStatusHistory` | Every status change with a note |
| `Payment` | Payment attempts per order (`provider`: COD or ESEWA, `amount`, `status`, `reference`, `paidAt`) |
| `InventoryMovement` | Stock ledger (`reason`: ORDER, CANCELLATION, RETURN, RESTOCK, ADJUSTMENT) |
| `Review` | Ratings and comments. One review per user per order item. Moderated (PENDING, APPROVED, REJECTED). |

Order indexes: (`userId`, `placedAt`), (`status`, `placedAt`), (`placedAt`), (`paymentStatus`).

### Settings and communication

| Model | Purpose |
|---|---|
| `EmailSettings`, `PaymentSettings`, `InvoiceSettings` | Admin-editable store settings (single rows) |
| `Notification` | In-app notifications: `type` (ORDER_NEW, ORDER_STATUS, ORDER_PENDING, PAYMENT_RECEIVED, PAYMENT_FAILED, CUSTOMER_NEW, PRODUCT_NEW, STOCK_LOW, STOCK_OUT, RETURN_REQUEST, REVIEW_NEW, SYSTEM, GENERAL), `title`, `message`, internal `link`, `read`, `readAt`. Unique (`userId`, `dedupeKey`) prevents duplicate alerts. Indexes (`userId`, `read`, `createdAt`) and (`userId`, `createdAt`). |
| `ContactMessage` | Contact-form inquiries |

### Recommendation engine

| Model | Purpose | Indexes |
|---|---|---|
| `ProductInteraction` | Implicit feedback events: `userId` or `sessionId`, `productId`, `eventType` (VIEW, WISHLIST_ADD, WISHLIST_REMOVE, CART_ADD, CART_REMOVE, PURCHASE, RATING, RECOMMENDATION_CLICK), `weight`, `metadata`, `createdAt` | (`userId`, `productId`), (`sessionId`, `productId`), (`productId`, `eventType`, `createdAt`), (`eventType`, `createdAt`), (`createdAt`) |
| `ProductPopularity` | Precomputed per product: views (total / 7 d / 30 d), wishlist count, cart adds and purchases (30 d), units sold, orders, rating average and count, `trendingScore`, `popularityScore` | `trendingScore`, `popularityScore`, `views30d`, `unitsSoldTotal` |
| `ProductSimilarity` | Content-based top-K neighbours (`productId`, `similarProductId`, `score`) | primary key (`productId`, `similarProductId`); (`productId`, `score`) |
| `RecommendationLog` | Every list served: `context` (HOME, PRODUCT, CART, API), `strategy`, `alpha`, `productIds`. Used for CTR and conversion analytics. | (`createdAt`), (`userId`) |

## Data integrity rules

- **Foreign keys** cascade from `User` and `Product` to dependent rows (interactions, notifications,
  OTPs, cart items). `AuditLog.actorId` is set to NULL when the user is deleted, so the history survives.
- **Soft delete** (`deletedAt`) for products, variants, categories and brands. Each has a Trash view in the admin panel
  with restore and permanent delete.
- **Snapshots:** orders store the customer address and item prices at purchase time, so later catalogue edits
  never change past orders.
- **Secrets are never stored in plain text:** passwords use bcrypt, OTPs HMAC-SHA256, and reset tokens SHA-256.
