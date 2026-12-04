# Thread & Co. - a small clothing shop website

A complete online shop for one clothing store: customers browse, pick a size, add to cart and order (Cash on Delivery or UPI/WhatsApp confirmation). The owner manages products, photos, stock and orders from a private admin panel.

- **Customers:** no login or account needed.
- **Owner:** `/admin` (username + password).
- **Database:** SQLite (one file). **Photos:** Cloudinary (permanent).
- **Zero npm dependencies.** Nothing to install except Node.js 22.13 or newer.

> Change the shop name, phone, WhatsApp, address etc. in the `.env` file. Nothing is hard-coded.

---

## 1. Run it on your computer

You need **Node.js 22.13+** (check with `node -v`; download from nodejs.org, LTS version).

```bash
cd clothing-store

# 1. Create your settings file
cp .env.example .env          # Windows: copy .env.example .env
#    then open .env in a text editor and fill in your shop details

# 2. Create the database (and add demo products so the shop is not empty)
npm run init-db               # empty shop
npm run seed                  # optional: adds 13 demo products

# 3. Create the owner (admin) account
npm run create-admin          # asks for username and password (min 8 characters)

# 4. Start the website
npm start
```

Open **http://localhost:3000** (shop) and **http://localhost:3000/admin** (owner login).

No `npm install` is needed because the project uses only what comes with Node.js.

When you are ready for real products, remove the demo products: log in to `/admin/products` and delete them, or run `npm run clear-samples`.

### Settings (.env)

| Setting | What it does |
|---|---|
| `SHOP_NAME`, `SHOP_TAGLINE` | Name and tagline shown everywhere |
| `SHOP_PHONE`, `SHOP_WHATSAPP`, `SHOP_EMAIL`, `SHOP_ADDRESS`, `SHOP_HOURS` | Footer + Contact page. WhatsApp: 10 digits is fine (91 is added) |
| `SHOP_INSTAGRAM`, `SHOP_FACEBOOK` | Social links (leave empty to hide) |
| `SHOP_UPI_ID` | Shown to customers who choose UPI |
| `HERO_IMAGE`, `HERO_TITLE`, `HERO_SUBTITLE` | Home page banner. Upload your own photo to Cloudinary and paste its link in `HERO_IMAGE` |
| `CLOUDINARY_*` | Photo storage (see next section) |
| `DATA_DIR` | Where the database lives. **On hosting this must be a permanent disk** |
| `TRUST_PROXY` | Set `true` on hosting (Render, Railway, Nginx...) |
| `ORDER_LIMIT` | Max orders per visitor per 10 minutes (default 10) |

If a value contains `#`, put it in quotes, e.g. `ADMIN_PASSWORD="my#pass"`.

To change the category list, edit `categories` in `src/config/index.js`.

---

## 2. Cloudinary (product photos that never disappear)

Hosting platforms usually erase files saved on the server every time you deploy. Cloudinary keeps your photos permanently, so **set it up before you go live**.

1. Create a free account at **cloudinary.com**.
2. Open the **Dashboard**. Copy your **Cloud name**, **API Key** and **API Secret**.
3. Put them in `.env`:
   ```
   CLOUDINARY_CLOUD_NAME=your-cloud-name
   CLOUDINARY_API_KEY=123456789012345
   CLOUDINARY_API_SECRET=your-secret
   ```
   (or the single `CLOUDINARY_URL=cloudinary://KEY:SECRET@CLOUD` value from the dashboard)
4. Restart the app. The start-up message about Cloudinary disappears.

Photos are uploaded from the server, so your API secret never reaches the browser. Photos you remove or products you delete are also deleted from Cloudinary. Without Cloudinary keys, photos are saved in `data/uploads` on the server: fine for testing, **not** for a real deployment.

---

## 3. Owner guide (admin panel)

Go to `/admin` and log in.

- **Dashboard:** total products, total orders, pending orders, recent orders, and a **Download database backup** button.
- **Products > Add product:** name, category, price, optional MRP (discount % is calculated automatically), description, photos, stock per size.
  - **Stock per size:** type the number of pieces. Leave a size empty if you do not sell it. `0` shows the size as sold out. When a size reaches 0 it becomes unavailable automatically; when every size is 0 the product shows **Sold out**.
  - **Photos:** *Take photo* opens the phone camera, *Choose from gallery* lets you pick several. Large phone photos are shrunk automatically before upload. The first photo is the cover (use *Make cover* to change).
  - **Mark sold out:** one tap in the product list. **Delete** asks for confirmation; old orders keep their details.
- **Orders:** search by order ID / name / mobile, filter by status, open *Details* for items, address and notes, change status (Pending, Confirmed, Shipped, Delivered, Cancelled), and tap **WhatsApp** to message the customer.
  - Cancelling an order puts the stock back. Re-opening it takes the stock again (refused if it was sold meanwhile).
- **Password:** top right, change anytime.

**Take a backup regularly** (Dashboard > Download database backup). It contains all products and orders.

---

