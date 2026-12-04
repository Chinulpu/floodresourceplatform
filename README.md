# FloodRescue — Flood Rescue Resource Optimization Platform

FloodRescue is a full-stack flood emergency coordination platform. A light, sky-blue public website lets anyone — **with or without an account** — read early warnings, find a shelter, raise an SOS, check in as safe and track a request. Behind it, an operator command centre verifies requests, clusters nearby demand with DBSCAN, ranks clusters with an explainable priority score, proposes team/vehicle/supply deployments and tracks missions through to rescue.

> All seeded records are **demonstration data** and are labelled `DEMO DATA` in the interface. FloodRescue is a decision-support tool, not an emergency dispatch service. In a real emergency call **112 / 999**.

![Homepage in the light sky-blue theme](screenshot-home-light.png)

## What is in the project

**Public website** (`/`)
- Scroll-driven landing page: early-warning strip, hero, working SOS form (no account required), "How help reaches you" timeline, live dashboard, shelter/preparedness/safety shortcuts and footer.
- `/alerts` — active flood warnings with severity level, affected region and the action to take.
- `/shelters` — relief camps with live occupancy, beds free, distance from the visitor and directions.
- `/prepare` — before/during/after guidance plus a household emergency kit checklist.
- `/safe` — public safety check-in that returns an `SF-XXXXXX` reference to share with family.
- `/track` — look up any request by its `FR-XXXXXXX` code and see its stage, assigned team and timeline. Requests filed without an account also require the 6-digit PIN issued at submission.
- `/live-map` — public demand map with priority markers, clusters, teams, filters and live statistics.
- `/analytics` — public analytics built from the live database (Recharts).
- `/resources` — relief centres, stock levels, teams and shelters.
- `/about` — how the platform works and what the algorithms do.
- `/login`, `/register` — one unified sign-in page for citizens and operators. Registration asks for a 6-digit code that the API generates and the page displays (demo mode — no SMS/email provider is wired up).

**Citizen portal** (`/portal`)
- Registration and JWT cookie sign-in, dashboard, multi-step SOS form (GPS or manual map pin), request history, tracking and notifications.
- **Claim a guest request** with its `FR-XXXXXXX` code and access PIN, so an SOS filed without an account can be followed from the portal later.

**Operator command centre** (`/ops`)
- Dashboard, searchable/filterable request queue, verification and status workflow.
- Map with requests, clusters, teams, centres and shelters.
- DBSCAN clustering with adjustable radius/minimum points.
- Deployment optimizer with ranked, explained recommendations and mandatory approval.
- Mission board with lifecycle transitions.
- Resources: inventory, teams, vehicles and shelters with add/edit/remove (`InventoryManager`).
- Analytics: demand over time, priority/status/type distribution, cluster demand, resource mix, team utilisation, centre stock.

## Quick start

Prerequisites: Node.js 20+, npm, and a running MongoDB (`mongodb://localhost:27017`).

```bash
npm install
cp .env.example .env      # then set MONGO_URI and JWT_SECRET
npm run demo:seed         # optional: 55 demo requests, 7 clusters, 8 teams, 4 alerts
npm run dev               # API on :4001 + Vite on :5173
```

Open `http://localhost:5173`. Vite proxies `/api` and `/uploads` to the API.

Production build:

```bash
npm run build
npm start        # Express serves dist/ and the API on :4001
```

### Environment variables

| Variable | Purpose | Example |
| --- | --- | --- |
| `PORT` | Express API port (default 4001) | `4001` |
| `MONGO_URI` | Durable MongoDB database | `mongodb://localhost:27017/records` |
| `JWT_SECRET` | Signs the httpOnly session cookie | long random string |

`.env` is git-ignored. Never commit real secrets; `.env.example` only contains placeholders.

## Backend, step by step

Do these in order the first time you run the project.

**1. Install Node and MongoDB.** Node.js 20+ and either a local MongoDB 6+ service
(`mongodb://localhost:27017`) or a free Atlas cluster (copy its SRV connection string).

**2. Install the dependencies.**

```bash
npm install
```

