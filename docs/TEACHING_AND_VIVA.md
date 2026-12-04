# FloodRescue — Teaching Guide & Viva Preparation

This document teaches the project from the browser inward, using real code from this repository. Read it with the project open: every section names the file and function to look at.

---

## 0. The 90-second explanation

> FloodRescue is a full-stack flood emergency coordination platform. A public React website shows active flood warnings, shelter occupancy and live rescue demand, and lets anyone raise an SOS **with or without an account**. The Express backend validates the request, stores it in MongoDB (through a synchronous in-memory SQLite mirror), and gives it a unique `FR-XXXXXXX` code; a request filed without an account also gets a 6-digit access PIN and can later be claimed from the citizen portal. Operators verify requests, a real DBSCAN implementation groups nearby requests into demand clusters, a weighted priority score ranks those clusters, and an optimizer proposes which team, vehicle and supplies to send — with written reasons. Nothing is dispatched automatically: an operator must approve, and approval re-checks capacity and stock before creating a mission. The citizen follows every stage on the tracking page.

Three words to remember: **cluster → prioritise → recommend → (human) approve**.

---

## 1. Technology stack (and why it was kept)

| Layer | Technology | Role |
| --- | --- | --- |
| UI | React 19 + Vite, React Router 7 | Component UI, client routing, fast dev server |
| Charts | Recharts | Analytics charts (area, bar, donut) |
| Maps | Leaflet + react-leaflet, OpenStreetMap tiles | Demand map, markers, cluster circles, location picker |
| API | Node.js + Express 5 | REST endpoints, static hosting, SSE |
| Validation | Zod | Request body schemas on the server |
| Auth | bcryptjs + JSON Web Token in an httpOnly cookie | Password hashing, stateless sessions |
| Durable DB | MongoDB via Mongoose connection | Collections for every table |
| Query layer | better-sqlite3 `:memory:` | Synchronous SQL used by handlers, hydrated from MongoDB |
| Live updates | Server-Sent Events | One-way push of notifications/activity |

The original architecture was preserved: the redesign added **Recharts** and new pages/routes, not a new framework. No existing route was deleted; legacy `/portal/*` and `/ops/*` pages still work.

**Styling approach:** `src/ocean.css` is loaded after `styles.css` and `india.css`, and the light public theme `src/sky.css` after that (`src/main.jsx`). `ocean.css` re-themes the portals through CSS custom properties; `sky.css` overrides the public pages with the sky-blue palette and the new page/section styles, while `/ops` keeps the dark operator theme. The 13,000-line legacy stylesheet was not rewritten — layered design systems were added on top.

---

## 2. How the frontend works

### 2.1 Routing

`src/App.jsx` declares every route:

- **Public** — `/`, `/alerts`, `/shelters`, `/prepare`, `/safe`, `/track`, `/live-map`, `/analytics`, `/resources`, `/about` inside `PublicLayout` (nav + footer from `src/components/PublicSite.jsx`).
- **Auth** — `/login`, `/register` → `src/pages/public/AuthUnified.jsx`. The old `/portal/login` and `/portal/register` URLs render the same component, so there is only one registration flow.
- **Citizen** — `/portal`, `/portal/new`, `/portal/requests`, `/portal/notifications` behind `RequireKind kind="citizen"`.
- **Operator** — `/ops`, `/ops/requests`, `/ops/clusters`, `/ops/optimize`, `/ops/missions`, `/ops/resources`, `/ops/analytics`, `/ops/map` behind `RequireKind kind="operator"`.

`AuthContext` calls `GET /api/auth/me` once on boot. While that is loading, the app shows a boot screen; a failed check simply means "signed out" (the two 401s in the console when signed out are expected).

### 2.2 Data fetching pattern

Every page uses the same tiny wrapper, `src/api.js`:

```js
const response = await fetch(`/api${path}`, {
  method,
  credentials: 'include',          // sends the httpOnly session cookie
  headers: { 'Content-Type': 'application/json' },
  body: body != null ? JSON.stringify(body) : undefined,
});
if (!response.ok) throw new ApiError(payload?.error, response.status, payload);
```

Pages therefore follow a predictable shape: `useState` for data/loading/error → `useEffect` calls `api(...)` → render loader, error state or content. No page hardcodes rescue statistics: `/`, `/live-map`, `/analytics`, `/resources` all read `/api/public/*`.

