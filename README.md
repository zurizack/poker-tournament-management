# Poker Tournament Management

A live poker tournament clock and management system for home games and small
venues. A tournament manager (or floor staff) runs the tournament from a
manager dashboard — blind structure, buy-ins/re-buys, prize pool, the clock
itself — while players follow along on a public, read-only clock screen that
updates in real time over Socket.IO.

The app is bilingual (English / Hebrew) with full RTL support, and defaults
to Hebrew on first load.

## Table of contents

- [Overview](#overview)
- [Key features](#key-features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Running locally](#running-locally)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)
- [Usage guide](#usage-guide)
- [Screenshots](#screenshots)

## Overview

The project has two halves that share one Socket.IO room per tournament:

- **Manager app** (`/manager/...`) — a username/password (or Google
  sign-in) authenticated dashboard where a tournament owner, and any floor
  staff they invite as co-admins, create and run tournaments: blind
  structure, re-buy/add-on rules, prize pool configuration, the live clock,
  and the player roster.
- **Player clock view** (`/play/:tournamentId`) — a public, unauthenticated
  screen players open on their own phone or a shared TV. It shows the
  current level, countdown, and whichever stats/buttons the manager has
  chosen to display, and updates live as the manager runs the clock.

Joining as a player is just a 6-digit tournament PIN entered on the home
page (`/`) — no account required.

## Key features

**Tournament & player management**
- Create a tournament from scratch or from a saved template; edit and
  relaunch a template later.
- Manage the player roster live: quick-add or named add, eliminate /
  reinstate, and delete, with every change reflected on the player clock
  instantly.
- Floor managers: the owner can invite co-admins by email to help run a
  tournament (`Settings` tab → Floor Managers); the invitee accepts or
  declines from their own dashboard. The players directory itself stays
  owner-only.
- Tournament history: every ended tournament is archived with a full
  report (final standings, event timeline, pause durations) and can be
  deleted individually.

**Fast player search & re-buy workflow**
- The Players tab has a live, case-insensitive name filter (works in both
  English and Hebrew), with a clear button and Escape-to-clear, so a
  manager can find one player mid-tournament without scrolling the whole
  roster.
- Re-buy and add-on counters are right on each player's row, with instant
  per-player feedback ("✓ Re-buy added") and support for re-buy cutoffs
  (no new entries/re-buys past a chosen level) and per-index custom re-buy
  pricing.

**Blind/level structure & payouts**
- A full blind structure editor (add/insert/remove/move levels and
  breaks, bulk-apply a duration to selected levels), editable live without
  pausing the clock.
- A dedicated "Levels" button on the clock view opens a read-only modal of
  the full structure with the current level highlighted — useful for
  players who want to see what's coming up.
- Prize pool is computed automatically from actual buy-ins/re-buys/add-ons
  (no manual override), with payouts from a built-in top-heavy formula that
  scales to any number of paid places (fixed real-world splits for 1–3
  places), or fully custom percentages per place. Paid places can be set as
  a percentage of the field or a fixed count. A "Prizes" button on the
  clock view opens the live payout breakdown.

**Customizable Live Clock display & Socket.IO sync**
- The manager's "Live Clock" tab is a live preview of exactly what players
  see — same component, same data.
- A collapsible "Clock Display Settings" panel lets the manager toggle any
  individual stat or button off the player screen (player count, entries,
  re-buys, add-ons, average stack, 1st-place prize, next-level preview,
  the Prizes button, the Levels button), with a one-click "Show All"
  reset. Every toggle broadcasts over the same Socket.IO room as the
  clock itself, so it updates every connected player instantly, and is
  persisted per tournament so it survives a reload or server restart.
- The clock keeps counting server-side (an authoritative tick loop
  advances expired levels), so it stays correct even if a client's own
  clock drifts or a tab reconnects mid-level.

## Tech stack

| | |
| --- | --- |
| Frontend | React 19, React Router, Vite, Tailwind CSS v4, Socket.IO client |
| Backend | Node.js (≥20), Express, Socket.IO, Mongoose (MongoDB) |
| Auth | JWT (username/password) and optional Google OAuth |

There's no build step or shared workspace tying the two together — they're
plain, independent npm projects that talk to each other over HTTP/WebSocket.

## Project structure

```
poker-tournament-management/
├── backend/
│   ├── src/
│   │   ├── index.js          # Express app + Socket.IO server + all routes/events
│   │   ├── tournament.js     # Core Tournament domain model (clock, players, prize pool, display settings)
│   │   ├── tournamentClock.js
│   │   ├── prizePool.js      # Prize pool & payout math
│   │   ├── levels.js         # Blind level normalization/defaults
│   │   ├── *Store.js         # Persistence helpers (templates, history, players, users, tournaments)
│   │   ├── googleAuth.js     # Optional Google OAuth
│   │   └── models/           # Mongoose schemas
│   └── package.json
└── frontend/
    ├── src/
    │   ├── pages/             # JoinPage, PlayerView, and the manager/* pages
    │   ├── components/        # ClockDisplay, PlayerManager, LevelsEditor, PrizeConfigEditor, ...
    │   ├── context/           # Auth + Language (i18n/RTL) React contexts
    │   ├── hooks/              # useTournamentSocket
    │   ├── translations/       # en.js / he.js dictionaries
    │   └── lib/api.js          # REST client
    └── package.json
```

## Getting started

### Prerequisites

- Node.js ≥ 20
- A MongoDB instance (local, Docker, or a hosted cluster such as MongoDB
  Atlas) — used for tournament/template/history/player persistence

### Install

```bash
git clone https://github.com/zurizack/poker-tournament-management.git
cd poker-tournament-management

cd backend && npm install
cd ../frontend && npm install
```

## Environment variables

### `backend/.env` (copy from `backend/.env.example`)

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | No (default `4000`) | HTTP/Socket.IO port |
| `CLIENT_ORIGIN` | Yes | Comma-separated list of allowed CORS origins (e.g. your deployed frontend URL plus `http://localhost:5173`) |
| `MONGO_URI` | Yes | MongoDB connection string. The server fails fast at boot if this is missing/unreachable |
| `JWT_SECRET` | Yes in production | Signs manager auth tokens; falls back to an insecure dev default if unset |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | Only needed to enable "Sign in with Google"; omitting both simply disables that button |
| `GOOGLE_CALLBACK_URL` | No | Overrides the OAuth redirect URL; otherwise derived from `PORT` in dev, or a hardcoded production URL when `NODE_ENV=production` |

### `frontend/.env` (copy from `frontend/.env.example`)

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_SERVER_URL` | No (default `http://localhost:4000`) | Base URL of the backend. Must be set to your deployed backend URL in any non-local environment |

## Running locally

Backend and frontend are started independently, in two terminals:

```bash
# Terminal 1 — backend (http://localhost:4000)
cd backend
npm run dev

# Terminal 2 — frontend (http://localhost:5173)
cd frontend
npm run dev
```

Other available scripts:

| Location | Script | Purpose |
| --- | --- | --- |
| `backend` | `npm start` | Run the server without file-watching (production-style) |
| `frontend` | `npm run build` | Production build to `frontend/dist` |
| `frontend` | `npm run preview` | Preview the production build locally |
| `frontend` | `npm run lint` | Oxlint |

Once both are running, open `http://localhost:5173` to sign up a manager
account, or `http://localhost:5173/play/<id>` with a tournament's 6-digit ID
to view the public clock.

## Deployment

The repo is set up for a split deployment — a static frontend and a
long-running backend process, which is a natural fit for the Socket.IO
server:

- **Frontend → Vercel.** `frontend/vercel.json` rewrites all paths to
  `index.html` so client-side routing works on refresh/deep links. Import
  the GitHub repo into Vercel with `frontend` as the project root, and set
  `VITE_SERVER_URL` to your deployed backend's URL in the Vercel project's
  environment variables.
- **Backend → Render (or any Node host).** Set the environment variables
  above in the hosting provider's dashboard, with `CLIENT_ORIGIN` pointing
  at your deployed frontend URL(s) and `MONGO_URI` pointing at your
  database. If you enable Google sign-in in production, set
  `GOOGLE_CALLBACK_URL` explicitly (or `NODE_ENV=production`, which falls
  back to the production callback URL hardcoded in `googleAuth.js`).
- **GitHub.** Connecting the repo to Vercel/Render directly gives you
  auto-deploy on every push to the default branch, without any extra CI
  configuration in this repo.

## Known limitations

- **Manager accounts are not persisted.** Usernames/passwords (and
  Google-linked profiles) live in an in-memory registry and are wiped on
  every server restart or redeploy — anyone with an account will need to
  sign up again. Tournaments, templates, history, and the players
  directory are all stored in MongoDB and are unaffected; they simply
  become reachable again under that same username once it's recreated.

## Usage guide

### Tournament managers / floor staff

1. **Sign up or log in** at `/manager/login`.
2. **Create a tournament** from the dashboard — either start from scratch
   or launch a saved template — setting the starting stack, blind
   structure, re-buy/add-on rules, and prize pool configuration.
3. Share the tournament's 6-digit ID with players (or the
   `/play/:tournamentId` link).
4. Run the tournament from its manager page, organized into tabs:
   - **Live Clock** — start/pause/reset/skip/previous level, insert an
     ad-hoc break, and the **Clock Display Settings** panel to control
     exactly what players see.
   - **Players** — search, quick/named add, eliminate/reinstate/delete,
     record re-buys and add-ons.
   - **Blind Structure** — edit levels/breaks live.
   - **Prize Pool** — buy-in/re-buy/add-on amounts and payout
     configuration.
   - **Settings** — tournament configuration summary, floor manager
     (co-admin) invites, and ending the tournament.
5. Once a tournament ends, its full report is available under **History**.

### Players

1. Go to the app's home page and enter the 6-digit tournament ID, or open
   the `/play/:tournamentId` link shared by the manager directly.
2. Watch the live countdown, current/next blinds, and whichever stats the
   manager has enabled.
3. Tap **Levels** to see the full blind structure with the current level
   highlighted, or **Prizes** to see the live payout breakdown — both open
   as a dismissible modal (close button, click outside, or <kbd>Esc</kbd>).

## Screenshots

Real captures from a local run, under [`docs/screenshots/`](docs/screenshots).

| | |
| --- | --- |
| ![Join screen](docs/screenshots/join-screen.jpg) Join a tournament with a 6-digit PIN | ![Manager login](docs/screenshots/manager-login.jpg) Manager sign-in / sign-up |
| ![Tournament setup](docs/screenshots/tournament-setup.jpg) Setting up blinds, buy-in, and starting stack | ![Manager Live Clock tab](docs/screenshots/live-clock-manager.jpg) Running the clock, with live player/entry/prize stats |
| ![Clock Display Settings panel](docs/screenshots/clock-display-settings.jpg) Toggling what the player clock screen shows | ![Public player clock view](docs/screenshots/player-clock-view.jpg) The public player-facing clock |
| ![Hebrew RTL layout](docs/screenshots/rtl-hebrew-view.jpg) The same clock view in Hebrew (RTL) | ![Searching the Players tab and recording a re-buy](docs/screenshots/players-search-rebuy.gif) Finding a player and recording a re-buy |
