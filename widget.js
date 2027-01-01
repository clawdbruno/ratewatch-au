/* RateWatch AU — embeddable rate widget v0.1 (prototype)
 * Usage:
 *   <div data-ratewatch-widget data-category="fixed-3-year" data-count="5"></div>
 *   plus one async script tag pointing at https://YOUR-RATEWATCH-HOST/rates/widget.js
 * Options (all on the div): data-category, data-count (1-10), data-theme (light|dark|auto),
 * data-title, data-lvr ("1" adds the LVR band column), data-compare ("0" hides comparison rate).
 * Public API: window.RateWatchWidget.mount() re-scans the page (for single-page apps).
 */
(function () {
  "use strict";
  var W = (window.RateWatchWidget = window.RateWatchWidget || {});
  if (W.__loaded) return;
  W.__loaded = true;

  var ALIASES = {"cheapest-variable": "variable-owner-occupier", "3-year-fixed": "fixed-3-year",
                 "no-fee": "no-annual-fee", "low-deposit": "high-lvr", "investor": "investor-variable"};
  var DEFAULT_CATEGORY = "variable-owner-occupier";
  var DEFAULT_COUNT = 5, MAX_COUNT = 10;

  function scriptSrc() {
    if (document.currentScript && document.currentScript.src) return document.currentScript.src;
    var all = document.getElementsByTagName("script");
    for (var i = all.length - 1; i >= 0; i--) {
      if (all[i].src && /widget\.js(\?.*)?$/.test(all[i].src)) return all[i].src;
    }
    return "";
  }
  var SRC = scriptSrc();
  if (!SRC) return;
  var BASE = SRC.replace(/widget\.js(\?.*)?$/, "").replace(/\/+$/, "");

  var CSS = [
    ":host{display:block;all:initial}",
    ".rw{--rw-bg:#ffffff;--rw-ink:#0c1b2a;--rw-muted:#5a6b7c;--rw-line:#dfe5eb;--rw-accent:#0b6e69;--rw-head:#f7f9fb;",
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:13px;line-height:1.45;",
    "color:var(--rw-ink);background:var(--rw-bg);border:1px solid var(--rw-line);border-radius:12px;overflow:hidden}",
    ".rw[data-theme='dark']{--rw-bg:#13212e;--rw-ink:#e9eff5;--rw-muted:#9fb0c0;--rw-line:#27394a;--rw-accent:#5fd3c7;--rw-head:#182a39}",
    "@media (prefers-color-scheme:dark){.rw[data-theme='auto']{--rw-bg:#13212e;--rw-ink:#e9eff5;--rw-muted:#9fb0c0;--rw-line:#27394a;--rw-accent:#5fd3c7;--rw-head:#182a39}}",
    ".rw-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:11px 14px 9px;border-bottom:1px solid var(--rw-line)}",
    ".rw-title{font-family:ui-serif,Georgia,'Times New Roman',serif;font-size:17px;letter-spacing:-.01em;margin:0}",
    ".rw-live{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--rw-accent);white-space:nowrap}",
    ".rw-scroll{overflow-x:auto}",
    "table{width:100%;border-collapse:collapse;font-size:13px}",
    "th{background:var(--rw-head);text-align:left;padding:6px 10px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--rw-muted);font-weight:600;white-space:nowrap}",
    "td{padding:7px 10px;border-top:1px solid var(--rw-line);vertical-align:top}",
    "tr:first-child td{border-top:0}",
    "td.r{font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right}",
    "th.r{text-align:right}",
    "td.rank{color:var(--rw-muted);font-variant-numeric:tabular-nums;width:1.6em}",
    "td.lender{font-weight:650}",
    "td.lender a{color:inherit;text-decoration:none}",
    "td.lender a:hover{color:var(--rw-accent)}",
    "td.prod{color:var(--rw-muted);max-width:260px}",
    "td.prod span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}",
    "td.rate{font-weight:700;color:var(--rw-accent)}",
    "td.lvr{white-space:nowrap;color:var(--rw-muted)}",
    ".rw-foot{padding:8px 14px 10px;border-top:1px solid var(--rw-line);font-size:11px;color:var(--rw-muted)}",
    ".rw-foot a{color:var(--rw-accent);text-decoration:none;font-weight:600}",
    ".rw-foot a:hover{text-decoration:underline}",
    ".rw-foot .rw-fine{margin-top:3px;font-size:10.5px}",
    ".rw-msg{padding:14px;color:var(--rw-muted)}",
    "a.rw-more{white-space:nowrap}"
  ].join("");

  var cache = {};

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function fmtPct(x) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(2) + "%" : "\u2014"; }

  function readCfg(host) {
    var raw = (host.getAttribute("data-category") || DEFAULT_CATEGORY).trim().toLowerCase();
    var slug = ALIASES[raw] || raw;
    var n = parseInt(host.getAttribute("data-count") || "", 10);
    if (!isFinite(n) || n < 1) n = DEFAULT_COUNT;
    if (n > MAX_COUNT) n = MAX_COUNT;
    var theme = (host.getAttribute("data-theme") || "light").trim().toLowerCase();
    if (theme !== "dark" && theme !== "auto") theme = "light";
    return {
      slug: slug, count: n, theme: theme,
      title: host.getAttribute("data-title") || "",
      lvr: host.getAttribute("data-lvr") === "1",
      compare: host.getAttribute("data-compare") !== "0"
    };
  }

  function rootFor(host) {
    if (host.shadowRoot) return host.shadowRoot;
    if (host.attachShadow) { try { return host.attachShadow({mode: "open"}); } catch (e) {} }
    return host;
  }

  function renderError(root, cfg, idx) {
    root.textContent = "";
    var s = el("style", null, CSS); root.appendChild(s);
    var box = el("div", "rw"); box.setAttribute("data-theme", cfg.theme);
    var msg;
    if (idx && idx.categories && idx.categories.length) {
      var names = [];
      for (var i = 0; i < idx.categories.length; i++) names.push(idx.categories[i].slug);
      msg = el("div", "rw-msg", "Unknown rate category \u201c" + cfg.slug + "\u201d. Available categories: " + names.join(", ") + ". ");
    } else {
      msg = el("div", "rw-msg", "Live rates are temporarily unavailable. ");
    }
    var a = el("a", "rw-more", "See RateWatch AU"); a.href = BASE + "/"; msg.appendChild(a);
    box.appendChild(msg); root.appendChild(box);
  }

  function render(root, cfg, data) {
    root.textContent = "";
    root.appendChild(el("style", null, CSS));
    var box = el("div", "rw"); box.setAttribute("data-theme", cfg.theme);

    var head = el("div", "rw-head");
    head.appendChild(el("h3", "rw-title", cfg.title || data.title));
    head.appendChild(el("span", "rw-live", "Live \u00b7 updated hourly"));
    box.appendChild(head);

    var rows = (data.rows || []).slice(0, cfg.count);
    if (!rows.length) {
      var none = el("div", "rw-msg", "No products match this category right now.");
      box.appendChild(none);
    } else {
      var scroll = el("div", "rw-scroll");
      var t = el("table");
      var thead = el("thead"), hr = el("tr");
      hr.appendChild(el("th", "rank", "#"));
      hr.appendChild(el("th", null, "Lender"));
      hr.appendChild(el("th", null, "Product"));
      hr.appendChild(el("th", "r", "Rate"));
      if (cfg.compare) hr.appendChild(el("th", "r", "Comparison"));
      if (cfg.lvr) hr.appendChild(el("th", null, "LVR"));
      thead.appendChild(hr); t.appendChild(thead);

      var tb = el("tbody");
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i], tr = el("tr");
        tr.appendChild(el("td", "rank", i + 1));
        var ld = el("td", "lender");
        var la = el("a", null, r.lender); la.href = r.lender_url; la.rel = "noopener";
        ld.appendChild(la); tr.appendChild(ld);
        var pd = el("td", "prod"); pd.appendChild(el("span", null, r.product)); tr.appendChild(pd);
        tr.appendChild(el("td", "r rate", fmtPct(r.rate)));
        if (cfg.compare) tr.appendChild(el("td", "r", fmtPct(r.comparison)));
        if (cfg.lvr) tr.appendChild(el("td", "lvr", r.lvr || "\u2014"));
        tb.appendChild(tr);
      }
      t.appendChild(tb); scroll.appendChild(t); box.appendChild(scroll);
    }

    var foot = el("div", "rw-foot");
    foot.appendChild(el("span", null, "Rates from "));
    var a = el("a", "rw-more", "RateWatch AU"); a.href = data.url; a.rel = "noopener";
    foot.appendChild(a);
    foot.appendChild(el("span", null, " \u00b7 " + data.total_products + " products tracked \u00b7 checked " + data.checked + " \u00b7 "));
    var all = el("a", null, "See all " + data.total_products + " \u2192"); all.href = data.url; all.rel = "noopener";
    foot.appendChild(all);
    foot.appendChild(el("div", "rw-fine", "Comparison rates are examples only. RateWatch AU is not a credit adviser or mortgage broker; rates are facts, not a recommendation."));
    box.appendChild(foot);

    root.appendChild(box);
  }

  function mount(host) {
    if (host.__rwMounted) return;
    host.__rwMounted = true;
    var cfg = readCfg(host);
    var root = rootFor(host);
    var paint = function (data) { render(root, cfg, data); };
    if (cache[cfg.slug]) { paint(cache[cfg.slug]); return; }
    var url = BASE + "/widget/" + encodeURIComponent(cfg.slug) + ".json";
    var done = function (data) { cache[cfg.slug] = data; paint(data); };
    var fail = function () {
      renderError(root, cfg, cache["__index__"]);
    };
    if (typeof fetch !== "function") { renderError(root, cfg, null); return; }
    fetch(url, {credentials: "omit", mode: "cors"}).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(done).catch(function () {
      // unknown slug: fetch the index once and report the available categories
      if (cache["__index__"] === undefined) {
        cache["__index__"] = null;
        fetch(BASE + "/widget/index.json", {credentials: "omit", mode: "cors"}).then(function (r) { return r.json(); })
          .then(function (idx) { cache["__index__"] = idx; fail(); }).catch(fail);
      } else { fail(); }
    });
  }

  function mountAll() {
    var hosts = document.querySelectorAll("[data-ratewatch-widget]");
    for (var i = 0; i < hosts.length; i++) mount(hosts[i]);
  }

  W.mount = mountAll;
  W.base = BASE;
  W.version = "0.1";
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAll);
  } else {
    mountAll();
  }
})();
