/* Proximal - app shell: sidebar, persona switcher, global filters, Org Design and Turnover pages. */
(function () {
  "use strict";
  const C = window.PXC, PX = window.PX, D = window.PROXIMAL_DATA;
  const { esc, COLORS, SCALES } = C;
  const ctx = PX.init(D);
  const SNAP = ctx.snapshot;
  const LAST_DAY = "2026-11-30";
  const GREY = "#B9B3C9";
  const YEAR_AGO = "2025-11-30";

  const CUT_KEYS = ["department", "area", "team", "level", "country", "gender"];
  const FILTERS = [["department", "Department"], ["area", "Area"], ["level", "Level"], ["leader", "Leader"]];
  const FILTER_LABEL = Object.fromEntries(FILTERS);

  const hash = location.hash.slice(1).split(":");
  const noFilters = () => ({ department: [], area: [], level: [], leader: [] });
  const state = {
    page: ["turnover", "pulse", "access"].includes(hash[0]) ? hash[0] : "org",
    persona: D.personas.some((p) => p.persona_id === hash[1]) ? hash[1] : "ADMIN",
    f: noFilters(), q: {}, open: null,
    orgFrom: "2026-01", orgTo: "2026-11", orgCmp: true, orgGrain: "quarter", tmLevel: "department", tmPath: [], expCut: "department", demoCut: "level",
    spanPick: null, tenPick: null, spanCut: "department", pt: { q: "", sort: "name", dir: 1, page: 0 },
    toCut: "department", toLevel: "department", toPath: [], toFrom: "2025-12", toTo: "2026-11",
    puCycle: D.pulseCycles[D.pulseCycles.length - 1].cycle_id, puLevel: "department", puPath: [], puCut: "department",
    acTab: "groups", acCut: "department", acGroup: null, acPerson: null, acQ: "", acAddQ: "", acUseQ: "", acOps: [], acDraft: null, acEditing: null, acErr: null,
  };

  try { state.acOps = JSON.parse(localStorage.getItem("px-access-ops") || "[]"); } catch (e) { state.acOps = []; }
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mLabel = (iso) => `${MON[+iso.slice(5, 7) - 1]} ${iso.slice(2, 4)}`;
  const mLong = (iso) => `${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
  const pct = (v, d) => (v == null ? "n/a" : (v * 100).toFixed(d == null ? 1 : d) + "%");
  const yrs = (v) => v.toFixed(1) + " yrs";
  const small = (n) => n < PX.MIN_GROUP;
  const sup = (n) => n > 0 && n < PX.MIN_GROUP; // 1 or 2 events could identify someone
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const anyFilter = () => FILTERS.some(([k]) => state.f[k].length);

  const persona = () => D.personas.find((p) => p.persona_id === state.persona);
  const scopeAll = () => PX.scopeOf(ctx, persona());
  const scopeList = () => PX.applyFilters(ctx, scopeAll(), state.f);

  /* ---------- filters ---------- */
  const UPSTREAM = { department: [], area: ["department"], level: ["department", "area"], leader: ["department", "area"] };

  function filterOptions(key) {
    const f = noFilters();
    UPSTREAM[key].forEach((k) => (f[k] = state.f[k]));
    const base = PX.applyFilters(ctx, scopeAll(), f).filter((e) => PX.isActiveAt(e, SNAP));
    const count = (n) => (small(n) ? null : n); // never show a count of 1 or 2
    if (key === "leader") {
      return PX.leadersOf(ctx, base)
        .map((e) => ({ value: e.employee_id, label: e.full_name, hint: e.level,
          count: count(PX.applyFilters(ctx, base, { leader: [e.employee_id] }).length - 1), rank: PX.LEVEL_ORDER.indexOf(e.level) }))
        .sort((a, b) => b.rank - a.rank || a.label.localeCompare(b.label));
    }
    const rows = [...PX.groupBy(base, (e) => e[key]).entries()]
      .filter(([v]) => !(key === "department" && v === "Executive"))
      .map(([v, m]) => ({ value: v, label: v, count: count(m.length) }));
    return key === "level"
      ? rows.sort((a, b) => PX.LEVEL_ORDER.indexOf(a.value) - PX.LEVEL_ORDER.indexOf(b.value))
      : rows.sort((a, b) => a.label.localeCompare(b.label));
  }

  /* Drop selections that are no longer possible after an upstream change. */
  function pruneFilters() {
    FILTERS.forEach(([k]) => {
      const ok = new Set(filterOptions(k).map((o) => o.value));
      state.f[k] = state.f[k].filter((v) => ok.has(v));
    });
  }

  const optLabel = (k, v) => (k === "leader" ? (ctx.byId.get(v) || {}).full_name || v : v);
  const slug = (s) => String(s).replace(/[^a-z0-9]+/gi, "_");
  const CHEV = `<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>`;

  function dropdown(key, label, opts, selected, single) {
    const open = state.open === key;
    const summary = single ? (opts.find((o) => o.value === selected[0]) || {}).label
      : !selected.length ? "All" : selected.length === 1 ? optLabel(key, selected[0]) : `${selected.length} selected`;
    const q = (state.q[key] || "").toLowerCase();
    const list = opts.map((o) => {
      const on = selected.includes(o.value);
      const hide = q && !o.label.toLowerCase().includes(q);
      return `<label class="dd-opt"${hide ? " hidden" : ""} data-text="${esc(o.label.toLowerCase())}">
        <input type="${single ? "radio" : "checkbox"}" name="dd-${key}" id="ddo-${key}-${slug(o.value)}" data-f="${key}" value="${esc(o.value)}"${on ? " checked" : ""}>
        <span>${esc(o.label)}</span>${o.hint ? `<em>${esc(o.hint)}</em>` : "<em></em>"}<b>${o.count != null ? o.count : ""}</b></label>`;
    }).join("");
    return `<div class="dd${!single && selected.length ? " set" : ""}${open ? " open" : ""}" data-dd="${key}">
      <button type="button" class="dd-btn" id="dd-${key}" aria-haspopup="true" aria-expanded="${open}">
        <span class="dd-k">${esc(label)}</span><span class="dd-v">${esc(summary || "")}</span>${CHEV}</button>
      <div class="dd-panel"${open ? "" : " hidden"} role="group" aria-label="${esc(label)}">
        ${key !== "period" && opts.length > 1 ? `<input class="dd-search" id="dds-${key}" data-q="${key}" type="search" value="${esc(state.q[key] || "")}" placeholder="Search ${esc(label.toLowerCase())}" aria-label="Search ${esc(label.toLowerCase())}">` : ""}
        <div class="dd-list">${list || `<p class="dd-none">Nothing to choose in this selection.</p>`}</div>
        ${single ? "" : `<div class="dd-foot"><span>${key === "leader" ? "Shows the leader and everyone below them" : "Pick one or more"}</span><button type="button" class="link" data-clear="${key}">Clear</button></div>`}
      </div></div>`;
  }

  function chips() {
    const items = FILTERS.flatMap(([k]) => state.f[k].map((v) => ({ k, v })));
    if (!items.length) return "";
    return `<div class="chips">${items.map((i) => `<button type="button" class="chip-x" data-unset="${i.k}" data-val="${esc(i.v)}" aria-label="Remove filter ${esc(FILTER_LABEL[i.k])}: ${esc(optLabel(i.k, i.v))}">
      <span>${esc(FILTER_LABEL[i.k])}</span>${esc(optLabel(i.k, i.v))}<i aria-hidden="true">×</i></button>`).join("")}
      <button type="button" class="link" data-clear="all">Clear all</button></div>`;
  }

  function toolbar(extra) {
    return `<div class="toolbar"><div class="dds">${FILTERS.map(([k, l]) => dropdown(k, l, filterOptions(k), state.f[k])).join("")}
      ${extra ? `<span class="dds-sep" aria-hidden="true"></span>${extra}` : ""}</div>${chips()}</div>`;
  }

  /* ---------- shared pieces ---------- */
  function personaSelect() {
    const groups = { Admin: [], CEO: [], VP: [], Director: [], Manager: [] };
    D.personas.forEach((p) => {
      const lvl = p.role === "Admin" ? "Admin" : /\((C-Level)\)/.test(p.display_name) ? "CEO" : (p.display_name.match(/\((\w+)\)$/) || [])[1];
      (groups[lvl] || (groups[lvl] = [])).push(p);
    });
    const titles = { Admin: "Company-wide", CEO: "Chief Executive", VP: "VPs", Director: "Directors", Manager: "Managers" };
    return Object.keys(titles).filter((k) => groups[k] && groups[k].length).map((k) =>
      `<optgroup label="${titles[k]}">${groups[k].sort((a, b) => a.display_name.localeCompare(b.display_name)).map((p) =>
        `<option value="${esc(p.persona_id)}"${p.persona_id === state.persona ? " selected" : ""}>${esc(p.display_name)}</option>`).join("")}</optgroup>`).join("");
  }

  function scopeLine(rule) {
    const p = persona();
    const n = scopeAll().filter((e) => PX.isActiveAt(e, SNAP)).length;
    const who = p.role === "Admin" ? "Company-wide view, every team is visible." : `You see your own management tree only (${n} active people).`;
    return `<p class="scope"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
      ${esc(who)} ${esc(rule || `Groups with fewer than ${PX.MIN_GROUP} people are hidden.`)}</p>`;
  }

  const seg = (name, opts, value, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${opts.map(([v, t]) =>
    `<button type="button" data-seg="${name}" data-val="${v}" aria-pressed="${v === value}">${esc(t)}</button>`).join("")}</div>`;
  const cutSeg = (name) => seg(name, CUT_KEYS.map((k) => [k, PX.CUTS[k].label]), state[name], "Break down by");

  /* Cards. Title = the question, sub = the answer in one line. data: {h: headers, r: rows} feeds the table view and the CSV. */
  let cardSeq = 0;
  const tables = {};
  const tbl = (h, r) => ({ h, r });
  const DOTS = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>`;
  function card(o) {
    const id = "c" + ++cardSeq;
    if (o.data) tables[id] = { title: o.title, h: o.data.h, r: o.data.r };
    return `<section class="card s${o.span || 12}${o.boxed ? " boxed" : ""}">
      <header><div class="card-t">${o.kicker ? `<p class="kicker">${esc(o.kicker)}</p>` : ""}<h3>${esc(o.title)}</h3>${o.sub ? `<p>${esc(o.sub)}</p>` : ""}</div>
      ${o.data ? `<div class="menu"><button type="button" class="icon-btn" data-menu="${id}" aria-haspopup="true" aria-expanded="false" aria-label="Chart options">${DOTS}</button>
        <div class="menu-pop" id="m-${id}" hidden><button type="button" data-toggle="${id}">Show table</button><button type="button" data-csv="${id}">Download CSV</button></div></div>` : ""}</header>
      ${o.tools ? `<div class="card-tools">${o.tools}</div>` : ""}
      <div class="card-body">${o.body}</div>
      ${o.note ? `<p class="note">${o.note}</p>` : ""}
      ${o.data ? `<div class="data-view" id="${id}" hidden>${C.table(o.data.h, o.data.r)}</div>` : ""}</section>`;
  }

  function downloadCsv(id) {
    const t = tables[id];
    const cell = (v) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = [t.h, ...t.r].map((row) => row.map(cell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "proximal-" + t.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const section = (n, q, text, short) => `<div class="section" id="sec-${n}" data-short="${esc(short || q)}"><span class="section-n">${n}</span><div><h2>${esc(q)}</h2>${text ? `<p>${esc(text)}</p>` : ""}</div></div>`;

  const finding = (title, text) => `<div class="finding"><p class="eyebrow">In short</p><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ""}</div>`;

  function strip(hero, stats) {
    const k = (label, tip) => (tip ? term(label, tip) : esc(label));
    return `<div class="strip"><div class="hero"><div class="stat-k">${k(hero.label, hero.tip)}</div>
      <div class="hero-row"><div class="hero-v">${esc(hero.value)}</div>${hero.spark || ""}</div>
      <div class="stat-s${hero.tone ? " " + hero.tone : ""}">${esc(hero.sub || "")}</div></div>
      ${stats.map((s) => `<div class="stat"><div class="stat-k">${k(s[0], s[3])}</div><div class="stat-v">${esc(s[1])}</div><div class="stat-s">${esc(s[2] || "")}</div></div>`).join("")}</div>`;
  }

  function empty(msg) {
    return `<div class="empty"><svg viewBox="0 0 120 64" aria-hidden="true"><circle cx="44" cy="32" r="26" fill="#DCE8FA"/><circle cx="76" cy="32" r="26" fill="#FBE3EB" style="mix-blend-mode:multiply"/></svg>
      <h3>Nothing to show here, on purpose</h3><p>${esc(msg)}</p>${anyFilter() ? `<button type="button" class="ghost" data-clear="all">Clear filters</button>` : ""}</div>`;
  }

  /* "What stands out": up to three findings, each with a suggested next step and a link to its section. */
  const hlBlock = (items, how) => (items.length ? `<div class="highlights"><div class="hl-head"><span class="hl-k" tabindex="0" data-tip="${esc(how)}">What stands out</span>
      <a href="#defs" data-jump="defs" class="hl-defs">How the numbers are defined</a></div><div class="hl-grid">${items.map((h) => `
      <a class="hl" href="#sec-${h.sec}" data-jump="sec-${h.sec}" title="Go to section ${h.sec}"><p class="hl-t"><span class="hl-tag">${esc(h.tag)}</span>${esc(h.text)}</p>
        <p class="hl-a"><b>Next step:</b> ${esc(h.act)}</p></a>`).join("")}</div>
      </div>` : "");

  const hiddenNote = (n, what) => (n ? `${plural(n, what)} with fewer than ${PX.MIN_GROUP} people ${n === 1 ? "is" : "are"} hidden.` : "");

  /* Department > Team groups for a treemap. Teams below the size rule are pooled per department, or hidden. */
  function teamGroups(list, makeCell) {
    const groups = [];
    let hidden = 0;
    PX.groupBy(list, (e) => e.department).forEach((dm, dept) => {
      const cells = [], pool = [];
      PX.groupBy(dm, (e) => e.team).forEach((tm, team) => {
        const c = makeCell(team, tm);
        if (c.ok) cells.push(Object.assign(c, { department: dept })); else if (c.any) pool.push(tm);
      });
      if (pool.length > 1) {
        const c = makeCell(`Smaller teams (${pool.length})`, pool.flat());
        if (c.ok) cells.push(Object.assign(c, { department: dept })); else hidden += pool.length;
      } else hidden += pool.length;
      if (cells.length) { const v = sum(cells.map((c) => c.value)); groups.push({ label: dept, value: v, text: Math.round(v), children: cells }); }
    });
    return { groups, hidden };
  }

  /* ---------- Org Design ---------- */
  // Structure and movement (team sizes, spans, layers, tenure, joiners and leavers, the people list) are shown in full:
  // a leader already knows who joined and left their own tree, so hiding those counts would protect nothing.
  // Demographics (gender, age, country) are personal, so groups under 3 are hidden there, with secondary suppression.
  const SPAN_BAND = [4, 8];
  // Hover explanations for the terms used in headers and KPI labels.
  const TERMS = {
    "People per leader": "Individual contributors divided by leaders. 3 means one leader for every 3 people who lead nobody. Lower means more management for the size of the group.",
    "Leaders": "Anyone with at least one direct report, whatever their job title.",
    "Typical span": "The median number of direct reports of the leaders in this group: half of them have more, half have fewer. Unlike an average, one very large team does not pull it up.",
    "Leaders with 1–2": "Leaders with only one or two direct reports. Often leaders of leaders, or teams still being built; many of them can mean extra layers.",
    "Leaders with more than 8": "Leaders with more than 8 direct reports. Worth a look for workload and how much time each person gets.",
    "Layers": "How many reporting levels this group covers. In brackets: its first and last layer, counting the CEO as layer 1.",
    "Reporting layers": "Steps from the CEO down to the people furthest from them. More layers usually means slower decisions.",
    "Direct reports": "People who report straight to this person.",
    "Whole org": "Everyone below this person, at every level.",
    "Layer": "Steps from the CEO, who is layer 1.",
    "Years here": "Years since the hire date, at the end of the period.",
    "Turnover rate": "Exits divided by the average number of people in the period, scaled to a year, so periods of any length compare.",
    "Voluntary": "People who resigned, as a yearly rate. Voluntary and involuntary add up to the turnover rate.",
    "Involuntary": "Exits the company decided, as a yearly rate.",
    "Regretted": "Resignations of people rated High at their last review, as a yearly rate. The small number is how many.",
    "Favourable": "The share of answers that are 4 or 5 on the 1 to 5 scale. The usual way to read a survey: easier to follow than an average.",
    "Average score": "The mean of every answer to the five questions, from 1 (strongly disagree) to 5 (strongly agree).",
    "eNPS": "Would people recommend working here? The share answering 9 or 10, minus the share answering 0 to 6. From -100 to +100.",
    "Response rate": "Answers divided by the people here on the survey day.",
    "Retention": "Of the people on the team when the period starts, the share still here when it ends. People hired during the period are not counted.",
  };
  // Focusable, so keyboard users get the explanation too; the screen reader hears it with the label.
  const term = (label, tipText) => { const t = tipText || TERMS[label]; return t ? `<span class="term" tabindex="0" data-tip="${esc(t)}" aria-label="${esc(label + ". " + t)}">${esc(label)}</span>` : esc(label); };
  const share = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const MIN_YM = "2022-01", MAX_YM = LAST_DAY.slice(0, 7);
  const ymEnd = (ym) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); return d > LAST_DAY ? LAST_DAY : d; };
  const shiftYm = (ym, n) => { const [y, m] = ym.split("-").map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
  const ymList = (a, b) => { const out = []; for (let x = a; x <= b; x = shiftYm(x, 1)) out.push(x); return out; };
  const ymLabel = (ym) => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  const ORG_PRESETS = [["ytd", "2026 so far", "2026-01", MAX_YM], ["y25", "2025", "2025-01", "2025-12"], ["y24", "2024", "2024-01", "2024-12"],
    ["l12", "Last 12 months", "2025-12", MAX_YM], ["l36", "Last 3 years", "2023-12", MAX_YM], ["all", "Since 2022", MIN_YM, MAX_YM]];

  // Department colours follow the department, never its rank in the current view.
  const DEPT_COLOR = (() => {
    const order = [...PX.groupBy(D.employees.filter((e) => PX.isActiveAt(e, SNAP) && e.department !== "Executive"), (e) => e.department).entries()]
      .sort((a, b) => b[1].length - a[1].length).map(([d]) => d);
    const m = new Map(order.map((d, i) => [d, C.CATEGORICAL[i % C.CATEGORICAL.length]]));
    return (d) => m.get(d) || "#8A8FA6";
  })();
  // Levels read light (junior) to dark (senior), so the shade itself says how senior a block is.
  const levelTint = (hex, l) => { const n = PX.LEVEL_ORDER.length - 1, i = Math.max(0, PX.LEVEL_ORDER.indexOf(l)); return C.mix(hex, "#FFFFFF", 0.62 * (1 - i / n)); };
  const tint = (hex, i) => C.mix(hex, "#FFFFFF", [0, 0.22, 0.38, 0.5, 0.12, 0.3, 0.45][i % 7]);
  // Gender hues: their own validated set, kept apart from the blue used for counts elsewhere.
  const GENDERS = [["Woman", "Women", "#7A63C9"], ["Man", "Men", "#2E9E8F"], ["Non-binary", "Non-binary", "#C98420"]];
  const AGES = ["18-24", "25-34", "35-44", "45-54", "55+"];
  const LEADER_LEVELS = new Set(["Manager", "Director", "VP", "C-Level"]);

  // A plain select keeps month names in English whatever the browser's language (a native month input would not).
  const monthSelect = (id, label, val) => `<select id="${id}" aria-label="${label} month">${ymList(MIN_YM, MAX_YM).reverse()
    .map((m) => `<option value="${m}"${m === val ? " selected" : ""}>${ymLabel(m)}</option>`).join("")}</select>`;

  // Each page keeps its own period: Org Design starts on this year, Turnover on the last 3 years.
  const rangeKeys = () => (state.page === "turnover" ? ["toFrom", "toTo"] : ["orgFrom", "orgTo"]);
  function rangeControl() {
    const [kf, kt] = rangeKeys();
    const preset = (ORG_PRESETS.find((p) => p[2] === state[kf] && p[3] === state[kt]) || [""])[0];
    return `<div class="range" role="group" aria-label="Period">
      <span class="dd-k">From</span>${monthSelect("f-from", "From", state[kf])}
      <span class="dd-k">to</span>${monthSelect("f-to", "To", state[kt])}
      <span class="range-sep" aria-hidden="true"></span>
      <span class="dd-k">or pick</span>
      <select id="f-preset" aria-label="Common periods">${preset ? "" : `<option value="" selected disabled>Custom period</option>`}${ORG_PRESETS.map(([k, l]) => `<option value="${k}"${k === preset ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
      ${state.page === "turnover" ? "" : `<label class="chk"><input type="checkbox" id="f-cmp"${state.orgCmp ? " checked" : ""}> Compare with a year earlier</label>`}</div>`;
  }

  /* One row per person active at the as-of date. Structure only: no gender, age, country, exit or survey data. */
  function peopleRows(act, asOf) {
    const orgSize = PX.orgSizes(ctx, asOf);
    return act.map((e) => {
      const reports = (ctx.children.get(e.employee_id) || []).filter((c) => PX.isActiveAt(ctx.byId.get(c), asOf)).length;
      const mgr = ctx.byId.get(e.manager_id);
      return { id: e.employee_id, name: e.full_name, title: e.job_title, department: e.department, area: e.area, team: e.team, level: e.level,
        managerId: mgr ? mgr.employee_id : "", manager: mgr ? mgr.full_name : "", leader: reports > 0, reports, org: orgSize(e.employee_id),
        layer: PX.layerOf(ctx, e), tenure: PX.tenureYears(e, asOf) };
    });
  }

  const PT_COLS = [["name", "Name"], ["title", "Job title"], ["department", "Department"], ["area", "Area"], ["team", "Team"], ["level", "Level"],
    ["manager", "Manager"], ["reports", "Direct reports"], ["org", "Whole org"], ["layer", "Layer"], ["tenure", "Years here"]];
  const PT_NUM = new Set(["reports", "org", "layer", "tenure"]);
  let peopleCache = [];

  function spanMatch(r) {
    const p = state.spanPick;
    if (p == null) return true;
    return /\+$/.test(p) ? r.reports >= parseInt(p, 10) : r.reports === Number(p);
  }

  // Tenure bands as in PX.tenureBands: under 1, 1 to 2, 2 to 4, 4 or more years.
  const TEN_RANGES = [[0, 1], [1, 2], [2, 4], [4, Infinity]];
  // After a re-render focus moves back to the clicked control, which cancels a smooth scroll; scroll on the next frame.
  const toPeople = () => setTimeout(() => document.getElementById("people-anchor").scrollIntoView({ behavior: "smooth" }), 60);
  function tenMatch(r) {
    const p = state.tenPick;
    if (!p) return true;
    if (p.cut && r[p.cut] !== p.group) return false;
    if (p.band == null) return true;
    const [lo, hi] = TEN_RANGES[p.band];
    return r.tenure >= lo && r.tenure < hi;
  }

  function peopleView() {
    const q = state.pt.q.trim().toLowerCase();
    let rows = peopleCache.filter((r) => spanMatch(r) && tenMatch(r) && (!q || [r.name, r.title, r.team, r.area, r.manager].some((s) => s.toLowerCase().includes(q))));
    const { sort, dir } = state.pt;
    rows = rows.slice().sort((a, b) => {
      let va = a[sort], vb = b[sort];
      if (sort === "level") { va = PX.LEVEL_ORDER.indexOf(va); vb = PX.LEVEL_ORDER.indexOf(vb); }
      return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * dir || a.name.localeCompare(b.name);
    });
    return rows;
  }

  function peopleTableHtml() {
    const rows = peopleView();
    const th = PT_COLS.map(([k, l]) => {
      const on = state.pt.sort === k;
      return `<th class="${PT_NUM.has(k) ? "num" : ""}"${TERMS[l] ? ` data-tip="${esc(TERMS[l])}"` : ""} aria-sort="${on ? (state.pt.dir > 0 ? "ascending" : "descending") : "none"}"><button type="button" class="sort${on ? " on" : ""}" data-sort="${k}">${esc(l)}${on ? (state.pt.dir > 0 ? " ↑" : " ↓") : ""}</button></th>`;
    }).join("");
    const body = rows.map((r) => `<tr>
      <td><span class="pname">${esc(r.name)}</span>${r.leader ? `<span class="pill">Leader</span>` : ""}</td><td class="ttl" title="${esc(r.title)}">${esc(r.title)}</td>
      <td><span class="dot" style="background:${DEPT_COLOR(r.department)}"></span>${esc(r.department)}</td><td>${esc(r.area)}</td><td>${esc(r.team)}</td><td>${esc(r.level)}</td>
      <td>${r.managerId ? `<button type="button" class="link" data-leader-id="${esc(r.managerId)}" title="Filter to ${esc(r.manager)}'s organisation">${esc(r.manager)}</button>` : "-"}</td>
      <td class="num">${r.leader ? r.reports : "-"}</td><td class="num">${r.leader ? r.org : "-"}</td><td class="num">${r.layer}</td><td class="num">${r.tenure.toFixed(1)}</td></tr>`).join("");
    return `<div class="pt-count">${rows.length} ${rows.length === 1 ? "person" : "people"}${rows.length !== peopleCache.length ? ` of ${peopleCache.length}` : ""}</div>
      <div class="scroll people-box"><table class="dtable people"><thead><tr>${th}</tr></thead><tbody>${body || `<tr><td colspan="${PT_COLS.length}" class="none">Nobody matches this search.</td></tr>`}</tbody></table></div>`;
  }

  /* One level at a time: departments, then the areas of one department, then the teams of one area.
     The toggle shows every area or every team at once, still flat, coloured by department. */
  /* Department > area > team blocks, coloured by department, with drill-down. Shared by both pages:
     opts.ns names the state it keeps (tm = Org Design people, to = Turnover exits), opts.base is the whole selection
     (it decides where the view opens), opts.noun words a count, opts.extra(dept, area, team) adds to a tooltip. */
  function compositionTree(act, opts) {
    opts = opts || {};
    const ns = opts.ns || "tm", P = ns + "Path", L = ns + "Level";
    const pool = (xs) => xs.map((e) => (PX.LEADERSHIP_UNITS.test(e.team) ? Object.assign({}, e, { team: "Leadership" }) : e));
    const pooled = pool(act), basePooled = opts.base ? pool(opts.base) : pooled;
    const extra = opts.extra || (() => "");
    // Open at the first level where the selection splits: one department opens on its areas, one area on its teams.
    // Leaders-only groups and the Executive do not count, so a leader's own leadership group does not stop the jump.
    const core = basePooled.filter((e) => e.team !== "Leadership" && e.department !== "Executive");
    const auto = [];
    const ds = new Set(core.map((e) => e.department));
    if (ds.size === 1) {
      auto.push([...ds][0]);
      const as = new Set(core.map((e) => e.area));
      if (as.size === 1) {
        auto.push([...as][0]);
        const ts = new Set(core.map((e) => e.team));
        if (ts.size === 1) auto.push([...ts][0]);
      }
    }
    // A drill the user made is kept while it still fits the selection; otherwise fall back to the automatic start.
    const tp = state[P];
    const fits = tp.length >= auto.length && auto.every((x, i) => tp[i] === x) &&
      (!tp[0] || pooled.some((e) => e.department === tp[0])) && (!tp[1] || pooled.some((e) => e.department === tp[0] && e.area === tp[1])) &&
      (!tp[2] || pooled.some((e) => e.department === tp[0] && e.area === tp[1] && e.team === tp[2]));
    const path = fits ? tp : auto, lvl = state[L];
    const people = opts.noun || ((n) => `${n} ${n === 1 ? "person" : "people"}`);
    const sorted = (m) => [...m.entries()].sort((a, b) => b[1].length - a[1].length);
    let cells, rows, level;
    if (!path.length && lvl === "department") {
      level = "departments";
      cells = sorted(PX.groupBy(pooled, (e) => e.department)).map(([d, m]) => ({ label: d, value: m.length, text: m.length, color: DEPT_COLOR(d),
        drill: d === "Executive" ? null : `${ns}|d|${d}`, tip: `${d}: ${people(m.length)}${extra(d)}${d === "Executive" ? "" : ". Click to see its areas."}` }));
      cells.forEach((c) => (c.row = [c.label, "", "", ""]));
    } else if (!path.length && lvl === "level") {
      // Seniority across the whole selection, in level order for the shades (no department colour: it mixes them all).
      level = "levels";
      cells = sorted(PX.groupBy(pooled, (e) => e.level)).map(([l, m]) => ({ label: l, value: m.length, text: m.length,
        color: levelTint("#7A63C9", l), tip: `${l}: ${people(m.length)}${extra("", null, null, l)}` }));
      cells.forEach((c) => (c.row = ["", "", "", c.label]));
    } else if (!path.length) {
      const key = lvl;
      level = key === "area" ? "areas" : "teams";
      cells = sorted(PX.groupBy(pooled, (e) => e.department + "|" + e[key])).map(([k, m]) => {
        const [d, x] = k.split("|");
        const a0 = key === "team" ? m[0].area : x;
        return { label: x, value: m.length, text: m.length, color: DEPT_COLOR(d), drill: d === "Executive" ? null : key === "area" ? `${ns}|a|${d}|${x}` : `${ns}|t|${d}|${a0}|${x}`,
          tip: `${x} (${d}): ${people(m.length)}${key === "area" ? extra(d, x) : extra(d, a0, x)}${d === "Executive" ? "" : key === "area" ? ". Click to see its teams." : ". Click to see its levels."}`, d, a0 };
      });
      cells.forEach((c) => (c.row = [c.d, c.a0, key === "team" ? c.label : "", ""]));
    } else if (path.length === 1) {
      const d = path[0];
      level = "areas";
      cells = sorted(PX.groupBy(pooled.filter((e) => e.department === d), (e) => e.area)).map(([a, m], i) => ({ label: a, value: m.length, text: m.length,
        color: tint(DEPT_COLOR(d), i), drill: `${ns}|a|${d}|${a}`, tip: `${a}: ${people(m.length)}${extra(d, a)}. Click to see its teams.` }));
      cells.forEach((c) => (c.row = [d, c.label, "", ""]));
    } else if (path.length === 2) {
      const [d, a] = path;
      level = "teams";
      cells = sorted(PX.groupBy(pooled.filter((e) => e.department === d && e.area === a), (e) => e.team)).map(([t, m], i) => ({ label: t, value: m.length, text: m.length,
        color: tint(DEPT_COLOR(d), i), drill: `${ns}|t|${d}|${a}|${t}`, tip: `${t}: ${people(m.length)}${extra(d, a, t)}. Click to see its levels.` }));
      cells.forEach((c) => (c.row = [d, a, c.label, ""]));
    } else {
      // Last level: seniority inside one team, in the usual level order for the colours.
      const [d, a, t] = path;
      level = "levels";
      cells = sorted(PX.groupBy(pooled.filter((e) => e.department === d && e.area === a && e.team === t), (e) => e.level)).map(([l, m]) => ({ label: l, value: m.length, text: m.length,
        color: levelTint(DEPT_COLOR(d), l), tip: `${l} in ${t}: ${people(m.length)}${extra(d, a, t, l)}` }));
      cells.forEach((c) => (c.row = [d, a, t, c.label]));
    }
    // A page can resize and recolour the blocks (Turnover: sized by headcount, coloured by rate); a block it drops is left out.
    if (opts.cell) cells = cells.map((c) => opts.cell(c, { d: c.row[0], a: c.row[1] || null, t: c.row[2] || null, l: c.row[3] || null })).filter(Boolean).sort((x, y) => y.value - x.value);
    rows = cells.map((c) => c.row.concat([c.value]));
    const steps = [["All departments", 0]].concat(path.map((p, i) => [p, i + 1]));
    // Levels above the automatic start are context only: the selection has nothing else there to go back to.
    const crumbs = `<nav class="crumbs" aria-label="Where you are">${steps.map(([l, i], k) => k === steps.length - 1
      ? `<span aria-current="true">${esc(l)}</span>`
      : k < auto.length ? (k === 0 ? "" : `<span class="crumb-fixed">${esc(l)}</span><span aria-hidden="true">›</span>`)
      : `<button type="button" class="link" data-crumb="${ns}|${i}">${esc(l)}</button><span aria-hidden="true">›</span>`).join("")}
      <em>· ${cells.length === 1 ? `one ${level.replace(/s$/, "")}, so nothing to split` : `showing ${level}${auto.length && path.length === auto.length ? `, the first level where this selection splits` : ""}`}</em></nav>`;
    const legend = !path.length && lvl !== "department" && lvl !== "level"
      ? C.legend([...new Set(cells.map((c) => c.d))].filter((d) => d !== "Executive").map((d) => ({ name: d, color: DEPT_COLOR(d) }))) : "";
    // A single block says nothing about distribution, so it shrinks to a slim bar.
    return { html: C.treemap(cells, { flat: true, height: cells.length === 1 ? 64 : opts.height || 300, label: `${opts.what || "People"} by ${level}` }), crumbs, legend, rows, level, cells, path };
  }

  /* Split rows (100%) with small-cell protection per row: cells of 1 or 2 are pooled into one hatched "hidden" segment,
     with one more cell if needed, so the row total cannot give them back. Rows under 3 people are left out. */
  function demoRows(groups, keys) {
    let left = 0;
    const rows = [];
    groups.forEach(([label, m]) => {
      if (m.length < PX.MIN_GROUP) { left++; return; }
      const vals = keys.map(([k]) => m.filter((e) => e.gender === k || e.age_band === k).length);
      rows.push({ label, n: m.length, vals, hide: PX.protectCells(vals) });
    });
    return { rows, left };
  }
  function demoBars(rows, keys) {
    return `<div class="hbars">${rows.map((r) => {
      const hid = r.vals.reduce((a, v, i) => a + (r.hide[i] ? v : 0), 0);
      const segs = r.vals.map((v, i) => (r.hide[i] || !v ? "" : `<i style="width:${(v / r.n) * 100}%;background:${keys[i][2]};color:${C.ink(keys[i][2])}">${v / r.n >= 0.09 ? Math.round((v / r.n) * 100) + "%" : ""}</i>`)).join("");
      const tip = `${r.label}: ` + keys.map(([, l], i) => `${l} ${r.hide[i] ? "hidden" : r.vals[i]}`).join(", ");
      return `<div class="hrow s100" data-tip="${esc(tip)}"><div class="hlabel" title="${esc(r.label)}">${esc(r.label)}</div>
        <div class="split">${segs}${hid ? `<i class="hatch" style="width:${(hid / r.n) * 100}%"></i>` : ""}</div><div class="hvalue">${r.n}</div></div>`;
    }).join("")}</div>`;
  }

  function orgPage() {
    const list = scopeList();
    const from = state.orgFrom, to = state.orgTo;
    const asOf = ymEnd(to), startD = ymEnd(shiftYm(from, -1));
    const facts = PX.orgFacts(ctx, list, asOf);
    const act = facts.active;
    const bar = toolbar(rangeControl());
    const scopeTxt = "Structure and movement are shown in full. Demographic groups under 3 people stay hidden.";
    if (!act.length) return bar + scopeLine(scopeTxt) + empty("Nobody matches this selection. Try removing a filter.");

    const start = PX.headcountAt(list, startD), end = act.length;
    const fl = PX.flows(list, from + "-01", asOf);
    const net = end - start;
    const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
    const span = `${ymLabel(from)} to ${ymLabel(to)}`;

    const months = ymList(from, to);
    const cmpMonths = months.map((m) => shiftYm(m, -12));
    const series = months.map((m) => PX.headcountAt(list, ymEnd(m)));
    const cmpSeries = state.orgCmp ? cmpMonths.map((m) => PX.headcountAt(list, ymEnd(m))) : null;
    const cmpEnd = cmpSeries ? cmpSeries[cmpSeries.length - 1] : null;


    const stats = strip(
      { label: "Active people", value: end, spark: C.spark(series), sub: `as of ${mLong(asOf)}${cmpEnd != null ? ` · ${cmpEnd} a year earlier` : ""}` },
      [["Net change", sign(net), span], ["Joined", fl.hires, span], ["Left", fl.exits, span],
        ["Teams", facts.teams.length, "excluding leadership groups"]]);

    // 01. Headcount and movement
    const pts = months.map((m, i) => ({ label: mLabel(ymEnd(m)), value: series[i],
      tip: `${ymLabel(m)}: ${series[i]} people${cmpSeries ? ` (a year earlier: ${cmpSeries[i]})` : ""}` }));
    const cLine = card({ span: 8, title: "How has headcount moved?",
      sub: cmpEnd != null ? `Ended at ${end}, ${end === cmpEnd ? "the same as" : end > cmpEnd ? `${end - cmpEnd} more than` : `${cmpEnd - end} fewer than`} the same month a year earlier.` : `Active people at the end of each month, ${span}.`,
      tools: cmpSeries ? C.legend([{ name: span, color: COLORS.blue }, { name: `${ymLabel(cmpMonths[0])} to ${ymLabel(cmpMonths[cmpMonths.length - 1])}`, color: "#A39CB8" }]) : "",
      body: months.length < 2 ? `<p class="note">Pick at least two months to see a trend.</p>` : C.line(pts, { label: "Headcount by month", tight: true, area: !cmpSeries, compare: cmpSeries, width: cardW(8), height: 250,
        notes: [{ i: pts.length - 1, text: `${end}` }] }),
      note: "Active people at the end of each month. The axis does not start at zero, so small changes are visible." + (cmpSeries ? " The dashed line is the same months a year earlier." : ""),
      data: tbl(["Month", "Active people"].concat(cmpSeries ? ["A year earlier"] : []), months.map((m, i) => [ymLabel(m), series[i]].concat(cmpSeries ? [cmpSeries[i]] : []))) });

    const cBridge = card({ span: 4, title: "Where did the change come from?",
      sub: fl.hires === fl.exits ? "Joiners and leavers cancelled out." : fl.hires > fl.exits ? `${fl.hires - fl.exits} more ${fl.hires - fl.exits === 1 ? "person" : "people"} joined than left.` : `${fl.exits - fl.hires} more ${fl.exits - fl.hires === 1 ? "person" : "people"} left than joined.`,
      body: C.bridge({ startLabel: `Start of ${ymLabel(from)}`, start, joined: fl.hires, left: fl.exits, endLabel: `End of ${ymLabel(to)}`, end }),
      note: "People who joined and left within the period count in both." });

    const grain = state.orgGrain;
    const buckets = grain === "month"
      ? months.map((m) => ({ label: mLabel(ymEnd(m)), from: m + "-01", to: ymEnd(m) }))
      : [...new Set(months.map((m) => `${m.slice(0, 4)}-Q${Math.ceil(+m.slice(5, 7) / 3)}`))].map((q) => {
        const [y, qq] = q.split("-Q").map(Number);
        const f = `${y}-${String((qq - 1) * 3 + 1).padStart(2, "0")}`, l = shiftYm(f, 2);
        const a = f < from ? from : f, b = l > to ? to : l;
        return { label: `Q${qq} ${String(y).slice(2)}${a !== f || b !== l ? "*" : ""}`, from: a + "-01", to: ymEnd(b) };
      });
    const flowCats = buckets.map((b) => { const x = PX.flows(list, b.from, b.to); return { label: b.label, up: x.hires, down: x.exits,
      tip: `${b.label}: ${x.hires} joined, ${x.exits} left, net ${sign(x.hires - x.exits)}` }; });
    const ahead = flowCats.filter((c) => c.up > c.down).length, behind = flowCats.filter((c) => c.up < c.down).length;
    const unit = grain === "month" ? "months" : "quarters";
    const cFlow = card({ title: "Who joined and who left?", sub: ahead ? `More people joined than left in ${ahead} of ${flowCats.length} ${unit}.` : behind ? `More people left than joined in ${behind} of ${flowCats.length} ${unit}.` : `Joiners and leavers matched in every ${unit.replace(/s$/, "")}.`,
      tools: seg("orgGrain", [["quarter", "By quarter"], ["month", "By month"]], grain, "Time unit") +
        C.legend([{ name: "Joined", color: COLORS.blue }, { name: "Left", color: COLORS.rose }, { name: "Net change", color: COLORS.ink }]),
      body: C.mirror(flowCats, { label: "Joiners and leavers", width: wideW(), height: 300 }),
      note: `Joiners above the line, leavers below, and the dotted line is the net change.${grain === "quarter" ? " * marks a quarter only partly inside the period." : ""}`,
      data: tbl([grain === "month" ? "Month" : "Quarter", "Joined", "Left", "Net change"], flowCats.map((c) => [c.label, c.up, c.down, c.up - c.down])) });

    // 02. Structure
    const spans = PX.spansOf(ctx, list, asOf);
    const leaders = spans.length, ics = end - leaders;
    const ratio = leaders ? ics / leaders : null;
    const maxLayer = Math.max(...act.map((e) => PX.layerOf(ctx, e)));
    const thin = spans.filter((s) => s.reports <= 2).length;
    const wide = spans.filter((s) => s.reports > SPAN_BAND[1]).length;
    const kpis = `<div class="kpis">
      <div class="kpi"><div class="stat-k">${term("People per leader")}</div><div class="stat-v">${ratio == null ? "-" : ratio.toFixed(1)}</div><div class="stat-s">${ics} individual contributors, ${leaders} leaders</div></div>
      <div class="kpi"><div class="stat-k">${term("Reporting layers")}</div><div class="stat-v">${maxLayer}</div><div class="stat-s">Levels from the CEO down to people who manage nobody. More layers usually means slower decisions.</div></div>
      <div class="kpi"><div class="stat-k">${term("Leaders with 1 or 2 reports", TERMS["Leaders with 1–2"])}</div><div class="stat-v">${thin}</div><div class="stat-s">${share(thin, leaders)}% of leaders. Often leaders of leaders, or teams still being built.</div></div>
      <div class="kpi"><div class="stat-k">${term(`Leaders with more than ${SPAN_BAND[1]}`, TERMS["Leaders with more than 8"])}</div><div class="stat-v">${wide}</div><div class="stat-s">${share(wide, leaders)}% of leaders. Worth a look for workload.</div></div></div>`;

    const maxR = Math.max(1, ...spans.map((s) => s.reports)), cap = Math.min(maxR, 14);
    const cols = [];
    for (let r = 1; r <= cap; r++) {
      const key = r === cap && maxR > cap ? cap + "+" : String(r);
      const n = spans.filter((s) => (/\+$/.test(key) ? s.reports >= r : s.reports === r)).length;
      cols.push({ label: key, value: n, selected: state.spanPick === key, action: `data-span="${key}"`,
        tip: `${n} leader${n === 1 ? "" : "s"} with ${key} direct report${r === 1 ? "" : "s"}. Click to list them in the people table.` });
    }
    const inBand = spans.filter((s) => s.reports >= SPAN_BAND[0] && s.reports <= SPAN_BAND[1]).length;
    const cSpan = card({ title: "Are managers stretched?",
      sub: leaders ? `${inBand} of ${leaders} leaders have ${SPAN_BAND[0]} to ${SPAN_BAND[1]} direct reports. Click a bar to list those leaders in the people table.` : "Nobody in this selection has direct reports.",
      body: leaders ? C.columns(cols, { label: "Leaders by number of direct reports", xTitle: "Direct reports per leader", width: wideW(), height: 300,
        band: SPAN_BAND[0] <= cap ? { from: SPAN_BAND[0] - 1, to: Math.min(SPAN_BAND[1], cap) - 1, label: `Common range, ${SPAN_BAND[0]} to ${SPAN_BAND[1]}` } : null }) : "",
      note: `${SPAN_BAND[0]} to ${SPAN_BAND[1]} is a common rule of thumb, not a target. Counts are as of ${mLong(asOf)}.`,
      data: tbl(["Leader", "Level", "Team", "Direct reports"], spans.slice().sort((a, b) => b.reports - a.reports).map((s) => [s.e.full_name, s.e.level, s.e.team, s.reports])) });

    // Spans and layers group by group. A leader belongs to the group they sit in; their span counts all their reports.
    const sCut = state.spanCut;
    const spanBy = new Map(spans.map((s) => [s.e.employee_id, s.reports]));
    const layerBy = new Map(act.map((e) => [e.employee_id, PX.layerOf(ctx, e)]));
    const med = (xs) => (xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2);
    const grp = [...PX.groupBy(act, (e) => e[sCut]).entries()].filter(([g]) => !(sCut === "team" && PX.LEADERSHIP_UNITS.test(g))).map(([g, m]) => {
      const ls = m.filter((e) => spanBy.has(e.employee_id)).map((e) => spanBy.get(e.employee_id)).sort((a, b) => a - b);
      const lays = m.map((e) => layerBy.get(e.employee_id));
      const L = ls.length;
      return { g, n: m.length, L, ppl: L ? (m.length - L) / L : null, med: L ? med(ls) : null, thin: ls.filter((r) => r <= 2).length,
        wide: ls.filter((r) => r > SPAN_BAND[1]).length, top: Math.min(...lays), deep: Math.max(...lays) };
    }).map((r) => Object.assign(r, { tiny: r.n < 5 }))
      // Groups under 5 people go last and are never shaded: one leader there says little about structure.
      .sort((a, b) => a.tiny - b.tiny || (a.ppl == null) - (b.ppl == null) || a.ppl - b.ppl || b.n - a.n);
    const heavy = grp.filter((r) => r.ppl != null && r.n >= 10)[0];
    const pplMax = Math.max(1, ...grp.map((r) => r.ppl || 0));
    const lowPpl = ratio ? ratio * 0.6 : 0;
    const grpBody = `<div class="scroll grp-box"><table class="dtable grp"><thead><tr><th>${esc(PX.CUTS[sCut].label)}</th><th class="num">People</th><th class="num">${term("Leaders")}</th>
      <th>${term("People per leader")}</th><th class="num">${term("Typical span")}</th><th class="num">${term("Leaders with 1–2")}</th><th class="num">${term("Leaders with more than 8")}</th><th class="num">${term("Layers")}</th></tr></thead><tbody>${grp.map((r) => `<tr>
        <td><span class="dot" style="background:${DEPT_COLOR(sCut === "department" ? r.g : (act.find((e) => e[sCut] === r.g) || {}).department)}"></span>${esc(r.g)}</td>
        <td class="num">${r.n}</td><td class="num">${r.L || "-"}</td>
        <td class="${!r.tiny && r.ppl != null && r.ppl < lowPpl ? "flag" : ""}">${r.ppl == null ? `<span class="muted">no leaders</span>` : `<span class="mini"><i style="width:${(r.ppl / pplMax) * 100}%"></i></span>${r.ppl.toFixed(1)}`}</td>
        <td class="num">${r.med == null ? "-" : r.med % 1 ? r.med.toFixed(1) : r.med}</td>
        <td class="num${!r.tiny && r.L && r.thin / r.L >= 0.5 ? " flag" : ""}">${r.L ? r.thin : "-"}</td><td class="num${!r.tiny && r.wide ? " flag" : ""}">${r.L ? r.wide : "-"}</td>
        <td class="num">${r.deep - r.top + 1}<small> (${r.top}–${r.deep})</small></td></tr>`).join("")}</tbody></table></div>`;
    const cSpanGrp = card({ title: `Where is the structure heaviest, by ${PX.CUTS[sCut].label.toLowerCase()}?`,
      sub: heavy && ratio ? `${heavy.g} has the most leaders for its size: one leader for every ${heavy.ppl.toFixed(1)} people, against ${ratio.toFixed(1)} overall.` : "Spans and layers group by group.",
      tools: seg("spanCut", [["department", "Department"], ["area", "Area"], ["team", "Team"]], sCut, "Break down by"),
      body: grpBody,
      note: `Sorted with the most leaders for their size first; groups under 5 people come last and are not shaded. Shaded cells are worth a look: fewer than ${lowPpl.toFixed(1)} people per leader (60% of the overall figure), half or more leaders with 1 or 2 reports, or anyone above ${SPAN_BAND[1]}. Typical span is the median number of direct reports. Layers counts how many reporting levels the group spans, with the first and last in brackets.`,
      data: tbl([PX.CUTS[sCut].label, "People", "Leaders", "People per leader", "Typical span", "Leaders with 1-2", `Leaders with more than ${SPAN_BAND[1]}`, "First layer", "Last layer"],
        grp.map((r) => [r.g, r.n, r.L, r.ppl == null ? "" : r.ppl.toFixed(1), r.med == null ? "" : r.med, r.thin, r.wide, r.top, r.deep])) });

    // 03. Distribution
    const comp = compositionTree(act);
    const levelSeg = comp.path.length ? "" : seg("tmLevel", [["department", "Departments"], ["area", "Areas"], ["team", "Teams"], ["level", "Levels"]], state.tmLevel, "Show");
    const top = comp.cells.filter((c) => c.label !== "Leadership")[0];
    const where = comp.path.length ? comp.path[comp.path.length - 1] : "";
    const inWhere = sum(comp.cells.map((c) => c.value));
    const cTree = card({ boxed: true, title: "How are people spread across the company?",
      sub: comp.cells.length === 1 ? `${inWhere === 1 ? "The 1 person" : `All ${inWhere} people`} in this selection ${inWhere === 1 ? "is" : "are"} in one ${comp.level.replace(/s$/, "")}: ${comp.cells[0].label}${where && where !== comp.cells[0].label ? ` (${comp.path.join(" › ")})` : ""}. Spans and tenure below say more about how it is shaped.`
        : (where ? `${where}: ${inWhere} people in ${comp.cells.length} ${comp.level}. ` : "") + (top ? `${top.label} is the largest, with ${top.value} people (${share(top.value, inWhere)}%).` : ""),
      tools: levelSeg + comp.legend,
      body: `<div class="tm-bar">${comp.crumbs}<span class="hint">${comp.cells.length === 1 || comp.path.length === 3 || comp.level === "levels" ? "" : "Click a block to go one level down."}</span></div>` + comp.html,
      note: "Blocks are sized by headcount and coloured by department. Leaders without a team of their own are pooled as Leadership.",
      data: tbl(["Department", "Area", "Team", "Level", "People"], comp.rows) });

    // 04. Experience
    const BANDS = ["Under 1 year", "1 to 2 years", "2 to 4 years", "4+ years"];
    const BAND_COLORS = [C.ramp(SCALES.blue, 0.3), C.ramp(SCALES.blue, 0.55), C.ramp(SCALES.blue, 0.78), C.ramp(SCALES.blue, 1)];
    const allBands = PX.tenureBands(act, asOf);
    const tens = act.map((e) => PX.tenureYears(e, asOf)).sort((a, b) => a - b);
    const median = tens.length ? (tens.length % 2 ? tens[(tens.length - 1) / 2] : (tens[tens.length / 2 - 1] + tens[tens.length / 2]) / 2) : 0;
    const cTenAll = card({ span: 4, title: "How long have people been here?",
      sub: `Half the people have been here ${median.toFixed(1)} years or more. ${share(allBands[0].value, end)}% are in their first year.`,
      body: `<div class="big-pair"><div><div class="stat-v">${median.toFixed(1)}</div><div class="stat-s">median years here</div></div>
        <div><div class="stat-v">${allBands[0].value}</div><div class="stat-s">in their first year</div></div></div>` +
        C.hbars(allBands.map((b, i) => ({ label: b.label, value: b.value, sub: share(b.value, end) + "%", color: BAND_COLORS[i], tip: `${b.label}: ${b.value} people. Click to list them in the people table.`,
          action: `data-ten="||${i}"`, selected: !!state.tenPick && !state.tenPick.cut && state.tenPick.band === i })), { color: COLORS.blue }),
      note: `Tenure as of ${mLong(asOf)}, for everyone in this selection.`,
      data: tbl(["Tenure", "People"], allBands.map((b) => [b.label, b.value])) });

    const eCut = state.expCut;
    const expRows = [...PX.groupBy(act, (e) => e[eCut]).entries()].filter(([g]) => !(eCut === "team" && PX.LEADERSHIP_UNITS.test(g)))
      .map(([label, m]) => { const v = PX.tenureBands(m, asOf).map((b) => b.value); return { label, values: v, n: m.length, fresh: v[0] / m.length, seasoned: v[3] / m.length,
        tip: `${label}: ${BANDS.map((b, i) => `${b} ${v[i]}`).join(", ")}` }; })
      .sort((a, b) => b.fresh - a.fresh || b.n - a.n);
    // The headline only picks groups of 5 or more, so one person cannot make a team "the most experienced".
    const pool = expRows.filter((r) => r.n >= 5).length ? expRows.filter((r) => r.n >= 5) : expRows;
    const freshest = pool[0], seasoned = pool.slice().sort((a, b) => b.seasoned - a.seasoned)[0];
    const cExp = card({ span: 8, title: "Where are newcomers concentrated, and where is the experience?",
      sub: expRows.length === 1 ? `${freshest.label}: ${share(freshest.values[0], freshest.n)}% in their first year, ${share(freshest.values[3], freshest.n)}% here 4 years or more.`
        : freshest ? `${freshest.label} has the most people in their first year (${share(freshest.values[0], freshest.n)}%). ${seasoned.label} is the most experienced: ${share(seasoned.values[3], seasoned.n)}% have been here 4 years or more.` : "",
      tools: seg("expCut", [["department", "Department"], ["area", "Area"], ["team", "Team"]], eCut, "Break down by") + `<span class="hint">Click a segment to list those people below.</span>` + C.legend(BANDS.map((b, i) => ({ name: b, color: BAND_COLORS[i] }))),
      body: `<div class="scroll exp-box">${C.stack100(expRows, BANDS.map((b, i) => ({ name: b, color: BAND_COLORS[i] })), {
        action: (r, i) => `data-ten="${eCut}|${esc(r.label)}|${i}"`,
        selected: (r, i) => !!state.tenPick && state.tenPick.cut === eCut && state.tenPick.group === r.label && state.tenPick.band === i })}</div>`,
      note: "Sorted by the share of people in their first year. The number on the right is the group's headcount: in very small groups one person moves the shares a lot." + (eCut === "team" ? " Leaders without a team of their own are not listed." : ""),
      data: tbl([PX.CUTS[eCut].label].concat(BANDS, ["People"]), expRows.map((r) => [r.label].concat(r.values, [r.n]))) });

    // 05. Demographics
    // Gender by group is shown as the share of women only: men and non-binary are never split below company level,
    // so a small non-binary count cannot be worked out. Rows where women or everyone else number 1 or 2 are hidden.
    const gCut = state.demoCut;
    const gOrder = gCut === "level" ? (a, b) => PX.LEVEL_ORDER.indexOf(b[0]) - PX.LEVEL_ORDER.indexOf(a[0]) : (a, b) => b[1].length - a[1].length;
    const gGroups = [...PX.groupBy(act, (e) => e[gCut]).entries()].sort(gOrder).filter(([, m]) => m.length >= PX.MIN_GROUP);
    const gLeft = new Set(act.map((e) => e[gCut])).size - gGroups.length;
    const all = demoRows([["Everyone", act]], GENDERS).rows[0];
    const womenN = act.filter((e) => e.gender === "Woman").length;
    const womenAll = share(womenN, end);
    const gOk = all && !all.hide[0] && !small(end - womenN);
    const wRows = gGroups.map(([label, m]) => {
      const w = m.filter((e) => e.gender === "Woman").length;
      const hide = small(w) && w > 0 || small(m.length - w) && m.length - w > 0;
      return { label, value: hide ? 0 : (w / m.length) * 100, text: hide ? "–" : Math.round((w / m.length) * 100) + "%", sub: hide ? "" : `${w} of ${m.length}`, delta: hide || !gOk ? null : Math.round((w / m.length) * 100) - womenAll, muted: hide,
        color: "#7A63C9", tip: hide ? `${label}: ${HIDDEN_TIP}` : `${label}: ${w} women out of ${m.length} people` };
    });
    const leadAct = act.filter((e) => LEADER_LEVELS.has(e.level));
    const wLead = leadAct.filter((e) => e.gender === "Woman").length;
    const leadOk = leadAct.length >= PX.MIN_GROUP && !small(wLead) && !small(leadAct.length - wLead);
    const cGender = card({ span: 8, title: `Are women represented in every ${PX.CUTS[gCut].label.toLowerCase()}?`,
      sub: all && !all.hide[0] && !small(end - womenN) ? `Women are ${womenAll}% of everyone${leadOk ? ` and ${share(wLead, leadAct.length)}% of managers and above` : ""}.` : "This selection is too small to show gender.",
      tools: seg("demoCut", [["level", "Level"], ["department", "Department"], ["area", "Area"], ["team", "Team"]], gCut, "Break down by"),
      body: (all ? `<div class="demo-all"><div class="demo-k">Everyone</div>${demoBars([all], GENDERS).replace('<div class="hlabel" title="Everyone">Everyone</div>', '<div class="hlabel"></div>')}
        ${C.legend(GENDERS.map(([, l, c]) => ({ name: l, color: c })).concat(all.hide.some(Boolean) ? [{ name: "Hidden", color: "#E2DDEC" }] : []))}</div>` : "") +
        `<div class="demo-k">Share of women${gCut === "level" ? ", most senior first" : ", largest first"}${gOk ? `. Compared with ${womenAll}% for everyone` : ""}</div>` +
        `<div class="scroll w-box">${C.hbars(wRows.map((r) => Object.assign({}, r, { sub: r.delta == null ? r.sub : `${r.sub} · ${r.delta > 0 ? "+" : r.delta < 0 ? "−" : "±"}${Math.abs(r.delta)} pts` })), { color: "#7A63C9", max: 100 })}</div>`,
      note: `Below company level only the share of women is shown, so small groups of men or non-binary people cannot be worked out. Groups where women or everyone else number 1 or 2 are hidden.${gLeft ? ` ${plural(gLeft, PX.CUTS[gCut].label.toLowerCase())} with fewer than 3 people ${gLeft === 1 ? "is" : "are"} left out.` : ""}`,
      data: tbl([PX.CUTS[gCut].label, "Women", "People"], gGroups.map(([label, m], i) => [label, wRows[i].muted ? "hidden" : m.filter((e) => e.gender === "Woman").length, m.length])) });

    let ageKeys = AGES.slice();
    const ageCount = (k) => act.filter((e) => (k === "45+" ? e.age_band === "45-54" || e.age_band === "55+" : e.age_band === k)).length;
    if (small(ageCount("45-54")) && ageCount("45-54") > 0 || small(ageCount("55+")) && ageCount("55+") > 0) ageKeys = ["18-24", "25-34", "35-44", "45+"];
    const ageVals = ageKeys.map(ageCount);
    const ageHide = PX.protectCells(ageVals);
    const ageShown = ageKeys.map((a, i) => ({ label: a === "45+" ? "45 and over" : a, value: ageVals[i], hidden: ageHide[i] }));
    const under35 = ageHide[0] || ageHide[1] ? null : share(ageVals[0] + ageVals[1], end);
    const cAge = card({ span: 12, title: "How old is the workforce?",
      sub: under35 != null ? `${under35}% are under 35.` : "Some age groups are too small to show.",
      body: C.hbars(ageShown.map((a) => (a.hidden ? { label: a.label, value: 0, text: "–", muted: true, tip: `${a.label}: ${HIDDEN_TIP}` }
        : { label: a.label, value: a.value, sub: share(a.value, end) + "%", tip: `${a.label}: ${a.value} people` })), { color: COLORS.blue }),
      note: ageKeys.length < AGES.length ? "45 to 54 and 55+ are combined because one of them is too small to show." : ageHide.some(Boolean) ? "Age groups under 3 people are hidden, with one more so they cannot be worked out." : "",
      data: tbl(["Age", "People"], ageShown.map((a) => [a.label, a.hidden ? "hidden" : a.value])) });
    const byCountry = [...PX.groupBy(act, (e) => e.country).entries()].map(([label, m]) => ({ label, value: m.length })).sort((a, b) => b.value - a.value);
    const cShown = byCountry.filter((c) => !small(c.value));
    const cRest = sum(byCountry.filter((c) => small(c.value)).map((c) => c.value));
    if (cRest >= PX.MIN_GROUP) cShown.push({ label: "Other countries", value: cRest });
    const cCountry = card({ span: 12, title: "Where do people work from?", sub: cShown.length ? `${byCountry.length} countries. ${cShown[0].label} has ${share(cShown[0].value, end)}%.` : "",
      body: C.hbars(cShown.map((c) => ({ label: c.label, value: c.value, sub: share(c.value, end) + "%", tip: `${c.label}: ${c.value} people` })), { color: COLORS.blue }),
      note: hiddenNote(byCountry.filter((c) => small(c.value)).length, "country"),
      data: tbl(["Country", "People"], cShown.map((c) => [c.label, c.value])) });

    // Representation over time: share of women at each quarter end since 2022, for everyone and for people leading others
    // on that date. A point is left out when women or everyone else number 1 or 2, or the group is under 3.
    const isWoman = (e) => e.gender === "Woman";
    const womenShare = (m) => PX.safeShare(m, isWoman);
    // Follows the period picked above: month by month up to two years, quarter by quarter beyond that.
    const monthly = months.length <= 24;
    const tMonths = monthly ? months : months.filter((m) => +m.slice(5) % 3 === 0 || m === to);
    const trend = tMonths.map((m) => {
      const d = ymEnd(m), on = list.filter((e) => PX.isActiveAt(e, d));
      const lead = PX.leadersAt(ctx, list, d);
      const lab = !monthly && +m.slice(5) % 3 === 0 ? `Q${+m.slice(5) / 3} ${m.slice(2, 4)}` : mLabel(d);
      return { m, lab, all: womenShare(on), lead: womenShare(lead), n: on.length, nl: lead.length };
    });
    const pct = (v) => (v == null ? "hidden" : Math.round(v) + "%");
    const tFirst = trend.find((t) => t.all != null && t.lead != null), tLast = trend.slice().reverse().find((t) => t.all != null && t.lead != null);
    const moved = (a, b) => (pct(a) === pct(b) ? `stayed at ${pct(b)}` : `went from ${pct(a)} to ${pct(b)}`);
    const cTrend = card({ span: 12, title: "Is representation changing over time?",
      sub: tFirst && tLast && tFirst !== tLast ? `Between ${tFirst.lab} and ${tLast.lab}, women ${moved(tFirst.all, tLast.all)} of everyone, and ${moved(tFirst.lead, tLast.lead)} of people leading others.` : trend.length < 2 ? "Pick a longer period to see a trend." : "This selection is too small to show a trend.",
      tools: C.legend([{ name: "Women, share of everyone", color: "#7A63C9" }, { name: "Women, share of people leading others", color: COLORS.blue }]),
      body: trend.length < 2 ? "" : C.line(trend.map((t) => ({ label: t.lab, value: t.all, tip: `${t.lab}: women ${pct(t.all)} of everyone (${t.n} people), ${pct(t.lead)} of people leading others (${t.nl})` })),
        { label: "Share of women over time", color: "#7A63C9", width: wideW(), height: 260, tight: true, yFmt: (v) => v + "%", extra: [{ values: trend.map((t) => t.lead), color: COLORS.blue }] }),
      note: `End of each ${monthly ? "month" : "quarter"}, ${span}. For a longer view pick "Since 2022" above. The axis does not start at zero, so changes are visible. Leading others means having at least one direct report on that date. The demo data keeps each person's current manager, so past reporting lines are approximate.`,
      data: tbl([monthly ? "Month" : "Quarter", "People", "Women, share of everyone", "People leading others", "Women, share of leaders"], trend.map((t) => [t.lab, t.n, pct(t.all), t.nl, pct(t.lead)])) });

    // When a selection is too small, empty charts would look broken: say plainly that the data is held back, and why.
    const LOCK = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
    const privacy = (head, text) => `<div class="priv">${LOCK}<div><b>${esc(head)}</b><p>${esc(text)}</p></div></div>`;
    const genderHidden = !gOk, ageHidden = ageHide.every(Boolean), trendEmpty = !trend.some((t) => t.all != null);
    const demoOut = [
      genderHidden ? card({ span: 8, title: "Why is gender not shown here?", sub: `This selection has ${end} ${end === 1 ? "person" : "people"}, too few to show gender safely.`,
        body: privacy("Hidden to protect privacy, not missing",
          `With so few people, a figure like "1 of ${end}" would point to a specific person. Gender, and how it changes over time, only appear when every group shown has at least 3 people and nobody can be worked out by subtracting one number from another. Widen the selection, for example to a whole department, to see them.`) }) : cGender,
      `<div class="s4 stack">${ageHidden ? card({ span: 12, title: "How old is the workforce?", sub: "Hidden for this selection.",
        body: privacy("Every age group here is under 3 people", "Showing them would point to individuals, so the whole chart is held back.") }) : cAge}${cCountry}</div>`,
      genderHidden && trendEmpty ? "" : trendEmpty ? card({ span: 12, title: "Is representation changing over time?", sub: "Hidden for this selection.",
        body: privacy("Too few people at every point in time", "Each point would describe a handful of people, so the trend is held back. Widen the selection to see it.") }) : cTrend,
    ].join("");

    // 06. People
    peopleCache = peopleRows(act, asOf);
    const spanChip = state.spanPick != null ? `<button type="button" class="chip-x" data-clear-span><span>Direct reports</span>${esc(state.spanPick)}<i aria-hidden="true">×</i></button>` : "";
    const tenChip = state.tenPick ? `<button type="button" class="chip-x" data-clear-ten><span>Tenure</span>${esc([state.tenPick.group, state.tenPick.band != null ? BANDS[state.tenPick.band] : ""].filter(Boolean).join(" · "))}<i aria-hidden="true">×</i></button>` : "";
    const cPeople = card({ boxed: true, title: "Everyone in this selection", sub: `${end} people as of ${mLong(asOf)}. Click a column to sort, or a manager to filter the page to their organisation.`,
      tools: `<div class="pt-tools">${spanChip}${tenChip}<input type="search" id="pt-q" class="dd-search" placeholder="Search name, title, team or manager" value="${esc(state.pt.q)}" aria-label="Search people"></div>`,
      body: `<div id="pt">${peopleTableHtml()}</div>`,
      note: "Only structure is listed here. Gender, age, country, exit details and survey answers are never shown for individuals.",
      data: tbl(PT_COLS.map((c) => c[1]), peopleView().map((r) => [r.name, r.title, r.department, r.area, r.team, r.level, r.manager, r.reports, r.org, r.layer, r.tenure.toFixed(1)])) });

    // Highlights: the few findings most worth a leader's time, each with a suggested next step. Every candidate is scored
    // by how far it sits from the norm; the top three are shown. Rules use groups of 5 or more and respect the privacy rules.
    const hl = [];
    if (leaders >= 5 && thin / leaders >= 0.25) hl.push({ score: thin / leaders, sec: "02", tag: "Structure",
      text: `${thin} of ${leaders} leaders have only 1 or 2 direct reports.`,
      act: "Consider merging small teams or widening scope." });
    if (leaders >= 5 && wide / leaders >= 0.1) hl.push({ score: wide / leaders, sec: "02", tag: "Structure",
      text: `${wide} leaders have more than ${SPAN_BAND[1]} direct reports.`,
      act: "Check their workload; a team lead could help." });
    if (heavy && ratio && heavy.ppl < ratio * 0.6) hl.push({ score: 1 - heavy.ppl / ratio, sec: "02", tag: "Structure",
      text: `${heavy.g}: 1 leader per ${heavy.ppl.toFixed(1)} people, vs ${ratio.toFixed(1)} overall.`,
      act: "Check whether every leadership role is needed." });
    if (gOk) {
      const gap = [...PX.groupBy(act, (e) => e.level).entries()].filter(([, m]) => m.length >= 5).map(([l, m]) => {
        const w = m.filter((e) => e.gender === "Woman").length;
        return { l, n: m.length, w, ok: PX.safeShare(m, (e) => e.gender === "Woman") != null, d: Math.round((w / m.length) * 100) - womenAll };
      }).filter((r) => r.ok && r.d <= -10).sort((a, b) => a.d - b.d)[0];
      if (gap) hl.push({ score: 0.3 + -gap.d / 30, sec: "05", tag: "Representation",
        text: `Women hold ${share(gap.w, gap.n)}% of ${gap.l} roles, vs ${womenAll}% overall.`,
        act: `Review how people reach ${gap.l}: shortlists, promotions, exits below.` });
    }
    const freshAll = end ? allBands[0].value / end : 0;
    const fr = [...PX.groupBy(act, (e) => e.department).entries()].filter(([, m]) => m.length >= 10)
      .map(([g, m]) => ({ g, n: m.length, f: PX.tenureBands(m, asOf)[0].value })).sort((a, b) => b.f / b.n - a.f / a.n)[0];
    if (fr && freshAll && fr.f >= 3 && fr.f / fr.n >= freshAll * 1.6) hl.push({ score: fr.f / fr.n / freshAll / 4, sec: "04", tag: "Experience",
      text: `${fr.g}: ${share(fr.f, fr.n)}% in their first year, vs ${share(allBands[0].value, end)}% overall.`,
      act: "Check onboarding and buddy support there." });
    if (cmpEnd >= 20 && Math.abs(end - cmpEnd) / cmpEnd >= 0.05) hl.push({ score: (Math.abs(end - cmpEnd) / cmpEnd) * 5, sec: "01", tag: "Headcount",
      text: `Headcount is ${share(Math.abs(end - cmpEnd), cmpEnd)}% ${end > cmpEnd ? "higher" : "lower"} than a year earlier.`,
      act: end > cmpEnd ? "Check that leaders and onboarding keep pace." : "Check whether it is planned, and where it comes from." });
    const top3 = hl.sort((a, b) => b.score - a.score).slice(0, 3);
    const highlights = hlBlock(top3, "Picked automatically from this selection: the findings furthest from the norm, in groups of 5 or more. Next steps are starting points for a conversation, not decisions.");

    const defs = `<details class="defs" id="defs"><summary>How the numbers are defined</summary><dl>
      <dt>Active people</dt><dd>Everyone employed on the last day of a month: hired on or before it and not yet left.</dd>
      <dt>Joined, Left</dt><dd>Hire or leaving date inside the period. Someone who joined and left within it counts in both.</dd>
      <dt>Leader</dt><dd>Anyone with at least one active direct report on that date, whatever their job title. Everyone else is an individual contributor.</dd>
      <dt>People per leader</dt><dd>Individual contributors divided by leaders: the reverse of management weight. ${ratio ? `${ratio.toFixed(1)} means about 1 in ${Math.round(ratio + 1)} people leads others.` : ""}</dd>
      <dt>Direct reports, span</dt><dd>People who report straight to a leader. 4 to 8 is a common rule of thumb, not a target. Typical span is the median.</dd>
      <dt>Whole org</dt><dd>Everyone below a leader, at every level.</dd>
      <dt>Layer</dt><dd>Steps from the CEO (layer 1) down to the person.</dd>
      <dt>Teams</dt><dd>Teams with members. Groups that only hold leaders (named "… Leadership") are not counted as teams.</dd>
      <dt>Tenure</dt><dd>Years since the hire date, at the end of the period. Newcomers are in their first year.</dd>
      <dt>Representation</dt><dd>The share of women. Non-binary people are counted in everyone, but not split out below company level.</dd>
      <dt>Privacy</dt><dd>Gender, age and country groups under 3 people are hidden, with one more group when needed so they cannot be worked out. Structure and movement are shown in full: a leader already knows who joined or left their own team.</dd>
      <dt>Data</dt><dd>Fictional, generated with a fixed seed. Level, team and manager are each person's current ones (there is no history of moves), so past reporting lines are approximate.</dd>
    </dl></details>`;

    return bar + scopeLine(scopeTxt) + stats + highlights +
      section("01", "How has headcount changed?", `Month by month, and the joiners and leavers behind it, ${span}.`, "Headcount") + `<div class="grid">${cLine}${cBridge}${cFlow}</div>` +
      section("02", "Do leaders have room to support their people?", "Leaders are the scaffolding. With too many direct reports support thins out; with too few, layers pile up.", "Structure") + kpis + `<div class="grid">${cSpan}${cSpanGrp}</div>` +
      section("03", "How are people distributed?", "Departments, then areas, then teams. Click to go down a level.", "Distribution") + `<div class="grid">${cTree}</div>` +
      section("04", "Where is the experience?", "How long people have been here, overall and by group: where knowledge sits and where newcomers are.", "Tenure") + `<div class="grid">${cTenAll}${cExp}</div>` +
      section("05", "Who works here?", "Gender, age and location, today and over time. Groups under 3 people are never shown.", "Demographics") + `<div class="grid">${demoOut}</div>` +
      `<div id="people-anchor"></div>` + section("06", "Who is who?", "Everyone in this selection, with their place in the structure.", "People") + `<div class="grid">${cPeople}</div>` + defs;
  }

  /* ---------- Turnover ---------- */
  const HIDDEN_TIP = "hidden, so a small number cannot be worked out from the totals";

  function turnoverPage() {
    const list = scopeList();
    const fromYm = state.toFrom, toYm = state.toTo;
    const preset = ORG_PRESETS.find((p) => p[2] === fromYm && p[3] === toYm);
    const per = { from: fromYm + "-01", to: ymEnd(toYm),
      label: preset ? preset[1] : `${ymLabel(fromYm)} to ${ymLabel(toYm)}`,
      phrase: preset ? { ytd: "in 2026 so far", l12: "over the last 12 months", l36: "over the last 3 years", all: "since 2022" }[preset[0]] || `in ${preset[1]}` : `from ${ymLabel(fromYm)} to ${ymLabel(toYm)}` };
    const bar = toolbar(rangeControl());
    const scopeTxt = "Exits are shown in full: a leader already knows who left their team. Exit reasons, survey answers and demographic groups under 3 people stay hidden.";
    if (!list.length) return bar + scopeLine(scopeTxt) + empty("Nobody matches this selection. Try removing a filter.");

    // Every measure comes from logic.js (PX), so the tests check the same numbers the page shows.
    const t = PX.exitMeasures(list, per.from, per.to);
    const vol = t.vol, inv = t.inv;
    const annual = (n) => (t.avgHc ? (n / t.avgHc) * (12 / t.months) : null);
    const nEx = t.exits.length;
    // Below this, one exit moves a rate by many points: rates are still given, but trends and comparisons are not drawn.
    const SMALL_HC = 10;
    const tiny = t.avgHc < SMALL_HC;
    const onePt = t.avgHc ? Math.round((1 / t.avgHc) * (12 / t.months) * 100) : 0;
    const LOCK = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
    const INFO = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>`;
    const panel = (icon, head, text) => `<div class="priv">${icon}<div><b>${esc(head)}</b><p>${esc(text)}</p></div></div>`;
    // The wording depends on who is looking: a leader seeing their whole tree cannot widen it, a filtered view can.
    const whole = list.length === scopeAll().length;
    const nowN = list.filter((e) => PX.isActiveAt(e, per.to)).length, avgN = Math.round(t.avgHc);
    const sizeTxt = `${avgN} ${avgN === 1 ? "person" : "people"} on average ${per.phrase}${nowN !== avgN ? ` (${nowN} at the end)` : ""}`;
    const tooSmall = (what) => panel(INFO, whole && persona().role !== "Admin" ? "Your organisation is small for this chart" : "Too few people for this to mean much",
      `${whole && persona().role !== "Admin" ? "Your organisation has" : "This selection has"} ${sizeTxt}, so one exit moves the rate by about ${onePt} points. ${what}` +
      (whole ? " The exits themselves are still counted above and below." : " Remove a filter to see it."));

    // 01. Trend: rolling 12-month rate at each month end in the period (from Dec 2022, the first full window).
    const months = ymList(fromYm, toYm).filter((m) => m >= "2022-12");
    const roll = months.map((m) => {
      const d = ymEnd(m), r = PX.exitMeasures(list, PX.addMonths(m + "-01", -11), d);
      const p1 = (v) => (v == null ? null : Math.round(v * 1000) / 10);
      return { d, label: mLabel(d), value: p1(r.rate), vol: p1(r.volRate), inv: p1(r.invRate), n: r.exits.length,
        tip: r.rate == null ? `12 months to ${mLong(d)}: n/a` : `12 months to ${mLong(d)}: ${p1(r.rate)}% (${p1(r.volRate)}% resigned, ${p1(r.invRate)}% let go; ${plural(r.exits.length, "exit")})` };
    });
    const tens = t.exits.map((e) => PX.tenureYears(e, e.termination_date)).sort((a, b) => a - b);
    const medTen = tens.length ? (tens.length % 2 ? tens[(tens.length - 1) / 2] : (tens[tens.length / 2 - 1] + tens[tens.length / 2]) / 2) : null;
    const ret = PX.retention(list, per.from, per.to), fy = PX.firstYearExits(list, per.from, per.to);
    const stats = strip(
      { label: "Turnover rate", tip: TERMS["Turnover rate"], value: t.rate == null ? "n/a" : pct(t.rate), spark: tiny ? "" : C.spark(roll.map((r) => r.value), { color: COLORS.rose }),
        sub: `annualised, ${per.label.toLowerCase()}` },
      [["Exits", nEx, per.label],
        ["Voluntary", pct(annual(vol.length)), plural(vol.length, "exit"), TERMS["Voluntary"]],
        ["Involuntary", pct(annual(inv.length)), plural(inv.length, "exit"), TERMS["Involuntary"]],
        ["Regretted", pct(t.regRate), `${t.reg.length} top-rated ${t.reg.length === 1 ? "person" : "people"} resigned`, TERMS["Regretted"]],
        ["Retention", ret.n ? pct(ret.rate, 0) : "n/a", ret.n ? `${ret.kept} of the ${ret.n === 1 ? "1 person" : ret.n + " people"} at the start stayed to the end` : "no start date in the data", TERMS["Retention"]],
        ["First-year exits", fy.n ? pct(fy.rate, 0) : "n/a", fy.n ? `${fy.left} of the ${fy.n === 1 ? "1 person" : fy.n + " people"} hired in this period left in their first year` : "nobody hired in this period", `Of the people hired ${per.phrase}, the share who left before their first anniversary. Hires late in the period have had less time to leave. A common sign of how well hiring and onboarding work.`]]);

    const vals = roll.filter((r) => r.value != null);
    const peak = vals.length ? roll.indexOf(vals.reduce((a, b) => (b.value > a.value ? b : a))) : -1;
    const lastV = roll.length ? roll[roll.length - 1].value : null;
    const rnotes = [];
    if (peak >= 0) rnotes.push({ i: peak, text: `Peak ${roll[peak].value}% (${roll[peak].label})` });
    if (lastV != null && peak !== roll.length - 1) rnotes.push({ i: roll.length - 1, text: `${lastV}% now` });
    const yearAgo = PX.turnover(list, PX.addMonths(toYm + "-01", -23), ymEnd(shiftYm(toYm, -12)));
    const yearAgoV = yearAgo.rate == null ? null : Math.round(yearAgo.rate * 1000) / 10;
    const cRoll = card({ span: tiny ? 12 : 8, title: "Is it getting better or worse?",
      tools: tiny ? "" : C.legend([{ name: "All exits", color: COLORS.ink }, { name: "Resigned", color: COLORS.rose }, { name: "Let go", color: COLORS.purple }]),
      sub: tiny ? "Rolling 12-month turnover rate." : lastV != null && yearAgoV != null ? `The rolling rate is ${lastV}% now, ${lastV < yearAgoV ? "down" : lastV > yearAgoV ? "up" : "unchanged"} from ${yearAgoV}% a year earlier.` : "Rolling 12-month turnover rate.",
      body: tiny ? tooSmall("The trend would be mostly noise, so it is not drawn.")
        : roll.length < 2 ? `<p class="note">Pick a period of at least two months to see a trend.</p>`
        : C.line(roll, { color: COLORS.ink, yFmt: (v) => v + "%", label: "Rolling 12-month turnover rate, all exits, resigned and let go", notes: rnotes, width: cardW(8), height: 190,
          extra: [{ values: roll.map((r) => r.vol), color: COLORS.rose, name: "Resigned" }, { values: roll.map((r) => r.inv), color: COLORS.purple, name: "Let go" }] }),
      note: tiny ? "" : `Each point is the share of average headcount that left in the 12 months up to that month, ${per.label.toLowerCase()}.${fromYm < "2022-12" ? " The first point is Dec 2022, the first full 12 months of data." : ""}`,
      data: tbl(["12 months to", "Turnover rate (%)", "Resigned (%)", "Let go (%)", "Exits"], roll.map((r) => [r.d, r.value == null ? "" : r.value, r.vol == null ? "" : r.vol, r.inv == null ? "" : r.inv, r.n])) });

    const EB = [["Under 1 year", 0, 1], ["1 to 2 years", 1, 2], ["2 to 4 years", 2, 4], ["4+ years", 4, 99]];
    const ebVals = EB.map(([, lo, hi]) => tens.filter((y) => y >= lo && y < hi).length);
    const ebVol = EB.map(([, lo, hi]) => vol.filter((e) => { const y = PX.tenureYears(e, e.termination_date); return y >= lo && y < hi; }).length);
    const cEarly = card({ span: tiny ? 12 : 4, title: "Are people leaving early?",
      sub: nEx ? `${share(ebVals[0], nEx)}% of people who left had been here less than a year. Half had been here ${yrs(medTen).replace(" yrs", " years")} or less.` : `Nobody left ${per.phrase}.`,
      tools: nEx ? C.legend([{ name: "Resigned", color: COLORS.rose }, { name: "Let go", color: COLORS.purple }]) : "",
      body: nEx ? C.hbars(EB.map(([label], i) => ({ label, value: ebVals[i], sub: share(ebVals[i], nEx) + "%",
        segs: [{ value: ebVol[i], color: COLORS.rose }, { value: ebVals[i] - ebVol[i], color: COLORS.purple }],
        tip: `${label}: ${plural(ebVals[i], "exit")} (${ebVol[i]} resigned, ${ebVals[i] - ebVol[i]} let go)` })), { color: COLORS.rose }) : "",
      note: `Tenure on the day each person left, ${per.label.toLowerCase()}.`,
      data: tbl(["Tenure at exit", "Resigned", "Let go", "Exits"], EB.map(([label], i) => [label, ebVol[i], ebVals[i] - ebVol[i], ebVals[i]])) });
    const cType = card({ span: 6, title: "Did they choose to leave?",
      sub: nEx ? `${share(vol.length, nEx)}% of exits were resignations; the rest were ended by the company.` : `Nobody left ${per.phrase}.`,
      body: nEx ? C.hbars([{ label: "Resigned", value: vol.length, sub: share(vol.length, nEx) + "%", tip: `Voluntary: ${plural(vol.length, "exit")}` },
        { label: "Let go", value: inv.length, sub: share(inv.length, nEx) + "%", color: COLORS.purple, tip: `Involuntary: ${plural(inv.length, "exit")}` }], { color: COLORS.rose }) : "",
      data: tbl(["Type", "Exits"], [["Voluntary", vol.length], ["Involuntary", inv.length]]) });

    // Who: resignation rate by last review rating. The question a leader asks is "do our best people leave more?",
    // so each rating group gets its own yearly rate, against the overall resignation rate (the line).
    const stayed = list.filter((e) => PX.isActiveAt(e, per.to));
    const rated = (m) => m.filter((e) => e.last_rating && e.last_rating !== "Too new");
    const hiShare = (m) => (rated(m).length ? m.filter((e) => e.last_rating === "High").length / rated(m).length : null);
    const hiVol = hiShare(vol), hiStay = hiShare(stayed);
    const byRating = PX.ratingRates(list, per.from, per.to);
    const hiR = byRating[0], soR = byRating[1], deR = byRating[2];
    const PERF_MIN = 5, perfOk = !tiny && nEx >= PERF_MIN && byRating.every((r) => r.avg >= 3);
    // Two sides of the same question: who chose to go (a loss when they were strong), and who the company let go
    // (healthy when it is mostly people still developing). One scale for both, so the bars compare.
    const pMax = Math.max(0.001, ...byRating.map((r) => Math.max(r.rate || 0, r.irate || 0))) * 1.05;
    const pBars = (f, cnt, verb, col) => C.hbars(byRating.map((r) => ({ label: r.k, value: r[f] || 0, text: pct(r[f], 1), sub: `${r[cnt]} ${verb}`,
      color: col(r), tip: `Rated ${r.k}: ${r[cnt]} ${verb} from about ${Math.round(r.avg)} people, ${pct(r[f])} a year` })), { max: pMax });
    const ROSE_SOFT = C.ramp(SCALES.rose, 0.45);
    const perfBody = `<div class="psub">Resigned <small>chose to leave</small></div>` + pBars("rate", "n", "resigned", (r) => (r.k === "High" ? COLORS.rose : ROSE_SOFT)) +
      `<div class="psub">Let go <small>ended by the company</small></div>` + pBars("irate", "ni", "let go", (r) => (r.k === "Developing" ? COLORS.purple : C.mix(COLORS.purple, "#FFFFFF", 0.45)));
    const cPerf = card({ span: tiny ? 12 : 4, title: "Are we losing our best people?",
      sub: tiny ? "Exits by last review rating." : !nEx ? `Nobody left ${per.phrase}.`
        : nEx < PERF_MIN ? `Only ${plural(nEx, "exit")} ${per.phrase}.` : !perfOk ? "Some rating groups are too small to compare."
        : `People rated High resign at ${pct(hiR.rate, 1)} a year, ${hiR.rate >= soR.rate * 1.3 ? "well above" : hiR.rate > soR.rate ? "a little above" : "no more than"} the ${pct(soR.rate, 1)} of those rated Solid.${deR.irate > Math.max(hiR.irate, soR.irate) ? " And people rated Developing are the most often let go, as expected." : ""}`,
      body: tiny ? tooSmall("Rates by rating would be mostly noise, so they are not drawn.")
        : nEx && nEx < PERF_MIN ? panel(INFO, "Too few exits to compare ratings", `Comparing ratings needs at least ${PERF_MIN} exits; with ${nEx}, one person decides the whole picture. A longer period may have enough.`)
        : perfOk ? perfBody : "",
      note: perfOk ? `Exits a year for each rating group, by the last review before leaving (or before ${mLong(per.to)} for people still here). People with under six months have no rating yet.` : "",
      data: tbl(["Rating", "Avg people", "Resigned", "Resignation rate", "Let go", "Let-go rate"], byRating.map((r) => [r.k, Math.round(r.avg), r.n, pct(r.rate), r.ni, pct(r.irate)])) });
    // When: months for a year or less, quarters beyond. * marks a quarter only partly inside the period.
    const allMonths = ymList(fromYm, toYm);
    const monthly = allMonths.length <= 12;
    const buckets = monthly ? allMonths.map((m) => ({ label: mLabel(ymEnd(m)), from: m + "-01", to: ymEnd(m) }))
      : [...new Set(allMonths.map((m) => `${m.slice(0, 4)}-Q${Math.ceil(+m.slice(5, 7) / 3)}`))].map((q) => {
        const [y, qq] = q.split("-Q").map(Number);
        const f = `${y}-${String((qq - 1) * 3 + 1).padStart(2, "0")}`, l = shiftYm(f, 2);
        const a = f < fromYm ? fromYm : f, b = l > toYm ? toYm : l;
        return { label: `Q${qq} ${String(y).slice(2)}${a !== f || b !== l ? "*" : ""}`, from: a + "-01", to: ymEnd(b) };
      });
    const qx = buckets.map((b) => { const ex = t.exits.filter((e) => e.termination_date >= b.from && e.termination_date <= b.to);
      const v = ex.filter((e) => e.termination_type === "Voluntary").length, n = ex.length;
      return { label: b.label, total: n, vol: v, parts: [{ name: "Resigned", color: COLORS.rose, value: v }, { name: "Let go", color: COLORS.purple, value: n - v }],
        tip: `${b.label.replace("*", "")}: ${plural(n, "exit")} (${v} resigned, ${n - v} let go)` }; });
    const busiest = qx.slice().sort((a, b) => b.total - a.total)[0];
    const unit = monthly ? "month" : "quarter";
    const TYPE_LEGEND = C.legend([{ name: "Resigned", color: COLORS.rose }, { name: "Let go", color: COLORS.purple }]);
    const cQ = card({ span: tiny ? 12 : 8, title: "When did people leave?", tools: TYPE_LEGEND,
      sub: !nEx ? `Nobody left ${per.phrase}.` : (() => { const ties = qx.filter((q) => q.total === busiest.total).length;
        return ties > 1 ? `Exits were spread out: the most in any ${unit} was ${busiest.total}, in ${ties} ${unit}s.` : `The busiest ${unit} was ${busiest.label.replace("*", "")}, with ${plural(busiest.total, "exit")}.`; })(),
      body: C.stacked(qx, { label: `Exits by ${unit}`, integer: true, width: tiny ? wideW() : cardW(8), height: tiny ? 240 : 300 }),
      note: `Exits each ${unit}; the number on top is the total.${monthly ? "" : " * marks a quarter only partly inside the period."}`,
      data: tbl([monthly ? "Month" : "Quarter", "Resigned", "Let go", "Exits"], qx.map((q) => [q.label, q.vol, q.total - q.vol, q.total])) });

    // 02. Where. Org Design's layout (department, then area, then team, click to go down) with a heat map on top:
    // blocks are sized by average headcount and coloured by turnover rate, so a dark block loses a large share of its
    // people whatever its size. A stripe in the department's colour keeps the link with Org Design.
    const RMAXES = { departments: 0.3, areas: 0.45, teams: 0.6, levels: 0.6 };
    const inGroup = (d, a, tm, l) => list.filter((e) => (!d || e.department === d) && (!a || e.area === a) && (!tm || (tm === "Leadership" ? PX.LEADERSHIP_UNITS.test(e.team) : e.team === tm)) && (!l || e.level === l));
    const comp = compositionTree(list, { ns: "to", what: "Turnover", height: 340,
      cell: (c, g) => {
        const r = PX.turnover(inGroup(g.d, g.a, g.t, g.l), per.from, per.to);
        if (!(r.avgHc > 0)) return null;
        const rmax = g.t ? RMAXES.teams : g.a ? RMAXES.areas : RMAXES.departments;
        return Object.assign(c, { value: Math.round(r.avgHc * 10) / 10, rate: r.rate, exits: r.exits.length, n: r.avgHc, mark: g.d ? DEPT_COLOR(g.d) : null,
          color: r.avgHc >= 3 ? C.ramp(SCALES.rose, Math.min(1, (r.rate || 0) / rmax)) : "#ECEAF2", text: r.avgHc >= 3 ? `${pct(r.rate, 0)} · ${r.exits.length}` : plural(r.exits.length, "exit"),
          tip: `${g.l ? `${g.l}${g.t ? ` in ${g.t}` : ""}` : c.label}${(g.a || g.t) && !g.l ? ` (${g.d})` : ""}: ${r.avgHc >= 3 ? `${pct(r.rate)} a year, ` : "too few people for a rate, "}${plural(r.exits.length, "exit")}, about ${Math.round(r.avgHc)} ${Math.round(r.avgHc) === 1 ? "person" : "people"} on average${c.drill ? ". Click to go one level down." : ""}` });
      } });
    const RMAX = RMAXES[comp.level] || 0.6;
    const fairC = comp.cells.filter((c) => c.n >= SMALL_HC && c.rate != null);
    const hotC = fairC.slice().sort((x, y) => y.rate - x.rate)[0], mostC = comp.cells.slice().sort((x, y) => y.exits - x.exits)[0];
    const where = comp.path.length ? comp.path[comp.path.length - 1] : "";
    const cTree = card({ boxed: true, title: `Which ${comp.level} lose the most people?`,
      sub: comp.cells.length === 1 ? `This selection is one ${comp.level.replace(/s$/, "")}, ${comp.cells[0].label}: ${plural(comp.cells[0].exits, "exit")}, ${pct(comp.cells[0].rate, 0)} a year.`
        : !nEx ? `Nobody left ${per.phrase}.`
        : `${where ? `${where}: ` : ""}${hotC ? `${hotC.label} has the highest rate, ${pct(hotC.rate, 0)} a year.` : ""}${mostC && mostC !== hotC ? ` ${mostC.label} had the most exits (${mostC.exits}).` : ""}`,
      tools: comp.cells.length === 1 ? "" : (comp.path.length ? "" : seg("toLevel", [["department", "Departments"], ["area", "Areas"], ["team", "Teams"], ["level", "Levels"]], state.toLevel, "Show")) +
        C.scaleLegend("Turnover rate", SCALES.rose, ["0%", pct(RMAX / 2, 0), pct(RMAX, 0) + "+"]),
      body: `<div class="tm-bar">${comp.crumbs}<span class="hint">${comp.cells.length === 1 || comp.path.length === 3 || comp.level === "levels" ? "" : "Click a block to go one level down."}</span></div>` +
        (comp.cells.length === 1 ? "" : comp.html),
      note: comp.cells.length === 1 ? "" : `Each block shows its yearly turnover rate and number of exits. Blocks are sized by average headcount and coloured by turnover rate, so a dark block loses a large share of its people, whatever its size; the stripe on the left is the department's colour. In groups under ${SMALL_HC} people one exit makes the colour much darker; groups under 3 are left grey and show only their exits.`,
      data: tbl(["Department", "Area", "Team", "Level", "Avg people", "Exits", "Turnover rate"], comp.cells.map((c) => c.row.concat([Math.round(c.n), c.exits, pct(c.rate)]))) });
    // Concentration for the highlights is always counted by team.
    const exTeams = [...PX.groupBy(list, (e) => e.team).values()].map((m) => m.filter((e) => e.termination_date >= per.from && e.termination_date <= per.to).length).filter((n) => n > 0).sort((a, b) => b - a);
    const top3T = sum(exTeams.slice(0, 3));

    // Group table: every turnover measure side by side, with the cells worth a look shaded, as in Org Design.
    // Structure cuts are shown in full; country and gender follow the demographic rule (groups under 3 hidden).
    // Org Design cuts sit next to the usual ones: each person is placed by their manager, layer and their manager's team
    // size on their last day here (the period end for people who stayed). Managers are the current ones in the demo data.
    const CUTX = PX.orgCuts(ctx, per.to), SPAN_BANDS = PX.SPAN_BANDS;
    const cutDef = (k) => PX.CUTS[k] || CUTX[k];
    const cut = state.toCut, demo = cut === "country" || cut === "gender";
    const isReg = PX.isRegretted, regAll = t.regRate, fyAll = fy.rate, retAll = ret.rate;
    const grows = [...PX.groupBy(list, cutDef(cut).key).entries()].filter(([g]) => !(cut === "team" && PX.LEADERSHIP_UNITS.test(g))).map(([g, m]) => {
      const r = PX.exitMeasures(m, per.from, per.to), rt = PX.retention(m, per.from, per.to), f = PX.firstYearExits(m, per.from, per.to);
      return { g, n: r.avgHc, base: r.base, ex: r.exits.length, rate: r.rate, vol: r.volRate, inv: r.invRate,
        ret: rt.rate, retN: rt.n, fy: f.rate, fyN: f.n, regN: r.reg.length, reg: r.regRate };
    }).filter((r) => r.n > 0);
    const gHide = demo ? PX.protectCells(grows.map((r) => r.ex), grows.map((r) => r.base < PX.MIN_GROUP)) : grows.map(() => false);
    grows.forEach((r, i) => { r.hide = gHide[i]; r.small = r.n < SMALL_HC; });
    const gShown = demo ? grows.filter((r) => r.base >= PX.MIN_GROUP) : grows;
    if (cut === "level") gShown.sort((a, b) => PX.LEVEL_ORDER.indexOf(a.g) - PX.LEVEL_ORDER.indexOf(b.g));
    else if (cut === "layer") gShown.sort((a, b) => +a.g.slice(6) - +b.g.slice(6));
    else if (cut === "span") gShown.sort((a, b) => (SPAN_BANDS.indexOf(a.g) + 4) % 4 - (SPAN_BANDS.indexOf(b.g) + 4) % 4);
    else gShown.sort((a, b) => a.hide - b.hide || a.small - b.small || b.rate - a.rate || b.n - a.n);
    const rateMax = Math.max(0.01, ...gShown.filter((r) => !r.hide).map((r) => r.rate || 0));
    const flagRate = (r) => !r.small && !r.hide && t.rate && r.rate >= t.rate * 1.5;
    const flagRet = (r) => !r.small && !r.hide && retAll != null && r.ret != null && r.retN >= 5 && r.ret <= retAll - 0.1;
    const flagFy = (r) => !r.small && !r.hide && fyAll != null && r.fy != null && r.fyN >= 5 && r.fy >= Math.max(fyAll * 1.5, fyAll + 0.1);
    const flagReg = (r) => !r.small && !r.hide && regAll && r.regN >= 2 && r.reg >= regAll * 1.5;
    const H = "<span class=\"muted\">hidden</span>";
    const gBody = `<div class="scroll grp-box"><table class="dtable grp"><thead><tr><th>${esc(cutDef(cut).label)}</th>
      <th class="num">${term("People", "Average number of active people at each month end in the period.")}</th><th class="num">Exits</th>
      <th>${term("Turnover rate")}</th><th class="num">${term("Voluntary")}</th><th class="num">${term("Involuntary")}</th><th class="num">${term("Regretted")}</th>
      <th class="num">${term("Retention")}</th><th class="num">${term("First-year exits", "Of the people this group hired in the period, the share who left before their first anniversary. The small number is how many were hired.")}</th></tr></thead><tbody>${gShown.map((r) => `<tr${r.small ? ` class="muted-row"` : ""}>
        <td>${cut === "department" || cut === "area" || cut === "team" ? `<span class="dot" style="background:${DEPT_COLOR(cut === "department" ? r.g : (list.find((e) => e[cut] === r.g) || {}).department)}"></span>` : ""}${esc(r.g)}${r.small ? ` <small class="muted">small</small>` : ""}</td>
        <td class="num">${Math.round(r.n)}</td><td class="num">${r.hide ? H : r.ex}</td>
        <td class="${flagRate(r) ? "flag" : ""}">${r.hide ? H : `<span class="mini"><i style="width:${((r.rate || 0) / rateMax) * 100}%;background:${COLORS.rose}"></i></span>${pct(r.rate)}`}</td>
        <td class="num">${r.hide ? H : pct(r.vol)}</td><td class="num">${r.hide ? H : pct(r.inv)}</td>
        <td class="num${flagReg(r) ? " flag" : ""}">${r.hide ? H : `${pct(r.reg)}<small> ${r.regN}</small>`}</td>
        <td class="num${flagRet(r) ? " flag" : ""}">${r.hide ? H : r.ret == null ? "-" : pct(r.ret, 0)}</td>
        <td class="num${flagFy(r) ? " flag" : ""}">${r.hide ? H : r.fy == null ? "-" : `${pct(r.fy, 0)}<small> of ${r.fyN}</small>`}</td></tr>`).join("")}</tbody></table></div>`;
    const cutL = cutDef(cut).label.toLowerCase();
    const hot = gShown.filter(flagRate);
    const cBreak = card({ title: `How does each ${cutL} compare?`,
      sub: gShown.length === 1 ? `This selection has one ${cutL}, so there is nothing to compare. Try another breakdown.`
        : hot.length ? `${hot.map((r) => r.g).slice(0, 3).join(", ")}${hot.length > 3 ? ` and ${hot.length - 3} more` : ""} ${hot.length === 1 ? "loses" : "lose"} people at 1.5 times the average of ${pct(t.rate)} or more.`
        : `No ${cutL} of ${SMALL_HC} or more people is far above the average of ${pct(t.rate)}.`,
      tools: seg("toCut", [["department", "Department"], ["area", "Area"], ["team", "Team"], ["level", "Level"], ["manager", "Manager"], ["layer", "Layer"], ["span", "Manager's team size"], ["country", "Country"], ["gender", "Gender"]], cut, "Break down by"),
      body: gBody,
      note: `Rates are yearly, ${per.label.toLowerCase()}. Shaded cells are worth a look: turnover or regretted turnover at 1.5 times the average (${pct(t.rate)} and ${pct(regAll)}) or more, retention 10 points or more below ${retAll == null ? "the average" : pct(retAll, 0)}, or first-year exits well above ${fyAll == null ? "the average" : pct(fyAll, 0)}. Groups averaging fewer than ${SMALL_HC} people come last, marked small, and are never shaded: one exit moves their rates a lot.${CUTX[cut] ? " Each person is placed by their manager on their last day here; the demo data keeps current managers, so this is approximate." : ""}${demo ? ` ${hiddenNote(grows.length - gShown.length, "group")}` : ""}`,
      data: tbl([cutDef(cut).label, "Avg people", "Exits", "Turnover rate", "Voluntary", "Involuntary", "Regretted", "Regretted exits", "Retention", "First-year exits", "Hires followed"],
        gShown.map((r) => r.hide ? [r.g, Math.round(r.n), "hidden", "hidden", "hidden", "hidden", "hidden", "hidden", "hidden", "hidden", ""] : [r.g, Math.round(r.n), r.ex, pct(r.rate), pct(r.vol), pct(r.inv), pct(r.reg), r.regN, r.ret == null ? "" : pct(r.ret, 0), r.fy == null ? "" : pct(r.fy, 0), r.fyN])) });

    // 03. Why. Reasons come from private exit conversations, so they keep the small-number rule.
    const reasons = [...PX.groupBy(vol, (e) => e.termination_reason).entries()].map(([label, m]) => ({ label, value: m.length })).sort((a, b) => b.value - a.value);
    const reHide = PX.protectCells(reasons.map((r) => r.value));
    const big = reasons.filter((r, i) => !reHide[i]);
    const pooled = sum(reasons.filter((r, i) => reHide[i]).map((r) => r.value));
    if (pooled >= PX.MIN_GROUP) big.push({ label: "Other reasons", value: pooled });
    const reasonsOk = vol.length >= PX.MIN_GROUP && big.length > 0;
    const cWhy = card({ span: 6, title: "What reasons do people give?",
      sub: reasonsOk ? `${big[0].label} is the most common reason, given by ${share(big[0].value, vol.length)}% of people who resigned.` : vol.length ? "Hidden for this selection." : "",
      body: reasonsOk ? C.hbars(big.map((r) => ({ label: r.label, value: r.value, sub: share(r.value, vol.length) + "%",
          tip: `${r.label}: ${plural(r.value, "exit")} (${share(r.value, vol.length)}%)` })), { color: COLORS.rose })
        : vol.length === 0 ? panel(INFO, "No resignations, so no reasons", `Nobody resigned ${per.phrase}. Reasons are only collected when someone chooses to leave.`)
        : panel(LOCK, "Hidden to protect privacy, not missing", `Only ${vol.length} ${vol.length === 1 ? "person" : "people"} resigned ${per.phrase}. Reasons come from private exit conversations, so each reason needs at least 3 people before it is shown.`),
      note: reasonsOk ? "Voluntary exits only. Reasons given by fewer than 3 people are pooled into Other reasons." : "",
      data: reasonsOk ? tbl(["Reason", "Exits"], big.map((r) => [r.label, r.value])) : null });

    // Highlights: same rules as Org Design. Groups of 10 or more people and 3 or more exits, so one person never makes a finding.
    const hl = [];
    const dRows = [...PX.groupBy(list, (e) => e.department).entries()].map(([g, m]) => { const r = PX.turnover(m, per.from, per.to); return { g, n: r.avgHc, ex: r.exits.length, rate: r.rate }; })
      .filter((r) => r.n >= SMALL_HC && r.ex >= 3 && r.rate != null).sort((a, b) => b.rate - a.rate);
    if (t.rate && dRows.length > 1 && dRows[0].rate >= t.rate * 1.5) hl.push({ score: dRows[0].rate / t.rate / 2, sec: "02", tag: "Where",
      text: `${dRows[0].g} loses ${pct(dRows[0].rate, 0)} of its people a year, vs ${pct(t.rate, 0)} overall.`,
      act: "Talk to its leaders: workload, growth paths and recent changes." });
    if (nEx >= 10 && ebVals[0] / nEx >= 0.3) hl.push({ score: ebVals[0] / nEx * 1.5, sec: "01", tag: "Early exits",
      text: `${share(ebVals[0], nEx)}% of people who left had been here less than a year.`,
      act: "Review hiring fit and the first 90 days." });
    if (!tiny && t.avgHc >= 20 && nEx >= 5 && lastV != null && yearAgoV != null && Math.abs(lastV - yearAgoV) >= 2) hl.push({ score: Math.abs(lastV - yearAgoV) / 6, sec: "01", tag: "Trend",
      text: `The 12-month rate went from ${yearAgoV}% to ${lastV}% in a year.`,
      act: lastV > yearAgoV ? "Find where the rise comes from, team by team." : "Note what changed, so it can be kept." });
    if (nEx >= 10 && exTeams.length > 5 && top3T / nEx >= 0.4) hl.push({ score: top3T / nEx, sec: "02", tag: "Concentration",
      text: `3 teams account for ${share(top3T, nEx)}% of all exits.`,
      act: "Start with those teams rather than company-wide fixes." });
    if (reasonsOk && vol.length >= 10 && big[0].label !== "Other reasons" && big[0].value / vol.length >= 0.2) hl.push({ score: big[0].value / vol.length * 1.6, sec: "03", tag: "Reasons",
      text: `${big[0].label}: the reason for ${share(big[0].value, vol.length)}% of resignations.`,
      act: /pay/i.test(big[0].label) ? "Check pay against the market for the roles most affected." : /career|progress/i.test(big[0].label) ? "Make growth paths and internal moves visible." : "Look at where this reason is most common." });
    // Retention and first-year exits, looked for in every structure cut (department, area, team, level). Only groups
    // with 10 or more people at the start (retention) or 5 or more hires followed, 3 or more of them gone (first year).
    let lowRet = null, highFy = null;
    ["department", "area", "team", "level"].forEach((k) => PX.groupBy(list, PX.CUTS[k].key).forEach((m, g) => {
      if (k === "team" && PX.LEADERSHIP_UNITS.test(g)) return;
      const rt = PX.retention(m, per.from, per.to), fg = PX.firstYearExits(m, per.from, per.to);
      if (retAll != null && rt.n >= SMALL_HC && retAll - rt.rate >= 0.1 && (!lowRet || rt.rate < lowRet.r)) lowRet = { g, k, r: rt.rate, kp: rt.kept, n: rt.n };
      if (fyAll != null && fg.n >= 5 && fg.left >= 3 && fg.rate >= Math.max(fyAll * 1.5, fyAll + 0.15) && (!highFy || fg.rate > highFy.f)) highFy = { g, k, f: fg.rate, gone: fg.left, n: fg.n };
    }));
    if (vol.length >= 10 && hiVol != null && hiStay != null && hiVol - hiStay >= 0.08) hl.push({ score: (hiVol - hiStay) * 4, sec: "01", tag: "Regretted",
      text: `${pct(hiVol, 0)} of people who resigned were rated High, vs ${pct(hiStay, 0)} of those who stayed.`,
      act: "Ask their leaders what would have kept them; review pay and growth for top performers." });
    const regD = [...PX.groupBy(list, (e) => e.department).entries()].map(([g, m]) => { const r = PX.turnover(m, per.from, per.to); const n = r.exits.filter(isReg).length;
      return { g, n, avg: r.avgHc, rate: r.avgHc ? (n / r.avgHc) * (12 / r.months) : 0 }; }).filter((r) => r.avg >= SMALL_HC && r.n >= 3).sort((a, b) => b.rate - a.rate)[0];
    if (regD && regAll && regD.rate >= regAll * 1.8) hl.push({ score: regD.rate / regAll / 2.5, sec: "02", tag: "Regretted",
      text: `${regD.g} lost ${regD.n} top-rated people who resigned: ${pct(regD.rate, 0)} a year, vs ${pct(regAll, 0)} overall.`,
      act: "Talk to its leaders about growth paths and pay for strong performers." });
    const byBand = new Map([...PX.groupBy(list, CUTX.span.key).entries()].map(([g, m]) => [g, PX.turnover(m, per.from, per.to)]));
    const wideB = byBand.get(SPAN_BANDS[2]), midB = byBand.get(SPAN_BANDS[1]);
    if (wideB && midB && wideB.avgHc >= SMALL_HC && midB.avgHc >= SMALL_HC && wideB.exits.length >= 3 && wideB.rate >= midB.rate * 1.3) hl.push({ score: wideB.rate / midB.rate / 3, sec: "02", tag: "Structure",
      text: `People whose manager has more than 8 reports leave at ${pct(wideB.rate, 0)} a year, vs ${pct(midB.rate, 0)} with 4 to 8.`,
      act: "Look at those managers' workload; see Org Design for who they are." });
    const kName = (x) => (x.k === "level" ? `${x.g} level` : x.g);
    if (lowRet) hl.push({ score: (retAll - lowRet.r) * 4, sec: "02", tag: "Retention",
      text: `${kName(lowRet)}: ${pct(lowRet.r, 0)} of people still here, vs ${pct(retAll, 0)} overall (${lowRet.kp} of ${lowRet.n}).`,
      act: "Ask its leaders what changed in the year, and who might be next." });
    if (highFy) hl.push({ score: highFy.f / fyAll / 2.5, sec: "02", tag: "New hires",
      text: `${kName(highFy)}: ${highFy.gone} of ${highFy.n} people hired left within a year (${pct(highFy.f, 0)}, vs ${pct(fyAll, 0)} overall).`,
      act: "Check the role description, the hiring process and the first 90 days there." });
    // One highlight per kind: two "Regretted" cards side by side say the same thing twice.
    const seenTag = new Set();
    const highlights = hlBlock(hl.sort((a, b) => b.score - a.score).filter((h) => !seenTag.has(h.tag) && seenTag.add(h.tag)).slice(0, 3),
      "Picked automatically from this selection: the findings furthest from the norm, in groups of 10 or more people with 3 or more exits. Next steps are starting points for a conversation, not decisions.");

    const defs = `<details class="defs" id="defs"><summary>How the numbers are defined</summary><dl>
      <dt>Exit</dt><dd>A leaving date inside the period. Each person counts once.</dd>
      <dt>Turnover rate</dt><dd>Exits divided by the average number of active people at each month end, scaled to a year. ${t.months < 12 ? `This period has ${t.months} months, so the count is multiplied by 12/${t.months}.` : ""}</dd>
      <dt>Rolling 12-month rate</dt><dd>At each month end, exits in the 12 months up to it, over the average headcount of those months. It smooths out seasonal swings.</dd>
      <dt>Voluntary, involuntary</dt><dd>Voluntary: the person resigned. Involuntary: the company ended the contract. Rates use the same headcount, so they add up to the total.</dd>
      <dt>Regretted turnover</dt><dd>Resignations of people rated High at their last review, over the average headcount, scaled to a year. The rating is the last one before leaving; people with under six months have none.</dd>
      <dt>Manager, layer, team size</dt><dd>Each person is placed by their manager on their last day here (or at the period end), their layer below the CEO, and how many direct reports that manager had then. The demo keeps current managers, so these are approximate.</dd>
      <dt>Retention</dt><dd>Of the people on the team when the period starts, the share still here when it ends. People hired during the period are not counted, so it is not simply 100% minus turnover: someone who joined and left inside the period is an exit, but not a retention loss.</dd>
      <dt>First-year exits</dt><dd>Of the people hired in the chosen period, the share who left before their first anniversary, counted up to the period end. People hired near the end have had less time to leave, so a recent figure can still go up.</dd>
      <dt>Tenure at exit</dt><dd>Years from the hire date to the leaving date. The median is the middle value: half left sooner, half later.</dd>
      <dt>Small groups</dt><dd>Groups averaging fewer than ${SMALL_HC} people are shown but not used for highlights or summaries: one exit moves their rate by 10 points or more.</dd>
      <dt>Privacy</dt><dd>Exit counts and ratings are shown by group, never per person; a leader already knows who left their own team and how they were rated. Exit reasons and country or gender groups under 3 people stay hidden.</dd>
      <dt>Data</dt><dd>Fictional, generated with a fixed seed. Team and department are each person's last ones.</dd>
    </dl></details>`;

    return bar + scopeLine(scopeTxt) + stats + highlights +
      section("01", "How much are we losing, and is it getting better?", `The rate over time, how early people leave, and when it happened, ${per.label.toLowerCase()}.`, "Trend") + `<div class="grid">${cRoll}${cEarly}${cQ}${cPerf}</div>` +
      section("02", "Where is it concentrated?", "Where exits come from, and how each group compares on every measure.", "Where") + `<div class="grid">${cTree}${cBreak}</div>` +
      section("03", "Why do people leave?", "Who decided, and what people said when they resigned.", "Why") + `<div class="grid">${cType}${cWhy}</div>` + defs;
  }

  /* ---------- Pulse ---------- */
  // Answers are anonymous: no group under PX.PULSE_MIN answers is shown, and held-back groups always add up to 0 or
  // PX.PULSE_MIN or more within their parent (see PX.pulseProtect), so no total gives a small group away.
  const PU_COLORS = { unf: COLORS.rose, neu: "#C9C3D8", fav: COLORS.blue };
  const cycLabel = (c) => mLong(c.survey_date);
  const cycShort = (c) => mLabel(c.survey_date);
  const pts = (d) => { if (d == null) return ""; const r = Math.round(d * 100); return `${r > 0 ? "+" : r < 0 ? "−" : "±"}${Math.abs(r)} pts`; };
  const signed = (v) => (v == null ? "n/a" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}`);

  function cycleControl() {
    return `<div class="range" role="group" aria-label="Survey"><span class="dd-k">Survey</span>
      <select id="f-cycle" aria-label="Survey">${D.pulseCycles.slice().reverse().map((c) =>
        `<option value="${esc(c.cycle_id)}"${c.cycle_id === state.puCycle ? " selected" : ""}>${esc(cycLabel(c))}</option>`).join("")}</select>
      <span class="dd-k">compared with the survey before</span></div>`;
  }

  function pulsePage() {
    const list = scopeList();
    const cycles = D.pulseCycles;
    const ci = Math.max(0, cycles.findIndex((c) => c.cycle_id === state.puCycle));
    const cyc = cycles[ci], prev = ci > 0 ? cycles[ci - 1] : null;
    const bar = toolbar(cycleControl());
    const MIN = PX.PULSE_MIN;
    const scopeTxt = `Answers are anonymous: groups with fewer than ${MIN} answers are hidden, with one more when needed so totals cannot give them away. Nobody's answers are shown, not even to admins.`;
    if (!list.length) return bar + scopeLine(scopeTxt) + empty("Nobody matches this selection. Try removing a filter.");

    const LOCK = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
    const INFO = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>`;
    const panel = (icon, head, text) => `<div class="priv">${icon}<div><b>${esc(head)}</b><p>${esc(text)}</p></div></div>`;
    const leaderView = list.length === scopeAll().length && persona().role !== "Admin";

    // A filtered selection is also held back when removing any one filter adds only 1 to 4 answers:
    // otherwise "everything but X" and "everything" shown side by side would give X away.
    const relaxed = FILTERS.filter(([k]) => state.f[k].length).map(([k]) => PX.applyFilters(ctx, scopeAll(), Object.assign({}, state.f, { [k]: [] })));
    const selOk = (c, n) => n >= MIN && relaxed.every((l2) => { const extra = PX.pulseAnswers(ctx, D.pulse, l2, c.cycle_id).length - n; return extra === 0 || extra >= MIN; });
    const rs = PX.pulseAnswers(ctx, D.pulse, list, cyc.cycle_id), sc = PX.pulseScore(rs);
    const rsP = prev ? PX.pulseAnswers(ctx, D.pulse, list, prev.cycle_id) : [], scP = PX.pulseScore(rsP);
    const ok = selOk(cyc, sc.n), okP = prev && selOk(prev, scP.n);
    const invited = PX.pulseInvited(list, cyc.survey_date);
    const rr = invited ? rs.length / invited : null;
    // Every survey for this selection: scores only where 5 or more answered, response rate always (it is not an opinion).
    const series = cycles.map((c) => { const a = PX.pulseAnswers(ctx, D.pulse, list, c.cycle_id), s = PX.pulseScore(a), inv = PX.pulseInvited(list, c.survey_date), so = selOk(c, s.n);
      return { c, n: s.n, ok: so, fav: so ? s.fav : null, enps: so ? s.enps : null, rr: inv ? s.n / inv : null, inv }; });
    const upTo = series.slice(0, ci + 1);

    const lowItem = ok ? sc.items.slice().sort((a, b) => a.fav - b.fav)[0] : null, topItem = ok ? sc.items.slice().sort((a, b) => b.fav - a.fav)[0] : null;
    const dFav = ok && okP ? sc.fav - scP.fav : null;
    const stats = strip(
      { label: "Favourable", tip: TERMS["Favourable"], value: ok ? pct(sc.fav, 0) : "n/a", spark: ok ? C.spark(upTo.map((s) => (s.fav == null ? null : s.fav * 100)), { color: COLORS.blue }) : "",
        sub: ok ? `of answers, ${cycLabel(cyc)}` : `fewer than ${MIN} answers` },
      [["Average score", ok ? sc.avg.toFixed(2) : "n/a", "out of 5, all five questions", TERMS["Average score"]],
        ["eNPS", ok ? signed(sc.enps) : "n/a", "would recommend working here", TERMS["eNPS"]],
        ["Response rate", rr == null ? "n/a" : pct(rr, 0), `${rs.length} of ${invited} people answered`, TERMS["Response rate"]],
        ["Change", dFav == null ? "n/a" : pts(dFav), prev ? `favourable, vs ${cycLabel(prev)}` : "first survey", "Change in the favourable share since the survey before."],
        ["Lowest question", lowItem ? lowItem.label : "n/a", lowItem ? `${pct(lowItem.fav, 0)} favourable` : "", "The question with the smallest share of 4 and 5 answers."]]);

    // A selection under 5 answers: the scores are held back, but participation is still shown.
    const tooFew = panel(LOCK, leaderView ? "Your organisation is small for survey scores" : "Hidden to protect privacy, not missing",
      (rs.length >= MIN ? `This selection had ${rs.length} answers in ${cycLabel(cyc)}, but it differs from a wider one by fewer than ${MIN} people, so showing both could give their answers away.`
        : `${leaderView ? "Your organisation" : "This selection"} had ${rs.length} ${rs.length === 1 ? "answer" : "answers"} in ${cycLabel(cyc)}. Answers are anonymous, so scores are only shown from ${MIN} answers.`) +
      (leaderView ? " Your own leader sees your team inside a larger group." : " Remove a filter to see them."));

    // 01. How people feel.
    const cItems = card({ span: 6, title: "How did people answer each question?",
      sub: ok ? `${topItem.label} scores highest (${pct(topItem.fav, 0)} favourable); ${lowItem.label.toLowerCase()} lowest (${pct(lowItem.fav, 0)}).` : "Hidden for this selection.",
      tools: ok ? C.legend([{ name: "Unfavourable (1-2)", color: PU_COLORS.unf }, { name: "Neutral (3)", color: PU_COLORS.neu }, { name: "Favourable (4-5)", color: PU_COLORS.fav }]) : "",
      body: ok ? C.stack100(sc.items.map((it, i) => { const p = okP ? scP.items[i] : null;
        return { label: it.label, values: [it.unf, it.neu, it.fav].map((v) => Math.round(v * 1000) / 10), side: p ? pts(it.fav - p.fav) : "",
          tip: `${it.label}: ${pct(it.fav, 0)} favourable, ${pct(it.neu, 0)} neutral, ${pct(it.unf, 0)} unfavourable; average ${it.avg.toFixed(2)}${p ? `; ${pts(it.fav - p.fav)} since ${cycLabel(prev)}` : ""}` }; }),
        [{ name: "Unfavourable", color: PU_COLORS.unf }, { name: "Neutral", color: PU_COLORS.neu }, { name: "Favourable", color: PU_COLORS.fav }]) : tooFew,
      note: ok ? `Share of the ${sc.n} answers in ${cycLabel(cyc)}. On the right, the change in the favourable share${okP ? ` since ${cycLabel(prev)}` : ""}.` : "",
      data: ok ? tbl(["Question", "Favourable", "Neutral", "Unfavourable", "Average", "Change (pts)"], sc.items.map((it, i) => [it.label, pct(it.fav, 0), pct(it.neu, 0), pct(it.unf, 0), it.avg.toFixed(2), okP ? Math.round((it.fav - scP.items[i].fav) * 100) : ""])) : null });

    const favPts = upTo.map((s) => ({ label: cycShort(s.c), value: s.fav == null ? null : Math.round(s.fav * 100), tip: s.fav == null ? `${cycLabel(s.c)}: fewer than ${MIN} answers` : `${cycLabel(s.c)}: ${pct(s.fav, 0)} favourable (${s.n} answers)` }));
    const shownFav = favPts.filter((p) => p.value != null);
    // Axis around the data in round steps (four of 5, 10, 15... points), so small changes are visible but not blown up.
    const favRange = (v) => { const lo = Math.max(0, Math.floor((Math.min(...v) - 10) / 10) * 10), st = Math.max(5, Math.ceil((Math.max(...v) + 10 - lo) / 20) * 5); return [lo, lo + 4 * st]; };
    const lowF = shownFav.length ? shownFav.reduce((a, b) => (b.value < a.value ? b : a)) : null;
    const cTrend = card({ span: 6, title: "Is it getting better?",
      sub: shownFav.length < 2 ? "Needs two surveys with enough answers." : !ok ? `Earlier surveys only: ${cycLabel(cyc)} had too few answers to show.`
        : `${favPts[ci].value}% favourable now; the low point was ${lowF.value}% in ${lowF.tip.split(":")[0]}.`,
      body: shownFav.length >= 2 ? C.line(favPts, { color: COLORS.blue, area: true, yFmt: (v) => v + "%", label: "Favourable share by survey", width: cardW(6), height: 240,
        range: favRange(shownFav.map((p) => p.value)),
        notes: ok ? [{ i: ci, text: `${favPts[ci].value}%` }] : [] }) : ok ? "" : tooFew,
      note: `Every survey up to ${cycLabel(cyc)}. Surveys with fewer than ${MIN} answers are left out.`,
      data: tbl(["Survey", "Favourable", "Answers"], upTo.map((s) => [cycLabel(s.c), s.fav == null ? "hidden" : pct(s.fav, 0), s.ok ? s.n : ""])) });

    const enpsPts = upTo.map((s) => ({ label: cycShort(s.c), value: s.enps, tip: s.enps == null ? `${cycLabel(s.c)}: fewer than ${MIN} answers` : `${cycLabel(s.c)}: eNPS ${signed(s.enps)}` }));
    const ev = enpsPts.filter((p) => p.value != null).map((p) => p.value);
    const eLim = Math.max(20, Math.ceil(Math.max(...ev.map(Math.abs), 0) / 10) * 10);
    const cEnps = card({ span: 6, title: "Would people recommend working here?",
      sub: ok ? `eNPS is ${signed(sc.enps)} in ${cycLabel(cyc)}${okP ? `, ${sc.enps > scP.enps ? "up" : sc.enps < scP.enps ? "down" : "unchanged"} from ${signed(scP.enps)}` : ""}.` : "Hidden for this selection.",
      body: !ok && ev.length < 2 ? tooFew : (ok ? `<div class="enps-now"><div class="enps-v">${signed(sc.enps)}<small>eNPS, ${esc(cycLabel(cyc))}</small></div><div class="hrow s100 enps-split" data-tip="${esc(`${cycLabel(cyc)}: ${pct(sc.pro, 0)} would recommend (9-10), ${pct(sc.pas, 0)} are neutral (7-8), ${pct(sc.det, 0)} would not (0-6)`)}"><div class="split">${[[sc.det, PU_COLORS.unf], [sc.pas, PU_COLORS.neu], [sc.pro, PU_COLORS.fav]].map(([v, col]) => v > 0 ? `<i style="width:${v * 100}%;background:${col};color:${C.ink(col)}">${v >= 0.09 ? Math.round(v * 100) + "%" : ""}</i>` : "").join("")}</div></div></div>` +
          C.legend([{ name: "Would not recommend (0-6)", color: PU_COLORS.unf }, { name: "Neutral (7-8)", color: PU_COLORS.neu }, { name: "Would recommend (9-10)", color: PU_COLORS.fav }]) : "") +
        (ev.length >= 2 ? C.line(enpsPts, { color: COLORS.purple, yFmt: (v) => (v > 0 ? "+" : "") + v, range: [-eLim, eLim], label: "eNPS by survey", width: cardW(6), height: 210 }) : ""),
      note: ok ? `${pct(sc.pro, 0)} would recommend minus ${pct(sc.det, 0)} who would not gives ${signed(sc.enps)}. The scale runs from −100 to +100; above 0, more people would recommend working here than would not. Below: every survey.` : "Share answering 9 or 10 to \"would you recommend working here?\", minus the share answering 0 to 6, from −100 to +100.",
      data: tbl(["Survey", "eNPS"], upTo.map((s) => [cycLabel(s.c), s.enps == null ? "hidden" : s.enps])) });

    const cRR = card({ span: 6, title: "Who answered?",
      sub: rr == null ? "" : `${pct(rr, 0)} of the ${invited} people here on ${mLong(cyc.survey_date)} answered.${series[ci - 1] && series[ci - 1].rr != null ? ` ${pct(series[ci - 1].rr, 0)} the time before.` : ""}`,
      body: C.columns(upTo.map((s) => ({ label: cycShort(s.c), value: Math.round((s.rr || 0) * 100), text: pct(s.rr, 0), sub: `${s.n} of ${s.inv}`, color: "#9C8BDA",
        tip: `${cycLabel(s.c)}: ${s.n} of ${s.inv} answered (${pct(s.rr, 0)})` })), { label: "Response rate by survey", max: 100, yFmt: (v) => v + "%", width: cardW(6), height: 300 }),
      note: "Bars: the share who answered. Under each survey: answers, of the people here on the survey day. Low participation is a signal too: scores then speak for fewer people.",
      data: tbl(["Survey", "Answered", "People here", "Response rate"], upTo.map((s) => [cycLabel(s.c), s.n, s.inv, pct(s.rr, 0)])) });

    // 02. Where. Answers keep the department, area and team the person had on the survey day.
    const recs = rs.map((r) => ({ employee_id: r.employee_id, department: r.department, area: r.area, team: r.team, level: r.level, r }));
    const match = (d, a, tm, l) => rs.filter((r) => (!d || r.department === d) && (!a || r.area === a) && (!tm || (tm === "Leadership" ? PX.LEADERSHIP_UNITS.test(r.team) : r.team === tm)) && (!l || r.level === l));
    // Two passes: the first finds the blocks of this view, the second colours them once the held-back ones are known.
    const probe = compositionTree(recs, { ns: "pu", what: "Answers" });
    // Blocks of one parent are protected together (flat areas per department, flat teams per area), so the parent's
    // own block, one click up, cannot be used to work a hidden child out.
    const probeHide = PX.pulseProtect(probe.cells.map((c) => c.value), probe.cells.map((c) => (c.row[2] && !c.row[3] ? c.row[0] + "|" + c.row[1] : c.row[1] && !c.row[2] ? c.row[0] : "")));
    const heldKeys = new Set(probe.cells.filter((c, i) => probeHide[i]).map((c) => c.row.join("|")));
    const FMIN = 0.4, FMAX = 0.9;
    const comp = compositionTree(recs, { ns: "pu", what: "Answers", height: 340,
      cell: (c, g) => {
        const m = match(g.d, g.a, g.t, g.l);
        if (!m.length) return null;
        if (heldKeys.has(c.row.join("|"))) return Object.assign(c, { value: m.length, n: m.length, held: true, color: "#ECEAF2", mark: g.d ? DEPT_COLOR(g.d) : null, text: "hidden",
          tip: `${c.label}: hidden, fewer than ${MIN} answers here or in a group it could be worked out from.` });
        const s = PX.pulseScore(m);
        return Object.assign(c, { value: m.length, n: m.length, fav: s.fav, mark: g.d ? DEPT_COLOR(g.d) : null, text: pct(s.fav, 0),
          color: C.ramp(SCALES.blue, Math.max(0, Math.min(1, (s.fav - FMIN) / (FMAX - FMIN)))),
          tip: `${g.l ? `${g.l}${g.t ? ` in ${g.t}` : ""}` : c.label}: ${pct(s.fav, 0)} favourable, eNPS ${signed(s.enps)}, ${s.n} answers${c.drill ? ". Click to go one level down." : ""}` });
      } });
    const shownC = comp.cells.filter((c) => !c.held && c.fav != null);
    const lowC = shownC.slice().sort((a, b) => a.fav - b.fav)[0];
    const cTree = card({ boxed: true, title: `Which ${comp.level} feel best and worst?`,
      sub: !ok ? "Hidden for this selection." : comp.cells.length === 1 ? `This selection is one ${comp.level.replace(/s$/, "")}.`
        : !shownC.length ? "Hidden for this selection." : lowC && shownC.length > 1 ? `${lowC.label} has the lowest favourable share, ${pct(lowC.fav, 0)}, against ${pct(sc.fav, 0)} overall.` : "Most groups here are too small to show.",
      tools: !ok || !shownC.length || comp.cells.length === 1 ? "" : (comp.path.length ? "" : seg("puLevel", [["department", "Departments"], ["area", "Areas"], ["team", "Teams"], ["level", "Levels"]], state.puLevel, "Show")) +
        C.scaleLegend("Favourable", SCALES.blue, [pct(FMIN, 0), pct((FMIN + FMAX) / 2, 0), pct(FMAX, 0) + "+"]),
      body: !ok ? tooFew : !shownC.length ? panel(LOCK, "Every group here is too small to show", `Each ${comp.level.replace(/s$/, "")} in this view has fewer than ${MIN} answers, so none is shown. The totals above cover them all.`) : `<div class="tm-bar">${comp.crumbs}<span class="hint">${comp.cells.length === 1 || comp.path.length === 3 || comp.level === "levels" ? "" : "Click a block to go one level down."}</span></div>` + (comp.cells.length === 1 ? "" : comp.html),
      note: ok && shownC.length && comp.cells.length > 1 ? `Blocks are sized by the number of answers and coloured by the favourable share: darker blue feels better. Grey blocks are hidden: fewer than ${MIN} answers, or the one more needed so a total cannot give a small group away. Teams are the ones people were in on the survey day.` : "",
      data: ok ? tbl(["Department", "Area", "Team", "Level", "Answers", "Favourable"], comp.cells.map((c) => c.row.concat(c.held ? ["hidden", "hidden"] : [c.n, pct(c.fav, 0)]))) : null });

    // Group table: every question side by side, with the cells worth a look shaded.
    const spanAtSurvey = (id, d) => (ctx.children.get(id) || []).filter((x) => PX.isActiveAt(ctx.byId.get(x), d)).length;
    const PUCUTS = {
      department: { label: "Department", key: (r) => r.department }, area: { label: "Area", key: (r) => r.area, parent: (r) => r.department },
      team: { label: "Team", key: (r) => r.team, parent: (r) => r.department + "|" + r.area }, level: { label: "Level", key: (r) => r.level },
      manager: { label: "Manager", key: (r) => (ctx.byId.get(r.manager_id) || {}).full_name || "No manager" },
      layer: { label: "Layer", key: (r) => `Layer ${PX.layerOf(ctx, r.person)}` },
      span: { label: "Manager's team size", key: (r) => (r.manager_id ? PX.spanBand(spanAtSurvey(r.manager_id, r.survey_date) || 1) : "No manager") },
      country: { label: "Country", key: (r) => r.country }, gender: { label: "Gender", key: (r) => r.gender },
    };
    const cut = PUCUTS[state.puCut] ? state.puCut : "department", cd = PUCUTS[cut];
    const groupsOf = (answers) => {
      const g = [...PX.groupBy(answers, cd.key).entries()].filter(([k]) => !(cut === "team" && PX.LEADERSHIP_UNITS.test(k)));
      const hide = PX.pulseProtect(g.map(([, m]) => m.length), cd.parent ? g.map(([, m]) => cd.parent(m[0])) : null);
      return new Map(g.map(([k, m], i) => [k, { k, n: m.length, hide: hide[i], s: hide[i] ? null : PX.pulseScore(m), dept: m[0].department }]));
    };
    const gNow = groupsOf(rs), gPrev = okP ? groupsOf(rsP) : new Map();
    const gRows = [...gNow.values()];
    if (cut === "level") gRows.sort((a, b) => a.hide - b.hide || PX.LEVEL_ORDER.indexOf(a.k) - PX.LEVEL_ORDER.indexOf(b.k));
    else if (cut === "layer") gRows.sort((a, b) => a.hide - b.hide || +a.k.slice(6) - +b.k.slice(6));
    else if (cut === "span") gRows.sort((a, b) => a.hide - b.hide || (PX.SPAN_BANDS.indexOf(a.k) + 4) % 4 - (PX.SPAN_BANDS.indexOf(b.k) + 4) % 4);
    else gRows.sort((a, b) => a.hide - b.hide || (a.hide ? a.k.localeCompare(b.k) : a.s.fav - b.s.fav));
    const flagF = (r) => !r.hide && r.n >= 8 && r.s.fav <= sc.fav - 0.1;
    const flagI = (r, i) => !r.hide && r.n >= 8 && r.s.items[i].fav <= sc.items[i].fav - 0.15;
    const chg = (r) => { const p = gPrev.get(r.k); return !r.hide && p && !p.hide ? r.s.fav - p.s.fav : null; };
    const H = `<span class="muted">hidden</span>`;
    const isOrg = cut === "department" || cut === "area" || cut === "team";
    const cBreak = card({ title: `How does each ${cd.label.toLowerCase()} compare?`,
      sub: !ok ? "Hidden for this selection." : (() => { const low = gRows.filter(flagF); return low.length ? `${low.map((r) => r.k).slice(0, 3).join(", ")}${low.length > 3 ? ` and ${low.length - 3} more` : ""}: 10 points or more below the ${pct(sc.fav, 0)} average.` : `No ${cd.label.toLowerCase()} with 8 or more answers is far below the ${pct(sc.fav, 0)} average.`; })(),
      tools: ok ? seg("puCut", Object.entries(PUCUTS).map(([k, v]) => [k, v.label]), cut, "Break down by") : "",
      body: !ok ? tooFew : `<div class="scroll grp-box"><table class="dtable grp"><thead><tr><th>${esc(cd.label)}</th><th class="num">Answers</th><th>${term("Favourable")}</th><th class="num">${term("eNPS")}</th>
        ${PX.PULSE_ITEMS.map(([, l]) => `<th class="num">${esc(l)}</th>`).join("")}<th class="num">${term("Change", `Change in the favourable share since ${prev ? cycLabel(prev) : "the survey before"}, when both surveys had enough answers.`)}</th></tr></thead><tbody>
        ${gRows.map((r) => { const d = chg(r); return `<tr${r.hide ? ` class="muted-row"` : ""}><td>${isOrg ? `<span class="dot" style="background:${DEPT_COLOR(r.dept)}"></span>` : ""}${esc(r.k)}</td>
          <td class="num">${r.hide ? H : r.n}</td>
          <td class="${flagF(r) ? "flag" : ""}">${r.hide ? H : `<span class="mini"><i style="width:${r.s.fav * 100}%;background:${COLORS.blue}"></i></span>${pct(r.s.fav, 0)}`}</td>
          <td class="num">${r.hide ? H : signed(r.s.enps)}</td>
          ${PX.PULSE_ITEMS.map((_, i) => `<td class="num${flagI(r, i) ? " flag" : ""}">${r.hide ? H : pct(r.s.items[i].fav, 0)}</td>`).join("")}
          <td class="num${d != null && d <= -0.1 && r.n >= 8 ? " flag" : ""}">${r.hide ? H : d == null ? "-" : pts(d)}</td></tr>`; }).join("")}</tbody></table></div>`,
      note: ok ? `Favourable share of answers, ${cycLabel(cyc)}. Shaded cells are worth a look: 10 points or more below the overall favourable share, a question 15 points or more below its overall share, or a drop of 10 points or more, in groups with 8 or more answers. Hidden rows have fewer than ${MIN} answers, or are held back so a total cannot give a small group away; they come last.${cut === "manager" || cut === "span" ? " Managers are the ones people had on the survey day." : ""}` : "",
      data: ok ? tbl([cd.label, "Answers", "Favourable", "eNPS"].concat(PX.PULSE_ITEMS.map(([, l]) => l), ["Change (pts)"]),
        gRows.map((r) => r.hide ? [r.k, "hidden", "hidden", "hidden"].concat(PX.PULSE_ITEMS.map(() => "hidden"), ["hidden"]) : [r.k, r.n, pct(r.s.fav, 0), r.s.enps].concat(r.s.items.map((it) => pct(it.fav, 0)), [chg(r) == null ? "" : Math.round(chg(r) * 100)]))) : null });

    // 03. Does it come before people leave?
    const fu = PX.pulseFollowUp(ctx, D.pulse, list, cycles.slice(0, ci + 1), LAST_DAY);
    // A band needs 3 or more team surveys and 20 or more people: one team's result says nothing about teams in general.
    const fuShow = (b) => b.teams >= 3 && b.n >= 20;
    const fuOk = fu.filter(fuShow).length >= 2;
    const loB = fu[0], hiB = fu[2];
    const cFollow = card({ span: 6, title: "Do teams with low scores lose more people?",
      sub: !fuOk ? "Not enough teams in this selection." : fuShow(loB) && fuShow(hiB) && hiB.rate > 0
        ? `In teams under 65% favourable, ${pct(loB.rate, 0)} of the people who answered resigned within a year; at 80% or more, ${pct(hiB.rate, 0)}.`
        : `In teams under 65% favourable, ${pct(loB.rate, 0)} of the people who answered resigned within a year.`,
      body: fuOk ? `<p class="howto"><b>How to read it:</b> each team's answers to a survey are put in one of three groups by how positive they were. Each bar is the share of the people in those teams who resigned in the year after answering.</p>` +
        C.columns(fu.filter(fuShow).map((b) => ({ label: b.label, value: Math.round((b.rate || 0) * 1000) / 10, text: pct(b.rate, 0), sub: `${b.left} of ${b.n} people · ${b.teams} team surveys`,
          color: b === loB ? COLORS.rose : C.mix(COLORS.rose, "#FFFFFF", 0.45), tip: `${b.label}: ${b.left} of ${b.n} people who answered resigned within 12 months (${b.teams} team surveys)` })),
          { label: "Share who resigned within a year, by team score", yFmt: (v) => v + "%", width: cardW(6), height: 260 })
        : panel(INFO, "Too few teams to compare", `Each score band needs at least 3 team surveys and 20 people, from teams with ${MIN} or more answers in surveys at least a year old.${leaderView ? " Your organisation has too few teams." : " Remove a filter to see it."}`),
      note: fuOk ? `Teams with ${MIN} or more answers, in every survey up to ${cycLabel(cyc)} that is at least a year old (newer ones have not had a year yet). This shows what tends to follow a low score, not that the score caused the exits.` : "",
      data: tbl(["Team score", "Team surveys", "People who answered", "Resigned within a year", "Share"], fu.map((b) => [b.label, b.teams, b.n, b.left, pct(b.rate, 0)])) });

    const ps = PX.pulseGap(ctx, D.pulse, list, "2023-01-01", LAST_DAY);
    const psOk = ps && ps.people >= MIN;
    let cSigns;
    if (!psOk) cSigns = card({ span: 6, title: "Did the signs show up before people resigned?", sub: "Hidden for this selection.",
      body: panel(LOCK, "Hidden to protect privacy, not missing", `This compares the answers of people who later resigned with everyone else's. It needs at least ${MIN} people who resigned within a year of answering${leaderView ? "; your organisation has fewer." : "."}`) });
    else {
      const gaps = ps.rows.map((r) => r.a - r.b), worst = ps.rows[gaps.indexOf(Math.max(...gaps))], avgGap = PX.mean(gaps);
      cSigns = card({ span: 6, title: "Did the signs show up before people resigned?",
        sub: avgGap > 0.05 ? `People who resigned within a year of answering scored ${avgGap.toFixed(1)} points lower on average, most of all on ${worst.label.toLowerCase()}.` : "People who later resigned scored about the same as everyone else.",
        tools: C.legend([{ name: "Did not leave within a year", color: COLORS.blue }, { name: "Resigned within a year", color: COLORS.rose }]),
        body: `<p class="howto"><b>How to read it:</b> each dot is an average score on the 1 to 5 scale. Blue: people who did not leave in the year after answering. Pink: people who resigned within that year. <b>Gap</b> is pink minus blue: −0.4 means people who later resigned scored 0.4 points lower.</p>` +
          C.dumbbell(ps.rows, { min: 2, max: 5, head: ["Question", "Gap"] }),
        note: `From ${ps.n} answers by ${ps.people} people who resigned within 12 months of answering, against everyone else's answers, every survey since 2023.`,
        data: tbl(["Question", "Did not leave", "Resigned within a year", "Gap"], ps.rows.map((r) => [r.label, r.a.toFixed(2), r.b.toFixed(2), (r.a - r.b).toFixed(2)])) });
    }

    // Highlights: one per kind, never from groups under 8 answers.
    const hl = [];
    if (dFav != null && sc.n >= 8 && scP.n >= 8 && Math.abs(dFav) >= 0.04) hl.push({ score: Math.abs(dFav) * 8, sec: "01", tag: "Trend",
      text: `Favourable answers went ${dFav > 0 ? "up" : "down"} ${Math.abs(Math.round(dFav * 100))} points since ${cycLabel(prev)}, to ${pct(sc.fav, 0)}.`,
      act: dFav > 0 ? "Note what changed, so it can be kept." : "Find where the drop comes from, team by team." });
    if (lowItem && sc.n >= 8 && lowItem.fav < 0.66) hl.push({ score: (0.75 - lowItem.fav) * 4, sec: "01", tag: "Lowest",
      text: `${lowItem.label}: only ${pct(lowItem.fav, 0)} answer favourably, the lowest of the five questions.`,
      act: { balance: "Look at workload and staffing in the teams that score lowest.", learning: "Check that growth paths and time to learn are real, not just on paper.",
        leadership_trust: "Share decisions and their reasons more openly.", purpose: "Connect each team's work to the company's goals.", belonging: "Look at how new and remote people are included." }[lowItem.k] });
    if (ok) { const byD = [...PX.groupBy(rs, (r) => r.team).entries()].filter(([k, m]) => m.length >= 8 && !PX.LEADERSHIP_UNITS.test(k)).map(([k, m]) => ({ k, s: PX.pulseScore(m) })).sort((a, b) => a.s.fav - b.s.fav)[0];
      if (byD && byD.s.fav <= sc.fav - 0.12) hl.push({ score: (sc.fav - byD.s.fav) * 5, sec: "02", tag: "Where",
        text: `${byD.k}: ${pct(byD.s.fav, 0)} favourable, against ${pct(sc.fav, 0)} overall (${byD.s.n} answers).`,
        act: "Talk to the team's leader before the next survey; ask what would help most." }); }
    if (fuOk && fuShow(loB) && fuShow(hiB) && loB.n >= 30 && hiB.n >= 30 && loB.rate >= 2 * Math.max(hiB.rate, 0.01)) hl.push({ score: 1.2, sec: "03", tag: "Turnover link",
      text: `Teams under 65% favourable lost ${pct(loB.rate, 0)} of their people to resignation within a year, against ${pct(hiB.rate, 0)} in teams at 80% or more.`,
      act: "Treat a low team score as an early warning, not just a number." });
    if (rr != null && invited >= 20 && rr < 0.7) hl.push({ score: (0.75 - rr) * 6, sec: "01", tag: "Participation",
      text: `Only ${pct(rr, 0)} of people answered in ${cycLabel(cyc)}.`, act: "Ask leaders to share what changed after the last survey; people answer when it leads somewhere." });
    const seenT = new Set();
    const highlights = hlBlock(hl.sort((a, b) => b.score - a.score).filter((h) => !seenT.has(h.tag) && seenT.add(h.tag)).slice(0, 3),
      `Picked automatically from this selection: the findings furthest from the norm, from groups with 8 or more answers. Next steps are starting points for a conversation, not decisions.`);

    const defs = `<details class="defs" id="defs"><summary>How the numbers are defined</summary><dl>
      <dt>Survey</dt><dd>Pulse runs twice a year, in April and October, since 2023. Five questions are scored 1 to 5 (purpose, trust in leadership, learning, balance, belonging), plus "would you recommend working here?" from 0 to 10.</dd>
      <dt>Favourable</dt><dd>The share of answers that are 4 or 5. Across all five questions for the headline, per question elsewhere. Neutral is 3; unfavourable is 1 or 2.</dd>
      <dt>Average score</dt><dd>The mean of every answer to the five questions, from 1 to 5.</dd>
      <dt>eNPS</dt><dd>Share answering 9 or 10 to "would you recommend working here?" minus the share answering 0 to 6. From −100 to +100.</dd>
      <dt>Response rate</dt><dd>Answers over the people here on the survey day.</dd>
      <dt>Change</dt><dd>Difference in the favourable share from the survey before, in points, when both surveys had enough answers.</dd>
      <dt>Teams and managers</dt><dd>Each answer keeps the department, area, team and manager the person had on the survey day, so a later move does not change past results.</dd>
      <dt>Low scores and leaving</dt><dd>For each team and survey with ${MIN} or more answers: the favourable share, and how many of the people who answered resigned in the next 12 months. Surveys less than a year old are left out.</dd>
      <dt>Privacy</dt><dd>Answers are anonymous and never shown per person, not even to admins. A group is shown only with ${MIN} or more answers. When a group is hidden, the next smallest one is hidden too if needed, so the hidden ones always add up to ${MIN} or more answers and cannot be worked out from a total. Participation counts are not opinions and are shown in full.</dd>
      <dt>Data</dt><dd>Fictional, generated with a fixed seed.</dd>
    </dl></details>`;

    return bar + scopeLine(scopeTxt) + stats + highlights +
      section("01", "How do people feel?", `Each question, the trend, and who answered, ${cycLabel(cyc)}.`, "Feel") + `<div class="grid">${cItems}${cTrend}${cEnps}${cRR}</div>` +
      section("02", "Where is it lower?", "Scores by group, as people were placed on the survey day.", "Where") + `<div class="grid">${cTree}${cBreak}</div>` +
      section("03", "Does it come before people leave?", "What low scores were followed by, across every survey.", "Leaving") + `<div class="grid">${cFollow}${cSigns}</div>` + defs;
  }

  /* ---------- Access ---------- */
  // Who can see what, and why. Groups give access in bulk (some are worked out from the data, such as every leader);
  // individual exceptions cover the rest, always with an end date. Edits are simulated: they are kept in this browser
  // as a list of changes (state.acOps) applied on top of the generated set-up, and each one is written to the log.
  const AC_KEY = "px-access-ops";
  const AC_TODAY = LAST_DAY;
  const AC_ADMIN = "YOU";
  const MODS = ["org", "turnover", "pulse"];
  const MOD_COLOR = { org: COLORS.blue, turnover: COLORS.rose, pulse: COLORS.purple, access: "#8A8FA6" };
  const ACT_LABEL = { view: "Opened a page", filter: "Changed filters", table: "Opened a table", csv: "Downloaded a CSV" };
  const dLabel = (iso) => `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const nameOf = (id) => (id === AC_ADMIN ? "You" : id === "SYSTEM" ? "Proximal set-up" : (ctx.byId.get(id) || {}).full_name || id);
  const scopeTxt = (g) => (g.scope_type === "company" ? "Whole company" : g.scope_type === "department" ? g.scope_value : "Their own organisation");
  const modChips = (mods) => `<span class="mchips">${mods.map((m) => `<span class="mchip" style="--c:${MOD_COLOR[m]}">${esc(PX.MODULE_LABEL[m])}</span>`).join("")}</span>`;
  const loadOps = () => { try { return JSON.parse(localStorage.getItem(AC_KEY) || "[]"); } catch (e) { return []; } };
  const saveOps = () => { try { localStorage.setItem(AC_KEY, JSON.stringify(state.acOps)); } catch (e) { /* private mode: keep in memory */ } };
  const acState = (extra) => PX.accessState(ctx, D.access, state.acOps.concat(extra ? [extra] : []), AC_TODAY);
  let usageCache = null;
  const usage = () => usageCache || (usageCache = PX.usageByPerson(D.access.usage));

  // Why someone is in a rule group, in plain words.
  function ruleWhy(g, id) {
    const e = ctx.byId.get(id);
    if (g.rule === "leaders") { const n = (ctx.children.get(id) || []).filter((c) => PX.isActiveAt(ctx.byId.get(c), AC_TODAY)).length; return `leads ${plural(n, "direct report")}`; }
    if (g.rule === "exec") return `is ${e.level === "C-Level" ? "C-Level" : "a VP"}`;
    return "";
  }

  /* The change being reviewed: what it does to everyone, warnings, and the reason box. */
  function reviewBox(st) {
    const dr = state.acDraft;
    if (!dr) return "";
    const block = PX.accessBlocked(st, dr.op);
    const after = acState(dr.op);
    const rows = PX.accessImpact(ctx, st, after);
    const gain = rows.filter((r) => r.after > r.before || r.modsAfter.length > r.modsBefore.length || r.sensAfter > r.sensBefore).length;
    const warns = [];
    if (rows.some((r) => r.after >= st.active.length && r.before < st.active.length)) warns.push("Someone will see the whole company.");
    if (rows.some((r) => r.sensAfter > 0 && r.sensBefore === 0)) warns.push("Someone will see gender, age and country breakdowns for the first time.");
    else if (rows.some((r) => r.sensAfter > r.sensBefore)) warns.push("Gender, age and country breakdowns will cover more people.");
    if (rows.some((r) => r.modsAfter.includes("access") && !r.modsBefore.includes("access"))) warns.push("Someone will be able to change access for everyone.");
    const line = (r) => {
      const mb = r.modsBefore.filter((m) => m !== "access"), ma = r.modsAfter.filter((m) => m !== "access");
      const parts = [];
      if (mb.join() !== ma.join()) parts.push(`${mb.length ? mb.map((m) => PX.MODULE_LABEL[m]).join(", ") : "no modules"} → ${ma.length ? ma.map((m) => PX.MODULE_LABEL[m]).join(", ") : "no modules"}`);
      if (r.before !== r.after) parts.push(`sees ${r.before} → ${r.after} people`);
      if (r.sensBefore !== r.sensAfter) parts.push(!r.sensBefore ? "gains sensitive cuts" : !r.sensAfter ? "loses sensitive cuts" : `sensitive cuts for ${r.sensBefore} → ${r.sensAfter} people`);
      if (r.modsBefore.includes("access") !== r.modsAfter.includes("access")) parts.push(r.modsAfter.includes("access") ? "can manage access" : "can no longer manage access");
      return `<li><b>${esc(nameOf(r.id))}</b> ${esc(parts.join("; ") || "no visible change")}</li>`;
    };
    return `<div class="review" id="ac-review">
      <h4>Review the change: ${esc(dr.label)}</h4>
      ${block ? panel(LOCK_I, "This change is not allowed", block) : `
      <p class="review-sum">${rows.length ? `${people(rows.length)} affected: ${gain} gain${gain === 1 ? "s" : ""} access, ${rows.length - gain} lose${rows.length - gain === 1 ? "s" : ""} it.` : "Nobody's access changes."}</p>
      ${rows.length ? `<ul class="review-list">${rows.slice(0, 8).map(line).join("")}${rows.length > 8 ? `<li class="muted">and ${rows.length - 8} more</li>` : ""}</ul>` : ""}
      ${warns.length ? `<div class="warn"><b>Check before saving</b>${warns.map((w) => `<p>${esc(w)}</p>`).join("")}</div>` : ""}
      <label class="fld"><span>Reason (kept in the log)</span><textarea id="ac-reason" rows="2" placeholder="Why is this needed?">${esc(dr.reason || "")}</textarea></label>
      ${state.acErr ? `<p class="err">${esc(state.acErr)}</p>` : ""}`}
      <div class="review-act">${block ? "" : `<button type="button" class="primary" data-ac-save>Save change</button>`}<button type="button" class="ghost" data-ac-cancel>Cancel</button></div></div>`;
  }
  const LOCK_I = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
  const INFO_I = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>`;
  const panel = (icon, head, text) => `<div class="priv">${icon}<div><b>${esc(head)}</b><p>${esc(text)}</p></div></div>`;

  // Settings form shared by "edit group" and "give an exception".
  function settingsForm(v, opts) {
    const depts = [...new Set(D.employees.filter((e) => PX.isActiveAt(e, AC_TODAY) && e.department !== "Executive").map((e) => e.department))].sort();
    const scopeVal = v.scope_type === "department" ? "d:" + v.scope_value : v.scope_type;
    return `<div class="form">
      <fieldset><legend>Modules</legend>${MODS.map((m) => `<label class="chk"><input type="checkbox" name="ac-mod" value="${m}"${v.modules.includes(m) ? " checked" : ""}> ${PX.MODULE_LABEL[m]}</label>`).join("")}
        ${opts.access ? `<label class="chk"><input type="checkbox" name="ac-mod" value="access"${v.modules.includes("access") ? " checked" : ""}> Access</label>` : ""}</fieldset>
      <label class="fld"><span>Who they can see</span><select id="ac-scope">
        <option value="company"${scopeVal === "company" ? " selected" : ""}>Whole company</option>
        ${opts.ownTree ? `<option value="own_tree"${scopeVal === "own_tree" ? " selected" : ""}>Their own organisation</option>` : ""}
        ${depts.map((d) => `<option value="d:${esc(d)}"${scopeVal === "d:" + d ? " selected" : ""}>Department: ${esc(d)}</option>`).join("")}</select></label>
      <label class="chk"><input type="checkbox" id="ac-sens"${v.sensitive ? " checked" : ""}> Gender, age and country breakdowns</label>
      ${opts.until ? `<label class="fld"><span>Ends</span><select id="ac-until">${[[1, "In 1 month"], [3, "In 3 months"], [6, "In 6 months"]].map(([n, l]) =>
        `<option value="${n}"${n === 3 ? " selected" : ""}>${l} (${dLabel(PX.addMonths(AC_TODAY, n))})</option>`).join("")}</select></label>` : ""}
      <button type="button" class="ghost" data-ac-review="${esc(opts.kind)}">Review change</button></div>`;
  }
  function readForm() {
    const mods = [...document.querySelectorAll('input[name="ac-mod"]:checked')].map((i) => i.value);
    const sc = document.getElementById("ac-scope").value;
    const until = document.getElementById("ac-until");
    return { modules: mods, scope_type: sc.startsWith("d:") ? "department" : sc, scope_value: sc.startsWith("d:") ? sc.slice(2) : "",
      sensitive: document.getElementById("ac-sens").checked, until: until ? +until.value : null };
  }

  /* People in the current filters (department, area, level, leader): the Access page narrows to them everywhere. */
  function acSel() {
    if (!anyFilter()) return null;
    return new Set(PX.applyFilters(ctx, D.employees, state.f).map((e) => e.employee_id));
  }
  const inSel = (sel, id) => !sel || sel.has(id);
  const filterNote = (sel) => (sel ? " Counts only people in the current filters." : "");

  /* The change log, generated history first, then this browser's changes. opts.group keeps one group's entries. */
  function logRows(st, opts) {
    const gName = (id) => (st.groups.find((g) => g.group_id === id) || {}).name || "";
    let log = D.access.log.map((r) => Object.assign({ local: false }, r)).concat(state.acOps.map((o) => ({ local: true, date: o.date, actor: o.actor, action: o.action, group_id: o.g || "",
      employee_id: o.e || (o.x && o.x.employee_id) || o.pe || "", change: o.label, reason: o.reason })))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.local - a.local));
    if (opts && opts.group) log = log.filter((r) => r.group_id === opts.group);
    return { log, gName };
  }
  function logTable(st, log, gName, compact) {
    return `<table class="dtable grp wrap"><thead><tr><th>Date</th><th>By</th><th>What</th>${compact ? "" : "<th>Group or person</th>"}<th>Change</th><th>Reason</th></tr></thead><tbody>
      ${log.map((r) => `<tr${r.local ? ` class="local"` : ""}><td>${r.local ? "Today" : dLabel(r.date)}</td><td>${esc(nameOf(r.actor))}</td><td>${esc(r.action)}${compact && r.employee_id ? `: ${esc(nameOf(r.employee_id))}` : ""}</td>
        ${compact ? "" : `<td>${esc([gName(r.group_id), r.employee_id ? nameOf(r.employee_id) : ""].filter(Boolean).join(": "))}</td>`}<td>${esc(r.change || "")}</td><td>${esc(r.reason || "")}</td></tr>`).join("")}</tbody></table>`;
  }

  /* Groups tab: every group and the change log. A group opens in a side panel, where it can be edited. */
  function groupsTab(st, ub, sel) {
    const rows = st.groups.map((g) => {
      const all = st.members.get(g.group_id), mem = all.filter((id) => inSel(sel, id));
      const used = mem.filter((id) => { const u = ub.get(id); return u && daysBetween(u.last, AC_TODAY) <= 30; }).length;
      const sees = all.map((id) => PX.effectiveAccess(ctx, st, id).grants.find((x) => x.id === g.group_id).n);
      const seesTxt = g.scope_type === "own_tree" ? (all.length ? `${Math.min(...sees)} to ${Math.max(...sees)} people each` : "")
        : `${sees[0] || st.active.filter((e) => g.scope_type === "company" || e.department === g.scope_value).length} people`;
      return { g, mem, used, seesTxt };
    });
    const list = card({ title: "Which groups give access?", sub: `${st.groups.length} groups. ${st.groups.filter((g) => g.kind === "rule").length} fill themselves from the org chart; the others are managed by hand. Click a group to see and edit it.`,
      body: `<div class="scroll wide"><table class="dtable grp actable"><thead><tr><th>Group</th><th>Who they see</th><th>Modules</th><th>${term("Sensitive cuts", "Gender, age and country breakdowns. Off unless the role needs them.")}</th><th class="num">Members</th><th class="num">Used in the last 30 days</th></tr></thead><tbody>
        ${rows.map((r) => `<tr class="clickrow${state.acGroup === r.g.group_id ? " sel" : ""}" data-ac-group="${esc(r.g.group_id)}" tabindex="0" role="button" aria-label="Open ${esc(r.g.name)}">
          <td><b>${esc(r.g.name)}</b> <span class="badge${r.g.kind === "rule" ? " auto" : ""}">${r.g.kind === "rule" ? "Automatic" : "Manual"}</span><br><small class="muted">${esc(r.g.description)}</small></td>
          <td>${esc(scopeTxt(r.g))}<br><small class="muted">${esc(r.seesTxt)}</small></td><td>${modChips(r.g.modules)}</td><td>${r.g.sensitive ? "Yes" : "No"}</td>
          <td class="num">${r.mem.length}</td><td class="num">${r.used} of ${r.mem.length}</td></tr>`).join("")}</tbody></table></div>`,
      note: "Access adds up: someone in two groups sees everything either group gives. Automatic groups change by themselves when the org chart does, for example when someone gets their first direct report." + filterNote(sel),
      data: tbl(["Group", "Kind", "Who they see", "Modules", "Sensitive cuts", "Members", "Used in the last 30 days"], rows.map((r) => [r.g.name, r.g.kind === "rule" ? "Automatic" : "Manual", scopeTxt(r.g), r.g.modules.map((m) => PX.MODULE_LABEL[m]).join(" + "), r.g.sensitive ? "Yes" : "No", r.mem.length, r.used])) });
    const { log, gName } = logRows(st);
    const cLog = card({ title: "What changed, and why?", sub: `${plural(log.length, "change")} since launch${state.acOps.length ? `, ${state.acOps.length} of them made in this browser` : ""}. Every change needs a reason.`,
      tools: state.acOps.length ? `<button type="button" class="ghost" data-ac-reset>Undo all changes made in this browser</button>` : "",
      body: `<div class="scroll grp-box tall">${logTable(st, log, gName)}</div>`,
      note: "Read-only: entries cannot be edited or deleted. Changes marked as today were made in this browser and are kept only here.",
      data: tbl(["Date", "By", "What", "Group", "Person", "Change", "Reason"], log.map((r) => [r.date, nameOf(r.actor), r.action, gName(r.group_id), r.employee_id ? nameOf(r.employee_id) : "", r.change || "", r.reason || ""])) });
    return `<div class="grid">${list}${cLog}</div>`;
  }

  /* Side panel for one group: settings (editable at once for an admin), members, and the group's own history. */
  function groupDrawer(st, ub, sel) {
    const g = st.groups.find((x) => x.group_id === state.acGroup);
    if (!g) return "";
    const all = st.members.get(g.group_id), mem = all.filter((id) => inSel(sel, id));
    const { log, gName } = logRows(st, { group: g.group_id });
    const addQ = (state.acAddQ || "").toLowerCase();
    const reviewing = state.acDraft && state.acDraft.op.g === g.group_id;
    const memRows = mem.map((id) => ctx.byId.get(id)).sort((a, b) => a.full_name.localeCompare(b.full_name)).map((e) => {
      const m = D.access.members.find((x) => x.group_id === g.group_id && x.employee_id === e.employee_id && !x.removed_at);
      const op = state.acOps.find((o) => o.t === "add" && o.g === g.group_id && o.e === e.employee_id);
      const u = ub.get(e.employee_id), n = PX.effectiveAccess(ctx, st, e.employee_id).grants.find((x) => x.id === g.group_id).n;
      return `<tr><td><button type="button" class="link" data-ac-person="${esc(e.employee_id)}">${esc(e.full_name)}</button><br><small class="muted">${esc(e.job_title)}, ${esc(e.department)}</small></td>
        <td>${g.kind === "rule" ? esc(ruleWhy(g, e.employee_id)) : op ? "Today, by you" : m ? `${dLabel(m.added_at)}<br><small class="muted">by ${esc(nameOf(m.added_by))}</small>` : ""}</td>
        <td class="num">${n}</td><td>${u ? dLabel(u.last) : `<span class="badge never">Never</span>`}</td>
        <td>${g.kind === "manual" ? `<button type="button" class="link" data-ac-remove="${esc(g.group_id)}|${esc(e.employee_id)}">Remove</button>` : ""}</td></tr>`; }).join("");
    return `<div class="drawer-bg" data-ac-close></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-t">
      <header class="drawer-h"><div><p class="kicker">${g.kind === "rule" ? "Automatic group" : "Manual group"}</p><h3 id="dr-t">${esc(g.name)}</h3><p class="muted">${esc(g.description)}</p></div>
        <button type="button" class="icon-btn" data-ac-close aria-label="Close">×</button></header>
      <div class="drawer-b">
        <h4 class="dr-sec">Settings</h4>
        ${settingsForm(g, { kind: "group", access: g.group_id === "G-PA", ownTree: true })}
        ${reviewing && state.acDraft.scope === "group" ? reviewBox(st) : ""}
        <h4 class="dr-sec">Members <span class="muted">${sel ? `${mem.length} of ${all.length}, in the current filters` : all.length}</span></h4>
        ${g.kind === "manual" ? `<div class="addm"><input class="dd-search" id="ac-add-q" type="search" placeholder="Add a person: type a name" value="${esc(state.acAddQ || "")}" aria-label="Add a person to ${esc(g.name)}"><div id="ac-add-res">${addResults(st, g, addQ)}</div></div>`
          : `<p class="small muted">Members come from the org chart (${g.rule === "leaders" ? "everyone with at least one direct report" : "everyone at VP or C-Level"}). To change who is in it, change the org chart, not the group.</p>`}
        ${reviewing && state.acDraft.scope === "members" ? reviewBox(st) : ""}
        <div class="scroll grp-box"><table class="dtable grp wrap"><thead><tr><th>Name</th><th>${g.kind === "rule" ? "Why they are in it" : "Added"}</th><th class="num">Sees</th><th>Last visit</th><th></th></tr></thead><tbody>${memRows}</tbody></table></div>
        <h4 class="dr-sec">History</h4>
        ${log.length ? `<div class="scroll grp-box">${logTable(st, log, gName, true)}</div>` : `<p class="small muted">No changes since launch.</p>`}
      </div></aside>`;
  }
  function addResults(st, g, q) {
    if (q.length < 2) return "";
    const inG = new Set(st.members.get(g.group_id));
    const hits = st.active.filter((e) => !inG.has(e.employee_id) && e.full_name.toLowerCase().includes(q)).slice(0, 6);
    return hits.length ? `<div class="hits">${hits.map((e) => `<button type="button" class="hit-btn" data-ac-add="${esc(g.group_id)}|${esc(e.employee_id)}"><b>${esc(e.full_name)}</b> ${esc(e.job_title)}, ${esc(e.department)}</button>`).join("")}</div>` : `<p class="muted small">Nobody else matches.</p>`;
  }

  /* Check a person: what they can see, and why. */
  function personHits(q) {
    if (q.length < 2) return `<p class="muted small">Type at least two letters of a name.</p>`;
    const sel = acSel();
    const hits = D.employees.filter((e) => PX.isActiveAt(e, AC_TODAY) && inSel(sel, e.employee_id) && e.full_name.toLowerCase().includes(q)).slice(0, 8);
    return hits.length ? `<div class="hits">${hits.map((e) => `<button type="button" class="hit-btn" data-ac-person="${esc(e.employee_id)}"><b>${esc(e.full_name)}</b> ${esc(e.job_title)}, ${esc(e.department)}</button>`).join("")}</div>` : `<p class="muted small">Nobody matches${sel ? " in the current filters" : ""}.</p>`;
  }
  function checkTab(st, ub) {
    const e = ctx.byId.get(state.acPerson);
    const search = card({ title: "Check a person", sub: "What can they see, and why?",
      body: `<input class="dd-search big" id="ac-q" type="search" placeholder="Search by name" value="${esc(state.acQ || "")}" aria-label="Search by name"><div id="ac-hits">${state.acQ ? personHits(state.acQ.toLowerCase()) : ""}</div>` });
    if (!e) return `<div class="grid">${search}</div>`;
    const ea = PX.effectiveAccess(ctx, st, e.employee_id);
    const u = ub.get(e.employee_id);
    const grantRow = (g) => {
      const why = g.via === "group" ? (() => { const gr = st.groups.find((x) => x.group_id === g.id); return gr.kind === "rule" ? `Automatic: ${ruleWhy(gr, e.employee_id)}` : "Added by hand"; })()
        : `Until ${dLabel(g.expires_at)}. ${g.reason || ""}`;
      return `<tr><td><b>${esc(g.name)}</b><br><small class="muted">${esc(why)}</small></td><td>${esc(scopeTxt(g))}<br><small class="muted">${g.n} people</small></td><td>${modChips(g.modules)}</td><td>${g.sensitive ? "Yes" : "No"}</td>
        <td>${g.via === "exception" ? `<button type="button" class="link" data-ac-revoke="${esc(g.id)}">End now</button>` : ""}</td></tr>`;
    };
    const granting = state.acEditing === "x:" + e.employee_id;
    const what = card({ title: `What can ${e.full_name} see?`, kicker: `${e.job_title}, ${e.department}`,
      sub: ea.grants.length ? `${people(ea.n)}, through ${plural(ea.grants.length, "grant")}.` : "Nothing: no group and no exception.",
      tools: `<span>${granting ? "" : `<button type="button" class="ghost" data-ac-grant="${esc(e.employee_id)}">Give an exception</button>`}</span><button type="button" class="ghost" data-ac-clear-person>Close</button>`,
      body: (ea.grants.length ? `<div class="modrows">${PX.ACCESS_MODULES.map((m) => { const x = ea.modules[m];
          return `<div class="modrow${x ? "" : " off"}"><span class="mchip" style="--c:${MOD_COLOR[m]}">${PX.MODULE_LABEL[m]}</span><b>${x ? (m === "access" ? "Can manage access" : `${x.n} people`) : "No access"}</b><small>${x ? "through " + esc(x.via.join(" and ")) : ""}</small></div>`; }).join("")}
          <div class="modrow"><span class="mchip" style="--c:#C9C3D8">Sensitive cuts</span><b>${ea.sensitive.size ? `${ea.sensitive.size} people` : "None"}</b><small>gender, age and country breakdowns</small></div></div>
        <div class="scroll wide"><table class="dtable grp"><thead><tr><th>Through</th><th>Who</th><th>Modules</th><th>Sensitive</th><th></th></tr></thead><tbody>${ea.grants.map(grantRow).join("")}</tbody></table></div>`
        : panel(INFO_I, "No access to Proximal", `${e.full_name} is in no group and has no exception.`)) +
        (granting ? `<h4 class="form-t">Give ${esc(e.full_name)} an exception</h4>` + settingsForm({ modules: [], scope_type: "company", scope_value: "", sensitive: false }, { kind: "grant", until: true }) + reviewBox(st)
          : state.acDraft && state.acDraft.scope === "person" ? reviewBox(st) : ""),
      note: u ? `Visited ${plural(u.visits, "time")}, first on ${dLabel(u.first)}, last on ${dLabel(u.last)}.` : ea.grants.length ? "Has never opened Proximal." : "" });
    return `<div class="grid">${search}${what}</div>`;
  }

  /* Activity: who has access, who uses it, and how. */
  const AC_CUTS = { department: ["Department", (e) => e.department], area: ["Area", (e) => e.area], level: ["Level", (e) => e.level], group: ["Group", null] };
  function activityTab(st, ub, sel) {
    const holders = PX.accessHolders(st).filter((id) => inSel(sel, id));
    const groupsOf = (id) => st.groups.filter((g) => st.members.get(g.group_id).includes(id)).map((g) => g.name).concat(st.exceptions.some((x) => x.employee_id === id) ? ["Exception"] : []);
    const hs = new Set(holders);
    const ev = D.access.usage.filter((e) => hs.has(e[1]));
    const last30 = ev.filter((e) => daysBetween(e[0], AC_TODAY) < 30);
    const users30 = new Set(last30.map((e) => e[1])).size;
    const status = (id) => { const u = ub.get(id); return !u ? "never" : daysBetween(u.last, AC_TODAY) <= 30 ? "recent" : "before"; };
    const never = holders.filter((id) => status(id) === "never"), idle = holders.filter((id) => ub.has(id) && daysBetween(ub.get(id).last, AC_TODAY) > 60);
    const kpis = strip({ label: "Used it in the last 30 days", value: `${users30}`, sub: `of ${people(holders.length)} with access` },
      [["Visits, last 30 days", String(last30.filter((e) => e[3] === "view").length), "page opens"],
        ["Never opened it", String(never.length), "have access but no visit"],
        ["Not in 60 days", String(idle.length), "used it before, not lately"],
        ["CSV downloads", String(last30.filter((e) => e[3] === "csv").length), "last 30 days: data leaving Proximal"]]);
    // Who has access, by group of people, split by how recently they used it.
    const cut = AC_CUTS[state.acCut] ? state.acCut : "department";
    const buckets = new Map();
    holders.forEach((id) => {
      const e = ctx.byId.get(id);
      (cut === "group" ? groupsOf(id) : [AC_CUTS[cut][1](e)]).forEach((k) => { if (!buckets.has(k)) buckets.set(k, { k, recent: 0, before: 0, never: 0 }); buckets.get(k)[status(id)]++; });
    });
    let bRows = [...buckets.values()].map((b) => Object.assign(b, { n: b.recent + b.before + b.never }));
    bRows = cut === "level" ? bRows.sort((a, b) => PX.LEVEL_ORDER.indexOf(b.k) - PX.LEVEL_ORDER.indexOf(a.k)) : bRows.sort((a, b) => b.n - a.n || a.k.localeCompare(b.k));
    const SC = { recent: COLORS.blue, before: "#B9CDEE", never: COLORS.rose };
    const lowUse = bRows.length < 2 ? null : bRows.filter((b) => b.n >= 4).sort((a, b) => a.recent / a.n - b.recent / b.n)[0];
    const cDist = card({ title: "Who has access, and do they use it?",
      sub: lowUse ? `${lowUse.k} uses it least: ${lowUse.recent} of ${people(lowUse.n)} with access opened it in the last 30 days.` : "",
      tools: seg("acCut", Object.entries(AC_CUTS).map(([k, v]) => [k, v[0]]), cut, "Break down by") + C.legend([{ name: "Used in the last 30 days", color: SC.recent }, { name: "Used before", color: SC.before }, { name: "Never", color: SC.never }]),
      body: bRows.length ? C.hbars(bRows.map((b) => ({ label: b.k, value: b.n, text: b.n, sub: `${share(b.recent, b.n)}% recent`, segs: [{ value: b.recent, color: SC.recent }, { value: b.before, color: SC.before }, { value: b.never, color: SC.never }],
        tip: `${b.k}: ${people(b.n)} with access. ${b.recent} used it in the last 30 days, ${b.before} before that, ${b.never} never.` })), { max: Math.max(...bRows.map((b) => b.n)) }) : "",
      note: `Bars: people with access, as they are placed today.${cut === "group" ? " Someone in two groups counts in both." : ""}` + filterNote(sel),
      data: tbl([AC_CUTS[cut][0], "People with access", "Used in the last 30 days", "Used before", "Never"], bRows.map((b) => [b.k, b.n, b.recent, b.before, b.never])) });
    // Weekly visits by module, Monday to Sunday, since launch.
    const launch = D.access.launch, nW = Math.floor((daysBetween(launch, AC_TODAY) + 1) / 7); // full weeks only
    const weeks = Array.from({ length: nW }, (_, i) => ({ start: new Date(Date.parse(launch) + i * 7 * 864e5).toISOString().slice(0, 10), m: { org: 0, turnover: 0, pulse: 0, access: 0 } }));
    ev.forEach(([d, , m, a]) => { if (a === "view") { const w = weeks[Math.floor(daysBetween(launch, d) / 7)]; if (w) w.m[m]++; } });
    const cWeek = card({ title: "When do people use it?", sub: "Visits rise after each Pulse survey (April and October), when leaders look at their team's results.",
      tools: C.legend(["org", "turnover", "pulse", "access"].map((m) => ({ name: PX.MODULE_LABEL[m], color: MOD_COLOR[m] }))),
      body: C.stacked(weeks.map((w) => ({ label: mLabel(w.start), parts: ["org", "turnover", "pulse", "access"].map((m) => ({ name: m, color: MOD_COLOR[m], value: w.m[m] })),
        tip: `Week of ${dLabel(w.start)}: ` + ["org", "turnover", "pulse", "access"].map((m) => `${PX.MODULE_LABEL[m]} ${w.m[m]}`).join(", ") })), { label: "Visits per week by module", integer: true, totals: false, width: wideW(), height: 240 }),
      note: "Each bar is a full week, Monday to Sunday: page opens per module. Hover a bar for the numbers." + filterNote(sel),
      data: tbl(["Week of", "Org Design", "Turnover", "Pulse", "Access"], weeks.map((w) => [w.start, w.m.org, w.m.turnover, w.m.pulse, w.m.access])) });
    const rows = holders.map((id) => ({ id, e: ctx.byId.get(id), u: ub.get(id), groups: groupsOf(id) }))
      .sort((a, b) => (a.u ? 1 : 0) - (b.u ? 1 : 0) || (b.u && a.u ? b.u.last.localeCompare(a.u.last) : 0) || a.e.full_name.localeCompare(b.e.full_name));
    const useRows = (q2) => rows.filter((r) => !q2 || r.e.full_name.toLowerCase().includes(q2)).map((r) => {
      const u = r.u, badge = !u ? `<span class="badge never">Never</span>` : daysBetween(u.last, AC_TODAY) > 60 ? `<span class="badge">Not in 60 days</span>` : "";
      const mods = u ? Object.entries(u.modules).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${PX.MODULE_LABEL[m]} ${n}`).join(", ") : "";
      return `<tr><td><button type="button" class="link" data-ac-person="${esc(r.id)}">${esc(r.e.full_name)}</button> ${badge}<br><small class="muted">${esc(r.e.department)} · ${esc(r.groups.join(", "))}</small></td>
        <td>${u ? dLabel(u.first) : "-"}</td><td>${u ? dLabel(u.last) : "-"}</td><td class="num">${u ? u.visits : 0}</td>
        <td>${esc(mods)}</td><td class="num">${u ? u.actions.csv : 0}</td></tr>`; }).join("");
    state._useRows = useRows;
    const cUse = card({ title: "Who uses it, and how?",
      sub: `${never.length} ${never.length === 1 ? "person has" : "people have"} access but never opened Proximal${idle.length ? `; ${idle.length} more stopped more than 60 days ago` : ""}. Both are worth a look at the next access review.`,
      tools: `<input class="dd-search" id="ac-use-q" type="search" placeholder="Search by name" value="${esc(state.acUseQ || "")}" aria-label="Search usage by name" style="max-width:260px;margin:0">`,
      body: `<div class="scroll grp-box tall"><table class="dtable grp"><thead><tr><th>Name</th><th>First visit</th><th>Last visit</th><th class="num">Visits</th><th>Modules opened</th>
        <th class="num">${term("CSV", "CSV downloads: data that left Proximal. Worth knowing who takes data out, and how often.")}</th></tr></thead><tbody id="ac-use-body">${useRows((state.acUseQ || "").toLowerCase())}</tbody></table></div>`,
      note: `Since Proximal went live on ${dLabel(launch)}, so the first visit is each person's first ever. Visits are page opens. Only People Analytics sees this page.` + filterNote(sel),
      data: tbl(["Name", "Department", "Groups", "First visit", "Last visit", "Visits", "Org Design", "Turnover", "Pulse", "Access", "CSV"], rows.map((r) => [r.e.full_name, r.e.department, r.groups.join(" + "),
        r.u ? r.u.first : "", r.u ? r.u.last : "", r.u ? r.u.visits : 0].concat(["org", "turnover", "pulse", "access"].map((m) => (r.u && r.u.modules[m]) || 0), [r.u ? r.u.actions.csv : 0]))) });
    return kpis + `<div class="grid">${cDist}${cWeek}${cUse}</div>`;
  }

  function accessPage() {
    if (persona().role !== "Admin") return `<div class="ac-lock">${panel(LOCK_I, "Only People Analytics can open Access", `Access shows who can see what across the company, so it is limited to the People Analytics team. You are viewing as ${persona().display_name}; switch to People Analytics (admin) to see it.`)}</div>`;
    const st = acState(), ub = usage(), sel = acSel();
    const holders = PX.accessHolders(st).filter((id) => inSel(sel, id));
    const eas = holders.map((id) => PX.effectiveAccess(ctx, st, id));
    const tab = state.acTab;
    const tabs = `<div class="ac-bar">${seg("acTab", [["groups", "Groups"], ["check", "Check a person"], ["activity", "Activity"]], tab, "Access sections")}
      <span class="sim">Simulated for the demo: changes are kept in this browser only.</span></div>`;
    const inScope = sel ? st.active.filter((e) => sel.has(e.employee_id)).length : st.active.length;
    const stats = tab !== "groups" ? "" : strip({ label: "People with access", value: String(holders.length), sub: `of ${inScope} people ${sel ? "in the current filters" : "at the company"}` },
      [["Groups", String(st.groups.length), `${st.groups.filter((g) => g.kind === "rule").length} automatic`],
        ["See the whole company", String(eas.filter((a) => a.n >= st.active.length).length), "in at least one module"],
        ["Sensitive cuts", String(eas.filter((a) => a.sensitive.size).length), "gender, age, country"],
        ["Running exceptions", String(st.exceptions.filter((x) => inSel(sel, x.employee_id)).length), st.exceptions.length ? `next ends ${dLabel(st.exceptions.map((x) => x.expires_at).sort()[0])}` : "none"]]);
    const body = tab === "check" ? checkTab(st, ub) : tab === "activity" ? activityTab(st, ub, sel) : groupsTab(st, ub, sel);
    const defs = `<details class="defs" id="defs"><summary>How access works</summary><dl>
      <dt>Group</dt><dd>Gives the same access to everyone in it: who they can see (the whole company, one department, or their own organisation), which modules, and whether gender, age and country breakdowns are included.</dd>
      <dt>Automatic group</dt><dd>Filled from the org chart: everyone with at least one direct report is in Leaders, everyone at VP or C-Level is in the Executive team. Nobody adds or removes them by hand.</dd>
      <dt>Exception</dt><dd>Access for one person outside their groups, always with an end date and a reason, for example a project.</dd>
      <dt>Adding up</dt><dd>Someone in two groups sees everything either gives. Nothing takes access away except leaving a group or an exception ending.</dd>
      <dt>Their own organisation</dt><dd>The person and everyone below them, at every level.</dd>
      <dt>Filters</dt><dd>Department, area, level and leader narrow the people with access shown on this page (by where they sit today). They do not change what anyone can see.</dd>
      <dt>Small groups</dt><dd>Access decides whose data someone can open; the small-group rules on each page still apply on top (fewer than 3 people for personal breakdowns, fewer than 5 answers for Pulse).</dd>
      <dt>Usage</dt><dd>Page opens and CSV downloads, since launch on ${dLabel(D.access.launch)}. Visible only on this page.</dd>
      <dt>Demo</dt><dd>Everything here is fictional and simulated. Changes are saved in this browser and can be undone from the change log.</dd></dl></details>`;
    return tabs + toolbar("") + stats + body + defs + (tab === "groups" ? groupDrawer(st, ub, sel) : "");
  }

  /* Access clicks. A change is always reviewed first (impact and reason), then saved as an op and logged. */
  function accessClick(t) {
    const el = t.closest("[data-ac-close],[data-ac-clear-person],[data-ac-group],[data-ac-edit],[data-ac-review],[data-ac-remove],[data-ac-add],[data-ac-revoke],[data-ac-save],[data-ac-cancel],[data-ac-reset],[data-ac-person],[data-ac-grant]");
    if (!el) return false;
    const d = el.dataset, st = acState();
    const draft = (op, label, action, scope) => { state.acDraft = { op, label, action, scope, reason: "" }; state.acErr = null; };
    const keepY = window.scrollY;
    if (d.acClose != null) { state.acGroup = null; state.acDraft = null; state.acEditing = null; state.acAddQ = ""; state.acErr = null; }
    else if (d.acClearPerson != null) { state.acPerson = null; state.acQ = ""; state.acDraft = null; state.acEditing = null; state.acErr = null; }
    else if (d.acGroup != null) { state.acGroup = state.acGroup === d.acGroup ? null : d.acGroup; state.acEditing = null; state.acDraft = null; state.acAddQ = ""; state.acErr = null; render(); const dr = document.querySelector(".drawer .icon-btn"); if (dr) dr.focus(); return true; }
    else if (d.acEdit != null) { state.acEditing = d.acEdit; state.acDraft = null; state.acErr = null; }
    else if (d.acGrant != null) { state.acEditing = "x:" + d.acGrant; state.acDraft = null; state.acErr = null; }
    else if (d.acReview != null) {
      const f = readForm(), mods = f.modules.join("|");
      if (!f.modules.length) { state.acErr = null; state.acDraft = null; alertField("Pick at least one module."); return true; }
      if (d.acReview === "group") {
        const g = st.groups.find((x) => x.group_id === state.acGroup);
        const ch = [];
        if (g.modules.join("|") !== mods) ch.push(`Modules: ${g.modules.map((m) => PX.MODULE_LABEL[m]).join(", ")} → ${f.modules.map((m) => PX.MODULE_LABEL[m]).join(", ")}`);
        const sNew = scopeTxt(f);
        if (scopeTxt(g) !== sNew) ch.push(`Sees: ${scopeTxt(g)} → ${sNew}`);
        if (!!g.sensitive !== f.sensitive) ch.push(`Sensitive cuts: ${g.sensitive ? "on" : "off"} → ${f.sensitive ? "on" : "off"}`);
        if (!ch.length) { alertField("Nothing has changed yet."); return true; }
        draft({ t: "group", g: g.group_id, set: { modules: mods, scope_type: f.scope_type, scope_value: f.scope_value, sensitive: f.sensitive } }, ch.join("; "), "Changed group", "group");
      } else {
        const id = state.acEditing.slice(2), until = PX.addMonths(AC_TODAY, f.until);
        draft({ t: "grant", x: { grant_id: "X-L" + Date.now(), employee_id: id, scope_type: f.scope_type, scope_value: f.scope_value, modules: mods, sensitive: f.sensitive, granted_at: AC_TODAY, granted_by: AC_ADMIN, expires_at: until } },
          `${f.modules.map((m) => PX.MODULE_LABEL[m]).join(", ")} for ${scopeTxt(f)} until ${dLabel(until)}`, "Granted exception", "person");
      }
    }
    else if (d.acRemove != null) { const [g, e] = d.acRemove.split("|"); draft({ t: "remove", g, e }, `Remove ${nameOf(e)} from ${st.groups.find((x) => x.group_id === g).name}`, "Removed from group", "members"); }
    else if (d.acAdd != null) { const [g, e] = d.acAdd.split("|"); state.acAddQ = ""; draft({ t: "add", g, e }, `Add ${nameOf(e)} to ${st.groups.find((x) => x.group_id === g).name}`, "Added to group", "members"); }
    else if (d.acRevoke != null) { const x = st.exceptions.find((y) => y.grant_id === d.acRevoke); draft({ t: "revoke", x: d.acRevoke, pe: x.employee_id }, `End the exception for ${nameOf(x.employee_id)} now`, "Ended exception", "person"); }
    else if (d.acSave != null) {
      const dr = state.acDraft, reason = (document.getElementById("ac-reason") || {}).value || "";
      dr.reason = reason;
      if (reason.trim().length < 4) { state.acErr = "Add a short reason: it goes in the log."; }
      else if (!PX.accessBlocked(st, dr.op)) {
        const op = Object.assign({}, dr.op, { date: AC_TODAY, actor: AC_ADMIN, action: dr.action, label: dr.label, reason: reason.trim() });
        if (op.x && typeof op.x === "object") op.x = Object.assign({}, op.x, { reason: reason.trim() });
        state.acOps = state.acOps.concat([op]); saveOps();
        state.acDraft = null; state.acEditing = null; state.acErr = null;
      }
    }
    else if (d.acCancel != null) { state.acDraft = null; state.acEditing = null; state.acErr = null; }
    else if (d.acReset != null) { state.acOps = []; saveOps(); state.acDraft = null; state.acEditing = null; }
    else if (d.acPerson != null) { state.acTab = "check"; state.acGroup = null; state.acPerson = d.acPerson; state.acQ = ""; state.acDraft = null; state.acEditing = null; state.acErr = null; render(); window.scrollTo({ top: 0 }); return true; }
    const dTop = (document.querySelector(".drawer") || {}).scrollTop || 0;
    render(); window.scrollTo(0, keepY);
    const drw = document.querySelector(".drawer"); if (drw) drw.scrollTop = dTop;
    const rv = document.getElementById("ac-review");
    if (rv && (d.acReview != null || d.acRemove != null || d.acAdd != null || d.acRevoke != null)) rv.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return true;
  }
  // A short message next to the form, without a browser dialog.
  function alertField(msg) {
    const f = document.querySelector(".form");
    if (!f) return;
    let p = f.querySelector(".err");
    if (!p) { p = document.createElement("p"); p.className = "err"; f.appendChild(p); }
    p.textContent = msg;
  }

  /* ---------- shell ---------- */
  const TITLES = { org: ["Org Design", "How the company is shaped"], turnover: ["Turnover", "Who leaves, from where, and why"], pulse: ["Pulse", "How people feel, and where"], access: ["Access", "Who can see what, and why"] };

  function render() {
    cardSeq = 0;
    const focusId = document.activeElement && document.activeElement.id;
    document.querySelectorAll(".nav button[data-page]").forEach((b) => {
      const on = b.dataset.page === state.page;
      b.classList.toggle("on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    const [title, kicker] = TITLES[state.page];
    document.getElementById("top").innerHTML = `<div><p class="eyebrow">Proximal Learning Co. · demo data · ${esc(kicker)}</p><h1>${esc(title)}</h1></div>
      <label class="persona"><span>Viewing as</span><select id="f-persona">${personaSelect()}</select></label>`;
    document.getElementById("main").innerHTML = state.page === "org" ? orgPage() : state.page === "pulse" ? pulsePage() : state.page === "access" ? accessPage() : turnoverPage();
    if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
    document.body.classList.toggle("drawer-open", !!document.querySelector(".drawer"));
    C.fitTreemapLabels(document.getElementById("main"));
    buildSecNav();
    history.replaceState(null, "", "#" + state.page + (state.persona !== "ADMIN" ? ":" + state.persona : ""));
  }

  /* Sticky jump menu built from the page's own sections, placed before the first one. The current section is marked as you scroll. */
  function buildSecNav() {
    const main = document.getElementById("main");
    const secs = [...main.querySelectorAll(".section[id]")];
    if (secs.length < 2) return;
    const nav = document.createElement("nav");
    nav.className = "secnav";
    nav.setAttribute("aria-label", "Sections on this page");
    nav.innerHTML = secs.map((s) => `<a href="#${s.id}" data-jump="${s.id}"><span>${esc(s.querySelector(".section-n").textContent)}</span>${esc(s.dataset.short)}</a>`).join("");
    secs[0].before(nav);
    // How far through the page each section is: drives the arc and dot round its number.
    secs.forEach((s, i) => s.querySelector(".section-n").style.setProperty("--p", ((i + 1) / secs.length).toFixed(3)));
    markSecNav();
  }
  function markSecNav() {
    const nav = document.querySelector(".secnav");
    if (!nav) return;
    let cur = null;
    const secs = [...document.querySelectorAll("#main .section[id]")];
    secs.forEach((s) => { if (s.getBoundingClientRect().top < 140) cur = s.id; });
    // At the bottom of the page the last section may never reach the top: mark it anyway.
    if (secs.length && window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = secs[secs.length - 1].id;
    nav.querySelectorAll("a").forEach((a) => { const on = a.dataset.jump === cur; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  }
  let sTick = false;
  window.addEventListener("scroll", () => { if (!sTick) { sTick = true; requestAnimationFrame(() => { sTick = false; markSecNav(); }); } }, { passive: true });

  function closeDropdown(refocus) {
    if (!state.open) return;
    const key = state.open;
    state.open = null;
    const dd = document.querySelector(`[data-dd="${key}"]`);
    if (!dd) return;
    dd.classList.remove("open");
    dd.querySelector(".dd-panel").hidden = true;
    const btn = dd.querySelector(".dd-btn");
    btn.setAttribute("aria-expanded", "false");
    if (refocus) btn.focus();
  }

  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.id === "f-persona") { state.persona = el.value; state.f = noFilters(); state.q = {}; state.open = null; state.tmPath = []; state.toPath = []; state.puPath = []; state.spanPick = null; state.tenPick = null; state.pt.page = 0; render(); return; }
    if (el.id === "f-from" || el.id === "f-to") {
      const v = el.value;
      if (!/^\d{4}-\d{2}$/.test(v)) return;
      const clamp = (x) => (x < MIN_YM ? MIN_YM : x > MAX_YM ? MAX_YM : x);
      const [kf, kt] = rangeKeys();
      if (el.id === "f-from") { state[kf] = clamp(v); if (state[kf] > state[kt]) state[kt] = state[kf]; }
      else { state[kt] = clamp(v); if (state[kt] < state[kf]) state[kf] = state[kt]; }
      state.spanPick = null; render(); return;
    }
    if (el.id === "f-preset") { const p = ORG_PRESETS.find((x) => x[0] === el.value); if (p) { const [kf, kt] = rangeKeys(); state[kf] = p[2]; state[kt] = p[3]; state.spanPick = null; render(); } return; }
    if (el.id === "f-cmp") { state.orgCmp = el.checked; render(); return; }
    if (el.id === "f-cycle") { state.puCycle = el.value; render(); return; }
    const key = el.dataset.f;
    if (!key) return;
    const cur = state.f[key];
    state.f[key] = el.checked ? [...new Set(cur.concat(el.value))] : cur.filter((v) => v !== el.value);
    pruneFilters();
    render();
  });

  function refreshPeople() {
    const box = document.getElementById("pt");
    if (box) box.innerHTML = peopleTableHtml();
  }

  document.addEventListener("input", (e) => {
    if (e.target.id === "pt-q") { state.pt.q = e.target.value; state.pt.page = 0; refreshPeople(); return; }
    // Access searches refresh their own results only, so typing never loses focus.
    if (e.target.id === "ac-q") { state.acQ = e.target.value; document.getElementById("ac-hits").innerHTML = personHits(state.acQ.toLowerCase()); return; }
    if (e.target.id === "ac-add-q") { state.acAddQ = e.target.value; const st = acState(); document.getElementById("ac-add-res").innerHTML = addResults(st, st.groups.find((g) => g.group_id === state.acGroup), state.acAddQ.toLowerCase()); return; }
    if (e.target.id === "ac-use-q") { state.acUseQ = e.target.value; document.getElementById("ac-use-body").innerHTML = state._useRows(state.acUseQ.toLowerCase()); return; }
    const key = e.target.dataset.q;
    if (!key) return;
    state.q[key] = e.target.value;
    const q = e.target.value.toLowerCase();
    e.target.closest(".dd-panel").querySelectorAll(".dd-opt").forEach((o) => { o.hidden = q && !o.dataset.text.includes(q); });
  });

  document.addEventListener("click", (e) => {
    const t = e.target;
    const nav = t.closest(".nav button[data-page]");
    if (nav) { state.page = nav.dataset.page; state.open = null; render(); window.scrollTo(0, 0); return; }
    if (t.closest("#collapse")) { toggleSide(); return; }
    if (accessClick(t)) return;
    const jump = t.closest("[data-jump]");
    if (jump) { e.preventDefault(); const tgt = document.getElementById(jump.dataset.jump); if (tgt.tagName === "DETAILS") tgt.open = true; tgt.scrollIntoView({ behavior: "smooth" }); return; }
    const ddBtn = t.closest(".dd-btn");
    if (ddBtn) {
      const key = ddBtn.parentElement.dataset.dd;
      const was = state.open;
      closeDropdown(false);
      if (was !== key) {
        state.open = key;
        const dd = ddBtn.parentElement;
        dd.classList.add("open");
        dd.querySelector(".dd-panel").hidden = false;
        ddBtn.setAttribute("aria-expanded", "true");
        // Mouse opens focus only a search box; the keyboard (detail 0) also moves into the first option.
        const first = dd.querySelector(".dd-search") || (e.detail === 0 ? dd.querySelector(".dd-opt input") : null);
        if (first) first.focus();
      }
      return;
    }
    if (state.open && !t.closest(".dd-panel")) closeDropdown(false);
    const mb = t.closest("[data-menu]");
    document.querySelectorAll(".menu-pop:not([hidden])").forEach((m) => {
      if (!mb || m.id !== "m-" + mb.dataset.menu) { m.hidden = true; m.previousElementSibling.setAttribute("aria-expanded", "false"); }
    });
    if (mb) {
      const pop = document.getElementById("m-" + mb.dataset.menu);
      pop.hidden = !pop.hidden;
      mb.setAttribute("aria-expanded", String(!pop.hidden));
      if (!pop.hidden) pop.querySelector("button").focus();
      return;
    }
    const csv = t.closest("[data-csv]");
    if (csv) { downloadCsv(csv.dataset.csv); return; }
    // Org Design interactions. They re-render in place and keep the scroll position.
    const sp = t.closest("[data-span]");
    if (sp) { state.spanPick = state.spanPick === sp.dataset.span ? null : sp.dataset.span; render(); if (state.spanPick != null) toPeople(); return; }
    const tp = t.closest("[data-ten]");
    if (tp) {
      const [cut, group, band] = tp.dataset.ten.split("|");
      const pick = { cut: cut || null, group: group || null, band: band === "" ? null : +band };
      const same = state.tenPick && JSON.stringify(state.tenPick) === JSON.stringify(pick);
      state.tenPick = same ? null : pick; render();
      if (state.tenPick) toPeople();
      return;
    }
    if (t.closest("[data-clear-ten]")) { state.tenPick = null; render(); return; }
    if (t.closest("[data-clear-span]")) { state.spanPick = null; state.pt.page = 0; render(); return; }
    if (t.closest("[data-goto]")) { toPeople(); return; }
    const dr = t.closest("[data-drill]");
    if (dr) { const [ns, k, d, a, t] = dr.dataset.drill.split("|"); state[ns + "Path"] = k === "d" ? [d] : k === "a" ? [d, a] : [d, a, t]; render(); return; }
    const cr = t.closest("[data-crumb]");
    if (cr) { const [ns, i] = cr.dataset.crumb.split("|"); state[ns + "Path"] = state[ns + "Path"].slice(0, +i); render(); return; }
    const ld = t.closest("[data-leader-id]");
    if (ld) {
      state.f.leader = [ld.dataset.leaderId]; state.spanPick = null; state.tenPick = null; state.pt.page = 0; pruneFilters();
      if (!state.f.leader.length) state.f.leader = [ld.dataset.leaderId]; // a leader outside the current upstream filters
      state.f.department = []; state.f.area = []; state.f.level = [];
      render(); window.scrollTo({ top: 0, behavior: "smooth" }); return;
    }
    const so = t.closest("[data-sort]");
    if (so) { const k = so.dataset.sort; state.pt.dir = state.pt.sort === k ? -state.pt.dir : PT_NUM.has(k) ? -1 : 1; state.pt.sort = k; state.pt.page = 0; refreshPeople(); return; }
    const clr = t.closest("[data-clear]");
    if (clr) {
      const k = clr.dataset.clear;
      if (k === "all") state.f = noFilters(); else state.f[k] = [];
      pruneFilters(); render(); return;
    }
    const un = t.closest("[data-unset]");
    if (un) { state.f[un.dataset.unset] = state.f[un.dataset.unset].filter((v) => v !== un.dataset.val); pruneFilters(); render(); return; }
    const sg = t.closest("[data-seg]");
    if (sg) { if (sg.dataset.seg === "acTab") { state.acDraft = null; state.acEditing = null; state.acErr = null; state.acPerson = null; state.acQ = ""; state.acGroup = null; state.acUseQ = ""; } state[sg.dataset.seg] = sg.dataset.val; if (sg.dataset.seg === "tmLevel") state.tmPath = []; if (sg.dataset.seg === "toLevel") state.toPath = []; if (sg.dataset.seg === "puLevel") state.puPath = []; render(); return; }
    const tg = t.closest("[data-toggle]");
    if (tg) {
      const el = document.getElementById(tg.dataset.toggle);
      el.hidden = !el.hidden;
      tg.textContent = el.hidden ? "Show table" : "Hide table";
      tg.closest(".menu-pop").hidden = true;
      if (!el.hidden) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  });

  // Full-width charts are drawn for the space they get, so text keeps a readable size on a laptop or phone.
  // A card spanning n of 12 columns: its share of the page on a wide screen, the full width on a narrow one.
  function cardW(n) { const w = wideW(); return w >= 900 ? Math.round((w * n) / 12 / 10) * 10 : w; }
  function wideW() { const w = (document.getElementById("main") || {}).clientWidth || 1400; return Math.round(Math.min(1400, Math.max(400, w - 64)) / 100) * 100; }
  let rz, lastW = wideW();
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => {
    if (wideW() !== lastW) { lastW = wideW(); render(); } else C.fitTreemapLabels(document.getElementById("main"));
  }, 150); });

  document.addEventListener("keydown", (e) => {
    // Treemap blocks and chart bars act as buttons from the keyboard too.
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches('[role="button"]:not(button)')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); return; }
    if (e.key === "Escape" && state.open) { e.preventDefault(); closeDropdown(true); }
    else if (e.key === "Escape" && state.page === "access" && state.acGroup) { state.acGroup = null; state.acDraft = null; state.acErr = null; render(); return; }
    const pop = e.key === "Escape" && document.querySelector(".menu-pop:not([hidden])");
    if (pop) { pop.hidden = true; pop.previousElementSibling.setAttribute("aria-expanded", "false"); pop.previousElementSibling.focus(); }
  });

  /* Sidebar: expanded or collapsed to an icon rail, remembered between visits. */
  const rootEl = document.documentElement;
  function syncSide() {
    const closed = rootEl.classList.contains("side-closed");
    const b = document.getElementById("collapse");
    b.setAttribute("aria-expanded", String(!closed));
    b.title = closed ? "Expand sidebar" : "Collapse sidebar";
    b.querySelector(".lbl").textContent = closed ? "Expand" : "Collapse";
  }
  function toggleSide() {
    rootEl.classList.toggle("side-closed");
    try { localStorage.setItem("px-side", rootEl.classList.contains("side-closed") ? "closed" : "open"); } catch (err) { /* storage may be blocked */ }
    syncSide();
  }

  const tip = document.getElementById("tip");
  document.addEventListener("mousemove", (e) => {
    const el = e.target.closest("[data-tip]");
    if (!el || !el.dataset.tip) { tip.hidden = true; return; }
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(e.clientX + 14, window.innerWidth - w - 8) + "px";
    tip.style.top = e.clientY + 16 + "px";
  });
  // Keyboard and touch get the same explanations: shown under the focused or tapped element, kept inside the window.
  tip.setAttribute("role", "tooltip");
  function tipAt(el) {
    if (!el || !el.dataset.tip) { tip.hidden = true; return; }
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
    tip.style.top = (r.bottom + h + 12 > window.innerHeight ? r.top - h - 8 : r.bottom + 8) + "px";
  }
  document.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) tipAt(e.target.closest("[data-tip]")); });
  document.addEventListener("focusout", () => { tip.hidden = true; });
  document.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") tipAt(e.target.closest("[data-tip]")); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") tip.hidden = true; });
  window.addEventListener("scroll", () => { if (!tip.hidden && document.activeElement === document.body) tip.hidden = true; }, { passive: true });

  syncSide();
  render();
})();