### 2.3 The landing page (`src/pages/public/Home.jsx`)

The page is built as a story that unfolds while you scroll: warning strip → hero → SOS form → how help reaches you → shelter/safety/preparedness shortcuts → live dashboard → footer. Most sections are data-driven:

- **Warning strip** shows the highest-severity record from `GET /api/public/alerts` and links to `/alerts`.
- **SOS form** posts to `/api/public/sos` when nobody is signed in, so help does not wait for registration.
- **"How help reaches you"** is the five-stage journey (report → verified → team assigned → on scene → resolved) written from the same vocabulary the operator queue uses.
- **Shelter / safe / prepare trio** pulls live camp counts from `GET /api/public/shelters`.
- **Live dashboard** embeds `DemandMap` and statistics from `/api/public/map` and `/api/public/analytics`.

Scroll motion comes from the existing `Reveal` component (IntersectionObserver adds a class once, CSS does the transition) and a progressive `animation-timeline: view()` parallax on the hero. Both degrade to static content when unsupported or when the user prefers reduced motion.

### 2.4 The report form, step by step (important viva question)

`Home.jsx` contains a working form, not a mock-up, and it does **not** require an account:

1. **Local validation** checks name, 10-digit Indian phone, emergency type, people counts and coordinates before any network call. Zod re-validates the same fields on the server.
2. **Draft preservation:** the form state is written to `sessionStorage` under `floodrescue:report-draft` (`DRAFT_KEY`), so a reload or a trip through sign-in does not lose what was typed.
3. **Routing by identity:** a signed-in citizen posts to `/api/citizen/requests`; everyone else posts to `/api/public/sos`. The guest route is limited to **6 reports per IP per 10 minutes** (`sosAllowed`), and always writes the row with `citizen_id = NULL`, `is_guest = 1` and a random 6-digit `access_pin`.
4. **Success:** the response's `request.requestCode` is shown with a link to `/track?code=...`; for a guest it also shows the `accessPin` once, with a warning to save it. Losing the PIN does not lose the rescue — operators already have the request — but the public tracking page will ask for it.

Verified end to end: the smoke test submits a guest SOS, gets `FR-…` plus a PIN, is refused without the PIN (401 `requiresPin`), reads it with the PIN, and then claims it from the citizen portal.

---

## 3. How the backend works

### 3.1 Startup (`server/index.js`)

```
load .env → initializeSchema() → express.json/cookieParser/optionalAuth
        → persistence middleware → /uploads static → /api/health
        → mount auth, citizen, operator, public routers
        → serve dist/ in production → error handler
        → connectMongoAndHydrate() → listen on PORT (4001)
```

### 3.2 A route in detail

`server/routes/citizen.js` protects everything with `requireCitizen`, validates the body with Zod, then inserts:

```js
INSERT INTO rescue_requests
  (id, request_code, citizen_id, citizen_name, contact_number, latitude, longitude,
   location_label, address_details, people_count, emergency_type, severity, details,
   needs_children, needs_elderly, needs_pregnant, needs_disability, image_path, status,
   priority, cluster_id, created_at, updated_at, is_demo)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, NULL, ?, ?, 0)
```

Note the internal status of a new request is `Submitted`; the UI presents that stage as **Pending**. The code is generated once (`FR-` + 7 characters) and is what the citizen uses to track the request. The same transaction writes `request_status_history`, a notification, and publishes an SSE event.

### 3.3 Services hold the logic

Routes stay thin; domain logic lives in `server/services/`:

- `clustering.js` — DBSCAN and cluster persistence
- `priority.js` — 0–100 score with a breakdown
- `optimizer.js` — recommendations, reservations, approval
- `missions.js` — mission lifecycle and manual assignment
- `analytics.js` — every aggregate used by both analytics pages

This separation is the answer to "where would you change the algorithm?" — in the service, not in the route or the UI.

---

## 4. How frontend and backend communicate

```
Browser (React)
  │  fetch('/api/...', credentials: 'include')
  ▼
Vite dev server :5173  ──proxy /api,/uploads──►  Express :4001
                                                   │
                                          Zod validation, services
                                                   │
                                    ┌──────────────┴──────────────┐
                                    ▼                             ▼
                          in-memory SQLite mirror          persistAll() → MongoDB
```

