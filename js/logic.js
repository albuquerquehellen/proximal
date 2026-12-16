/* Proximal - data logic (no DOM). Works in the browser (window.PX) and in Node (module.exports). */
(function (root) {
  "use strict";

  const MIN_GROUP = 3; // groups smaller than this are never shown
  const LEVEL_ORDER = ["Junior", "Mid-level", "Senior", "Lead", "Expert", "Manager", "Director", "VP", "C-Level"];
  const LEADERSHIP_UNITS = /Leadership$|^Executive Office$/;

  function init(data) {
    const emps = data.employees;
    const byId = new Map(emps.map((e) => [e.employee_id, e]));
    const children = new Map();
    emps.forEach((e) => {
      if (e.manager_id) {
        if (!children.has(e.manager_id)) children.set(e.manager_id, []);
        children.get(e.manager_id).push(e.employee_id);
      }
    });
    return { data, emps, byId, children, snapshot: data.snapshot };
  }

  /* Everyone in a leader's management tree (the leader included). Admin sees everyone. */
  function scopeOf(ctx, persona) {
    if (!persona || persona.role === "Admin") return ctx.emps.slice();
    const out = [];
    const stack = [persona.root_employee_id];
    while (stack.length) {
      const id = stack.pop();
      const e = ctx.byId.get(id);
      if (!e) continue; // unknown root: empty scope, never "everyone"
      out.push(e);
      (ctx.children.get(id) || []).forEach((c) => stack.push(c));
    }
    return out;
  }

  /* Global filters. They only ever narrow the list they are given (the persona's scope), so they cannot widen access.
     f: { department: [], area: [], level: [], leader: [employee_id] } - empty array means "all". */
  const FILTER_FIELDS = { department: "department", area: "area", level: "level", team: "team" };
  function applyFilters(ctx, list, f) {
    let out = list.slice();
    if (!f) return out;
    Object.keys(FILTER_FIELDS).forEach((k) => {
      if (f[k] && f[k].length) {
        const keep = new Set(f[k]);
        out = out.filter((e) => keep.has(e[FILTER_FIELDS[k]]));
      }
    });
    if (f.leader && f.leader.length) {
      const ids = new Set();
      f.leader.forEach((id) => scopeOf(ctx, { role: "Leader", root_employee_id: id }).forEach((e) => ids.add(e.employee_id)));
      out = out.filter((e) => ids.has(e.employee_id));
    }
    return out;
  }

  /* Active people in the list who have at least one active report in the same list. */
  function leadersOf(ctx, list) {
    const snap = ctx.snapshot;
    const inList = new Set(list.map((e) => e.employee_id));
    return list.filter((e) => isActiveAt(e, snap) &&
      (ctx.children.get(e.employee_id) || []).some((c) => inList.has(c) && isActiveAt(ctx.byId.get(c), snap)));
  }

  const isActiveAt = (e, d) => e.hire_date <= d && (!e.termination_date || e.termination_date > d);

  function monthEnds(from, to) {
    const out = [];
    let [y, m] = from.split("-").map(Number);
    for (;;) {
      const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      if (last > to) break;
      out.push(last);
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return out;
  }

  const headcountAt = (list, d) => list.reduce((n, e) => n + (isActiveAt(e, d) ? 1 : 0), 0);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const tenureYears = (e, d) => (Date.parse(d) - Date.parse(e.hire_date)) / 31557600000;

  function groupBy(list, keyFn) {
    const m = new Map();
    list.forEach((e) => {
      const k = keyFn(e);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(e);
    });
    return m;
  }

  /* Exits between two dates (inclusive) and the average headcount over the months in that window. */
  function turnover(list, from, to) {
    const exits = list.filter((e) => e.termination_date && e.termination_date >= from && e.termination_date <= to);
    const months = monthEnds(from, to);
    const avgHc = mean(months.map((d) => headcountAt(list, d)));
    const monthsN = months.length || 1;
    const rate = avgHc ? (exits.length / avgHc) * (12 / monthsN) : null;
    const everActive = list.filter((e) => e.hire_date <= to && (!e.termination_date || e.termination_date >= from));
    return { exits, avgHc, rate, months: monthsN, base: everActive.length };
  }

  function addMonths(iso, n) {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 10);
  }

  /* Org-structure facts for the people in scope, as of the snapshot date. */
  function orgFacts(ctx, list, asOf) {
    const snap = asOf || ctx.snapshot;
    const active = list.filter((e) => isActiveAt(e, snap));
    const teamMap = groupBy(active.filter((e) => !LEADERSHIP_UNITS.test(e.team)), (e) => e.team);
    const teams = [...teamMap.entries()].map(([team, members]) => {
      const mgr = members.find((m) => m.level === "Manager");
      const ics = members.filter((m) => m.level !== "Manager");
      return {
        team, department: members[0].department, area: members[0].area,
        manager: mgr ? mgr.full_name : "-", headcount: members.length, span: ics.length,
        tenure: mean(members.map((m) => tenureYears(m, snap))),
      };
    });
    const leaders = new Set(active.filter((e) => e.manager_id).map((e) => e.manager_id));
    const reportsOf = (id) => (ctx.children.get(id) || []).filter((c) => isActiveAt(ctx.byId.get(c), snap)).length;
    const mgrSpans = [...leaders].map(reportsOf).filter((n) => n > 0);
    return {
      active, teams, leaders: mgrSpans.length,
      avgSpan: mean(teams.filter((t) => t.span > 0).map((t) => t.span)),
      avgTenure: mean(active.map((e) => tenureYears(e, snap))),
    };
  }

  /* Small-cell protection for counts that add up to a total shown elsewhere.
     Primary: any cell with 1 or 2 is hidden. Secondary: if anything was hidden, also hide the smallest cell with 4 or
     more, so no hidden cell can be worked out by subtracting the visible ones from the total. If no such cell exists,
     hide every cell, zeros included, so a hidden cell cannot be told apart from a zero. Returns booleans (true = hide). */
  function protectCells(values, forced) {
    const hide = values.map((v, i) => !!(forced && forced[i]) || (v > 0 && v < MIN_GROUP)); // forced: cells hidden for other reasons
    if (!hide.some(Boolean)) return hide;
    let pick = -1;
    values.forEach((v, i) => { if (!hide[i] && v > MIN_GROUP && (pick < 0 || v < values[pick])) pick = i; });
    if (pick >= 0) hide[pick] = true;
    else values.forEach((v, i) => { hide[i] = true; });
    return hide;
  }

  /* Share of a group that matches pred, in percent, or null when showing it could point to individuals:
     the group is under MIN_GROUP, or the people who match, or everyone else, number 1 or 2. */
  function safeShare(members, pred) {
    const n = members.length, k = members.filter(pred).length;
    if (n < MIN_GROUP || (k > 0 && k < MIN_GROUP) || (n - k > 0 && n - k < MIN_GROUP)) return null;
    return (k / n) * 100;
  }

  /* People in the list who lead others on a date: at least one active direct report then. */
  function leadersAt(ctx, list, d) {
    return list.filter((e) => isActiveAt(e, d) && (ctx.children.get(e.employee_id) || []).some((c) => isActiveAt(ctx.byId.get(c), d)));
  }

  /* Reporting layer: the CEO is layer 1, their direct reports layer 2, and so on. */
  function layerOf(ctx, e) {
    let n = 1, cur = e;
    const seen = new Set();
    while (cur && cur.manager_id && ctx.byId.has(cur.manager_id) && !seen.has(cur.employee_id)) {
      seen.add(cur.employee_id);
      cur = ctx.byId.get(cur.manager_id);
      n++;
    }
    return n;
  }

  /* Active direct reports of everyone in the list who has any, at a date. Span is a property of the manager,
     so it counts all of their reports, not only those inside the current filter. */
  function spansOf(ctx, list, d) {
    d = d || ctx.snapshot;
    return list.filter((e) => isActiveAt(e, d)).map((e) => ({
      e, reports: (ctx.children.get(e.employee_id) || []).filter((c) => isActiveAt(ctx.byId.get(c), d)).length,
    })).filter((s) => s.reports > 0);
  }

  /* Everyone active below a person at a date (their whole organisation, the person excluded), memoised per call. */
  function orgSizes(ctx, d) {
    const memo = new Map();
    const size = (id) => {
      if (memo.has(id)) return memo.get(id);
      memo.set(id, 0); // guards against cycles
      let n = 0;
      (ctx.children.get(id) || []).forEach((c) => { if (isActiveAt(ctx.byId.get(c), d)) n += 1 + size(c); });
      memo.set(id, n);
      return n;
    };
    return size;
  }

  /* Hires and exits whose dates fall between from and to (inclusive). */
  function flows(list, from, to) {
    const inRange = (x) => x && x >= from && x <= to;
    return { hires: list.filter((e) => inRange(e.hire_date)).length, exits: list.filter((e) => inRange(e.termination_date)).length };
  }

  function tenureBands(active, snap) {
    const bands = [["Under 1 year", 0, 1], ["1 to 2 years", 1, 2], ["2 to 4 years", 2, 4], ["4+ years", 4, 99]];
    return bands.map(([label, lo, hi]) => ({
      label, value: active.filter((e) => { const t = tenureYears(e, snap); return t >= lo && t < hi; }).length,
    }));
  }

  /* ---------- Turnover measures: all follow the chosen period, all yearly rates over average headcount ---------- */
  const DATA_START = "2022-01-01";
  const dayBefore = (d) => new Date(Date.parse(d + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const yearly = (n, r) => (r.avgHc ? (n / r.avgHc) * (12 / r.months) : null);
  // Regretted turnover: a resignation by someone rated High at their last review.
  const isRegretted = (e) => e.termination_type === "Voluntary" && e.last_rating === "High";

  /* turnover() plus the split by type and the regretted part, each as a yearly rate. */
  function exitMeasures(list, from, to) {
    const r = turnover(list, from, to);
    const vol = r.exits.filter((e) => e.termination_type === "Voluntary");
    const inv = r.exits.filter((e) => e.termination_type === "Involuntary");
    const reg = vol.filter(isRegretted);
    return Object.assign(r, { vol, inv, reg, volRate: yearly(vol.length, r), invRate: yearly(inv.length, r), regRate: yearly(reg.length, r) });
  }

  /* Of the people on the team the day before the period starts, how many are still here at its end.
     People hired during the period are not counted. No figure when the period starts with the data. */
  function retention(list, from, to) {
    if (from <= DATA_START) return { n: 0, kept: 0, rate: null };
    const start = list.filter((e) => isActiveAt(e, dayBefore(from)));
    const kept = start.filter((e) => isActiveAt(e, to)).length;
    return { n: start.length, kept, rate: start.length ? kept / start.length : null };
  }

  /* Of the people hired in the period, how many left before their first anniversary, counted up to the period end. */
  function firstYearExits(list, from, to) {
    const hires = list.filter((e) => e.hire_date >= from && e.hire_date <= to);
    const left = hires.filter((e) => e.termination_date && e.termination_date <= to && e.termination_date < addMonths(e.hire_date, 12)).length;
    return { n: hires.length, left, rate: hires.length ? left / hires.length : null };
  }

  /* Resignation and let-go rates for each rating group (people too new to rate are left out). */
  const RATINGS = ["High", "Solid", "Developing"];
  function ratingRates(list, from, to) {
    return RATINGS.map((k) => {
      const r = exitMeasures(list.filter((e) => e.last_rating === k), from, to);
      return { k, n: r.vol.length, ni: r.exits.length - r.vol.length, avg: r.avgHc, rate: yearly(r.vol.length, r), irate: yearly(r.exits.length - r.vol.length, r) };
    });
  }

  /* Org Design cuts for turnover: manager, layer, and the manager's team size on the person's last day here
     (the period end for people who stayed). The demo data keeps current managers, so these are approximate. */
  const SPAN_BANDS = ["1 to 3 reports", "4 to 8 reports", "More than 8 reports"];
  const spanBand = (n) => SPAN_BANDS[n <= 3 ? 0 : n <= 8 ? 1 : 2];
  function orgCuts(ctx, to) {
    const refD = (e) => (e.termination_date && e.termination_date <= to ? e.termination_date : to);
    const spanAt = (id, d) => (ctx.children.get(id) || []).filter((c) => isActiveAt(ctx.byId.get(c), d)).length;
    return {
      manager: { label: "Manager", key: (e) => (ctx.byId.get(e.manager_id) || {}).full_name || "No manager" },
      layer: { label: "Layer", key: (e) => `Layer ${layerOf(ctx, e)}` },
      span: { label: "Manager's team size", key: (e) => (e.manager_id ? spanBand(spanAt(e.manager_id, refD(e)) || 1) : "No manager") },
    };
  }

  /* Pulse before a resignation: answers given in the 12 months before someone resigned in [from, to], against
     answers from people who did not leave within a year. Null unless both sides have at least MIN_GROUP people:
     answers are anonymous, so a smaller group could be traced back to a person. */
  const PULSE_ITEMS = [["purpose", "Purpose"], ["leadership_trust", "Trust in leadership"], ["learning", "Learning"], ["balance", "Balance"], ["belonging", "Belonging"]];
  function pulseGap(ctx, responses, list, from, to) {
    const ids = new Set(list.map((e) => e.employee_id));
    const left = [], stayed = [];
    responses.forEach((r) => {
      if (!ids.has(r.employee_id)) return;
      const e = ctx.byId.get(r.employee_id);
      const within = !!e.termination_date && e.termination_date > r.survey_date && addMonths(r.survey_date, 12) >= e.termination_date;
      if (within && e.termination_type === "Voluntary") { if (e.termination_date >= from && e.termination_date <= to) left.push(r); }
      else if (!within) stayed.push(r);
    });
    const people = new Set(left.map((r) => r.employee_id)).size;
    if (people < MIN_GROUP || new Set(stayed.map((r) => r.employee_id)).size < MIN_GROUP) return null;
    const avg = (rs, k) => mean(rs.map((r) => Number(r[k])));
    return { people, n: left.length, rows: PULSE_ITEMS.map(([k, label]) => ({ label, a: avg(stayed, k), b: avg(left, k) })) };
  }
  /* ---------- Pulse: survey answers, never shown per person ---------- */
  // Opinions are more sensitive than counts: a group is shown only with at least PULSE_MIN answers (the usual survey rule),
  // and the groups held back always add up to 0 or PULSE_MIN or more answers, so no small group can be worked out from a total.
  const PULSE_MIN = 5;
  const PULSE_KEYS = PULSE_ITEMS.map(([k]) => k);

  /* The answers of the people in `list` to one survey. Each answer keeps the org place (department, area, team, manager)
     the person had on the survey day; level, country and gender come from the person. */
  function pulseAnswers(ctx, responses, list, cycleId) {
    const ids = new Set(list.map((e) => e.employee_id));
    return responses.filter((r) => r.cycle_id === cycleId && ids.has(r.employee_id)).map((r) => {
      const e = ctx.byId.get(r.employee_id);
      return Object.assign({}, r, { level: e.level, country: e.country, gender: e.gender, person: e });
    });
  }

  /* Scores for a set of answers: favourable = share of item answers that are 4 or 5; average on 1 to 5; eNPS = share
     answering 9-10 minus share answering 0-6 to "would you recommend", from -100 to +100. */
  function pulseScore(rs) {
    const n = rs.length;
    if (!n) return { n: 0, fav: null, avg: null, enps: null, items: PULSE_ITEMS.map(([k, label]) => ({ k, label, fav: null, neu: null, unf: null, avg: null })) };
    const items = PULSE_ITEMS.map(([k, label]) => {
      const v = rs.map((r) => Number(r[k]));
      return { k, label, fav: v.filter((x) => x >= 4).length / n, neu: v.filter((x) => x === 3).length / n, unf: v.filter((x) => x <= 2).length / n, avg: mean(v) };
    });
    const all = rs.flatMap((r) => PULSE_KEYS.map((k) => Number(r[k])));
    const rec = rs.map((r) => Number(r.recommend));
    const pro = rec.filter((x) => x >= 9).length / n, det = rec.filter((x) => x <= 6).length / n;
    const enps = Math.round((pro - det) * 100);
    return { n, fav: all.filter((x) => x >= 4).length / all.length, avg: mean(all), enps, pro, pas: 1 - pro - det, det, items };
  }

  /* Which groups to hold back. sizes: answers per group; parents: optional parent key per group (a team's area, say),
     so a parent's total minus its shown children cannot give a held-back child away. */
  function pulseProtect(sizes, parents) {
    const hide = sizes.map((n) => n > 0 && n < PULSE_MIN);
    const byParent = new Map();
    sizes.forEach((n, i) => { const k = parents ? parents[i] : ""; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(i); });
    byParent.forEach((idx) => {
      let held = idx.filter((i) => hide[i]).reduce((a, i) => a + sizes[i], 0);
      while (held > 0 && held < PULSE_MIN) {
        const next = idx.filter((i) => !hide[i] && sizes[i] > 0).sort((a, b) => sizes[a] - sizes[b])[0];
        if (next == null) break;
        hide[next] = true; held += sizes[next];
      }
    });
    return hide;
  }

  /* People active on the survey day: who was asked, for the response rate. */
  const pulseInvited = (list, date) => list.filter((e) => isActiveAt(e, date)).length;

  /* Does a low score come before people leave? For every team and survey with PULSE_MIN answers or more, the team's
     favourable share, and how many of the people who answered resigned within 12 months. Grouped into bands. */
  const PULSE_BANDS = [["Under 65% favourable", 0, 0.65], ["65% to 80%", 0.65, 0.8], ["80% or more", 0.8, 1.01]];
  function pulseFollowUp(ctx, responses, list, cycles, lastDay) {
    const ids = new Set(list.map((e) => e.employee_id));
    const rows = PULSE_BANDS.map(([label]) => ({ label, teams: 0, n: 0, left: 0 }));
    cycles.filter((c) => addMonths(c.survey_date, 12) <= lastDay).forEach((c) => {
      const byTeam = new Map();
      responses.forEach((r) => { if (r.cycle_id === c.cycle_id && ids.has(r.employee_id)) { const k = r.department + "|" + r.team; if (!byTeam.has(k)) byTeam.set(k, []); byTeam.get(k).push(r); } });
      byTeam.forEach((rs) => {
        if (rs.length < PULSE_MIN) return;
        const f = pulseScore(rs).fav;
        const b = PULSE_BANDS.findIndex(([, lo, hi]) => f >= lo && f < hi);
        const left = rs.filter((r) => { const e = ctx.byId.get(r.employee_id); return e.termination_type === "Voluntary" && e.termination_date > r.survey_date && e.termination_date <= addMonths(r.survey_date, 12); }).length;
        rows[b].teams++; rows[b].n += rs.length; rows[b].left += left;
      });
    });
    return rows.map((r) => Object.assign(r, { rate: r.n ? r.left / r.n : null }));
  }
  const CUTS = {
    department: { label: "Department", key: (e) => e.department },
    area: { label: "Area", key: (e) => e.area },
    team: { label: "Team", key: (e) => e.team },
    level: { label: "Level", key: (e) => e.level },
    country: { label: "Country", key: (e) => e.country },
    gender: { label: "Gender", key: (e) => e.gender },
  };

  function sortGroups(cut, rows) {
    if (cut === "level") return rows.sort((a, b) => LEVEL_ORDER.indexOf(a.label) - LEVEL_ORDER.indexOf(b.label));
    return rows.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  }

  /* ---------- Access: groups, exceptions, who sees what ---------- */
  // Access is the sum of grants. A grant (from a group or an individual exception) gives a scope (company, one
  // department, or the person's own organisation) for some modules, with or without the sensitive cuts.
  const ACCESS_MODULES = ["org", "turnover", "pulse", "access"];
  const MODULE_LABEL = { org: "Org Design", turnover: "Turnover", pulse: "Pulse", access: "Access" };
  const splitMods = (m) => (Array.isArray(m) ? m.slice() : String(m || "").split("|").filter(Boolean));

  /* The access set-up on a date, with the demo's edits (ops) applied in order. Rule groups are worked out from the data. */
  function accessState(ctx, base, ops, asOf) {
    const groups = base.groups.map((g) => Object.assign({}, g, { modules: splitMods(g.modules) }));
    const manual = new Map(groups.map((g) => [g.group_id, new Set()]));
    base.members.forEach((m) => { if (m.added_at <= asOf && !(m.removed_at && m.removed_at <= asOf) && manual.has(m.group_id)) manual.get(m.group_id).add(m.employee_id); });
    let exceptions = base.exceptions.filter((x) => x.granted_at <= asOf && (!x.expires_at || x.expires_at >= asOf)).map((x) => Object.assign({}, x, { modules: splitMods(x.modules) }));
    (ops || []).forEach((op) => {
      const g = groups.find((x) => x.group_id === op.g);
      if (op.t === "add" && manual.has(op.g)) manual.get(op.g).add(op.e);
      if (op.t === "remove" && manual.has(op.g)) manual.get(op.g).delete(op.e);
      if (op.t === "group" && g) Object.assign(g, op.set, op.set.modules ? { modules: splitMods(op.set.modules) } : {});
      if (op.t === "grant") exceptions.push(Object.assign({}, op.x, { modules: splitMods(op.x.modules) }));
      if (op.t === "revoke") exceptions = exceptions.filter((x) => x.grant_id !== op.x);
    });
    const active = ctx.emps.filter((e) => isActiveAt(e, asOf));
    const rule = {
      leaders: active.filter((e) => (ctx.children.get(e.employee_id) || []).some((c) => isActiveAt(ctx.byId.get(c), asOf))).map((e) => e.employee_id),
      exec: active.filter((e) => e.level === "VP" || e.level === "C-Level").map((e) => e.employee_id),
    };
    const activeIds = new Set(active.map((e) => e.employee_id));
    const members = new Map(groups.map((g) => [g.group_id, g.kind === "rule" ? rule[g.rule] || [] : [...manual.get(g.group_id)].filter((id) => activeIds.has(id))]));
    return { asOf, groups, members, exceptions: exceptions.filter((x) => activeIds.has(x.employee_id)), active };
  }

  /* Everyone a grant lets this person see: active people only. */
  function grantScope(ctx, st, grant, empId) {
    if (grant.scope_type === "company") return st.active.map((e) => e.employee_id);
    if (grant.scope_type === "department") return st.active.filter((e) => e.department === grant.scope_value).map((e) => e.employee_id);
    const ids = [], stack = [empId];
    while (stack.length) { const id = stack.pop(); const e = ctx.byId.get(id); if (!e) continue; if (isActiveAt(e, st.asOf)) ids.push(id); (ctx.children.get(id) || []).forEach((c) => stack.push(c)); }
    return ids;
  }

  function grantsOf(st, empId) {
    const out = [];
    st.groups.forEach((g) => { if (st.members.get(g.group_id).includes(empId)) out.push({ via: "group", id: g.group_id, name: g.name, scope_type: g.scope_type, scope_value: g.scope_value, modules: g.modules, sensitive: !!g.sensitive }); });
    st.exceptions.filter((x) => x.employee_id === empId).forEach((x) => out.push({ via: "exception", id: x.grant_id, name: "Individual exception", scope_type: x.scope_type,
      scope_value: x.scope_value, modules: x.modules, sensitive: !!x.sensitive, expires_at: x.expires_at, reason: x.reason }));
    return out;
  }

  /* What one person can see, module by module, and which grant gives each part. */
  function effectiveAccess(ctx, st, empId) {
    const grants = grantsOf(st, empId).map((g) => { const ids = grantScope(ctx, st, g, empId); return Object.assign(g, { ids, n: ids.length }); });
    const modules = {};
    ACCESS_MODULES.forEach((m) => {
      const via = grants.filter((g) => g.modules.includes(m));
      if (!via.length) return;
      const ids = new Set(via.flatMap((g) => g.ids));
      modules[m] = { ids, n: ids.size, via: via.map((g) => g.name) };
    });
    const sensitive = new Set(grants.filter((g) => g.sensitive).flatMap((g) => g.ids));
    const all = new Set(Object.values(modules).flatMap((x) => [...x.ids]));
    return { grants, modules, sensitive, n: all.size };
  }

  const accessHolders = (st) => [...new Set([...st.members.values()].flat().concat(st.exceptions.map((x) => x.employee_id)))];

  /* The reverse question: who can see this person, in which modules, and through what. */
  function whoCanSee(ctx, st, targetId) {
    return accessHolders(st).map((id) => {
      const ea = effectiveAccess(ctx, st, id);
      const mods = Object.keys(ea.modules).filter((m) => m !== "access" && ea.modules[m].ids.has(targetId));
      if (!mods.length) return null;
      const via = [...new Set(ea.grants.filter((g) => g.ids.includes(targetId) && g.modules.some((m) => mods.includes(m))).map((g) => g.name))];
      return { id, modules: mods, via, sensitive: ea.sensitive.has(targetId) };
    }).filter(Boolean);
  }

  /* What a change would do: everyone whose access grows or shrinks, by how many people and which modules. */
  function accessImpact(ctx, before, after) {
    const ids = new Set(accessHolders(before).concat(accessHolders(after)));
    const rows = [];
    ids.forEach((id) => {
      const a = effectiveAccess(ctx, before, id), b = effectiveAccess(ctx, after, id);
      const ma = Object.keys(a.modules).sort().join("|"), mb = Object.keys(b.modules).sort().join("|");
      const sa = a.sensitive.size, sb = b.sensitive.size;
      if (a.n !== b.n || ma !== mb || sa !== sb) rows.push({ id, before: a.n, after: b.n, modsBefore: Object.keys(a.modules), modsAfter: Object.keys(b.modules), sensBefore: sa, sensAfter: sb });
    });
    return rows;
  }

  /* A change the demo refuses: the last People Analytics member can never be removed (someone must manage access). */
  function accessBlocked(st, op) {
    if (op.t === "remove" && op.g === "G-PA" && st.members.get("G-PA").length <= 1) return "At least one person must stay in People Analytics, or nobody could manage access.";
    if (op.t === "group" && op.g === "G-PA" && op.set.modules && !splitMods(op.set.modules).includes("access")) return "People Analytics must keep the Access module, or nobody could manage access.";
    return null;
  }

  /* Usage per person: first and last visit, visits (page opens), active days, modules and actions. */
  function usageByPerson(events) {
    const m = new Map();
    events.forEach(([d, id, mod, act]) => {
      if (!m.has(id)) m.set(id, { id, first: d, last: d, visits: 0, days: new Set(), modules: {}, actions: { view: 0, filter: 0, table: 0, csv: 0 } });
      const u = m.get(id);
      if (d < u.first) u.first = d; if (d > u.last) u.last = d;
      u.actions[act] = (u.actions[act] || 0) + 1;
      if (act === "view") { u.visits++; u.days.add(d); u.modules[mod] = (u.modules[mod] || 0) + 1; }
    });
    m.forEach((u) => { u.days = u.days.size; });
    return m;
  }
  const api = { MIN_GROUP, LEVEL_ORDER, LEADERSHIP_UNITS, CUTS, init, scopeOf, applyFilters, leadersOf, isActiveAt, monthEnds, headcountAt,
    mean, tenureYears, groupBy, turnover, addMonths, orgFacts, tenureBands, sortGroups, layerOf, spansOf, orgSizes, flows, protectCells, safeShare, leadersAt,
    isRegretted, exitMeasures, retention, firstYearExits, RATINGS, ratingRates, SPAN_BANDS, spanBand, orgCuts, pulseGap,
    PULSE_MIN, PULSE_ITEMS, PULSE_BANDS, pulseAnswers, pulseScore, pulseProtect, pulseInvited, pulseFollowUp,
    ACCESS_MODULES, MODULE_LABEL, accessState, grantScope, grantsOf, effectiveAccess, accessHolders, whoCanSee, accessImpact, accessBlocked, usageByPerson };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PX = api;
})(typeof window !== "undefined" ? window : globalThis);