## 4. Deploying to the internet

### The one thing you must know
Your orders and products are stored in a **SQLite file**. On most hosting plans the server's disk is **erased on every deploy/restart** (Cloudinary only protects the *photos*, not the database). So you need a host that gives you a **permanent disk (volume)** and you must point `DATA_DIR` at it. Free tiers of most platforms do **not** have this.

Options (check each provider's current pricing):

| Option | Permanent disk | Good for |
|---|---|---|
| **Render** paid web service + Disk | Yes (paid services only) | Easiest for beginners |
| **Railway** + Volume | Yes | Easy, pay-as-you-use |
| **VPS** (DigitalOcean, Hetzner, Lightsail, Hostinger...) | Yes (the whole server) | Cheapest long-term, a bit more setup |

Always use **HTTPS** (all of the above provide it) and set the variables below.

### Option C: Vercel + Neon (free, no permanent disk needed)
Vercel has a read-only, temporary disk, so there the shop uses a **Neon PostgreSQL** database instead of the SQLite file. On your own computer nothing changes: it keeps using SQLite (`data/store.db`).

* The app picks the database automatically: **on Vercel with `DATABASE_URL` set -> Neon**, anywhere else -> SQLite. (A `DATABASE_URL` in your local `.env` does **not** switch your PC to Neon. To force a choice use `DB_DRIVER=sqlite` or `DB_DRIVER=postgres`.)
* Photos **must** go to Cloudinary on Vercel (no disk), so the `CLOUDINARY_*` variables are required there.
* `vercel.json` sends every request to `api/index.js`, bundles the `pages/`, `admin/` and `public/` folders, and runs the function in `iad1` (Washington DC), close to a Neon database in AWS US East. If your Neon project is in another region, change `regions` in `vercel.json` to the nearest Vercel region.

**Vercel > Project > Settings > Environment Variables** (Production):

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon connection string (the pooled one, host contains `-pooler`) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | from the Cloudinary dashboard |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | first admin (created on the first request only if no admin exists). **Delete `ADMIN_PASSWORD` afterwards** |
| `SHOP_NAME`, `SHOP_PHONE`, `SHOP_WHATSAPP`, ... | same shop details as in your `.env` |

Tables are created automatically on the first request. Useful commands against the online database (reads `DATABASE_URL` from your `.env`; works on Windows too):

```bash
npm run init-db:neon                       # create tables
npm run seed:neon                          # + demo products (only when empty)
npm run create-admin:neon -- owner "LongPassword123"
```
The "Download database backup" button only works for SQLite; Neon backs up the online database itself (Neon console > Backup & Restore).
Login/order rate limits are kept in memory per Vercel instance, so they are softer than on a single server.

Run the tests on PostgreSQL too (each run uses its own temporary schema and removes it; still prefer a Neon *branch*):
```bash
# PowerShell:  $env:TEST_DATABASE_URL="postgresql://..."; npm run test:pg
TEST_DATABASE_URL="postgresql://..." npm run test:pg
```

### Put the code on GitHub first
```bash
git init && git add . && git commit -m "Shop website"
# create an empty private repository on github.com, then:
git remote add origin https://github.com/YOU/clothing-store.git
git push -u origin main
```
`.env` and `data/` are in `.gitignore`, so your secrets and database are never uploaded.

### Option A: Render
1. render.com > **New > Web Service** > connect your GitHub repo.
2. Runtime **Node**. Build command: `npm install`. Start command: `npm start`.
3. Instance type: choose a **paid** instance (a Disk can only be attached to paid services).
4. **Disks > Add Disk:** mount path `/var/data`, size 1 GB is plenty.
5. **Environment** variables:
   ```
   NODE_ENV=production
   NODE_VERSION=22
   TRUST_PROXY=true
   DATA_DIR=/var/data
   CLOUDINARY_CLOUD_NAME=...   CLOUDINARY_API_KEY=...   CLOUDINARY_API_SECRET=...
   SHOP_NAME=...  SHOP_PHONE=...  SHOP_WHATSAPP=...  SHOP_EMAIL=...  SHOP_ADDRESS=...
   ADMIN_USERNAME=owner
   ADMIN_PASSWORD=a-long-password-you-choose
   ```
   Health check path: `/api/health`.
6. Deploy. On first start the admin account is created from `ADMIN_USERNAME` / `ADMIN_PASSWORD`. **Then delete `ADMIN_PASSWORD` from the environment** (the password is already stored safely hashed; change it later in the admin panel).
7. Open your `https://...onrender.com/admin`, log in, replace demo products with real ones.
8. Optional: add your own domain in Render > Settings > Custom Domains.

Notes: with a Disk, Render stops the old version before starting the new one, so deploys cause a few seconds of downtime. The disk is not available during the build step; this app only touches the database when it starts, so that is fine.

### Option B: Railway
1. railway.com > **New Project > Deploy from GitHub repo**.
2. Add a **Volume** to the service and set its mount path to `/data`.
3. **Variables:** same list as Render but `DATA_DIR=/data` (no need for `NODE_VERSION`; Railway reads `engines` from package.json).
4. **Settings > Networking > Generate Domain**, then open `/admin`.

### Option C: Your own VPS (Ubuntu)
```bash
# Node 22 (via NodeSource), git, nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git nginx
sudo npm install -g pm2

git clone https://github.com/YOU/clothing-store.git && cd clothing-store
cp .env.example .env && nano .env        # TRUST_PROXY=true, NODE_ENV=production, Cloudinary, shop details
npm run init-db && npm run create-admin
pm2 start "npm start" --name shop && pm2 save && pm2 startup
```
Nginx site (`/etc/nginx/sites-available/shop`), then enable it and run `sudo certbot --nginx -d yourdomain.com` for free HTTPS:
```nginx
server {
  server_name yourdomain.com;
  client_max_body_size 50m;                       # photo uploads
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
Backups on a VPS: `cp data/store.db /somewhere/safe/` is not safe while the app runs; use the admin panel's backup button, or `sqlite3 data/store.db ".backup backup.db"`.

### After deploying: checklist
- [ ] Open the site on your phone, place a test order, check it in `/admin/orders`, then cancel it.
- [ ] Add a product with a photo from your phone camera. Redeploy once and confirm the photo and product are still there.
- [ ] `ADMIN_PASSWORD` removed from the environment.
- [ ] Demo products deleted; shop name, phone and WhatsApp are yours.
- [ ] Downloaded a first backup.

---

## 5. Tests

```bash
npm test
```
Runs 49 automated checks against the real server using a temporary database: pages, search/filter/sort, cart pricing, checkout validation, stock reduction, overselling (8 simultaneous buyers for the last piece), admin login/logout, CSRF, login lockout, product create/edit/delete with image upload, Cloudinary upload flow (against a mock Cloudinary server), orders, cancel/restock, backup, password change.

Browser test (optional, needs Playwright and Chrome installed on your machine):
```bash
NODE_PATH=$(npm root -g) CHROME_PATH=/path/to/chrome node tests/e2e.js
```
It drives a phone-sized and desktop browser through the whole customer and owner journey and saves screenshots.

---

## 6. Security summary

- Admin password stored as a salted **scrypt** hash; login shows the same message for a wrong username or password; failed logins are rate-limited per IP (default 5 per 15 minutes).
- Session cookie is `HttpOnly`, `SameSite=Lax` (and `Secure` over HTTPS); only a hash of the session id is stored; new session id at every login; CSRF token required for every admin change; cross-site origin check.
- All SQL uses parameters. Customer/product text is escaped when shown. Strict Content-Security-Policy (no inline scripts).
- Prices, totals and stock are always checked on the server. Orders run in a database transaction that reserves stock atomically, so the last item can only be sold once.
- Uploads: only real JPG/PNG/WebP files (checked by content, not file name), max 5 MB each, 8 per product.
- Order endpoint has a per-visitor rate limit and a bot trap field.

## 7. Things to know

- **No Express/bcrypt packages:** the build environment could not download npm packages, so the same features are built with Node's own modules: its HTTP server, `node:sqlite`, `crypto.scrypt` (instead of bcrypt; equally standard for password hashing) and a small built-in session/upload/rate-limit layer. The folder layout (routes, controllers, services, middleware, database) is the usual one, so it can later be moved to Express if you want.
- `node:sqlite` is marked "experimental" by Node.js (a harmless warning is hidden by `npm start`). It needs Node 22.13+.
- Cloudinary uploads were tested against a mock server that checks the request format and signature; do one real upload with your own keys after setup (the checklist above covers this).
- Prices are whole rupees. Delivery charges are not added automatically (checkout says they are confirmed by the shop); the order total equals the item subtotal.
- Demo product pictures are simple illustrations. Replace them with your real photos.

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `node:sqlite` not found | Update Node.js to 22.13 or newer |
| "No admin account yet" in the console | Run `npm run create-admin` |
| Cannot log in (too many attempts) | Wait 15 minutes, or restart the app |
| Forgot admin password | `npm run create-admin -- owner "NewPassword123"` (same username resets the password) |
| Photos vanish after deploy | Cloudinary is not configured, check the `CLOUDINARY_*` values |
| Products/orders vanish after deploy | `DATA_DIR` is not on a permanent disk |
| Everyone shares one login-attempt counter | Set `TRUST_PROXY=true` on hosting |

## 9. Project structure

```
server.js                 start-up
src/config                settings from .env
src/database              schema, connection, demo data
src/routes                API route table
src/controllers           request handlers (public, orders, admin)
src/services              products, orders, images/Cloudinary, passwords, validation
src/middleware            security headers, sessions, admin auth
src/lib                   tiny router, multipart parser, rate limiter, page templates
pages/                    storefront HTML (+ header/footer partials)
admin/                    admin HTML
public/                   css, js, images
scripts/                  init-db, create-admin, clear-samples, sample image generator
tests/                    automated tests
```