**3. Create the environment file.**

```bash
cp .env.example .env
```

Then edit `.env`:

```
PORT=4001
MONGO_URI=mongodb://localhost:27017/records
JWT_SECRET=<paste a long random string>
```

Generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
`.env` is git-ignored — never commit real values.

**4. Make sure MongoDB is running before the API.** Locally that is the MongoDB
service (Windows: *Services* → *MongoDB Server*, macOS: `brew services start mongodb-community`,
Linux: `sudo systemctl start mongod`). With Atlas, just confirm the IP allow-list contains
your machine. The API **exits** if it cannot reach MongoDB, so this step is not optional.

**5. Seed the demo data (with no API process running).**

```bash
npm run demo:seed
```

This clears the demo collections and writes 55 requests, 7 clusters, 8 teams, shelters,
resources, 4 alerts, 4 safe check-ins, the operator/citizen accounts and two guest
requests (PIN `482913`). Seeding while an API instance is running causes two writers to
fight over the same database.

**6. Start the backend on its own and check it.**

```bash
npm run server
```

In a second terminal:

```bash
curl http://localhost:4001/api/health
```

A healthy reply is HTTP 200 with `"ok": true`, `"mongo": { "connected": true, … }` and
`"demoMode": true`. Any other answer means step 3 or 4 is wrong.

**7. Start the frontend.** `npm run dev` runs the API and Vite together (API on `:4001`,
site on `:5173`, with `/api` and `/uploads` proxied). Use this instead of step 6 once the
backend is confirmed. If the browser shows “live data could not be loaded”, the API is
down or on another port.

**8. Single-port production run.**

```bash
npm run build
npm start          # Express serves dist/ and /api on http://localhost:4001
```

**9. Smoke-test the whole backend.** With the API running:

```bash
node scripts/verify-api.mjs
```

It exercises auth, citizen, public, guest-SOS/PIN and operator flows (31 checks). It writes
real records, so afterwards stop the API and run `npm run demo:seed` again to restore a
clean demo dataset.

**Common failures**

| Symptom | Cause and fix |
| --- | --- |
| `MongoDB connection failed` on start | MongoDB is not running, or `MONGO_URI` is wrong. Start it, re-check `.env`. |
| `EADDRINUSE :4001` | Another API instance is already running. Stop it — two instances each flush the whole dataset. |
| Login says the account does not exist | The database was never seeded, or was seeded with the API running. Stop the API, run `npm run demo:seed`. |
| Pages load but every panel is empty | The API is not reachable (wrong port or dead process); check `/api/health`. |
| `E11000 duplicate key` during seeding | A stale unique index from an older seed. Drop the `records` database, then seed again. |

## Accounts: sign-in, registration, and letting other people use the site

### Where a person creates an account

| Entry point | Where it is | What happens |
| --- | --- | --- |
| Header **Sign in** | every public page | opens `/login` with Citizen / Operator tabs |
| **Create a citizen account** | link under the `/login` form | opens `/register` |
| Footer **Citizen Login** / **Operator Console** | every public page | `/login` / `/ops/login` |
| **Get help** | header, hero, `/#report` | needs **no account** — the SOS form is open to everyone |

`/register` asks for full name, email, phone, password (8+ characters) and a 6-digit email
code. **Send code** calls the API; in this demo build the code is printed on the form (`Demo
code: 123456`) because no mail provider is connected. Submitting creates the citizen, sets
the session cookie and lands on `/portal`. Seeded login: `rohan@demo.local` / `demo1234`.

Operator accounts are never self-service: create them with `npm run operator:create`
(interactive, hashes with bcrypt cost 12 and writes to MongoDB), or use the seeded
`ops@floodrescue.gov` / `field@floodrescue.gov` demo logins.

### How the backend handles it

