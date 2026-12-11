// server.js — portfolio backend
// Architecture:
//   /api/*            -> JSON API (your frontends consume this)
//   /p/:slug/         -> serves the custom frontend for that project (from /frontends/<slug>/)
//                        falls back to a default auto-page built from GitHub if none exists
//   /                 -> serves /frontends/landing/ if present, else a JSON index
//
// Everything is pulled LIVE from GitHub (cached 10 min). Push to GitHub -> site updates.

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const { marked } = require("marked");
const gh = require("./src/github");
const { notebookPage, projectHubPage } = require("./src/notebook");
const PROJECTS = require("./projects.config");
const analytics = require("./src/analytics");

const app = express();
app.use(cors());
app.set("trust proxy", true); // Render sits behind a proxy: needed for real IPs + secure cookies

// Visitor tracking + admin analytics (/api/visit/*, /api/admin/*, /admin)
app.use(analytics.router);
app.get(["/admin", "/admin/"], (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.sendFile(path.join(__dirname, "frontends", "admin", "index.html"));
});
// Everyone signs in before seeing anything (admin + the sign-in page's own assets excepted)
app.use(analytics.gate);
const PORT = process.env.PORT || 3000;
const FRONTENDS = path.join(__dirname, "frontends");

const bySlug = (slug) => PROJECTS.find((p) => p.slug === slug);

// Hand-built pages (static: true) have no GitHub repo; give them the same shape the
// landing page expects from GitHub-backed projects.
const staticMeta = (p) => ({
  name: p.title,
  description: p.tagline,
  url: p.repo_url || `/p/${p.slug}/`,
  language: p.tag || null,
  topics: p.tag ? [p.tag] : [],
});
const metaFor = async (p) => (p.static ? staticMeta(p) : gh.getRepo(p.repo).catch(() => null));

// ---------- JSON API ----------

// Health check: hit /api/health to see if the GitHub token is still alive
app.get("/api/health", (req, res) => res.json({ ok: true, github: gh.status() }));

