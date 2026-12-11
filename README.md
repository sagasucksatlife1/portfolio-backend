# Portfolio Backend

Pulls projects LIVE from GitHub. Push to a repo -> site updates. No DB needed.

## Run
```
npm install
GH_TOKEN=ghp_xxx npm start   # token optional but recommended (5000 req/hr vs 60)
```

## Add a project
Edit `projects.config.js`. Add `{ repo, slug, title, tagline }`. Done.

## Plug in a frontend (your part)
- Landing page -> drop files in `frontends/landing/` (needs index.html)
- Per-project frontend -> `frontends/<slug>/` (needs index.html), served at `/p/<slug>/`
- No frontend yet? Backend auto-generates a clean project page from the README + file tree.

## API your frontends consume
- `GET /api/projects` — all projects + live GitHub meta
- `GET /api/projects/:slug` — meta + README (raw md + rendered html) + languages
- `GET /api/projects/:slug/tree` — full file tree
- `GET /api/projects/:slug/file?path=src/x.py` — raw file content (for code display)

## Hand-built feature pages
`static: true` entries in `projects.config.js` don't come from GitHub. Their pages live in
`frontends/<slug>/index.html` and share the chart/motion kit in `frontends/_kit/`:
- `/p/paper-castles/` · `/p/markets-rewritten/` · `/p/what-didnt-work/` (the three theses)
- `/p/rl-trading/` (Project 24) · `/p/strategies/` (Strategy Desk, data in `frontends/strategies/data.js`)

## Visitor analytics + admin
- Every page loads `/_kit/track.js`: page views, time on page, and an optional "who's visiting?" card.
- `/admin`: password-protected dashboard (who signed in, company, device, pages read, live feed).
- Env vars:
  - `ADMIN_PASSWORD` (required for /admin)
  - `SESSION_SECRET` (optional, a long random string; signs cookies and tokens)
  - `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (strongly recommended). Without them,
    analytics go to `data/analytics.json`, which Render wipes on every deploy. The GD_NEXUS
    Upstash store works; keys here are prefixed `ks:`.

## Visitor sign-in, messages, and where the data goes
- Every page asks for a name and email before it opens (the server enforces it; see `gate` in `src/analytics.js`).
  `/admin` and the sign-in page's own files are the only things open without it.
- Sign-ins, page views, and "Say hi" messages are stored in Upstash Redis (keys prefixed `ks:`).
- Read them at `/admin` (password `ADMIN_PASSWORD`). That page also has CSV downloads.
- Email alerts on each sign-in and message: set `RESEND_API_KEY` (from resend.com) and
  `NOTIFY_EMAIL` (where to send them). Optional `NOTIFY_FROM` once you verify a domain on Resend.

## Deploy (Render)
New Web Service -> connect repo -> build `npm install` -> start `npm start`.
Env vars: `GH_USER=sagasucksatlife1`, `GH_TOKEN=<your token>`, plus the analytics vars above.
Check `/api/health` after deploying: `"token":"ok"` means the GitHub token works.