| Endpoint | Body | Result |
| --- | --- | --- |
| `POST /api/auth/otp/request` | `{ email }` | 6-digit code, valid 10 minutes, max 5 attempts. Emailed when SMTP is configured; otherwise returned as `{ code }` so the demo still works |
| `POST /api/auth/register` | `{ fullName, email, phone, password, otp }` | Zod validation → OTP check → `bcrypt.hashSync(password, 10)` → `INSERT INTO citizens` → session cookie → `201 { user }` |
| `POST /api/auth/login` | `{ email, password, role }` | bcrypt compare against `citizens` or `operators` → session cookie → `{ user }` |
| `POST /api/auth/logout` | — | clears the cookie |
| `GET /api/auth/me` | — | current user or `401` |

- **Session:** an httpOnly JWT named `fr_session` (`HS256`, 7 days, `sameSite=lax`,
  `secure` only when `NODE_ENV=production`), signed with `JWT_SECRET` — `server/lib/auth.js`.
- **Storage:** every write is flushed to MongoDB by the middleware in `server/index.js`
  before the response is sent, so an account survives a restart. `server/db.js` holds the
  synchronous SQLite mirror and the collection list.
- **Code:** `server/routes/auth.js` (routes + validation), `server/lib/otp.js` (demo code
  store), `server/lib/auth.js` (cookie, `requireCitizen`, `requireOperator`),
  `src/pages/public/AuthUnified.jsx` (login + register screens), `src/context/AuthContext.jsx`
  (session state).
- **Real email codes (Gmail):** put these in `.env` and restart the API — nothing else to change:

  ```bash
  SMTP_USER=you@gmail.com
  SMTP_PASS=abcd efgh ijkl mnop   # 16-character Google App Password
  # optional: SMTP_HOST (default smtp.gmail.com), SMTP_PORT (465), SMTP_SECURE (true),
  #           MAIL_FROM="FloodRescue <you@gmail.com>"
  ```

  Create the App Password at Google Account → Security → 2-Step Verification → App passwords
  (a normal Gmail password is rejected by SMTP). With SMTP set, `POST /api/auth/otp/request`
  sends the code by email and no longer returns it; the registration screen says "code sent".
  Any SMTP provider works (Resend, Brevo, SendGrid, SES) by changing `SMTP_HOST`/`SMTP_PORT`.
  `DEMO_OTP=true` forces the old on-screen code even when SMTP is configured.
  Check the settings without using the website: `npm run mail:test` sends one real email to
  `SMTP_USER` (or `npm run mail:test -- someone@example.com`). The API also prints whether email
  delivery is configured each time it starts, and the registration screen fills the code in while
  it is not.
- **Code bits:** `server/lib/mailer.js` (SMTP transport + message), `server/lib/otp.js`
  (code store), `server/routes/auth.js` (`/otp/request`, `/register`). The in-memory `pending`
  map is per-process — move it to Redis if you run more than one API instance.

### Making the site reachable for other people

**A. Same Wi-Fi (fastest, no account needed anywhere):**

```bash
npm run build
npm start                 # Express serves the built site + /api on one port
```

Find your IPv4 address (`ipconfig` on Windows), then open `http://192.168.x.x:4001` from a
phone or another laptop on the same network. Express listens on all interfaces, so this
works as-is; Windows will ask once to allow Node through the firewall. **Do not** set
`NODE_ENV=production` for a plain-HTTP address — the session cookie is marked `Secure` and
the browser will drop it, which looks like “login does nothing”.

**B. Public URL in a minute (demo / project review):**

```bash
# with the site already running on :4001
cloudflared tunnel --url http://localhost:4001     # or: ngrok http 4001
```

Use the printed `https://…` URL, and put `TRUST_PROXY=true` in `.env` so the SOS rate limit
sees each visitor's real IP instead of the tunnel's. With HTTPS you may also set
`NODE_ENV=production`.

**C. Real hosting (Render, Railway, Fly.io, a VPS):**

1. Create a MongoDB Atlas cluster and copy its `mongodb+srv://…` URI; allow the host's IPs.
2. Build command `npm install && npm run build`, start command `npm start` (Node 20+).
3. Environment: `PORT` (the host usually injects it), `MONGO_URI`, a fresh `JWT_SECRET`,
   `NODE_ENV=production`, `TRUST_PROXY=true`.
