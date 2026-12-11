/* track.js: page views, time on page, and an optional "who's visiting?" sign-in card.
   Fails open: if the API is down the site works exactly as before. */
(function () {
  if (window.__ksTrack) return; window.__ksTrack = 1;
  if (location.pathname.startsWith("/admin")) return;
  const KEY = "ks.visitor", DISMISS = "ks.dismissed", SEEN = "ks.pages";
  const ls = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const post = (u, d, beacon) => {
    const body = JSON.stringify(d);
    if (beacon && navigator.sendBeacon) return navigator.sendBeacon(u, new Blob([body], { type: "text/plain" }));
    return fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).then((r) => r.json());
  };
  const here = () => location.pathname + location.hash;
  let v = ls.get(KEY), shownAt = Date.now(), current = here();

  async function ensure() {
    if (v && v.token) return v;
    try { v = await post("/api/visit/hello", {}); if (v && v.token) ls.set(KEY, v); } catch {}
    return v;
  }
  async function view(prev, ms) {
    const me = await ensure(); if (!me || !me.token) return;
    post("/api/visit/track", { token: me.token, path: here(), prev, ms, ref: document.referrer }).catch(() => {});
  }
  // Remember the current page so the NEXT page can report time spent here if the leave beacon is lost.
  const LAST = "ks.last";
  const ss = { get: () => { try { return JSON.parse(sessionStorage.getItem(LAST)); } catch { return null; } }, set: (o) => { try { sessionStorage.setItem(LAST, JSON.stringify(o)); } catch {} } };
  let acc = 0; // visible ms accumulated on this page
  function leave() {
    acc += Date.now() - shownAt; shownAt = Date.now();
    ss.set({ path: current, acc, since: 0, sent: false });
    if (!v || !v.token || acc < 800) return;
    if (post("/api/visit/track", { token: v.token, path: "", prev: current, ms: acc }, true)) ss.set({ path: current, acc: 0, since: 0, sent: true });
    acc = 0;
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") leave(); else { shownAt = Date.now(); ss.set({ path: current, acc, since: shownAt, sent: false }); } });
  addEventListener("pagehide", leave);
  // single-page hash/route changes on the landing page
  const onRoute = () => { const p = here(); if (p === current) return; const ms = acc + Date.now() - shownAt; acc = 0; const prev = current; current = p; shownAt = Date.now(); ss.set({ path: current, acc: 0, since: shownAt, sent: false }); view(prev, ms); };
  addEventListener("hashchange", onRoute); addEventListener("popstate", onRoute);
  // time on the previous page = what it had accumulated + (now - when it last became visible)
  const last = ss.get();
  const lastMs = last && !last.sent ? (last.acc || 0) + (last.since ? Date.now() - last.since : 0) : 0;
  if (last && last.path && last.path !== current && lastMs > 800) view(last.path, lastMs); else view(null, 0);
  ss.set({ path: current, acc: 0, since: shownAt, sent: false });

  /* ---------- sign-in card ---------- */
  const pages = (ls.get(SEEN) || 0) + 1; ls.set(SEEN, pages);
  const css = `
  .ks-card{position:fixed;right:20px;bottom:20px;z-index:9999;width:min(360px,calc(100vw - 40px));background:#0b0b0c;color:#eee;border:1px solid #2a2a2a;
    font:13px/1.5 "JetBrains Mono",ui-monospace,monospace;padding:20px;box-shadow:0 30px 60px #000c;transform:translateY(30px);opacity:0;transition:all .45s cubic-bezier(.2,.8,.2,1)}
  .ks-card.on{transform:none;opacity:1}
  .ks-card h4{font:800 17px/1.2 Unbounded,sans-serif;margin:0 0 6px;color:#fff}
  .ks-card p{margin:0 0 14px;color:#9a9a9a;font-size:12px}
  .ks-card input{width:100%;box-sizing:border-box;background:#111;border:1px solid #2a2a2a;color:#fff;padding:10px 12px;margin-bottom:8px;font:inherit;outline:none}
  .ks-card input:focus{border-color:#e8ff00}
  .ks-card .row{display:flex;gap:8px;margin-top:6px}
  .ks-card button{flex:1;font:600 11px/1 "JetBrains Mono",monospace;letter-spacing:.18em;text-transform:uppercase;padding:12px;cursor:pointer;border:1px solid #2a2a2a;background:transparent;color:#ccc}
  .ks-card button.go{background:#e8ff00;color:#000;border-color:#e8ff00}
  .ks-card .err{color:#ff3b5c;font-size:12px;min-height:16px}
  .ks-card .x{position:absolute;top:10px;right:12px;flex:none;border:0;padding:4px;color:#666;font-size:16px}`;
  function card() {
    if (document.querySelector(".ks-card")) return;
    const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    const d = document.createElement("div"); d.className = "ks-card"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Say hi");
    d.innerHTML = `<button class="x" aria-label="Close">×</button><h4>Who's visiting?</h4><p>I like knowing who reads this. Leave your name and you'll be on my list. It's optional.</p>
      <form><input name="name" placeholder="Your name" autocomplete="name" required><input name="email" type="email" placeholder="Email" autocomplete="email" required>
      <input name="org" placeholder="Company / university (optional)" autocomplete="organization"><div class="err"></div>
      <div class="row"><button type="button" class="skip">Just browsing</button><button class="go">Say hi →</button></div></form>`;
    document.body.appendChild(d); requestAnimationFrame(() => d.classList.add("on"));
    const close = () => { ls.set(DISMISS, Date.now()); d.classList.remove("on"); setTimeout(() => d.remove(), 500); };
    d.querySelector(".x").onclick = d.querySelector(".skip").onclick = close;
    d.querySelector("form").onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target), err = d.querySelector(".err");
      try {
        const r = await post("/api/visit/login", { name: f.get("name"), email: f.get("email"), org: f.get("org"), token: v && v.token });
        if (r.error) { err.textContent = r.error; return; }
        v = r; ls.set(KEY, r);
        d.innerHTML = `<h4>Thanks, ${String(r.name).replace(/[<>&]/g, "")} 👋</h4><p>Good to have you here.</p>`; setTimeout(close, 1800);
      } catch { err.textContent = "Couldn't reach the server. Try again later."; }
    };
  }
  const dismissed = ls.get(DISMISS);
  const signedIn = v && v.name;
  // Ask politely: after 12s on a page, from the 2nd page view on, at most once a week if dismissed.
  if (!signedIn && pages >= 2 && (!dismissed || Date.now() - dismissed > 7 * 864e5)) setTimeout(card, 12000);
  window.ksSayHi = card; // e.g. <a onclick="ksSayHi()">
})();