- In development `vite.config.mjs` proxies `/api` and `/uploads` to `http://localhost:4001`, so the browser only ever talks to one origin and cookies are same-origin.
- In production `npm start` serves `dist/` from Express itself, so the same relative URLs work.
- Errors are normalised into `ApiError` with the server's `error` message; pages show it in a form alert or an empty state.
- **SSE** (`/api/events`) is a long-lived HTTP response. `subscribeEvents()` in `src/api.js` opens an `EventSource` and pages refresh their data when a `notification`/`activity` event arrives.

---

## 5. How MongoDB stores rescue requests

### 5.1 The two-layer design

`server/db.js` does three things:

1. **Schema** — `initializeSchema()` creates all tables in a `better-sqlite3` database opened as `:memory:`. This exists so the original synchronous SQL handlers keep working unchanged.
2. **Hydrate** — `connectMongoAndHydrate()` connects to `MONGO_URI`, reads each collection and inserts the documents into the matching table at startup.
3. **Persist** — `persistAll()` serialises every table back to MongoDB after a write:

```js
for (const table of collections) {
  const rows = db.prepare(`SELECT * FROM ${table}`).all();
  const writes = rows.map((row) => ({ replaceOne: {
    filter: { _id: docId(row, table) },
    replacement: { ...row, _id: docId(row, table) },
    upsert: true,
  }}));
  await collection.bulkWrite(writes, { ordered: true });
  await collection.deleteMany({ _id: { $nin: ids } });   // rows deleted in memory disappear
}
```

The middleware in `server/index.js` wraps `res.json` for POST/PUT/PATCH/DELETE so **the response is only sent after MongoDB confirms the write**:

```js
res.json = (body) => persistAll()
  .then(() => sendJson(body))
  .catch(() => { res.status(500); return sendJson({ error: 'Could not save records to MongoDB.' }); });
```

### 5.2 Collections

`citizens`, `operators`, `rescue_requests`, `request_status_history`, `emergency_clusters`, `rescue_teams`, `team_members`, `vehicles`, `resource_centers`, `resources`, `resource_allocations`, `shelters`, `recommendations`, `rescue_missions`, `mission_requests`, `notifications`.

Relationships are by ID: a request keeps its `id` and `request_code` for life; `cluster_id` points at an `emergency_clusters` row; `mission_requests` joins many requests to one mission; `resource_allocations` records what was taken from which centre.

### 5.3 The one operational rule you must state

Because the mirror is hydrated at startup and `persistAll()` writes the **whole table set**, exactly **one API process may run against a database**. A second instance started with empty memory would overwrite MongoDB with empty collections. This is a known limitation of the hybrid design and is documented in the README.

---

## 6. How authentication works

0. **Registration code.** `POST /api/auth/otp/request` stores a 6-digit code in memory (`server/lib/otp.js`: 10-minute TTL, 5 attempts) and, in demo mode, returns it so the page can display it. `POST /api/auth/register` rejects any registration without a matching code. No SMS or email provider is wired up on purpose — the demo shows the code on screen.
1. **Registration** hashes the password with bcrypt (`bcryptjs`) and stores only the hash.
2. **Login** (`POST /api/auth/login`) accepts `{ role, email, password }`, compares the hash, and signs a JWT:

```js
const COOKIE_NAME = 'fr_session';
jwt.sign(principal, JWT_SECRET, { expiresIn: '7d' });
res.cookie(COOKIE_NAME, token, {
  httpOnly: true, sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 7 * 24 * 60 * 60 * 1000, path: '/',
});
```

3. **Every request** runs `optionalAuth`, which verifies the cookie, then **reloads the user from the database** (`hydratePrincipal`) so a deleted account or changed role cannot keep a stale session alive.
4. **Authorisation** is route-level: `requireCitizen` and `requireOperator` reject the wrong role with 401/403.
5. **Frontend** never stores the token. `AuthContext` only keeps the user object returned by `/api/auth/me`; the cookie is invisible to JavaScript (`httpOnly`), which protects it from XSS token theft.

Viva point: this is **stateless authentication with server-side revalidation**. The JWT proves identity; the database lookup proves the account still exists.

---

## 7. How the map works

