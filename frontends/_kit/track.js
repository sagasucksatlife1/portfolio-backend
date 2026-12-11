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
  const esc = (t) => String(t ?? "").replace(/[<>&"]/g, "");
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
  .ks-card.modal{right:auto;bottom:auto;left:50%;top:50%;transform:translate(-50%,-44%);width:min(420px,calc(100vw - 32px));padding:28px;border-color:#e8ff00;box-shadow:14px 14px 0 #ff007f}
  .ks-card.modal.on{transform:translate(-50%,-50%)}
  .ks-card.modal h4{font-size:22px}
  .ks-bg{position:fixed;inset:0;z-index:9998;background:#000b;backdrop-filter:blur(6px);opacity:0;transition:opacity .35s}
  .ks-bg.on{opacity:1}
  .ks-pill{color:#e8ff00!important}
  .ks-card h4{font:800 17px/1.2 Unbounded,sans-serif;margin:0 0 6px;color:#fff}
  .ks-card p{margin:0 0 14px;color:#9a9a9a;font-size:12px}
  .ks-card input{width:100%;box-sizing:border-box;background:#111;border:1px solid #2a2a2a;color:#fff;padding:10px 12px;margin-bottom:8px;font:inherit;outline:none}
  .ks-card input:focus{border-color:#e8ff00}
  .ks-card .row{display:flex;gap:8px;margin-top:6px}
  .ks-card button{flex:1;font:600 11px/1 "JetBrains Mono",monospace;letter-spacing:.18em;text-transform:uppercase;padding:12px;cursor:pointer;border:1px solid #2a2a2a;background:transparent;color:#ccc}
  .ks-card button.go{background:#e8ff00;color:#000;border-color:#e8ff00}
  .ks-card .err{color:#ff3b5c;font-size:12px;min-height:16px}
  .ks-card .x{position:absolute;top:10px;right:12px;flex:none;border:0;padding:4px;color:#666;font-size:16px}`;
  let styled = false;
  function card(modal) {
    if (document.querySelector(".ks-card")) return;
    if (!styled) { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); styled = true; }
    let bg = null;
    if (modal) { bg = document.createElement("div"); bg.className = "ks-bg"; document.body.appendChild(bg); requestAnimationFrame(() => bg.classList.add("on")); }
    const d = document.createElement("div"); d.className = "ks-card" + (modal ? " modal" : ""); d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Say hi");
    if (v && v.name) {
      d.innerHTML = `<button class="x" aria-label="Close">×</button><h4>Signed in as ${esc(v.name)}</h4><p>${v.org ? esc(v.org) + ". " : ""}Thanks for stopping by.</p><div class="row"><button type="button" class="skip">Close</button><button type="button" class="out">Sign out</button></div>`;
      document.body.appendChild(d); requestAnimationFrame(() => d.classList.add("on"));
      const c2 = () => { d.classList.remove("on"); if (bg) { bg.classList.remove("on"); setTimeout(() => bg.remove(), 400); } setTimeout(() => d.remove(), 500); };
      d.querySelector(".x").onclick = d.querySelector(".skip").onclick = c2; if (bg) bg.onclick = c2;
      d.querySelector(".out").onclick = () => { v = { token: v.token }; ls.set(KEY, v); ls.set(DISMISS, Date.now()); paint(); c2(); };
      return;
    }
    d.innerHTML = `<button class="x" aria-label="Close">×</button><h4>Who's visiting?</h4><p>I like knowing who reads this. Leave your name and you'll be on my list. It's optional.</p>
      <form><input name="name" placeholder="Your name" autocomplete="name" required><input name="email" type="email" placeholder="Email" autocomplete="email" required>
      <input name="org" placeholder="Company / university (optional)" autocomplete="organization"><div class="err"></div>
      <div class="row"><button type="button" class="skip">Just browsing</button><button class="go">Say hi →</button></div></form>`;
    document.body.appendChild(d); requestAnimationFrame(() => d.classList.add("on"));
    const close = () => { if (!(v && v.name)) ls.set(DISMISS, Date.now()); d.classList.remove("on"); if (bg) { bg.classList.remove("on"); setTimeout(() => bg.remove(), 400); bg.onclick = null; } setTimeout(() => d.remove(), 500); };
    if (bg) bg.onclick = close;
    d.querySelector(".x").onclick = d.querySelector(".skip").onclick = close;
    d.querySelector("form").onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target), err = d.querySelector(".err");
      try {
        const r = await post("/api/visit/login", { name: f.get("name"), email: f.get("email"), org: f.get("org"), token: v && v.token });
        if (r.error) { err.textContent = r.error; return; }
        v = r; ls.set(KEY, r); paint();
        d.innerHTML = `<h4>Thanks, ${esc(r.name)} 👋</h4><p>Good to have you here.</p>`; setTimeout(close, 1800);
      } catch { err.textContent = "Couldn't reach the server. Try again later."; }
    };
  }
  // "sign in" buttons: any [data-ks-signin]; pages with a .kbar and none get one added.
  function paint() {
    document.querySelectorAll("[data-ks-signin]").forEach((b) => {
      if (!b.dataset.label) b.dataset.label = b.textContent;
      b.textContent = v && v.name ? (b.classList.contains("btn") ? `signed in as ${v.name} ✓` : `hi, ${String(v.name).split(" ")[0].toLowerCase()}`) : b.dataset.label;
    });
    dispatchEvent(new CustomEvent("ks:visitor", { detail: v }));
  }
  function wire() {
    const bar = document.querySelector(".kbar");
    if (bar && !document.querySelector("[data-ks-signin]")) {
      const a = document.createElement("a"); a.href = "#signin"; a.className = "ks-pill"; a.setAttribute("data-ks-signin", ""); a.textContent = "sign in";
      const last = bar.lastElementChild; const box = document.createElement("span"); box.style.cssText = "display:flex;gap:clamp(14px,3vw,30px);align-items:center";
      if (last) { bar.replaceChild(box, last); box.append(last, a); } else bar.appendChild(a);
    }
    document.querySelectorAll("[data-ks-signin]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); card(true); }));
    paint();
    if (location.hash === "#signin") { history.replaceState(null, "", location.pathname + location.search); card(true); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();
  const dismissed = ls.get(DISMISS);
  const signedIn = v && v.name;
  // Ask politely: after 15s on the first page, at most once a week if dismissed.
  if (!signedIn && (!dismissed || Date.now() - dismissed > 7 * 864e5)) setTimeout(() => { if (!(v && v.name)) card(false); }, 15000);
  window.ksSayHi = () => card(true); // e.g. <a onclick="ksSayHi()">
})();
