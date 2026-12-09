# Deployment Guide

How to set up NosepinHouse for development, and how to deploy it to a Linux server or VPS.

## Requirements

| Software | Version |
|---|---|
| Node.js | 20.9 or newer (developed on 22.x) |
| npm | 10+ |
| MySQL / MariaDB | MySQL 8 or MariaDB 10.4+ (utf8mb4) |
| SMTP account | Gmail with an App Password, or any SMTP provider |
| eSewa merchant credentials | For online payments (test credentials work in development) |

---

## 1. Local development

```bash
git clone <repository> nosepinhouse && cd nosepinhouse
npm install                       # also runs `prisma generate`
cp .env.example .env              # then fill in real values (see §3)
```

Create the database (any MySQL client, or phpMyAdmin under XAMPP):

```sql
CREATE DATABASE nosepinhouse_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
npx prisma migrate dev            # creates all tables
npx prisma db seed                # address book, settings, VAT, admin user, catalogue
npm run dev                       # http://localhost:3000
```

Sign in at `/login` with the `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` you set, then open `/admin`.

**What the seed creates** (it is idempotent, so you can run it again safely):

- the Nepal address book (provinces → districts → municipalities);
- store settings, a shipping zone and VAT;
- the admin account from `SEED_ADMIN_*`;
- the jewellery catalogue built from the product photos in `public/uploads/products` (skipped with `SEED_DEMO_CATALOGUE=false`).

It never creates fake orders, reviews or views: analytics and recommendations reflect real activity only.

If SMTP isn't configured in development, OTP codes are printed to the server console so you can still
register. In production, codes are never logged.

**Checks**

```bash
npm test                          # unit tests (node --test)
npm run lint                      # ESLint (next/core-web-vitals + React Compiler rules)
npm run build                     # production build
```

## 2. Before touching an existing database

These rules apply to every environment:

1. **Inspect `DATABASE_URL`.** Confirm the host and database name are the ones you intend to change.
2. **Never run `migrate dev` or `migrate reset` against production.** `migrate dev` can ask to reset the database.
   In production, use only `npx prisma migrate deploy`, which applies pending migrations without resetting.
3. **Back up first:**
   ```bash
   mysqldump --single-transaction --routines --triggers -u USER -p nosepinhouse_db > backup-$(date +%F-%H%M).sql
   ```
4. **Check what will run:** `npx prisma migrate status` lists pending migrations. Read their SQL in
   `prisma/migrations/*/migration.sql` before applying them.
5. Don't drop or alter unrelated databases or tables on the same server.

## 3. Environment variables

Copy `.env.example` to `.env`. **Never commit `.env`**: it is listed in `.gitignore`, and only `.env.example`
(placeholders only) is tracked.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | – | `mysql://USER:PASSWORD@HOST:3306/nosepinhouse_db` |
| `NEXTAUTH_URL` | yes (prod) | `http://localhost:3000` | Public base URL of the site |
| `NEXTAUTH_SECRET` | yes | – | ≥ 32 random characters. Signs sessions and keys the OTP HMAC. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `NEXT_PUBLIC_APP_URL` | yes | – | Public base URL used in client links |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS` | yes when email verification is on | `MAIL_PORT` 465 | SMTP. For Gmail, `MAIL_PASSWORD` is an App Password. |
| `MAIL_ENCRYPTION` | no | `ssl` | `ssl` (port 465) or `tls` / STARTTLS (port 587) |
| `MAIL_FROM_NAME` | no | `NosepinHouse` | Sender name |
| `REQUIRE_EMAIL_VERIFICATION` | no | `true` | OTP verification at sign-up |
| `EMAIL_OTP_TTL` | no | `300` | OTP lifetime (s) |
| `EMAIL_OTP_RESEND_COOLDOWN` | no | `30` | Seconds between codes |
| `EMAIL_OTP_LENGTH` | no | `6` | Digits per code |
| `EMAIL_OTP_MAX_ATTEMPTS` | no | `5` | Wrong guesses before a code is burned |
| `PASSWORD_RESET_SESSION_TTL` | no | `600` | Reset session lifetime (s) |
| `BCRYPT_ROUNDS` | no | `12` | Password hash cost |
| `AUTH_MAX_FAILED_LOGINS` / `AUTH_LOCKOUT_MINUTES` | no | `5` / `15` | Account lockout |
| `AUTH_SESSION_MAX_AGE_DAYS` | no | `7` | Session lifetime |
| `ESEWA_PRODUCT_CODE`, `ESEWA_SECRET_KEY`, `ESEWA_PAYMENT_URL`, `ESEWA_STATUS_URL` | for eSewa | test endpoints | eSewa ePay v2. Use the live URLs and merchant code in production. |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PHONE_CODE`, `SEED_ADMIN_PHONE`, `SEED_ADMIN_PASSWORD` | for the seed | – | Initial admin account (validated, bcrypt-hashed, never logged) |
| `SEED_DEMO_CATALOGUE` | no | on | `false` skips the catalogue seed |
| `RECO_ALPHA` | no | `0.4` | Content weight α (β = 1 − α) |
| `RECO_WEIGHT_VIEW`, `_WISHLIST`, `_CART`, `_PURCHASE`, `_RECO_CLICK` | no | 1 / 3 / 4 / 5 / 1.5 | Interaction weights |
| `RECO_SIMILARITY_TOP_K` | no | `20` | Neighbours per item |
| `RECO_CACHE_TTL` | no | `300` | Model cache (s) |
| `RECO_HALF_LIFE_DAYS` | no | `45` | Interaction time decay |
| `JOBS_ENABLED` | no | `true` | In-process job scheduler |
| `CRON_SECRET` | recommended | – | Bearer secret for `POST /api/cron/{job}` |
| `STORE_UTC_OFFSET` | no | `+05:45` | Store time zone for dashboard periods |