- `src/components/MapViews.jsx` wraps react-leaflet. `MapContainer` + `TileLayer` (OpenStreetMap/CARTO) + marker/cluster layers.
- Coordinates are stored as `latitude`/`longitude` numbers. Leaflet expects `[lat, lng]`, so every marker is `position={[request.latitude, request.longitude]}`. Mixing up the order is the classic bug here.
- **Priority colours:** marker icons are chosen from the request's severity/priority, with a legend component mapping Critical/High/Medium/Low to red/amber/blue.
- **Clusters:** each cluster has a centroid; it is drawn as a circle sized by the number of requests plus a label, so density is visible at a glance. Clicking a cluster opens its requests.
- **Layers:** requests, teams, resource centres, shelters and missions can be toggled. Public pages receive only read-only data from `/api/public/map`.
- **Location picker:** the citizen form lets the user click the map to set coordinates, or use `navigator.geolocation` ("Use Current Location").
- **Dark basemap:** `ocean.css` applies a grayscale/brightness CSS filter to `.ocean-map .leaflet-tile-pane` so OSM tiles match the ocean theme while keeping markers legible.

---

## 8. How DBSCAN clustering works

### 8.1 The algorithm

`server/services/clustering.js`, function `dbscan(points, epsKm, minPts)`:

- For every unvisited point, `regionQuery(i)` collects all points whose Haversine distance to it is `<= epsKm`.
- If fewer than `minPts` neighbours → label `-1` (**noise / isolated**).
- Otherwise start a new cluster and expand it: every point in the neighbourhood joins, and any neighbour that is itself a core point (≥ `minPts` neighbours) adds its neighbours too.
- Return `{ clusters: [[indices]], noise: [indices] }`.

Key properties to say out loud:
- It finds the **number of clusters by itself** (unlike k-means, which needs `k`).
- It detects **arbitrary shapes** and explicitly labels outliers.
- Here the distance metric is **Haversine** (`distanceKm` in `server/lib/common.js`), because the earth is a sphere and degrees are not kilometres.
- Complexity is **O(n²)** with the naive region query — fine for hundreds of active requests, not for millions (a spatial index/ball tree would be the next step).

### 8.2 From points to database rows

`runClustering({ radiusKm, minPoints })`:

1. Loads eligible requests (open, with coordinates).
2. Clamps parameters for safety: `eps` 0.1–25 km, `minPts` 2–20.
3. Calls `dbscan`.
4. For each cluster: computes centroid, totals (people, critical, medical), creates/updates an `emergency_clusters` row with a `CL-XXXXXX` code and a centroid name.
5. Writes status history ("Assigned to CL-… by density-based clustering (1.2 km radius, min 3)"), stores the parameters used, and leaves noise requests unclustered.
6. `refreshClusterStats()` keeps counts current; `createManualCluster()` lets an operator merge requests by hand.

Because the parameters are stored with the run, the clustering is **reproducible and explainable** — a good viva answer.

---

## 9. How the priority score works

`scorePriority(requests, nearestDistanceKm)` in `server/services/priority.js` returns `{ score, band, breakdown }`:

| Component | Max | Formula |
| --- | --- | --- |
| severity | 25 | `(avgSeverity / 4) * 25` |
| criticalMass | 20 | `min(criticalCount / 5, 1) * 20` |
| population | 20 | `min(log1p(people) / log1p(120), 1) * 20` |
| medical | 10 | `min(medicalCount / 4, 1) * 10` |
| vulnerability | 5 | `(vulnerableRequests / totalRequests) * 5` |
| recency | 10 | `max(0, 1 - avgAgeHours / 24) * 10` |
| proximity | 10 | `max(0, 1 - nearestTeamKm / 25) * 10` |

`score >= 80` → **Critical**, `>= 65` → High, `>= 45` → Medium, else Low.

Why a log for population? So that one request with 200 people does not make every other factor irrelevant; the curve rises quickly for small groups and flattens for very large ones.

This is **rule-based decision support**, not machine learning. Be ready to say that the weights are hand-tuned and would be calibrated against real outcome data in production.

---

## 10. How resource optimization works

`server/services/optimizer.js` builds a recommendation per target (cluster, or isolated request):

