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

## Deploy (Render)
New Web Service -> connect repo -> build `npm install` -> start `npm start`.
Env vars: `GH_USER=sagasucksatlife1`, `GH_TOKEN=<your token>`.
