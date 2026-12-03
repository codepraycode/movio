# MovIO dashboard

The admin dashboard for MovIO: the operations room for the campus shuttle service.

**React · TypeScript · Vite · Tailwind CSS · Leaflet / OpenStreetMap · Recharts · Socket.io client**

| Page | What it's for |
| --- | --- |
| **Control Room** | One live map with tabs for *Vehicles* (TapTrace units on a trip or ready), *Trips* (passengers, route, end trip), *Routes* (place stops with map pins, draw the road line) and *Complaints* |
| **Fleet** | *TapTrace units* (register, health, online status), *Vehicles*, *Drivers*. Each unit has its own live screen: signal in dBm, GPS, card-reader health, suggested remote checks, a console, and card linking |
| **Analytics** | Operations (trips, boardings, load) and finance (cash vs app top-ups, credits used) |
| **Sustainability** | Measured trips, distance and boardings by SDG; fuel and CO₂ estimates from admin-entered figures with their source |
| **Settings** | Fare, repeat-tap window, admins and staff roles, account-deletion requests, system status |

It works on phones too: below 1024 px the navigation moves to a bottom bar and the Control Room becomes a full-screen map with a draggable sheet.

## Run locally

Needs Node 22, yarn 1, and the [backend](../backend/README.md) running.

```bash
yarn install
cp .env.example .env.local     # VITE_API_BASE_URL=http://localhost:4000/api/v1
yarn dev                       # http://localhost:5173
```

Sign in with an admin account. The super admin is created by the backend from `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD`.

## Scripts

| Command | What it does |
| --- | --- |
| `yarn dev` | Development server with hot reload |
| `yarn build` | Type-check and build to `dist/` |
| `yarn lint` / `yarn lint:fix` | ESLint |
| `yarn format` / `yarn format:check` | Prettier |
| `yarn preview` | Serve the production build |

## Layout

```
src/
├── pages/        one file per screen (ControlRoom, Fleet, Unit, Analytics, Sustainability, Settings, …)
├── components/   UI building blocks, grouped by area (control/, unit/, …)
├── hooks/        data hooks (fleet data, editing, live updates)
├── contexts/     auth and app-wide state
├── lib/          API client, socket, helpers
└── routes/       routing and guards
```

Live data: pages reload from REST on a timer and immediately on Socket.io events (see [docs/API.md](../docs/API.md#socketio-events)).

## Deployment

Vercel, root directory `dashboard`, with `VITE_API_BASE_URL` set to the deployed backend. SPA rewrites are in `vercel.json`. Full runbook: [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md). Look and feel: [docs/DESIGN_SYSTEM.md](../docs/DESIGN_SYSTEM.md).