1. **`resourceStock(centerId)`** projects stock at a relief centre.
2. **`chooseCenter(...)`** picks a centre that can supply the estimated demand (boats, medical kits, food/water, ambulances).
3. **`chooseTeam(requests, center, totalPeople, reservedTeamIds)`** scores available teams:

```js
let score = Math.max(0, 30 - km * 2);              // closer is better
if (team.capacity >= totalPeople) score += 25;      // enough capacity
else score -= Math.min(30, (totalPeople - team.capacity) / 2);
if (needsMedical && skills.includes('medical')) score += 18;
if (needsBoat && /water|boat|swift/.test(skills)) score += 12;
if (team.capacity > totalPeople * 2.5) score -= 3;  // avoid wasting a large team
```

4. **`chooseVehicle(team, ...)`** picks a suitable available vehicle for the team.
5. **`buildRecommendation`** composes the priority score, unmet-demand warnings and a `reasons` array, e.g. *"Priority score 82/100 (Critical). 6 requests affecting 27 people, including 3 critical and 2 medical emergencies."* and *"NDRF Team 2 is the best available fit at 4.3 km, with capacity for 30 people."*
6. **Reservations:** `generateRecommendations()` passes `reservedTeamIds` / stock deductions from one proposal to the next, so the top-ranked plan never promises the same boat twice. Rank order is score desc, then people desc.

**Approval** (`approveRecommendation`) re-validates team status/capacity, vehicle availability and stock at that moment. If anything changed, approval fails with a clear message instead of creating an impossible mission. On success it creates the mission, `mission_requests` links and `resource_allocations`, deducts inventory, updates the request stage and notifies citizens.

Say this clearly in the viva: **the optimizer is a heuristic (greedy with reservations), not a proven optimum; it is a decision-support tool and a human must approve.**

---

## 11. How an operator assigns a rescue team

There are two routes, and you should distinguish them:

**A. Recommendation → approval (the intended flow)**

```
Requests page: verify a request
  → POST /api/operator/requests/:id/verify
Clusters page: run DBSCAN
  → POST /api/operator/clusters/run  { radiusKm, minPoints }
Optimizer page: generate proposals
  → POST /api/operator/optimization/generate
  → GET  /api/operator/optimization/recommendations
Operator reviews reasons and clicks Approve
  → POST /api/operator/optimization/recommendations/:id/approve
      re-checks capacity/vehicle/stock → creates mission → deducts stock
Missions page advances the mission
  → PATCH /api/operator/missions/:id/status { status: 'En Route' | 'On Scene' | ... }
```

**B. Manual assignment** — `missions.js` also supports assigning a team/vehicle directly, for cases the optimizer cannot model (a boat already in the area, a local volunteer group). The same validation and notification code runs.

Either way the citizen sees the change immediately because the server writes a notification and emits an SSE event.

---

## 12. The complete workflow, one line per step

| # | Actor | Action | Endpoint / file |
| --- | --- | --- | --- |
| 1 | Anyone | Reads `/alerts`, then submits the SOS form on `/` | `AlertsPage.jsx`, `Home.jsx` |
| 2 | API | Validates, creates the guest request + history, returns code + PIN | `routes/public.js` (`POST /api/public/sos`) |
| 2a | API | Or: signed-in citizen submits from the portal | `routes/citizen.js` |
| 3 | Anyone | Tracks with `FR-XXXXXXX` (guest: code **and** PIN) | `/api/public/track/:code` |
| 3a | Citizen | Optionally claims the guest request with code + PIN | `POST /api/citizen/requests/claim` |
| 4 | Operator | Verifies request, sets priority | `routes/operator.js` |
| 5 | Operator | Runs DBSCAN over open requests | `services/clustering.js` |
| 6 | System | Scores each cluster 0–100 | `services/priority.js` |
| 7 | Operator | Generates ranked recommendations | `services/optimizer.js` |
| 8 | Operator | Approves one → mission + allocations | `approveRecommendation()` |
| 9 | Operator | Advances mission status | `services/missions.js` |
| 10 | Citizen | Sees stage, team and updates | `/track`, `/portal` |

Status vocabulary: the site shows **Pending → Verified → Assigned → In Progress → Resolved**; stored request statuses are `Submitted`, `Verified`, `Assigned`, `In Progress`, `Rescued`/`Closed` and are mapped to those labels in `src/utils.js`. Mission statuses are separate: `Approved → En Route → On Scene → In Progress → Completed` (or `Cancelled`).

