// projects.config.js — YOUR curated registry.
// Only repos listed here get a project page. Order here = order on site.
// "frontend": folder name inside /frontends. If it exists, that custom frontend
// is served at /p/<slug>/. If not, the backend falls back to the default
// auto-generated project page (README + file tree + meta).
module.exports = [
  // tagline left empty -> site uses the repo's GitHub description automatically
  { repo: "GD_NEXUS", slug: "gd-nexus", title: "GD Nexus", tagline: "", frontend: null },
  { repo: "rl_trading", slug: "rl-trading", title: "RL Trading Agent", tagline: "", frontend: null },
  { repo: "gigtrack", slug: "gigtrack", title: "GigTrack", tagline: "", frontend: null },
  {
    repo: "kartikeya_2427030745_predictive_project",
    slug: "predictive-project",
    title: "Predictive Modelling Project",
    tagline: "",
    frontend: null,
  },
  {
    repo: "QuantProjects",
    slug: "quantprojects",
    title: "Quant Projects — Pricing, Vol, Pairs",
    tagline: "Black-Scholes + Greeks, Monte Carlo, GARCH/EGARCH on Nifty, GOOGL-GS pairs trading",
    frontend: null, // drop a folder at /frontends/quantprojects with index.html to override
  },
  {
    repo: "COMMISION_REPO",
    slug: "commission-system",
    title: "Commission Management System",
    tagline: "FastAPI + SQLite, deployed on Render/Vercel — built for ThriveITI",
    frontend: null,
  },
  { repo: "GOLD_DIGGER", slug: "gold-digger", title: "Gold Digger", tagline: "", frontend: null },
  // Add new projects here. That's it. Backend handles the rest.
];