// All curated projects, enriched with live GitHub data
app.get("/api/projects", async (req, res) => {
  try {
    const out = await Promise.all(
      PROJECTS.map(async (p) => {
        const repo = await metaFor(p);
        return { ...p, github: repo, hasCustomFrontend: hasFrontend(p.slug) };
      })
    );
    res.json(out.filter((p) => p.github)); // hide repos that were deleted/renamed/made private
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// Single project: meta + README (raw md AND rendered html) + languages
app.get("/api/projects/:slug", async (req, res) => {
  const p = bySlug(req.params.slug);
  if (!p) return res.status(404).json({ error: "not in projects.config.js" });
  if (p.static) return res.json({ ...p, github: staticMeta(p), page: `/p/${p.slug}/` });
  try {
    const [repo, readme, languages] = await Promise.all([
      gh.getRepo(p.repo),
      gh.getReadme(p.repo),
      gh.getLanguages(p.repo),
    ]);
    if (!repo) return res.status(404).json({ error: `repo ${p.repo} not found on GitHub` });
    res.json({
      ...p,
      github: repo,
      languages,
      readme_md: readme,
      readme_html: readme ? marked.parse(readme) : null,
    });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// Full file tree of the repo
app.get("/api/projects/:slug/tree", async (req, res) => {
  const p = bySlug(req.params.slug);
  if (!p || p.static) return res.status(404).json({ error: "unknown project" });
  try {
    const repo = await gh.getRepo(p.repo);
    if (!repo) return res.status(404).json({ error: "repo not found on GitHub" });
    res.json(await gh.getTree(p.repo, repo.default_branch));
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// Raw file content from the repo (for code display in your frontend)
app.get("/api/projects/:slug/file", async (req, res) => {
  const p = bySlug(req.params.slug);
  if (!p || p.static) return res.status(404).json({ error: "unknown project" });
  const fp = req.query.path;
  if (!fp) return res.status(400).json({ error: "?path= required" });
  try {
    const content = await gh.getFile(p.repo, fp);
    if (content == null) return res.status(404).json({ error: "file not found" });
    res.type("text/plain").send(content);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// ---------- Frontend mounting ----------

// Shared design kit (charts, motion, styles) for the hand-built pages
app.use("/_kit", express.static(path.join(FRONTENDS, "_kit"), { maxAge: "1h" }));

function hasFrontend(slug) {
  return fs.existsSync(path.join(FRONTENDS, slug, "index.html"));
}

// Each project: custom frontend if you've dropped one in /frontends/<slug>/,
// otherwise a clean default page generated from GitHub data.
app.use("/p/:slug", (req, res, next) => {
  const slug = req.params.slug;
  if (!bySlug(slug)) return res.status(404).send("Unknown project");
  if (hasFrontend(slug)) {
    return express.static(path.join(FRONTENDS, slug))(req, res, next);
  }
  next();
});

app.get("/p/:slug", async (req, res) => {
  const p = bySlug(req.params.slug);
  if (!p) return res.status(404).send("Unknown project");
  try {
    const repo = await gh.getRepo(p.repo);
    if (!repo) return res.status(404).send(`Repo ${p.repo} not found on GitHub (renamed, deleted or private?)`);
    const [readme, tree] = await Promise.all([
      gh.getReadme(p.repo),
      gh.getTree(p.repo, repo.default_branch),
    ]);
    const notebooks = tree.filter((n) => n.type === "blob" && n.path.endsWith(".ipynb")).map((n) => n.path);
    res.send(projectHubPage({ p, repo, readmeHtml: readme ? marked.parse(readme) : null, notebooks }));
  } catch (e) {
    res.status(502).send("GitHub fetch failed: " + e.message);
  }
});

// Rendered notebook page: /p/:slug/nb?path=Credit_Risk/credit.ipynb
app.get("/p/:slug/nb", async (req, res) => {
  const p = bySlug(req.params.slug);
  if (!p) return res.status(404).send("Unknown project");
  const nbPath = req.query.path;
  if (!nbPath || !nbPath.endsWith(".ipynb")) return res.status(400).send("?path= must point to a .ipynb");
  try {
    const raw = await gh.getFile(p.repo, nbPath);
    if (raw == null) return res.status(404).send("Notebook not found in repo");
    const nb = JSON.parse(raw);
    res.send(notebookPage({ projectTitle: p.title, slug: p.slug, nbPath, nb }));
  } catch (e) {
    res.status(502).send("Notebook render failed: " + e.message);
  }
});

// Direct .ipynb download: /p/:slug/download?path=...
app.get("/p/:slug/download", async (req, res) => {
  const p = bySlug(req.params.slug);
  if (!p) return res.status(404).send("Unknown project");
  const nbPath = req.query.path;
  if (!nbPath) return res.status(400).send("?path= required");
  try {
    const raw = await gh.getFile(p.repo, nbPath);
    if (raw == null) return res.status(404).send("File not found");
    res.setHeader("Content-Disposition", `attachment; filename="${nbPath.split("/").pop()}"`);
    res.type("application/x-ipynb+json").send(raw);
  } catch (e) {
    res.status(502).send("Download failed: " + e.message);
  }
});

// Visitor sign-in: opens the sign-in window on the landing page
app.get(["/login", "/signin"], (req, res) => res.redirect("/"));

// Landing: serve /frontends/landing if it exists, else JSON index of projects
if (fs.existsSync(path.join(FRONTENDS, "landing"))) {
  app.use("/", express.static(path.join(FRONTENDS, "landing")));
}
app.get("/", async (req, res) => {
  const projects = PROJECTS.map((p) => ({
    title: p.title,
    page: `/p/${p.slug}`,
    api: `/api/projects/${p.slug}`,
  }));
  res.json({ owner: gh.GH_USER, projects, note: "Drop a frontend in /frontends/landing to replace this." });
});

// ---------- default project page (placeholder until your frontend lands) ----------
function defaultProjectPage(p, repo, readme, tree) {
  const files = tree
    .filter((n) => n.type === "blob")
    .map((n) => `<li><code>${n.path}</code></li>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${p.title}</title>
<style>
  body{font-family:ui-monospace,monospace;max-width:880px;margin:40px auto;padding:0 20px;background:#0b0e14;color:#d6dbe4;line-height:1.6}
  a{color:#7aa2f7} h1{color:#fff} code{background:#161b26;padding:2px 6px;border-radius:4px}
  .meta{color:#8a93a6;font-size:14px} .readme{background:#10141d;padding:24px;border-radius:8px;margin-top:24px}
  .readme img{max-width:100%} ul{columns:2}
</style></head><body>
<a href="/">&larr; all projects</a>
<h1>${p.title}</h1>
<p>${p.tagline || repo.description || ""}</p>
<p class="meta">${repo.language || ""} · ★ ${repo.stars} · updated ${new Date(repo.updated_at).toLocaleDateString()} · <a href="${repo.url}">GitHub</a></p>
<div class="readme">${readme ? marked.parse(readme) : "<i>No README yet. Write one — it shows here automatically.</i>"}</div>
<h2>Files (${tree.filter((n) => n.type === "blob").length})</h2>
<ul>${files}</ul>
</body></html>`;
}

app.listen(PORT, () => console.log(`Portfolio backend live on :${PORT}`));