---

## 13. How to demo the project in 10 minutes

1. `npm run demo:seed` → note "55 requests, 7 clusters, 8 teams, 1 mission, 4 alerts" and the credentials.
2. `npm run dev` → open `http://localhost:5173`.
3. **Stay signed out.** Scroll the homepage: warning strip, hero, SOS form, how-help-reaches-you, shelter/safety/prepare trio, live dashboard (real data), footer.
4. Submit the SOS form while signed out → the success card shows an `FR-…` code and a 6-digit PIN. This is the "help without an account" story.
5. `/track` → enter that code → the page asks for the PIN; enter it → stage, waiting time and target response appear.
6. `/alerts` → filter by Severe/Warning/Watch; `/shelters` → sort by distance and check live beds free; `/safe` → check in and get an `SF-…` reference.
7. `/login` → citizen tab → `rohan@demo.local / demo1234` → `/portal/requests` → **claim** the guest request with the code + PIN from step 4.
8. `/login` → operator tab → `ops@floodrescue.gov / demo1234` → `/ops/requests`; the claimed request is in the queue, and the two seeded guest rows stay visible too.
9. `/ops/clusters` → run DBSCAN with 1.2 km / 3 points → show clusters and isolated points.
10. `/ops/optimize` → generate → open a recommendation, read the reasons → approve it → `/ops/missions` → advance it.
11. `/ops/analytics` → charts, then `/ops/resources` → edit a resource's quantity; `/track` again to show the citizen's updated stage.

---

## 14. What was tested (and what was not)

Actually executed:
- `npm run demo:seed` → 55 requests / 7 clusters / 8 teams / 1 mission / **4 alerts / 4 safety check-ins** persisted to MongoDB (exit 0).
- `node scripts/verify-api.mjs` → **31/31 checks pass**: health, public overview/map/analytics/resources, alerts, shelters with live capacity, anonymous safety check-in, guest SOS with a PIN gate (401 without PIN, 401 on a wrong PIN, 200 with the right one), citizen login and claim (401 wrong PIN, 200 claimed, 409 on re-claim), request creation and tracking, DBSCAN, recommendations, resource/vehicle CRUD, team readiness, missions.
- `npm run build` → Vite production build succeeds; only the chunk-size warning remains.
- Browser: `/alerts` and `/shelters` render in the light theme with correct live numbers and no horizontal overflow (measured `scrollWidth` 1263 ≤ 1280 viewport).
- Earlier passes in this redesign: homepage hero and SOS section at 1440 px, `/prepare` sections, operator analytics charts, unified login, tracking page.

Not covered:
- No automated UI/E2E test suite; UI checks are manual/render inspections.
- No accessibility audit (contrast/keyboard) and no load/performance test; a 390 px review of every new page was not repeated after the final copy edits.
- Map tiles need internet; offline maps are unsupported.
- The OTP and PIN delivery paths are demonstration-only.

---

## 15. Viva questions with answers

**Q1. What problem does this project solve?**
Flood rescue suffers from scattered, duplicate reports and poor allocation of limited boats/teams. FloodRescue collects geolocated requests, groups nearby demand, ranks it transparently, and proposes feasible deployments with a human approving each one.

**Q2. Why not just use k-means for clustering?**
k-means needs `k` in advance and assumes round, similar-sized clusters. Rescue demand forms arbitrary dense blobs plus isolated reports. DBSCAN finds the number of clusters automatically and labels noise, which we surface as "isolated requests" instead of hiding them.

**Q3. Explain DBSCAN's parameters.**
`eps` is the neighbourhood radius in kilometres (0.1–25 here); `minPts` is how many neighbours make a point "core" (2–20 here). Core points seed clusters, border points attach to them, and points that reach neither stay noise.

**Q4. How is distance computed and why not Euclidean?**
Haversine distance on latitude/longitude in `server/lib/common.js`. A degree of longitude shrinks towards the poles, so treating degrees as a flat plane would misjudge distances; Haversine accounts for the sphere.