4. Create the operator account against the same database:
   `MONGO_URI="mongodb+srv://…" npm run operator:create`.
5. Only then share the URL.

**Before strangers use it:** rotate `JWT_SECRET`, replace the demo seed with real records
(`npm run demo:seed` is demo-only and wipes collections), set `DEMO_OTP=false` with a real
mail sender, use a least-privilege database user, and keep the on-screen 112/999 guidance —
the platform is decision support, not an emergency dispatch service.

## Demo credentials

| Role | Email | Password |
| --- | --- | --- |
| Operator (incident commander) | `ops@floodrescue.gov` | `demo1234` |
| Operator (field coordinator) | `field@floodrescue.gov` | `demo1234` |
| Citizen | `rohan@demo.local` | `demo1234` |

`npm run demo:seed` recreates these accounts and prints the same table. It clears the previous demo collections first, so only run it against a demo database. Any citizen can also register a fresh account at `/register`.

Two seeded requests were filed without an account. Their access PIN is **`482913`** — use the request code from `/ops/requests` or the guest row on `/track` to test PIN-gated tracking and the claim flow.

## Request workflow

```
Pending → Verified → Assigned → In Progress → Resolved
```

1. A request is created with a unique `FR-XXXXXXX` code, priority, coordinates, people counts and vulnerability flags. It can come from the public SOS form **without an account** (a 6-digit access PIN is issued so only the reporter can read the full tracking detail) or from the signed-in citizen portal.
2. An operator opens it, checks the details and marks it **Verified**.
3. DBSCAN groups verified requests within the chosen radius; each cluster gets a 0–100 priority score with a visible breakdown.
4. The optimizer proposes which team, vehicle and supplies should handle each cluster/request, with written reasons and unmet-capacity warnings.
5. An operator **approves** a recommendation. Approval re-checks team capacity, vehicle availability and stock, then creates a mission and deducts inventory.
6. Mission status (`Approved → En Route → On Scene → In Progress → Completed`) updates the request stage and notifies the citizen.
7. The citizen follows everything on `/track` or in the portal.

## Algorithms

**DBSCAN** (`server/services/clustering.js`) — classic density-based clustering over Haversine distance. `eps` is a radius in kilometres (clamped to 0.1–25 km), `minPts` is clamped to 2–20. Points that never reach the density threshold stay **isolated** and are shown separately, so nothing is silently hidden.

**Priority score** (`server/services/priority.js`) — a transparent weighted score out of 100:

| Factor | Weight |
| --- | --- |
| Average severity | 25 |
| Critical requests (density) | 20 |
| People affected (log-scaled) | 20 |
| Medical emergencies | 10 |
| Vulnerability flags | 5 |
| Recency | 10 |
| Distance to nearest available team | 10 |

**Resource optimization** (`server/services/optimizer.js`) — for each target it picks a relief centre with enough projected stock, scores candidate teams by distance, capacity fit, medical and boat skills, reserves teams/vehicles/stock across the whole ranked plan (so two proposals never promise the same boat), and stores a human-readable `reasons` list. It is a **heuristic decision-support recommendation, not a guaranteed real-world optimum**, and nothing is dispatched until an operator approves it.

## Project layout

```
server/
  index.js              Express app, static client, SSE, public routes mount
  db.js                 MongoDB persistence + in-memory SQLite query layer
  seed-mongo.js         Demo scenario writer (npm run demo:seed)
  create-operator.js    Interactive operator creation
  routes/               auth, citizen, operator, public
  services/             clustering (DBSCAN), priority, optimizer, missions, analytics
  lib/                  auth (JWT cookie), common helpers, notifications, SSE, otp
src/
  pages/public/         Home, AlertsPage, SheltersPage, PreparePage, SafePage, Track,
                        LiveMapPage, AnalyticsPage, ResourcesPage, AboutPage, AuthUnified
  pages/citizen/        Portal home, new request, my requests, detail, notifications
  pages/operator/       Dashboard, requests, clusters, optimizer, missions, resources, analytics, map
  components/           PublicSite, OceanBits, ChartKit, InventoryManager, MapViews, UI
  layouts/              Citizen and operator shells
  context/              Auth and toast providers
  api.js, utils.js      Fetch wrapper (cookie auth) and shared helpers
  ocean.css             Ocean design system layered over styles.css / india.css
scripts/
  verify-api.mjs        25-check API smoke test
docs/
  TEACHING_AND_VIVA.md  Step-by-step walkthrough + viva questions
```

