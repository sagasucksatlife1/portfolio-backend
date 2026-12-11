// projects.config.js — YOUR curated registry.
// Only repos listed here get a project page. Order here = order on site.
// "frontend": folder name inside /frontends. If it exists, that custom frontend
// is served at /p/<slug>/. If not, the backend falls back to the default
// auto-generated project page (README + file tree + meta).
//
// "static: true" entries are hand-built pages that don't come from GitHub. Their page
// lives in /frontends/<slug>/index.html and "tag" is the card's label on the landing page.
module.exports = [
  // ---- hand-built feature pages ----
  {
    static: true,
    slug: "paper-castles",
    title: "Paper Castles",
    tagline: "Thesis: how the 2008 crisis was built card by card. Interactive leverage lab, Fed timeline, the fall of titans.",
    tag: "THESIS · 2008",
  },
  {
    static: true,
    slug: "markets-rewritten",
    title: "Markets Rewritten",
    tagline: "Thesis: tokenised velocity in a thin market. India's runway to its liquidity ceiling, 9 years → 6.",
    tag: "THESIS · TOKENS",
  },
  {
    static: true,
    slug: "what-didnt-work",
    title: "What Didn't Work",
    tagline: "Thesis: an autopsy of 34 systematic strategies. Why each died and how to fix it, with a live look-ahead demo.",
    tag: "THESIS · 34",
  },
  {
    static: true,
    slug: "rl-trading",
    title: "The Agent Lost to a Rule",
    tagline: "Project 24: a PPO allocator vs GBM + a no-trade band, walk-forward at 1x/2x/3x costs. The rule won.",
    tag: "RL",
    repo_url: "https://github.com/sagasucksatlife1/rl_trading",
  },
  {
    static: true,
    slug: "strategies",
    title: "Strategy Desk",
    tagline: "The strategies that survived NEXUS: pick one, read the chart. Equity, drawdown, holdout, code.",
    tag: "STRATEGIES",
    repo_url: "https://github.com/sagasucksatlife1/GD_NEXUS",
  },

  // ---- live from GitHub (tagline empty -> uses the repo's GitHub description) ----
  { repo: "GD_NEXUS", slug: "gd-nexus", title: "GD Nexus", tagline: "", frontend: null },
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