**Q5. How does the priority score work?**
Seven weighted components summing to 100: severity 25, critical mass 20, population 20 (log-scaled), medical 10, vulnerability 5, recency 10, proximity 10. The breakdown is stored and displayed, so an operator can see *why* a cluster is ranked first.

**Q6. Is the optimization guaranteed optimal?**
No. It is a greedy heuristic with reservation of teams/vehicles/stock across proposals. It is explainable and fast, but an integer-programming solver could produce better global allocations. We explicitly label it decision support.

**Q7. What stops the system from dispatching a team automatically?**
Design: generation only creates `recommendations`. Approval is a separate authenticated operator action that re-validates capacity, vehicle availability and stock before creating the mission. There is no auto-approve code path.

**Q8. Why re-validate at approval time?**
Because state changes between proposal and approval (another mission may have taken the boat). Approval re-checks and fails with a clear message rather than creating an infeasible mission.

**Q9. How does authentication work?**
bcrypt hashes passwords; login signs a 7-day JWT stored in an `httpOnly`, `sameSite=lax` cookie (`fr_session`, `secure` in production). `optionalAuth` verifies it and reloads the user from the database; `requireCitizen`/`requireOperator` enforce roles. JavaScript cannot read the cookie, which limits token theft via XSS.

**Q10. What is the difference between the JWT payload and the session user?**
The JWT proves the login; the user object returned to the client is rebuilt from the database (`hydratePrincipal`), so deleted or changed accounts cannot keep working on an old token.

**Q11. How is MongoDB used if the code uses SQL?**
`server/db.js` keeps an in-memory SQLite mirror for synchronous queries. At startup MongoDB is hydrated into it; after each mutating response `persistAll()` bulk-upserts every table into MongoDB and deletes rows that no longer exist in memory. MongoDB is the durable store.

**Q12. What are the risks of that design?**
Whole-table rewrites are heavy at scale, the process is stateful, and two API instances would clobber each other. It was kept to preserve the existing synchronous handlers; a production version would move to repository methods or a single datastore.

**Q13. Why does a new request show "Pending" when the database says "Submitted"?**
Internal status vocabulary is finer than the public five-stage workflow. `src/utils.js` maps stored statuses to display labels, so `Submitted` renders as Pending, and mission progress maps to Assigned/In Progress.

**Q14. How does the citizen track a request?**
`/track` calls `GET /api/public/track/:code`. The code is a random 7-character suffix (`FR-XXXXXXX`), generated once and never reused, and the endpoint returns only request-safe fields plus history — no personal data of other citizens. If the request was filed without an account, the endpoint returns **401 `{ requiresPin: true }`** until the 6-digit PIN is supplied, so a guessed code cannot expose the reporter's details; the same response adds `waitingMinutes` and an `expectedResponse` target derived from severity.

**Q15. How do cluster numbers stay accurate after new requests arrive?**
`refreshClusterStats()` recalculates counts and totals when requests change, and `refreshAllClusterScores()` re-scores clusters. Clustering can also be re-run; the parameters used are stored on the cluster.

**Q16. How are resources deducted?**
On approval, `resource_allocations` rows record the quantity taken per resource, and the stock is reduced. Completion/cancellation releases resources as implemented in `missions.js`.

**Q17. What happens to requests that don't fit any cluster?**
They remain isolated (noise) and are shown as their own demand targets — the optimizer can produce a recommendation for a single request too. Nothing is dropped.

**Q18. How does the map know which colour to use?**
Marker icon selection is driven by the request's severity/priority field, with a legend mapping Critical/High/Medium/Low. Clusters are circles at the centroid sized by request count.

**Q19. Why Leaflet instead of Google Maps?**
OpenStreetMap tiles need no API key or billing, which suits an academic project, and Leaflet integrates cleanly with React via react-leaflet. The trade-off is styling/quality control of public tiles.

**Q20. How are charts kept honest?**
Every chart reads `/api/public/analytics` or `/api/operator/analytics`, which aggregate the database in `services/analytics.js`. There are no random or hardcoded series in the chart components.

**Q21. How is input validated?**
Client-side checks for immediate feedback, and Zod schemas on the server as the authoritative gate (types, ranges, enums, coordinate bounds). The server never trusts the client.

**Q22. What about SQL injection?**
All queries are parameterised (`db.prepare('… ?').run(value)`) through better-sqlite3. No string-concatenated SQL exists in the handlers.

