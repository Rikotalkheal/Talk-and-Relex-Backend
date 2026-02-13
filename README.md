# Riko Talk Backend

Node.js/Express backend for the Riko Talk application. It provides REST APIs, Socket.IO real-time features, MySQL persistence, Redis queues, Firebase notifications, and file storage via DigitalOcean Spaces.

## Prerequisites

- **Node.js** (v18 or v20 LTS recommended)
- **MySQL** (5.7+ or 8.x)
- **Redis** (6.x or 7.x)
- **Firebase** project (for push notifications)
- **DigitalOcean Spaces** (or S3-compatible storage) for file uploads
- **Razorpay** account (for payments)

## Quick Start

### 1. Clone and install

```bash
git clone <repository-url>
cd "New Backend Code"
npm install
```

### 2. Environment configuration

Create or edit `connections/config.env` with your settings. The app loads this file on startup.

**Required variables:**

| Variable | Description | Example |
|----------|-------------|---------|
| `NODE_ENV` | Environment | `development` or `production` |
| `PORT` | HTTP server port | `3000` |
| `JWT_SECRET` | Secret for JWT signing | (long random string) |
| `DB_HOST` | MySQL host | `localhost` or your DB host |
| `DB_USER` | MySQL user | `admin` |
| `DB_PASSWORD` | MySQL password | (your password) |
| `DB_DATABASE` | MySQL database name | `rikotalklive` |
| `DB_PORT` | MySQL port | `3306` |
| `REDIS_URL` | Redis connection URL | `redis://127.0.0.1:6379/1` |
| `REDIS_DB` | Redis DB index | `1` |
| `ADMIN_ID` | Admin user UUID | (UUID of admin user) |
| `DO_SPACES_NAME` | DigitalOcean Space name | Your Space name |
| `DO_SPACES_REGION` | Space region | e.g. `blr1`, `nyc3` |
| `DO_SPACES_KEY` | Spaces access key | From DO API/Spaces |
| `DO_SPACES_SECRET` | Spaces secret key | From DO API/Spaces |
| `DO_CDN_ENDPOINT` | Optional CDN base URL | `https://your-space.region.digitaloceanspaces.com` |
| `RAZORPAY_TEST_KEY_ID` | Razorpay test key ID | `rzp_test_...` |
| `RAZORPAY_TEST_KEY_SECRET` | Razorpay test secret | (from Razorpay dashboard) |
| `RAZORPAY_LIVE_KEY_ID` | Razorpay live key ID | `rzp_live_...` (production) |
| `RAZORPAY_LIVE_KEY_SECRET` | Razorpay live secret | (production) |

**Optional:**

- `SOCKET_PATH` – custom Socket.IO path (default is standard path)

Use **production** values only in production; keep `config.env` out of version control or use a secrets manager.

### 3. Firebase setup

1. Create a Firebase project and download the service account JSON.
2. Save it as `config/serviceAccountKey.json` (this path is required by `config/firebase.js`).
3. Ensure `config/serviceAccountKey.json` is in `.gitignore` and never committed.

### 4. Database and Redis

- **MySQL:** Create the database (e.g. `rikotalklive`). Tables are created/updated automatically via Sequelize `sync()` on server start.
- **Redis:** Start Redis locally or use a hosted instance. The app and the Billing Worker use it for BullMQ queues and Socket.IO adapter.

### 5. Run the server

**Development (with auto-reload):**

```bash
npm run dev
```

**Production:**

```bash
npm start
```

Server listens on `http://localhost:<PORT>` (default `3000`). API base path: `/api/v2`.

---

## Running with PM2 (recommended for production)

The project includes PM2 configs for the API and the Billing Worker.

### Create log directory

```bash
mkdir -p logs
```

### Start all processes (development config)

```bash
pm2 start service.json
```

### Production

```bash
pm2 start service.prod.json
```

### Useful PM2 commands

```bash
pm2 list
pm2 logs
pm2 logs Riko-Talk-Development
pm2 logs Billing-Worker-development
pm2 restart all
pm2 stop all
```

For more log options and troubleshooting, see [PM2_LOGS_GUIDE.md](./PM2_LOGS_GUIDE.md).

---

## Project structure (overview)

| Path | Purpose |
|------|--------|
| `server.js` | Entry point; Express app, Socket.IO, DB sync, scheduled jobs |
| `connections/` | DB config (`conn.js`, `connection.js`), env path for `config.env` |
| `config/` | Firebase (`firebase.js`), `serviceAccountKey.json` (not in git) |
| `routes/main/` | Main API router mounted at `/api/v2` |
| `controllers/` | Auth, admin, user, session, wallet, etc. |
| `models/` | Sequelize models (auth, chat, session, wallet, admin, etc.) |
| `middlewares/` | Auth, logging, email |
| `services/` | Socket service, Firebase, Zego Cloud, DB helpers, log queue |
| `queues/` | BullMQ billing queue |
| `workers/` | Billing worker (BullMQ) – run via PM2 |
| `helpers/` | S3/Spaces uploads, jobs (cron logic), cleanup |
| `service.json` / `service.prod.json` | PM2 ecosystem files |

---

## Scheduled jobs (node-schedule)

- **Daily 6:31 PM (IST):** `deleteOldInactiveUsers`, `calculateDailyActiveTime`
- **Every 10 minutes:** `archiveStories`
- **26th of each month:** `salaries`
- **Daily 5:00 AM:** `deleteOldOfflineNotifications`
- **Log cleanup:** via `helpers/cleanupLogs.js`

---

## External services

- **DigitalOcean Spaces:** File storage (stories, uploads). See [DIGITALOCEAN_SETUP.md](./DIGITALOCEAN_SETUP.md) for bucket and keys setup.
- **Razorpay:** Payments; use test keys in development.
- **Firebase Admin:** Push notifications; requires `config/serviceAccountKey.json`.
- **Zego Cloud:** Used by `services/zegoCloudService.js` (if applicable).

---

## Scripts

| Script | Command | Description |
|--------|---------|-------------|
| Start | `npm start` | Run server: `node server.js` |
| Dev | `npm run dev` | Run with nodemon |
| Test | `npm test` | No tests configured (placeholder) |

---

## Notes

- Env file path is hardcoded as `./connections/config.env` in `server.js` and workers. For production, consider using a single env file or a secrets manager and loading it before starting the process.
- For production, run both the main app and the Billing Worker (e.g. via `service.prod.json`) so session billing and queues work correctly.
- Ensure Redis is running before starting the server and the Billing Worker; otherwise queue and socket scaling may fail.
