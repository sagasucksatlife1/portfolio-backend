/* kit.js — tiny chart + motion kit for the hand-built project pages. No dependencies. */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const K = {};
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  K.el = el;
  const $ = (s, r = document) => r.querySelector(s);
  K.$ = $;
  K.$$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- motion ---------- */
  const onView = (node, fn, threshold = 0.25) => {
    if (!("IntersectionObserver" in window)) return fn();
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fn(); io.disconnect(); } }), { threshold });
    io.observe(node);
  };
  K.onView = onView;

  K.reveal = () => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
    K.$$(".rv").forEach((n) => io.observe(n));
  };

  K.count = (node, to, { dur = 1400, dec = 0, pre = "", suf = "" } = {}) => {
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      node.textContent = pre + (to * e).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  K.counters = () => K.$$("[data-count]").forEach((n) => onView(n, () => K.count(n, +n.dataset.count, { dec: +(n.dataset.dec || 0), pre: n.dataset.pre || "", suf: n.dataset.suf || "" })));

  K.progress = () => {
    const bar = document.createElement("div"); bar.className = "kprog"; document.body.appendChild(bar);
    const f = () => { const h = document.documentElement; bar.style.width = (100 * h.scrollTop / (h.scrollHeight - h.clientHeight || 1)) + "%"; };
    addEventListener("scroll", f, { passive: true }); f();
  };

  K.init = () => { K.reveal(); K.counters(); K.progress(); };

  /* ---------- helpers ---------- */
  const nice = (lo, hi, n = 5) => {
    const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || mag * 10;
    const out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(10));
    return out;
  };
  K.nice = nice;
  // draw in real pixels so text stays readable in narrow cards
  const hostW = (host) => Math.max(300, Math.round(host.clientWidth || (host.parentNode && host.parentNode.clientWidth) || 1000));
  const toNum = (x) => (x instanceof Date ? x.getTime() : typeof x === "string" ? Date.parse(x) : x);
  const fmtDate = (t) => { const d = new Date(t); return d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }); };
  K.fmtDate = fmtDate;

  function makeTip(host) {
    host.style.position = "relative";
    const tip = document.createElement("div"); tip.className = "tip"; host.appendChild(tip);
    return {
      show(html, x, y) {
        tip.innerHTML = html; tip.style.opacity = 1;
        const hw = host.clientWidth, tw = tip.offsetWidth;
        tip.style.left = Math.min(Math.max(0, x + 14), hw - tw) + "px"; tip.style.top = Math.max(0, y - 10) + "px";
      },
      hide() { tip.style.opacity = 0; },
    };
  }
  const svgPoint = (svg, evt) => { const p = svg.createSVGPoint(); p.x = evt.clientX; p.y = evt.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };

  function drawIn(path, dur = 1800, delay = 0) {
    const L = path.getTotalLength ? path.getTotalLength() : 0;
    if (!L) return;
    path.style.strokeDasharray = L; path.style.strokeDashoffset = L;
    path.getBoundingClientRect();
    path.style.transition = `stroke-dashoffset ${dur}ms cubic-bezier(.4,.1,.2,1) ${delay}ms`;
    requestAnimationFrame(() => (path.style.strokeDashoffset = 0));
  }
  K.drawIn = drawIn;

  /* ---------- line chart ---------- */
  K.line = function (host, o) {
    host.innerHTML = ""; host.classList.add("chart");
    const W = o.w || hostW(host), H = o.h || 360, m = Object.assign({ t: 16, r: 20, b: 34, l: 56 }, o.m || {});
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none" }, host);
    if (o.aspect !== false) svg.style.aspectRatio = `${W}/${H}`;
    const tip = makeTip(host);
    let api = {};
    function render(series, animate) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      const S = series.map((s) => ({ ...s, X: s.x.map(toNum) }));
      const xs = S.flatMap((s) => s.X), ys = S.flatMap((s) => s.y).filter((v) => v != null && isFinite(v));
      if (!xs.length) xs.push(0, 1);
      if (!ys.length) ys.push(0, 1);
      let x0 = o.xMin ?? Math.min(...xs), x1 = o.xMax ?? Math.max(...xs);
      if (x1 <= x0) x1 = x0 + 1;
      let y0 = o.yMin ?? Math.min(...ys), y1 = o.yMax ?? Math.max(...ys);
      if (y1 <= y0) { y1 = y0 + 1; }
      if (o.yMin == null || o.yMax == null) { const pad = (y1 - y0) * 0.08 || 1; if (o.yMin == null) y0 -= pad; if (o.yMax == null) y1 += pad; }
      const log = !!o.logY && y0 > 0;
      const ty = (v) => (log ? Math.log(v) : v);
      const X = (v) => m.l + ((v - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
      const Y = (v) => H - m.b - ((ty(v) - ty(y0)) / (ty(y1) - ty(y0) || 1)) * (H - m.t - m.b);
      api.X = X; api.Y = Y;
      const ax = el("g", { class: "axis" }, svg);
      const yt = o.yTicks || nice(y0, y1, o.yN || 5);
      yt.forEach((v) => {
        el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), "stroke-dasharray": "2 4" }, ax);
        const t = el("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }, ax); t.textContent = (o.yFmt || ((v) => v))(v);
      });
      const xt = o.xTicks || (o.xType === "time" ? (() => { const a = new Date(x0).getFullYear(), b = new Date(x1).getFullYear(); const st = Math.max(1, Math.ceil((b - a + 1) / 8)); const r = []; for (let yr = a; yr <= b; yr += st) { const t = Date.UTC(yr, 0, 1); if (t >= x0 && t <= x1) r.push(t); } return r; })() : nice(x0, x1, o.xN || 8));
      xt.forEach((v) => { const t = el("text", { x: X(v), y: H - m.b + 20, "text-anchor": "middle" }, ax); t.textContent = (o.xFmt || (o.xType === "time" ? (t) => new Date(t).getFullYear() : (v) => v))(v); });
      (o.bands || []).forEach((b) => {
        const g = el("g", {}, svg);
        el("rect", { x: X(toNum(b.x0)), y: m.t, width: Math.max(0, X(toNum(b.x1)) - X(toNum(b.x0))), height: H - m.t - m.b, fill: b.color || "#fff", opacity: b.opacity ?? 0.06 }, g);
        if (b.label) { const t = el("text", { x: X(toNum(b.x0)) + 6, y: m.t + 14, fill: b.text || "#888", "font-size": 11, "font-family": "JetBrains Mono" }, g); t.textContent = b.label; }
      });
      (o.hlines || []).forEach((h) => {
        el("line", { x1: m.l, x2: W - m.r, y1: Y(h.y), y2: Y(h.y), stroke: h.color || "#666", "stroke-dasharray": h.dash || "6 4", "stroke-width": 1.2 }, svg);
        if (h.label) { const t = el("text", { x: W - m.r - 4, y: Y(h.y) - 6, fill: h.color || "#888", "text-anchor": "end", "font-size": 11, "font-family": "JetBrains Mono" }, svg); t.textContent = h.label; }
      });
      S.forEach((s, si) => {
        const pts = s.X.map((x, i) => [X(x), s.y[i]]).filter((p) => p[1] != null && isFinite(p[1]));
        if (!pts.length) return;
        const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + Y(p[1]).toFixed(1)).join("");
        if (s.area) {
          const gid = "g" + Math.random().toString(36).slice(2);
          const defs = el("defs", {}, svg), lg = el("linearGradient", { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
          el("stop", { offset: "0", "stop-color": s.color, "stop-opacity": 0.35 }, lg); el("stop", { offset: "1", "stop-color": s.color, "stop-opacity": 0 }, lg);
          const base = Y(s.areaBase ?? Math.max(y0, Math.min(y1, 0)));
          const a = el("path", { d: d + `L${pts[pts.length - 1][0]},${base}L${pts[0][0]},${base}Z`, fill: `url(#${gid})` }, svg);
          if (animate) { a.style.opacity = 0; a.style.transition = "opacity 1.2s ease 0.9s"; requestAnimationFrame(() => (a.style.opacity = 1)); }
        }
        const p = el("path", { d, fill: "none", stroke: s.color, "stroke-width": s.width || 2.2, "stroke-linejoin": "round", "stroke-dasharray": s.dash || "" }, svg);
        if (animate && !s.dash) drawIn(p, o.dur || 1800, si * 200);
        (s.dots ? pts : []).forEach((pt) => el("circle", { cx: pt[0], cy: Y(pt[1]), r: 4, fill: s.color }, svg));
      });
      (o.marks || []).forEach((mk) => {
        const x = X(toNum(mk.x)), g = el("g", {}, svg);
        el("line", { x1: x, x2: x, y1: m.t, y2: H - m.b, stroke: mk.color || "#fff", "stroke-width": 1, opacity: 0.5, "stroke-dasharray": "3 3" }, g);
        const t = el("text", { x: x + 5, y: m.t + 12 + (mk.dy || 0), fill: mk.color || "#fff", "font-size": 11, "font-family": "JetBrains Mono" }, g); t.textContent = mk.label;
      });
      // crosshair
      if (o.hover !== false) {
        const cross = el("line", { y1: m.t, y2: H - m.b, stroke: "#fff", "stroke-width": 1, opacity: 0 }, svg);
        const dots = S.map((s) => el("circle", { r: 5, fill: s.color, stroke: "#000", "stroke-width": 2, opacity: 0 }, svg));
        const hit = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
        const move = (evt) => {
          const e = evt.touches ? evt.touches[0] : evt, p = svgPoint(svg, e);
          const xv = x0 + ((p.x - m.l) / (W - m.l - m.r)) * (x1 - x0);
          let rows = [], cx = null;
          S.forEach((s, si) => {
            let bi = 0, bd = Infinity; s.X.forEach((x, i) => { const dd = Math.abs(x - xv); if (dd < bd && s.y[i] != null) { bd = dd; bi = i; } });
            const xx = X(s.X[bi]), yy = Y(s.y[bi]); cx = cx ?? xx;
            dots[si].setAttribute("cx", xx); dots[si].setAttribute("cy", yy); dots[si].setAttribute("opacity", 1);
            rows.push(`<span style="color:${s.color}">■</span> ${s.name || ""} <b>${(o.tipFmt || o.yFmt || ((v) => (+v).toFixed(2)))(s.y[bi])}</b>`);
            if (si === 0) rows.unshift(`<span style="color:#888">${o.xType === "time" ? new Date(s.X[bi]).toISOString().slice(0, 10) : (o.xFmt || ((v) => v))(s.X[bi])}</span>`);
          });
          cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("opacity", 0.3);
          const r = host.getBoundingClientRect(); tip.show(rows.join("<br>"), e.clientX - r.left, e.clientY - r.top);
          o.onHover && o.onHover(xv);
        };
        const leave = () => { tip.hide(); cross.setAttribute("opacity", 0); dots.forEach((d) => d.setAttribute("opacity", 0)); };
        hit.addEventListener("mousemove", move); hit.addEventListener("touchmove", move, { passive: true }); hit.addEventListener("mouseleave", leave);
      }
      o.after && o.after(svg, api);
    }
    api.update = (series, anim = true) => { o.series = series; render(series, anim); };
    api.svg = svg;
    if (o.lazy === false) render(o.series, true);
    else { render(o.series.map((s) => ({ ...s, y: s.y.map(() => null) })), false); onView(host, () => render(o.series, true)); }
    return api;
  };

  /* ---------- grouped bars ---------- */
  K.bars = function (host, o) {
    host.innerHTML = ""; host.classList.add("chart");
    const W = hostW(host), H = o.h || 340, m = Object.assign({ t: 20, r: 20, b: 46, l: 56 }, o.m || {});
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host); svg.style.aspectRatio = `${W}/${H}`;
    const tip = makeTip(host);
    const api = {};
    function render(groups, animate) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      const vals = groups.flatMap((g) => g.values);
      const y0 = o.yMin ?? Math.min(0, ...vals);
      let y1 = o.yMax ?? Math.max(0, ...vals) * 1.12;
      if (!(y1 > y0)) y1 = y0 + 1;
      const Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
      const ax = el("g", { class: "axis" }, svg);
      nice(y0, y1, 5).forEach((v) => { el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), "stroke-dasharray": "2 4" }, ax); const t = el("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }, ax); t.textContent = (o.yFmt || ((v) => v))(v); });
      el("line", { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: "#555" }, svg);
      const n = o.labels.length, band = (W - m.l - m.r) / n, gw = band * 0.72, bw = gw / groups.length;
      o.labels.forEach((lab, i) => {
        const t = el("text", { x: m.l + band * i + band / 2, y: H - m.b + 22, "text-anchor": "middle", fill: "#aaa", "font-size": Math.min(12, band * 0.42), "font-family": "JetBrains Mono" }, svg); t.textContent = lab;
        groups.forEach((g, gi) => {
          const v = g.values[i], x = m.l + band * i + (band - gw) / 2 + gi * bw;
          const top = Y(Math.max(0, v)), h = Math.abs(Y(v) - Y(0));
          const r = el("rect", { x: x + 2, y: animate ? Y(0) : top, width: bw - 4, height: animate ? 0 : h, fill: (g.colorFn ? g.colorFn(v, i) : g.color) }, svg);
          if (animate) { r.style.transition = `all .9s cubic-bezier(.2,.8,.2,1) ${i * 60 + gi * 40}ms`; requestAnimationFrame(() => requestAnimationFrame(() => { r.setAttribute("y", top); r.setAttribute("height", h); })); }
          if (o.values !== false) { const tt = el("text", { x: x + bw / 2, y: (v >= 0 ? top - 6 : top + h + 14), "text-anchor": "middle", fill: "#ddd", "font-size": Math.min(11, bw * 0.4), "font-family": "JetBrains Mono" }, svg); tt.textContent = (o.vFmt || o.yFmt || ((v) => v))(v); }
          r.addEventListener("mousemove", (e) => { const b = host.getBoundingClientRect(); tip.show(`${lab}<br><span style="color:${g.color}">■</span> ${g.name}: <b>${(o.vFmt || o.yFmt || ((v) => v))(v)}</b>`, e.clientX - b.left, e.clientY - b.top); });
          r.addEventListener("mouseleave", tip.hide);
        });
      });
      (o.hlines || []).forEach((h) => { el("line", { x1: m.l, x2: W - m.r, y1: Y(h.y), y2: Y(h.y), stroke: h.color, "stroke-dasharray": "6 4", "stroke-width": 1.5 }, svg); const t = el("text", { x: W - m.r, y: Y(h.y) - 6, "text-anchor": "end", fill: h.color, "font-size": 11, "font-family": "JetBrains Mono" }, svg); t.textContent = h.label; });
    }
    api.update = (groups) => { o.groups = groups; render(groups, true); };
    render(o.groups.map((g) => ({ ...g, values: g.values.map(() => 0) })), false);
    onView(host, () => render(o.groups, true));
    return api;
  };

  /* ---------- scatter ---------- */
  K.scatter = function (host, o) {
    host.innerHTML = ""; host.classList.add("chart");
    const W = hostW(host), H = Math.round((o.h || 520) * Math.min(1, hostW(host) / 1000) + 120), m = Object.assign({ t: 20, r: 24, b: 50, l: 60 }, o.m || {});
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host); svg.style.aspectRatio = `${W}/${H}`;
    const tip = makeTip(host);
    const [x0, x1] = o.x, [y0, y1] = o.y;
    const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r), Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
    const ax = el("g", { class: "axis" }, svg);
    nice(y0, y1, 6).forEach((v) => { el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), "stroke-dasharray": "2 4" }, ax); const t = el("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }, ax); t.textContent = v.toFixed(1); });
    nice(x0, x1, 8).forEach((v) => { el("line", { y1: m.t, y2: H - m.b, x1: X(v), x2: X(v), "stroke-dasharray": "2 4" }, ax); const t = el("text", { x: X(v), y: H - m.b + 20, "text-anchor": "middle" }, ax); t.textContent = v.toFixed(1); });
    el("line", { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, stroke: "#555" }, svg); el("line", { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: "#555" }, svg);
    const lx = el("text", { x: W - m.r, y: H - 8, "text-anchor": "end", fill: "#888", "font-size": 12, "font-family": "JetBrains Mono" }, svg); lx.textContent = o.xLabel || "";
    const ly = el("text", { x: 14, y: m.t, fill: "#888", "font-size": 12, "font-family": "JetBrains Mono", transform: `rotate(-90 14 ${m.t})`, "text-anchor": "end" }, svg); ly.textContent = o.yLabel || "";
    if (o.region) { const r = o.region; el("rect", { x: X(r.x0), y: Y(r.y1 ?? y1), width: X(r.x1 ?? x1) - X(r.x0), height: Y(r.y0) - Y(r.y1 ?? y1), fill: r.color, opacity: 0.08, stroke: r.color, "stroke-dasharray": "5 5" }, svg); const t = el("text", { x: X(r.x0) + 8, y: Y(r.y1 ?? y1) + 18, fill: r.color, "font-size": 12, "font-family": "JetBrains Mono" }, svg); t.textContent = r.label; }
    const nodes = o.points.map((p, i) => {
      const c = el("circle", { cx: X(p.x), cy: Y(p.y), r: 0, fill: p.color, "fill-opacity": 0.85, stroke: "#000", "stroke-width": 1.5, style: "cursor:pointer" }, svg);
      c.style.transition = `r .6s cubic-bezier(.3,1.6,.5,1) ${i * 35}ms, opacity .3s`;
      c.addEventListener("mousemove", (e) => { const b = host.getBoundingClientRect(); tip.show(o.tip(p), e.clientX - b.left, e.clientY - b.top); c.setAttribute("r", (p.r || 8) + 4); });
      c.addEventListener("mouseleave", () => { tip.hide(); c.setAttribute("r", p.r || 8); });
      c.addEventListener("click", () => o.onClick && o.onClick(p));
      if (o.marker && o.marker(p)) { const s = el("rect", { x: X(p.x) - 7, y: Y(p.y) - 7, width: 14, height: 14, fill: "#fff" }, svg); c.remove(); s.addEventListener("mousemove", (e) => { const b = host.getBoundingClientRect(); tip.show(o.tip(p), e.clientX - b.left, e.clientY - b.top); }); s.addEventListener("mouseleave", tip.hide); return null; }
      return { c, p };
    }).filter(Boolean);
    onView(host, () => nodes.forEach(({ c, p }) => c.setAttribute("r", p.r || 8)));
    return { filter(fn) { nodes.forEach(({ c, p }) => (c.style.opacity = fn(p) ? 1 : 0.08)); } };
  };

  window.K = K;
})();