**Q23. How do live updates reach the browser?**
Server-Sent Events: the client opens `/api/events`, the server keeps the response open and pushes named events. It is one-way and simpler than WebSockets; the caveat is one connection set per server process.

**Q24. What happens if MongoDB is down?**
Startup fails to hydrate and the API reports the error; a write cannot be confirmed, so the middleware returns HTTP 500 "Could not save records to MongoDB" instead of pretending success.

**Q25. How would you scale this?**
Replace the in-memory mirror with a real repository layer, use MongoDB indexes/aggregation for analytics, precompute clusters on a schedule, add a job queue for optimization, and use a shared pub/sub (e.g. Redis) for SSE. Also add spatial indexing for DBSCAN at large `n`.

**Q26. What was redesigned in the UI?**
The public site was rebuilt around the disaster journey — warnings, shelters, preparedness, safety check-in, account-free SOS and PIN tracking — in a light sky-blue gradient theme (`src/sky.css`) with scroll-reveal sections; the operator command centre deliberately keeps the dark `ocean.css` theme. Also: unified login with a demo registration code, public map/analytics/resources, operator analytics and resource CRUD. Existing portals were re-themed rather than rewritten.

**Q27. How is the design system implemented without breaking 13k lines of CSS?**
A new stylesheet loaded last, scoped public classes, CSS custom properties for colours/surfaces, and overrides for the few legacy components with hardcoded light backgrounds. The old stylesheet still serves legacy routes.

**Q28. How is the app responsive?**
Fluid grids (`minmax`, `clamp()` typography), breakpoints at 1100/900/640 px, a mobile menu, stacked forms, horizontally scrollable tables and responsive Recharts containers. Verified at 1440×900 and 390×844 with no horizontal overflow.

**Q29. What is demo mode?**
`npm run demo:seed` writes a labelled scenario (55 requests, 7 clusters, 8 teams, 1 mission, 4 alerts, 4 safety check-ins) to MongoDB and prints demo credentials. Two requests are marked `is_guest` with access PIN `482913` so guest tracking and claiming can be demonstrated. Records carry `is_demo`/`DEMO DATA` labels, and the health endpoint reports `demoMode: true`.

**Q30. What would you do with two more weeks?**
Real-time GPS tracking for teams, offline-first citizen reporting with SMS fallback, a solver-based optimizer, route/ETA planning, audit logs, role granularity, a proper test suite (Vitest + Playwright), accessibility remediation, and moving off the in-memory mirror.

---

## 16. Rapid revision: file → concept

| If asked about… | Open |
| --- | --- |
| Routing, guards | `src/App.jsx`, `src/context/AuthContext.jsx` |
| Homepage form | `src/pages/public/Home.jsx` (lines ~160–340) |
| Fetch/cookies/SSE | `src/api.js` |
| Public endpoints, guest SOS, PIN gate | `server/routes/public.js` |
| Alerts / shelters / safety pages | `src/pages/public/AlertsPage.jsx`, `SheltersPage.jsx`, `SafePage.jsx` |
| Scroll reveals, light theme | `src/components` (`Reveal`), `src/sky.css` |
| Auth (hashing, JWT, cookie) | `server/routes/auth.js`, `server/lib/auth.js` |
| Registration OTP | `server/lib/otp.js`, `src/pages/public/AuthUnified.jsx` |
| Claim a guest request | `server/routes/citizen.js` (`POST /requests/claim`) |
| MongoDB persistence | `server/db.js` (`connectMongoAndHydrate`, `persistAll`), `server/index.js` (middleware) |
| DBSCAN | `server/services/clustering.js` (`dbscan`, `runClustering`) |
| Priority score | `server/services/priority.js` (`scorePriority`) |
| Optimization/approval | `server/services/optimizer.js` (`chooseTeam`, `buildRecommendation`, `approveRecommendation`) |
| Missions | `server/services/missions.js` |
| Analytics aggregates | `server/services/analytics.js` |
| Map rendering | `src/components/MapViews.jsx`, `src/ocean.css` (`.ocean-map`) |
| Demo data | `server/seed-mongo.js` |
| API smoke test | `scripts/verify-api.mjs` |

Good luck — explain the *why* (decision support, human approval, explainability) more than the *what*.
