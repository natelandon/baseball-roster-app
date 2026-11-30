# ⚾ Lineup Card: Live MLB Rosters

**Every MLB club's active roster, pulled live from MLB's Stats API.** You pick a team, scan the roster grouped by position, then open any player for their bio and year-by-year stats.

**Live demo: [baseball-roster-app.vercel.app](https://baseball-roster-app.vercel.app)**

The UI is styled like a manager's lineup card and a ballpark scoreboard. It's built with React 19 and TypeScript on the front end, with a hardened Express 5 API in front of the MLB data.

![Division scoreboard for choosing a club (dark mode)](docs/screenshots/teams.png)

| Roster (light mode) | Player card (dark mode) |
| --- | --- |
| ![San Francisco Giants active roster grouped by position](docs/screenshots/roster.png) | ![Player card with bio and year-by-year pitching stats](docs/screenshots/player.png) |

<p align="center"><img src="docs/screenshots/mobile.png" width="300" alt="Roster view on a 390px-wide phone screen"></p>

## Features

- **All 30 clubs on division "scoreboards".** Selecting a club loads its active roster grouped into pitchers, catchers, infielders, outfielders and DH.
- **Instant filtering** by name (accent-insensitive), jersey number, position, or position group.
- **Player cards** show a headshot, bio, and year-by-year hitting or pitching lines. Pitchers see pitching first and position players see hitting first.
- **Shareable URLs.** `?team=137&player=605288` deep-links straight to a player card, and the browser's Back button works as expected.
- **Light and dark themes**, following the OS setting.

## Architecture

```
┌──────────────────────┐   /api/*    ┌──────────────────────────┐   HTTPS   ┌───────────────────┐
│ client/ (Vite)       │ ──────────▶ │ server/ (Express 5)      │ ────────▶ │ statsapi.mlb.com  │
│ React 19 + TS        │             │ validate → cache → map   │           │ (no key required) │
│ TanStack Query       │ ◀────────── │ Helmet, CORS, rate limit │ ◀──────── │                   │
└──────────────────────┘   JSON DTOs └──────────────────────────┘           └───────────────────┘
```

- **The browser never calls MLB directly.** The Express server is the only thing that talks to StatsAPI. Its upstream origin is a constant, so user input can't redirect it anywhere else (no SSRF).
- **Caching.** An in-memory TTL cache sits in front of every upstream call: teams for 12 h, rosters for 30 min, players for 1 h. It merges concurrent identical requests into one upstream call, caps its size, and serves stale data if MLB is briefly down. `Cache-Control` headers let the browser cache too.
- **Response mapping.** Upstream JSON is validated with [zod](https://zod.dev) and mapped to the app's own small response types. Only allow-listed fields and stats reach the client.
- **Production.** The server also serves the built client, so production runs as a single process.

| Endpoint | Description |
| --- | --- |
| `GET /api/teams` | All active MLB clubs, sorted by division |
| `GET /api/teams/:teamId/roster` | A club's active roster (`teamId` must be one of the 30 clubs) |
| `GET /api/players/:playerId` | Player bio + year-by-year hitting and pitching |
| `GET /api/health` | Liveness check |

## Running locally

Requires **Node.js 20.19+** (22 LTS recommended). No database or API key is needed.

```bash
git clone https://github.com/natelandon/baseball-roster-app.git
cd baseball-roster-app
npm install
npm run dev
```

The app runs at **http://localhost:5173**. The Vite dev server proxies `/api` to the Express server on port 4000.

Production-style run (one process serving both the API and the built UI on http://localhost:4000):

```bash
npm run build
npm start
```

### Deploying to Vercel

[`vercel.json`](vercel.json) is set up so `vercel deploy` just works:

- The client builds to Vercel's CDN, and `/api/*` is rewritten to the Express app, which runs as one serverless function ([`api/index.ts`](api/index.ts)).
- Static responses get the same CSP and HSTS headers as the API.
- API responses carry `s-maxage`, so Vercel's CDN serves repeat requests. The in-memory cache is per instance, so the CDN is what keeps MLB request volume low.
- The function trusts one proxy hop, so rate limiting keys on the real client IP.

Optional configuration: copy [`.env.example`](.env.example) to `server/.env`. It covers `PORT`, `CORS_ORIGINS`, `TRUST_PROXY` and `RATE_LIMIT_PER_MINUTE`. Every setting has a safe default and is validated at startup.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) + client (Vite HMR) together |
| `npm test` | Server tests (Vitest + Supertest) and client tests (Vitest + Testing Library) |
| `npm run typecheck` / `npm run lint` | Strict TypeScript, ESLint with `jsx-a11y` strict rules |
| `npm run build` | Type-checks and builds both workspaces |

CI runs `npm audit --audit-level=high`, typecheck, lint, tests and build on every PR.

## Security

This is a 2026 rewrite of a 2020 MERN learning project. The rewrite included a security audit:

| Area | What was found | What it does now |
| --- | --- | --- |
| Dependencies | React 16 / CRA 3, axios 0.19 and many known advisories | All current majors (React 19, Vite 8, Express 5, TS 5.9); `npm audit` reports **0 vulnerabilities**. CI fails on high/critical advisories, and Dependabot is configured. |
| Secrets | Full git history (all branches) scanned; only `mongodb://localhost` (no credentials) | No credentials in code. Config comes from env vars validated with zod, and `.env` is git-ignored. |
| Input validation / injection | `req.body` passed straight to Mongoose `find`/`update` (operator injection, mass assignment) | The database is gone. Route params must match `^[1-9]\d{0,7}$` and the team ID must be a real club. Query strings use the simple parser (no nested objects) and are never forwarded. |
| CORS | `cors()` open to every origin | Allow-list from `CORS_ORIGINS`, GET only |
| Headers | None | Helmet with a strict CSP (`default-src 'self'`; images also allowed from `img.mlbstatic.com`), `frame-ancestors 'none'`, HSTS, `nosniff`, no `X-Powered-By` |
| Abuse | No limits | Per-IP rate limit (120 req/min by default, IETF `RateLimit` headers); bounded cache |
| Error leakage | `res.send(err)` returned raw DB errors | Clients get generic JSON errors only; details are logged server-side |
| XSS | n/a | All data is rendered through React (escaped). Lint bans `dangerouslySetInnerHTML`, headshot URLs are built only from numeric IDs, and a test proves HTML in API data renders as text. |

## Accessibility

Built to WCAG 2.1 AA:

- **Contrast.** Every text/background pair meets AA in both themes (lowest is 6.7:1). The palette's ratios are computed rather than eyeballed.
- **Keyboard.** All controls are native (`button`, `select`, radio-group chips, `input type="search"`).
- **Focus.** A 3px focus ring is always visible, in a color that contrasts with each surface. A skip link is included, and focus moves to the main content when the view changes.
- **Player card.** Uses the native `<dialog>`, which provides the focus trap, Esc to close and focus return.
- **Screen readers.**
  - The roster is a real table with a caption, `scope`d headers and position-group header rows.
  - Filter results are announced through a polite live region.
  - Stat abbreviations have expansions.
- **Reduced motion.** Motion only runs when `prefers-reduced-motion: no-preference` is set. Forced-colors mode is supported.

## Data and terms

Roster data and player photos come from MLB's public [Stats API](https://statsapi.mlb.com) and are © MLB Advanced Media, L.P. Per [MLBAM's terms](http://gdx.mlb.com/components/copyright.txt), only individual, non-commercial, non-bulk use is permitted. This is a non-commercial portfolio project. It caches aggressively to keep request volume low and is **not affiliated with or endorsed by MLB**. It uses no team logos.

## Project structure

```
client/          React 19 + TypeScript + Vite
  src/components/  TeamPicker, RosterView, PlayerDialog, StatusMessage
  src/api.ts       Typed fetch + TanStack Query hooks
  src/urlState.ts  URL-backed view state (team/player)
  src/test/        Main UI flows (Testing Library)
server/          Express 5 + TypeScript
  src/app.ts       Security middleware, routes, error handling
  src/mlb/         StatsAPI client, zod schemas, TTL cache
  test/            API route + hardening tests (Supertest)
```