## API surface (important groups)

| Group | Purpose |
| --- | --- |
| `/api/auth/*` | registration OTP request, register, login (citizen/operator), logout, session |
| `/api/citizen/*` | requests, tracking, notifications, claim a guest request |
| `/api/operator/requests/*` | search, detail, verify, status/priority update |
| `/api/operator/clusters/*` | run DBSCAN, list, detail, manual merge |
| `/api/operator/optimization/*` | generate, list, approve, reject recommendations |
| `/api/operator/missions/*` | list, detail, status transitions |
| `/api/operator/resources` | inventory, teams, vehicles, shelters, CRUD |
| `/api/operator/analytics` | full operational analytics |
| `/api/public/*` | overview, map, analytics, resources, alerts, shelters, guest SOS, safety check-in, PIN-gated track |
| `/api/events` | authenticated Server-Sent Events stream |

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | API + Vite dev server together |
| `npm run server` | Express API only |
| `npm run build` | Build the React client into `dist/` |
| `npm start` | Serve `dist/` and the API from Express |
| `npm run demo:seed` | Reset and write the demo scenario to MongoDB |
| `npm run operator:create` | Create an operator account interactively |
| `node scripts/verify-api.mjs` | Run the 31-check API smoke test against a running API |

## Testing

`node scripts/verify-api.mjs` exercises a running API end to end: health, public overview/map/analytics/resources, alerts, shelters, an anonymous safety check-in, a guest SOS with PIN-gated tracking, citizen and operator login, claiming that guest request from the portal, request creation and tracking, DBSCAN, recommendation generation, resource/vehicle CRUD, team readiness and missions. It creates real records, so run `npm run demo:seed` afterwards if you want the pristine demo dataset back.

## Known limitations

- **Demonstration data only.** The 55 requests, clusters, teams, missions, alerts and safety check-ins are simulated and labelled as such.
- **Warnings and check-ins are informational.** Alerts are seeded records, not a feed from a meteorological or government source, and a safety check-in is a local record — nobody is notified outside the platform.
- **Demo OTP and PIN delivery.** The registration code is generated in memory and returned to the browser for demonstration; the guest access PIN is shown once on screen and never emailed or texted. A real deployment would send both through a verified SMS/email provider and store only a hash.
- **Public pages are light, the command centre is dark.** `src/sky.css` is the public theme loaded after `ocean.css`; `/ops` deliberately keeps the dark operator theme.
- **Hybrid persistence.** MongoDB is the durable store; handlers query a synchronous in-memory SQLite mirror that is hydrated at startup and written back by `persistAll()` after mutating responses. Consequently **only one API process may write** — a second instance started with empty memory would overwrite collections. Stop the old process before restarting.
- **Optimizer is heuristic.** Greedy ranking with reservation, not an integer-programming optimum. Weights and reasons are explainable but hand-tuned.
- **DBSCAN is O(n²)** over requests loaded in memory. Fine for demo scale (hundreds), not for millions.
- **SSE is per process**, so live notifications do not cross multiple server instances.
- **Map tiles** (OpenStreetMap/CARTO) need internet access and are subject to their usage policies.
- **No automated UI test suite.** The API smoke test and `npm run build` are the checked paths; UI flows were verified manually.
- **Accessibility and load testing were not audited.** Keyboard navigation and contrast were considered in the redesign but not formally tested.
- If `JWT_SECRET` is unset the server falls back to a development default, which must not be used in production.

## Further reading

- `PROJECT_GUIDE.md` — file-by-file study map of the codebase.
- `docs/TEACHING_AND_VIVA.md` — step-by-step explanation with real code and viva questions/answers.
