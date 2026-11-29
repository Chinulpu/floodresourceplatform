# FloodGrid — Flood Rescue Resource Optimization Platform

FloodGrid is a full-stack flood rescue coordination platform. It connects a citizen rescue portal with an operator command centre and supports request intake, operator verification, DBSCAN clustering, priority scoring, deployment optimization, mission tracking and citizen notifications. It starts with an empty database and does not insert demonstration records.

## Quick start

Set `MONGO_URI` and `JWT_SECRET` in `.env` first. The default local URI is `mongodb://localhost:27017/records`.

```bash
npm install
npm run operator:create
npm run dev
```

Open `http://localhost:5173`. The API runs on `http://localhost:4001` and Vite proxies `/api` and `/uploads` to it.

To run the production build locally:

```bash
npm run build
npm start
```

Open `http://localhost:4001`.

Create the first operator account interactively with `npm run operator:create` before starting the server. Citizen accounts can register through the citizen portal. No default accounts or sample records are created. If the server is already running when an operator is created, restart it to load the new account.

## End-to-end workflow

1. **Citizen** registers or signs in, submits an SOS/rescue request with GPS or manual coordinates, people count, emergency type, severity, vulnerability flags and optional image.
2. **Operator** searches and filters requests, verifies them, changes priority and merges requests into a manual cluster when needed.
3. **Clustering engine** runs real DBSCAN over Haversine distance with a configurable radius and minimum points. Noise requests remain isolated.
4. **Priority model** scores each cluster out of 100 using severity, critical mass, population, medical need, vulnerability, recency and proximity.
5. **Deployment optimizer** ranks demand, selects distinct teams/vehicles, projects inventory from relief centres, explains every recommendation and exposes unmet demand.
6. **Operator approval** is mandatory. Approval re-validates team capacity, vehicle availability and stock before creating a mission and deducting inventory.
7. **Mission control** moves missions through `Approved → En Route → On Scene → In Progress → Completed` (or `Cancelled`), notifying citizens at each step.
8. **Citizen tracking** shows the full request history, assigned team, vehicle, mission status, progress and notifications.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run API and Vite dev server |
| `npm run server` | Run the Express API only |
| `npm run build` | Build the React client into `dist/` |
| `npm start` | Serve the built client and API from Express |
| `npm run operator:create` | Create an operator account in MongoDB without a preset password |

## Architecture

- **Backend:** Node.js, Express 5, MongoDB via Mongoose, a synchronous in-memory SQLite query layer for existing workflows, Zod validation, JWT authentication in an httpOnly cookie, bcryptjs, Multer uploads, Server-Sent Events for live activity.
- **Frontend:** React 19, Vite, React Router, Leaflet/react-leaflet maps, lucide-react icons.
- **Database:** MongoDB database selected by `MONGO_URI`. Every application table is persisted as a MongoDB collection: citizens, operators, rescue requests, emergency clusters, missions, mission requests, teams, team members, vehicles, resource centres, resources, allocations, shelters, recommendations, notifications and request status history. Writes are saved to MongoDB before the API responds. The in-memory SQLite layer is only a compatibility query engine; no local SQLite database file is used.
- **Maps:** OpenStreetMap tiles with CARTO basemap styling, request markers, cluster polygons, team positions, resource hubs, shelters, heatmap and active operations.

### Important API groups

- `/api/auth/*` — register, login, session
- `/api/citizen/*` — requests, tracking, notifications
- `/api/operator/requests/*` — search, detail, verify, update, merge
- `/api/operator/clusters/*` — DBSCAN run, cluster cards, detail, manual merge
- `/api/operator/optimization/*` — recommendations, generate, approve, reject
- `/api/operator/missions/*` — list, detail, status transitions, manual assignment
- `/api/operator/resources` — inventory, teams, vehicles, shelters, low stock
- `/api/operator/map-data` — complete operational map dataset
- `/api/public/overview` — public live demand picture
- `/api/events` — authenticated SSE stream

## Key rules

- Resources are **never auto-assigned**. Recommendations are proposals until an operator approves them.
- Team capacity, vehicle availability and stock are validated again at approval time.
- Distinct teams, vehicles and projected stock are reserved across a ranked recommendation plan to avoid competing proposals.
- Each request keeps its unique ID and status history through clustering, merging and mission assignment.
- New records are saved in MongoDB and no seeded demo records are loaded.

## Project layout

```
server/
  index.js              Express app, static client, SSE, public overview
  db.js                 MongoDB persistence and in-memory query compatibility
  create-operator.js    Secure interactive first-operator setup
  routes/               auth, citizen, operator APIs
  services/             DBSCAN, priority scoring, optimizer, missions
  lib/                  auth, shared helpers, notifications, realtime
src/
  pages/citizen/        Citizen portal
  pages/operator/       Command centre pages
  components/           Shared UI and Leaflet map components
  layouts/              Citizen and operator shells
  context/              Auth and toast providers
  api.js, utils.js      API client and shared frontend helpers
```

## Notes

- MongoDB must be running and reachable through `MONGO_URI`. OpenStreetMap/CARTO map tiles require internet access in the browser.
- `.env` contains the MongoDB URI and a generated local `JWT_SECRET`; keep it private.
- Image uploads are stored in `uploads/` and limited to 6 MB image files.
