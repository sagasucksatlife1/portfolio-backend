// src/github.js — single source of truth: GitHub. With in-memory cache so you don't get rate-limited.
const fetch = require("node-fetch");

const GH_USER = process.env.GH_USER || "sagasucksatlife1";
const GH_TOKEN = process.env.GH_TOKEN || ""; // optional: raises rate limit 60/hr -> 5000/hr
const CACHE_TTL = (process.env.CACHE_TTL_MIN ? +process.env.CACHE_TTL_MIN : 10) * 60 * 1000;

const cache = new Map(); // key -> { at, data }

function headers() {
  const h = { "User-Agent": "kartik-portfolio", Accept: "application/vnd.github+json" };
  if (GH_TOKEN) h.Authorization = `Bearer ${GH_TOKEN}`;
  return h;
}

async function gh(path, raw = false) {
  const key = (raw ? "raw:" : "") + path;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;

  const res = await fetch(`https://api.github.com${path}`, {
    headers: raw
      ? { ...headers(), Accept: "application/vnd.github.raw+json" }
      : headers(),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}`);
  const data = raw ? await res.text() : await res.json();
  cache.set(key, { at: Date.now(), data });
  return data;
}

// ---- public API ----

async function listRepos() {
  const repos = await gh(`/users/${GH_USER}/repos?per_page=100&sort=updated`);
  return (repos || [])
    .filter((r) => !r.fork)
    .map((r) => ({
      slug: r.name.toLowerCase(),
      name: r.name,
      description: r.description,
      url: r.html_url,
      language: r.language,
      stars: r.stargazers_count,
      topics: r.topics || [],
      updated_at: r.updated_at,
      default_branch: r.default_branch,
    }));
}

async function getRepo(name) {
  const r = await gh(`/repos/${GH_USER}/${name}`);
  if (!r) return null;
  return {
    slug: r.name.toLowerCase(),
    name: r.name,
    description: r.description,
    url: r.html_url,
    language: r.language,
    stars: r.stargazers_count,
    topics: r.topics || [],
    updated_at: r.updated_at,
    created_at: r.created_at,
    default_branch: r.default_branch,
    size_kb: r.size,
  };
}

async function getReadme(name) {
  return gh(`/repos/${GH_USER}/${name}/readme`, true); // raw markdown or null
}

async function getTree(name, branch) {
  const t = await gh(`/repos/${GH_USER}/${name}/git/trees/${branch}?recursive=1`);
  if (!t) return [];
  return t.tree.map((n) => ({ path: n.path, type: n.type, size: n.size }));
}

async function getFile(name, filePath) {
  return gh(`/repos/${GH_USER}/${name}/contents/${filePath}`, true); // raw file content
}

async function getLanguages(name) {
  return (await gh(`/repos/${GH_USER}/${name}/languages`)) || {};
}

module.exports = { listRepos, getRepo, getReadme, getTree, getFile, getLanguages, GH_USER };
