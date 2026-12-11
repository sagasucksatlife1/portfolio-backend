// src/analytics.js: visitor sign-in, page-view tracking and the admin dashboard API.
//
// Storage: Upstash Redis over REST when UPSTASH_REDIS_REST_URL/TOKEN (or KV_REST_API_URL/TOKEN)
// are set: the same store GD_NEXUS uses works. Without them it falls back to a JSON file on disk,
// which is fine locally but is WIPED on every Render redeploy, so set Upstash in production.
//
// Env:
//   ADMIN_PASSWORD   required to open /admin
//   SESSION_SECRET   optional; signs tokens/cookies (defaults to ADMIN_PASSWORD)
//   RESEND_API_KEY + NOTIFY_EMAIL   optional; email you on every sign-in and every message (resend.com)
//
// Every page needs a visitor sign-in first (gate below). The visitor cookie is ks_v.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const fetch = require("node-fetch");

const R_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const R_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const SECRET = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || crypto.randomBytes(32).toString("hex");
const MAX_ACTIVITY = 5000;
const DAYS = 30;
const PREFIX = "ks:"; // namespaced so it can share a Redis with GD_NEXUS

/* ------------------------------------------------------------------ storage */
// Minimal Redis-command subset, implemented twice: Upstash REST, and a JSON file.
const FILE = path.join(__dirname, "..", "data", "analytics.json");
let mem = null;
function fileDB() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { mem = {}; }
  return mem;
}
let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFile(FILE, JSON.stringify(mem), () => {});
  }, 500);
}
function runLocal([cmd, key, ...a]) {
  const db = fileDB();
  const h = () => (db[key] = db[key] && typeof db[key] === "object" && !Array.isArray(db[key]) ? db[key] : {});
  switch (cmd) {
    case "GET": return db[key] ?? null;
    case "INCR": db[key] = String(Number(db[key] || 0) + 1); return Number(db[key]);
    case "HSET": { const o = h(); for (let i = 0; i < a.length; i += 2) o[a[i]] = String(a[i + 1]); return 1; }
    case "HSETNX": { const o = h(); if (!(a[0] in o)) o[a[0]] = String(a[1]); return 1; }
    case "HINCRBY": { const o = h(); o[a[0]] = String(Number(o[a[0]] || 0) + Number(a[1])); return Number(o[a[0]]); }
    case "HGETALL": { const o = db[key] || {}; return Object.entries(o).flat(); }
    case "ZADD": { const o = h(); o[a[1]] = Number(a[0]); return 1; }
    case "ZRANGE": { const o = db[key] || {}; return Object.keys(o).sort((x, y) => o[y] - o[x]); } // REV only
    case "SADD": { db[key] = Array.from(new Set([...(db[key] || []), ...a])); return 1; }
    case "SCARD": return (db[key] || []).length;
    case "LPUSH": { db[key] = [...a.reverse(), ...(db[key] || [])]; return db[key].length; }
    case "LTRIM": { db[key] = (db[key] || []).slice(Number(a[0]), Number(a[1]) + 1); return "OK"; }
    case "LRANGE": return (db[key] || []).slice(Number(a[0]), Number(a[1]) + 1);
    default: throw new Error("unsupported " + cmd);
  }
}
const WRITES = new Set(["INCR", "HSET", "HSETNX", "HINCRBY", "ZADD", "SADD", "LPUSH", "LTRIM"]);
async function redis(commands) {
  const cmds = commands.map(([c, k, ...rest]) => [c, PREFIX + k, ...rest.map(String)]);
  if (R_URL && R_TOKEN) {
    const r = await fetch(`${R_URL}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${R_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(cmds),
    });
    if (!r.ok) throw new Error(`storage ${r.status}`);
    return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
  }
  const out = cmds.map(runLocal);
  if (cmds.some((c) => WRITES.has(c[0]))) persist();
  return out;
}
const storageKind = () => (R_URL && R_TOKEN ? "upstash" : "file (resets on redeploy)");

/* ------------------------------------------------------------------ helpers */
const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (s) => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");
function makeToken(obj) { const body = b64(JSON.stringify({ ...obj, iat: Date.now() })); return `${body}.${sign(body)}`; }
function readToken(t) {
  if (typeof t !== "string" || !t.includes(".")) return null;
  const [body, sig] = t.split("."), want = sign(body);
  if (!sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return null; }
}
const clip = (s, n) => String(s ?? "").trim().slice(0, n);
const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function origin(req) {
  const h = req.headers;
  const ip = String(h["cf-connecting-ip"] || h["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  return {
    ip,
    country: clip(h["cf-ipcountry"] || h["x-vercel-ip-country"] || "", 8),
    city: clip(h["x-vercel-ip-city"] || "", 60),
    ua: clip(h["user-agent"], 300),
    referrer: clip(h["referer"], 300),
  };
}
function device(ua) {
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS"
    : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "other";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "other";
  const kind = /Mobi|iPhone|Android(?!.*Tablet)/.test(ua) ? "mobile" : /iPad|Tablet/.test(ua) ? "tablet" : "desktop";
  const bot = /bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua);
  return { os, browser, kind, bot };
}
const toObj = (arr) => { const o = {}; for (let i = 0; i + 1 < (arr || []).length; i += 2) o[arr[i]] = arr[i + 1]; return o; };

/* --------------------------------------------------------- admin session */
const COOKIE = "ks_admin";
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
}
function isAdmin(req) { const t = readToken(cookies(req)[COOKIE]); return !!(t && t.admin && Date.now() - t.iat < 7 * 864e5); }
const attempts = new Map(); // ip -> [timestamps]
function tooMany(ip) {
  const now = Date.now(), a = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60e3);
  attempts.set(ip, a); return a.length >= 8;
}

/* ------------------------------------------------------------ notifications */
// Email you through Resend (free tier is plenty). Without the env vars it only logs.
const escH = (t) => String(t ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
async function notify(subject, lines) {
  const key = process.env.RESEND_API_KEY, to = process.env.NOTIFY_EMAIL;
  console.log(`[notify] ${subject}`);
  if (!key || !to) return;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.NOTIFY_FROM || "kartikeyasingh.in <onboarding@resend.dev>",
        to: to.split(",").map((x) => x.trim()),
        subject,
        html: `<div style="font-family:monospace;font-size:14px;line-height:1.6">${lines.filter(Boolean).map(([k, v]) => `<b>${escH(k)}:</b> ${escH(v).replace(/\n/g, "<br>")}`).join("<br>")}<br><br><a href="https://kartikeyasingh.in/admin">Open the dashboard →</a></div>`,
      }),
    });
    if (!r.ok) console.error("[notify] resend", r.status, await r.text());
  } catch (e) { console.error("[notify]", e.message); }
}

/* --------------------------------------------------------- visitor session */
const VCOOKIE = "ks_v";
function visitor(req) { const t = readToken(cookies(req)[VCOOKIE]); return t && t.vid && t.vid.startsWith("v_") ? t : null; }
function setVisitorCookie(req, res, token) {
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  res.append("Set-Cookie", `${VCOOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 86400}${secure ? "; Secure" : ""}`);
}
// Paths anyone can load without signing in: the sign-in page's own needs, and your admin.
const OPEN = [/^\/api\/visit\//, /^\/api\/admin\//, /^\/admin\/?$/, /^\/api\/health$/, /^\/_kit\//, /^\/favicon\.svg$/, /^\/icons\.svg$/, /^\/robots\.txt$/];
const SIGNIN_PAGE = path.join(__dirname, "..", "frontends", "signin", "index.html");
function gate(req, res, next) {
  if (OPEN.some((re) => re.test(req.path)) || visitor(req)) return next();
  if (req.path.startsWith("/api/")) return res.status(401).json({ error: "sign in first", signin: "/" });
  if (req.method !== "GET" && req.method !== "HEAD") return res.status(401).end();
  res.setHeader("Cache-Control", "no-store");
  res.status(200).sendFile(SIGNIN_PAGE);
}

/* ------------------------------------------------------------------ router */
const r = express.Router();
r.use(express.json({ limit: "8kb" }));
r.use(express.text({ type: "text/plain", limit: "8kb" })); // sendBeacon
const parse = (req) => (typeof req.body === "string" ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : req.body || {});
const fail = (res, e) => { console.error("[analytics]", e.message); res.status(500).json({ error: "analytics unavailable" }); };

// Anonymous visitor id for people who skip sign-in. Signed so nobody can forge someone else's id.
r.post("/api/visit/hello", async (req, res) => {
  try {
    const b = parse(req), old = readToken(b.token), me = visitor(req);
    if (me) return res.json({ token: makeToken({ vid: me.vid, name: me.name }), vid: me.vid, name: me.name });
    if (old && old.vid) return res.json({ token: b.token, vid: old.vid, name: old.name || null });
    const o = origin(req), d = device(o.ua);
    const vid = "a_" + crypto.randomBytes(8).toString("hex"), now = Date.now();
    if (!d.bot) {
      await redis([
        ["HSET", `viewer:${vid}`, "vid", vid, "name", "", "first_seen", now, "last_seen", now, "country", o.country, "city", o.city,
          "ip", o.ip, "ua", o.ua, "os", d.os, "browser", d.browser, "kind", d.kind, "referrer", o.referrer, "anon", 1],
        ["ZADD", "viewers", now, vid],
        ["SADD", `day:${day(now)}:uniq`, vid],
      ]);
    }
    res.json({ token: makeToken({ vid }), vid, name: null });
  } catch (e) { fail(res, e); }
});

// Visitor sign-in: one record per email, so one person on two devices is one row.
r.post("/api/visit/login", async (req, res) => {
  try {
    const b = parse(req);
    const name = clip(b.name, 80), email = clip(b.email, 120).toLowerCase(), org = clip(b.org, 120);
    if (name.length < 2) return res.status(400).json({ error: "Please enter your name." });
    if (!EMAIL.test(email)) return res.status(400).json({ error: "Please enter a valid email." });
    const vid = "v_" + crypto.createHash("sha256").update(email).digest("hex").slice(0, 16);
    const prev = readToken(b.token);
    const o = origin(req), d = device(o.ua), now = Date.now(), key = `viewer:${vid}`;
    // fold the anonymous history from before sign-in into this person's record
    const merge = [];
    if (prev && prev.vid && prev.vid.startsWith("a_")) {
      const [old] = await redis([["HGETALL", `viewer:${prev.vid}`]]);
      const ov = toObj(old);
      if (ov.vid && !ov.merged_into) {
        merge.push(["HINCRBY", key, "views", Number(ov.views || 0)], ["HINCRBY", key, "time_ms", Number(ov.time_ms || 0)],
          ["HSETNX", key, "first_seen", ov.first_seen || now], ["HSET", `viewer:${prev.vid}`, "merged_into", vid]);
      }
    }
    await redis([
      ...merge,
      ["HSETNX", key, "first_seen", now],
      ["HSET", key, "vid", vid, "name", name, "email", email, "org", org, "last_seen", now, "last_login", now, "anon", 0,
        "country", o.country, "city", o.city, "ip", o.ip, "ua", o.ua, "os", d.os, "browser", d.browser, "kind", d.kind, "referrer", o.referrer,
        "was", prev && prev.vid && prev.vid !== vid ? prev.vid : ""],
      ["HINCRBY", key, "logins", 1],
      ["ZADD", "viewers", now, vid],
      ["INCR", "stats:logins"],
      ["INCR", `day:${day(now)}:logins`],
      ["SADD", `day:${day(now)}:uniq`, vid],
      ["LPUSH", "activity", JSON.stringify({ t: now, vid, name, org, type: "login", country: o.country, device: `${d.kind} · ${d.os} · ${d.browser}` })],
      ["LTRIM", "activity", 0, MAX_ACTIVITY - 1],
    ]);
    const msg = clip(b.message, 2000);
    if (msg) await saveMessage({ vid, name, email, org, message: msg, o, d });
    const token = makeToken({ vid, name });
    setVisitorCookie(req, res, token);
    const [rec] = await redis([["HGETALL", key]]); const R = toObj(rec);
    notify(`${Number(R.logins) > 1 ? "Signed in again" : "New sign-in"}: ${name}${org ? ` (${org})` : ""}`, [
      ["Name", name], ["Email", email], org && ["Company", org], msg && ["Message", msg],
      ["From", [o.city, o.country].filter(Boolean).join(", ") || "unknown"], ["Device", `${d.kind} · ${d.os} · ${d.browser}`],
      ["Visits", R.logins], o.referrer && ["Came from", o.referrer],
    ]);
    res.json({ token, vid, name, org });
  } catch (e) { fail(res, e); }
});

async function saveMessage({ vid, name, email, org, message, o, d }) {
  const now = Date.now();
  const m = { t: now, vid, name, email, org, message, country: o.country, city: o.city, device: `${d.kind} · ${d.os} · ${d.browser}` };
  await redis([
    ["LPUSH", "messages", JSON.stringify(m)], ["LTRIM", "messages", 0, 1999], ["INCR", "stats:messages"],
    ["HINCRBY", `viewer:${vid}`, "messages", 1],
    ["LPUSH", "activity", JSON.stringify({ t: now, vid, name, org, type: "message", text: message.slice(0, 140) })],
    ["LTRIM", "activity", 0, MAX_ACTIVITY - 1],
  ]);
}

// "Say hi" form: a message from a signed-in visitor. Lands in /admin → Messages and in your email.
r.post("/api/visit/message", async (req, res) => {
  try {
    const me = visitor(req); if (!me) return res.status(401).json({ error: "Please sign in first." });
    const message = clip(parse(req).message, 2000);
    if (message.length < 2) return res.status(400).json({ error: "Write something first." });
    const ip = origin(req).ip; if (tooMany("msg:" + ip)) return res.status(429).json({ error: "That's a lot of messages. Try again later." });
    attempts.get("msg:" + ip).push(Date.now());
    const [rec] = await redis([["HGETALL", `viewer:${me.vid}`]]); const v = toObj(rec);
    const o = origin(req), d = device(o.ua);
    await saveMessage({ vid: me.vid, name: v.name || me.name, email: v.email || "", org: v.org || "", message, o, d });
    notify(`New message from ${v.name || me.name}`, [["Name", v.name || me.name], ["Email", v.email], v.org && ["Company", v.org], ["Message", message]]);
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

r.post("/api/visit/logout", (req, res) => { res.append("Set-Cookie", `${VCOOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`); res.json({ ok: true }); });

// Page view, plus time spent on the page the visitor just left (capped at 30 min).
r.post("/api/visit/track", async (req, res) => {
  try {
    const b = parse(req), tok = readToken(b.token);
    if (!tok || !tok.vid) return res.status(401).json({ error: "no visitor" });
    if (device(String(req.headers["user-agent"] || "")).bot) return res.json({ ok: true });
    const vid = tok.vid, now = Date.now(), key = `viewer:${vid}`;
    const cmds = [["HSET", key, "last_seen", now], ["ZADD", "viewers", now, vid]];
    const ms = Math.max(0, Math.min(Number(b.ms) || 0, 30 * 60e3)), prev = clip(b.prev, 200);
    if (ms > 500 && prev) cmds.push(["HINCRBY", key, "time_ms", Math.round(ms)], ["HINCRBY", "page_time", prev, Math.round(ms)]);
    const p = clip(b.path, 200);
    if (p) {
      cmds.push(
        ["HINCRBY", key, "views", 1], ["HINCRBY", "page_views", p, 1], ["INCR", "stats:views"],
        ["INCR", `day:${day(now)}:views`], ["SADD", `day:${day(now)}:uniq`, vid],
        ["LPUSH", "activity", JSON.stringify({ t: now, vid, name: tok.name || "", type: "view", path: p, ref: clip(b.ref, 200) })],
        ["LTRIM", "activity", 0, MAX_ACTIVITY - 1],
      );
      const ref = clip(b.ref, 200);
      if (ref && !/kartikeyasingh\.in|localhost/.test(ref)) { try { cmds.push(["HINCRBY", "referrers", new URL(ref).hostname, 1]); } catch {} }
    }
    await redis(cmds);
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

// ---- admin ----
r.post("/api/admin/login", (req, res) => {
  const want = process.env.ADMIN_PASSWORD;
  if (!want) return res.status(503).json({ error: "ADMIN_PASSWORD is not set on the server." });
  const ip = origin(req).ip;
  if (tooMany(ip)) return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
  const got = String(parse(req).password || "");
  const hsh = (s) => crypto.createHash("sha256").update(s).digest();
  if (!crypto.timingSafeEqual(hsh(got), hsh(want))) { attempts.get(ip).push(Date.now()); return res.status(401).json({ error: "Wrong password." }); }
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  res.setHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(makeToken({ admin: true }))}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${7 * 86400}${secure ? "; Secure" : ""}`);
  res.json({ ok: true });
});
r.post("/api/admin/logout", (req, res) => { res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`); res.json({ ok: true }); });
r.get("/api/admin/me", (req, res) => res.json({ admin: isAdmin(req), configured: !!process.env.ADMIN_PASSWORD, storage: storageKind() }));

r.get("/api/admin/data", async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "not signed in" });
  try {
    const [vids, views, logins, pv, pt, act, refs, msgs] = await redis([
      ["ZRANGE", "viewers", 0, -1, "REV"], ["GET", "stats:views"], ["GET", "stats:logins"],
      ["HGETALL", "page_views"], ["HGETALL", "page_time"], ["LRANGE", "activity", 0, 499], ["HGETALL", "referrers"],
      ["LRANGE", "messages", 0, 1999],
    ]);
    const list = (vids || []).slice(0, 2000);
    const viewers = list.length ? (await redis(list.map((v) => ["HGETALL", `viewer:${v}`]))).map(toObj).filter((v) => v.vid && !v.merged_into) : [];
    for (const v of viewers) for (const k of ["first_seen", "last_seen", "last_login", "logins", "views", "time_ms", "messages"]) v[k] = Number(v[k] || 0);
    const dates = []; for (let i = DAYS - 1; i >= 0; i--) dates.push(day(Date.now() - i * 864e5));
    const per = await redis(dates.flatMap((d) => [["GET", `day:${d}:views`], ["GET", `day:${d}:logins`], ["SCARD", `day:${d}:uniq`]]));
    const daily = dates.map((d, i) => ({ date: d, views: Number(per[3 * i] || 0), logins: Number(per[3 * i + 1] || 0), unique: Number(per[3 * i + 2] || 0) }));
    const P = toObj(pv), T = toObj(pt);
    const pages = Object.keys({ ...P, ...T }).map((p) => ({ path: p, views: Number(P[p] || 0), time_ms: Number(T[p] || 0) })).sort((a, b) => b.views - a.views);
    const R = toObj(refs);
    res.json({
      generated_at: Date.now(), storage: storageKind(),
      totals: { viewers: viewers.length, signed_in: viewers.filter((v) => v.email).length, views: Number(views || 0), logins: Number(logins || 0) },
      viewers, pages, daily,
      referrers: Object.entries(R).map(([host, n]) => ({ host, n: Number(n) })).sort((a, b) => b.n - a.n),
      activity: (act || []).map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean),
      messages: (msgs || []).map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean),
      email_alerts: !!(process.env.RESEND_API_KEY && process.env.NOTIFY_EMAIL),
    });
  } catch (e) { fail(res, e); }
});

module.exports = { router: r, gate, storageKind };
