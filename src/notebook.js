// src/notebook.js — renders .ipynb JSON into a GOLD DIGGER styled HTML page.
// Markdown cells -> marked. Code cells -> highlighted client-side via highlight.js CDN.
// Outputs: images (base64 PNG/JPEG -> <img>), text streams, errors, HTML tables.
const { marked } = require("marked");

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const stripAnsi = (s) => String(s).replace(/\u001b\[[0-9;]*m/g, "");

const joinSrc = (src) => (Array.isArray(src) ? src.join("") : src || "");

function renderOutput(o) {
  if (!o) return "";
  if (o.output_type === "stream") {
    return `<pre class="nb-stream">${esc(stripAnsi(joinSrc(o.text)))}</pre>`;
  }
  if (o.output_type === "error") {
    return `<pre class="nb-error">${esc(stripAnsi((o.traceback || []).join("\n")))}</pre>`;
  }
  const data = o.data || {};
  if (data["image/png"]) {
    const b64 = Array.isArray(data["image/png"]) ? data["image/png"].join("") : data["image/png"];
    return `<div class="nb-img"><img src="data:image/png;base64,${b64.replace(/\n/g, "")}" alt="chart output"/></div>`;
  }
  if (data["image/jpeg"]) {
    const b64 = Array.isArray(data["image/jpeg"]) ? data["image/jpeg"].join("") : data["image/jpeg"];
    return `<div class="nb-img"><img src="data:image/jpeg;base64,${b64.replace(/\n/g, "")}" alt="chart output"/></div>`;
  }
  if (data["text/html"]) {
    // pandas DataFrames render as HTML tables — wrap for scroll
    return `<div class="nb-table">${joinSrc(data["text/html"])}</div>`;
  }
  if (data["text/plain"]) {
    return `<pre class="nb-result">${esc(joinSrc(data["text/plain"]))}</pre>`;
  }
  return "";
}

function renderCell(cell, idx) {
  if (cell.cell_type === "markdown") {
    return `<div class="nb-md">${marked.parse(joinSrc(cell.source))}</div>`;
  }
  if (cell.cell_type === "code") {
    const src = joinSrc(cell.source);
    if (!src.trim()) return "";
    const n = cell.execution_count != null ? cell.execution_count : "&nbsp;";
    const outputs = (cell.outputs || []).map(renderOutput).join("");
    return `<div class="nb-code">
  <div class="nb-code-head"><span class="nb-count">IN [${n}]</span></div>
  <pre><code class="language-python">${esc(src)}</code></pre>
  ${outputs ? `<div class="nb-outputs">${outputs}</div>` : ""}
</div>`;
  }
  return "";
}

const THEME = `
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#050505;color:#fff;font-family:'JetBrains Mono',monospace;line-height:1.65;-webkit-font-smoothing:antialiased}
  .font-display{font-family:'Unbounded',sans-serif}
  ::selection{background:#e8ff00;color:#000}
  ::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-track{background:#050505}::-webkit-scrollbar-thumb{background:#e8ff00;border:2px solid #050505}
  a{color:#00f0ff;text-decoration:none}a:hover{color:#e8ff00}
  .wrap{max-width:980px;margin:0 auto;padding:48px 24px 120px}
  .topbar{display:flex;justify-content:space-between;align-items:center;padding:20px 24px;border-bottom:2px solid rgba(255,255,255,.1);position:sticky;top:0;background:#050505ee;backdrop-filter:blur(8px);z-index:50}
  .topbar a.logo{font-family:'Unbounded';font-weight:900;color:#fff;font-size:18px;letter-spacing:-1px}
  .topbar a.logo span{color:#e8ff00}
  .crumb{font-size:11px;text-transform:uppercase;letter-spacing:.25em;color:#a0a0a0}
  h1.page{font-family:'Unbounded';font-weight:900;text-transform:uppercase;letter-spacing:-2px;line-height:1;font-size:clamp(2rem,6vw,4rem);margin:32px 0 12px}
  .accent{color:#e8ff00}.pink{color:#ff007f}.cyan{color:#00f0ff}
  .meta{font-size:12px;color:#a0a0a0;text-transform:uppercase;letter-spacing:.2em;margin-bottom:40px}
  .btn{display:inline-block;border:2px solid #fff;background:#ff007f;color:#000;font-family:'Unbounded';font-weight:800;text-transform:uppercase;font-size:13px;letter-spacing:.05em;padding:14px 22px;box-shadow:8px 8px 0 #e8ff00;transition:transform .15s}
  .btn:hover{transform:translate(-2px,-2px);box-shadow:10px 10px 0 #e8ff00;color:#000}
  .card{display:block;border:2px solid rgba(255,255,255,.15);background:#111;padding:28px;margin-bottom:20px;transition:border-color .2s,box-shadow .2s,transform .2s;color:#fff}
  .card:hover{border-color:#fff;box-shadow:10px 10px 0 var(--c,#e8ff00);transform:translate(-3px,-3px);color:#fff}
  .card .id{font-family:'Unbounded';font-weight:900;font-size:26px;color:var(--c,#e8ff00)}
  .card h3{font-family:'Unbounded';font-weight:700;text-transform:uppercase;font-size:19px;margin:10px 0 6px}
  .card p{font-size:13px;color:#a0a0a0}
  .card .go{margin-top:14px;font-size:11px;text-transform:uppercase;letter-spacing:.25em;color:#a0a0a0}
  .card .go b{color:var(--c,#e8ff00);font-weight:400}
  /* notebook cells */
  .nb-md{margin:34px 0;font-size:15px;color:#d6dbe4}
  .nb-md h1,.nb-md h2,.nb-md h3{font-family:'Unbounded';text-transform:uppercase;letter-spacing:-1px;color:#fff;margin:34px 0 14px;line-height:1.15}
  .nb-md h1{font-size:30px}.nb-md h2{font-size:23px}.nb-md h3{font-size:18px;color:#e8ff00}
  .nb-md p{margin:12px 0}.nb-md ul,.nb-md ol{margin:12px 0 12px 22px}
  .nb-md code{background:#161b26;color:#e8ff00;padding:2px 6px;font-size:13px}
  .nb-md strong{color:#e8ff00}
  .nb-code{border:2px solid rgba(255,255,255,.12);margin:26px 0;background:#0b0e14}
  .nb-code-head{padding:8px 14px;border-bottom:1px solid rgba(255,255,255,.08)}
  .nb-count{font-size:10px;letter-spacing:.25em;color:#ff007f}
  .nb-code pre{padding:18px;overflow-x:auto;font-size:13.5px}
  .nb-code pre code{background:transparent!important;font-family:'JetBrains Mono',monospace}
  .nb-outputs{border-top:1px solid rgba(255,255,255,.08);padding:16px;background:#0d1118}
  .nb-stream,.nb-result{font-size:12.5px;color:#a0d0a0;overflow-x:auto;white-space:pre-wrap}
  .nb-result{color:#d6dbe4}
  .nb-error{font-size:12.5px;color:#ff6b81;overflow-x:auto;white-space:pre-wrap}
  .nb-img{margin:10px 0;text-align:center}
  .nb-img img{max-width:100%;border:2px solid rgba(255,255,255,.12)}
  .nb-table{overflow-x:auto;font-size:12px}
  .nb-table table{border-collapse:collapse;margin:8px 0}
  .nb-table th,.nb-table td{border:1px solid rgba(255,255,255,.15);padding:5px 10px;color:#d6dbe4}
  .nb-table th{background:#161b26;color:#e8ff00}
  .grain{position:fixed;inset:0;z-index:80;pointer-events:none;opacity:.05;background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
`;

const HEAD = (title) => `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@400;700;800;900&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/tokyo-night-dark.min.css">
<style>${THEME}</style></head><body><div class="grain"></div>`;

const TOPBAR = (crumb) => `<div class="topbar">
<a class="logo" href="/">GD<span>★</span></a>
<span class="crumb">${crumb}</span></div>`;

const HLJS = `<script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"></script>
<script>hljs.highlightAll();</script>`;

// Page: rendered notebook
function notebookPage({ projectTitle, slug, nbPath, nb }) {
  const name = nbPath.split("/").pop().replace(/\.ipynb$/, "").replace(/[_-]/g, " ");
  const cells = (nb.cells || []).map(renderCell).join("\n");
  const lang = nb?.metadata?.kernelspec?.display_name || "Python";
  return `${HEAD(name + " — " + projectTitle)}
${TOPBAR(`<a href="/p/${slug}">← back to ${esc(projectTitle)}</a>`)}
<div class="wrap">
  <h1 class="page">${esc(name)}</h1>
  <p class="meta">${esc(lang)} notebook · rendered live from github · no login, no bullshit</p>
  <a class="btn" href="/p/${slug}/download?path=${encodeURIComponent(nbPath)}">↓ download .ipynb</a>
  <div style="margin-top:48px">${cells}</div>
  <p class="meta" style="margin-top:80px">© 2026 gold digger — kartikeya singh</p>
</div>${HLJS}</body></html>`;
}

// Page: project hub listing notebooks
function projectHubPage({ p, repo, readmeHtml, notebooks }) {
  const colors = ["#E8FF00", "#FF007F", "#00F0FF"];
  const cards = notebooks
    .map((path, i) => {
      const name = path.split("/").pop().replace(/\.ipynb$/, "").replace(/[_-]/g, " ");
      const dir = path.includes("/") ? path.split("/").slice(0, -1).join(" / ") : "root";
      return `<a class="card" style="--c:${colors[i % 3]}" href="/p/${p.slug}/nb?path=${encodeURIComponent(path)}">
  <span class="id">NB-${String(i + 1).padStart(2, "0")}</span>
  <h3>${esc(name)}</h3>
  <p>${esc(dir)}</p>
  <div class="go">open the full documented build <b>→</b></div>
</a>`;
    })
    .join("\n");
  return `${HEAD(p.title)}
${TOPBAR(`<a href="/">← gold digger</a>`)}
<div class="wrap">
  <h1 class="page">${esc(p.title)}</h1>
  <p class="meta">${esc(repo.language || "")} · updated ${new Date(repo.updated_at).toLocaleDateString()} · <a href="${repo.url}">github (if you must)</a></p>
  ${notebooks.length ? `<p class="meta" style="color:#e8ff00">the lab notebooks /// pick your poison</p>${cards}` : ""}
  ${readmeHtml ? `<div class="nb-md" style="margin-top:60px;border-top:2px solid rgba(255,255,255,.1);padding-top:40px">${readmeHtml}</div>` : ""}
  <p class="meta" style="margin-top:80px">© 2026 gold digger — kartikeya singh</p>
</div></body></html>`;
}

module.exports = { notebookPage, projectHubPage };