At startup, `instrumentation.js` calls `assertEnv()`. In production, a missing `DATABASE_URL`, a short
`NEXTAUTH_SECRET` or missing SMTP settings (when verification is on) stop the server with a clear message,
so it never runs half-configured. Only two non-secret values reach the browser: the OTP length and the resend cooldown.

## 4. Production deployment (Linux VPS)

```bash
# on the server, as a non-root user
git clone <repository> /var/www/nosepinhouse && cd /var/www/nosepinhouse
npm ci
cp .env.example .env && nano .env            # production values, NODE_ENV is set by `next start`
mysqldump … > backup.sql                     # if the database already has data (see §2)
npx prisma migrate deploy
npx prisma db seed                           # first deployment only (idempotent anyway)
npm run build
```

`next.config.mjs` sets `output: "standalone"`, so the build in `.next/standalone` can run without the full
`node_modules`:

```bash
cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
node .next/standalone/server.js               # PORT=3000 HOSTNAME=127.0.0.1 by env
```

Alternatively, run `npm start` from the project folder.

**Keep it running with PM2:**

```bash
npm i -g pm2
pm2 start .next/standalone/server.js --name nosepinhouse --env production
pm2 save && pm2 startup
```

**Uploads.** Uploaded images are written to `public/uploads/`. In the standalone layout, make that a persistent
folder (e.g. symlink `.next/standalone/public/uploads` to `/var/www/nosepinhouse-uploads`) so a redeploy
doesn't lose images. Images added after start-up are served through the `/uploads/*` → `/api/media/*` fallback.

### Reverse proxy (nginx)

```nginx
server {
  listen 443 ssl http2;
  server_name nosepinhouse.com;
  # ssl_certificate … (e.g. Let's Encrypt / certbot)

  client_max_body_size 12m;                       # uploads are limited to 10 MB by the app
  gzip on;
  gzip_types application/json text/css application/javascript image/svg+xml;   # route-handler JSON is not compressed by Next

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;   # overwrite: the app trusts the first entry (rate limits, audit IP)
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
server { listen 80; server_name nosepinhouse.com; return 301 https://$host$request_uri; }
```

Set `NEXTAUTH_URL` and `NEXT_PUBLIC_APP_URL` to the `https://` address. Session cookies are then marked `Secure`.
The proxy must **overwrite** `X-Forwarded-For` (as above) rather than append to it. `clientIp()` uses the first
entry, so an appended header would let a client choose its own IP and get around the rate limits. If a CDN
sits in front of nginx, use the CDN's real-client-IP header instead (e.g. nginx `real_ip_header` with `set_real_ip_from`).

### Background jobs

Jobs run inside the server process by default (`JOBS_ENABLED=true`). A database lease stops several instances
from running the same job twice. To trigger them from an external scheduler instead:

```bash
# crontab -e
*/30 * * * * curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://nosepinhouse.com/api/cron/recommendations.refresh
0 */6 * * *  curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://nosepinhouse.com/api/cron/maintenance.cleanup
```

### Backups

- **Database:** a nightly `mysqldump --single-transaction` kept off the server (e.g. 14 daily and 8 weekly copies).
- **Uploads:** sync `public/uploads/` (e.g. with rsync or object storage).
- **Restore test:** restore to a scratch database periodically to prove the backups work.

## 5. Updating a running site

```bash
cd /var/www/nosepinhouse
git pull
npm ci
mysqldump … > backup-before-update.sql
npx prisma migrate status && npx prisma migrate deploy
npm run build
pm2 restart nosepinhouse
```

## 6. Post-deployment checklist

- [ ] `https://` works and `http://` redirects
- [ ] `/register`: the OTP email arrives (check spam), the code verifies, and sign-in works
- [ ] `/forgot-password`: the reset flow works end to end
- [ ] Admin sign-in, the dashboard loads, and Settings → Email → "Send test email" succeeds
- [ ] Place a COD order and an eSewa order (eSewa test credentials first, then live)
- [ ] The order emails and the admin notification bell fire
- [ ] Upload a product image and see it on the storefront
- [ ] `POST /api/cron/recommendations.refresh` with the secret returns 200
- [ ] Response headers include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and no `X-Powered-By`
- [ ] The `.env` file is not readable from the web, and the backups run

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `[config] Missing or invalid environment variables` | Set the listed variables. In production the server won't start without them. |
| Registration says the email couldn't be sent | Check the SMTP settings. For Gmail you need an App Password, and port 465 with `ssl` or 587 with `tls`. |
| `EPERM` on `prisma generate` (Windows) | A running dev server locks the Prisma engine DLL. Stop it and run `npx prisma generate` again. |
| Images uploaded after start-up return 404 | Make sure `public/uploads` is writable and persistent. They are served through `/api/media`. |
| Everyone shares one rate limit | The proxy isn't setting `X-Forwarded-For`, so all requests look like one IP. Fix the nginx config. |
