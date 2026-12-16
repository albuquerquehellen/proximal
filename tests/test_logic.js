// Run with:  node tests/test_logic.js
// Checks that every leader's scope is exactly their own management tree (no leakage between identities).
global.window = global;
const path = require("path");
require(path.join(__dirname, "..", "data", "data.js"));
const PX = require(path.join(__dirname, "..", "js", "logic.js"));
const D = window.PROXIMAL_DATA, ctx = PX.init(D);

let bad = 0, checked = 0;
for (const p of D.personas.filter((x) => x.role === "Leader")) {
  const scope = new Set(PX.scopeOf(ctx, p).map((e) => e.employee_id));
  for (const e of D.employees) {
    let cur = e, inTree = false;
    while (cur) { if (cur.employee_id === p.root_employee_id) { inTree = true; break; } cur = ctx.byId.get(cur.manager_id); }
    if (inTree !== scope.has(e.employee_id)) bad++;
    checked++;
  }
}
console.log(`leak check: ${checked} leader/person pairs, ${bad} mismatches`);
const admin = PX.scopeOf(ctx, D.personas[0]);
console.log(`admin sees ${admin.length} of ${D.employees.length} people`);

// Filters can only narrow a persona's scope, never widen it, whatever is picked (even leaders outside the tree).
let fBad = 0, fChecked = 0;
const pick = (xs, n) => xs.filter((_, i) => i % n === 0);
const depts = [...new Set(D.employees.map((e) => e.department))];
const areas = [...new Set(D.employees.map((e) => e.area))];
const leaderIds = D.personas.filter((x) => x.role === "Leader").map((x) => x.root_employee_id);
const combos = [
  { department: pick(depts, 2) }, { area: pick(areas, 3) }, { level: ["Senior", "Manager"] },
  { leader: pick(leaderIds, 4) }, { department: depts.slice(0, 1), leader: leaderIds.slice(0, 3) },
  { department: [], area: [], level: [], leader: [] },
];
for (const p of D.personas) {
  const scope = new Set(PX.scopeOf(ctx, p).map((e) => e.employee_id));
  for (const f of combos) {
    const out = PX.applyFilters(ctx, PX.scopeOf(ctx, p), f);
    if (out.some((e) => !scope.has(e.employee_id))) fBad++;
    if (f.department && f.department.length && out.some((e) => !f.department.includes(e.department))) fBad++;
    fChecked++;
  }
}
// Small-cell protection: for every exits breakdown, no hidden cell may be recoverable from total minus visible cells.
// With hidden cells all >= 1, a cell is pinned down only if exactly one cell is hidden, or if all hidden cells must be 1.
let pBad = 0, pChecked = 0;
const periods = [["2023-12-01", "2026-11-30"], ["2022-01-01", "2026-11-30"], ["2025-12-01", "2026-11-30"], ["2025-01-01", "2025-12-31"], ["2024-01-01", "2024-12-31"], ["2023-01-01", "2023-12-31"]];
for (const p of D.personas) {
  const scope = PX.scopeOf(ctx, p);
  for (const [from, to] of periods) for (const cut of Object.keys(PX.CUTS)) {
    const vals = [...PX.groupBy(scope, PX.CUTS[cut].key).values()].map((m) => PX.flows(m, from, to).exits);
    const hide = PX.protectCells(vals);
    const hv = vals.filter((_, i) => hide[i]);
    const hs = hv.reduce((a, b) => a + b, 0);
    const total = vals.reduce((a, b) => a + b, 0);
    const totalShown = total === 0 || total >= PX.MIN_GROUP; // a total of 1 or 2 is hidden itself, so nothing to subtract from
    const allHidden = hide.every(Boolean); // then a hidden cell may be 0, so only a single cell is pinned down
    if (totalShown && (hv.length === 1 || (!allHidden && hv.length > 1 && hs === hv.length))) { pBad++; if (pBad <= 5) console.log("  recoverable:", cut, from, JSON.stringify(vals)); }
    if (vals.some((v, i) => v > 0 && v < PX.MIN_GROUP && !hide[i])) pBad++;
    pChecked++;
  }
}
console.log(`small-cell check: ${pChecked} breakdowns, ${pBad} recoverable cells`);

// Org Design shows joiners and leavers in full by the owner's decision: leaders already know who left their tree.

// Share of women (Org Design highlights, representation by level and over time). Every share shown must come from a
// group of 3 or more where women and everyone else are each 0 or at least 3, for every persona, cut and date.
// Counted here from scratch, not through safeShare, so a mistake in the helper is caught.
let sBad = 0, sShown = 0, sHidden = 0;
const isW = (e) => e.gender === "Woman";
const unsafe = (m) => { const k = m.filter(isW).length, r = m.length - k; return m.length < PX.MIN_GROUP || (k > 0 && k < PX.MIN_GROUP) || (r > 0 && r < PX.MIN_GROUP); };
const check = (m) => { const v = PX.safeShare(m, isW); if (v == null) { sHidden++; return; } sShown++; if (unsafe(m)) sBad++; };
const monthEnds = [];
for (let y = 2022; y <= 2026; y++) for (let mo = 1; mo <= 12; mo++) {
  const d = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  if (d <= "2026-11-30") monthEnds.push(d);
}
for (const p of D.personas) {
  const scope = PX.scopeOf(ctx, p);
  for (const d of monthEnds) {
    const on = scope.filter((e) => PX.isActiveAt(e, d));
    check(on); // everyone
    check(PX.leadersAt(ctx, scope, d)); // people leading others
  }
  const now = scope.filter((e) => PX.isActiveAt(e, "2026-11-30"));
  for (const cut of ["level", "department", "area", "team"]) for (const m of PX.groupBy(now, PX.CUTS[cut].key).values()) check(m);
}
// Leaders on a date really have an active report then, and only people in the list are returned.
let lBad = 0;
for (const d of ["2022-03-31", "2024-06-30", "2026-11-30"]) {
  const scope = PX.scopeOf(ctx, D.personas[3]), ids = new Set(scope.map((e) => e.employee_id));
  for (const e of PX.leadersAt(ctx, scope, d)) {
    if (!ids.has(e.employee_id) || !PX.isActiveAt(e, d)) lBad++;
    if (!(ctx.children.get(e.employee_id) || []).some((c) => PX.isActiveAt(ctx.byId.get(c), d))) lBad++;
  }
}
console.log(`share check: ${sShown} shares shown, ${sHidden} held back, ${sBad} unsafe; leaders-on-date check: ${lBad} problems`);

// Turnover measures, recomputed here a second way, for every persona over 12-month windows and a few longer periods.
let tBad = 0, tChecked = 0, pShown = 0, pHidden = 0, puBad = 0;
const dayBeforeT = (d) => new Date(Date.parse(d + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
const tPeriods = [];
for (let y = 2023; y <= 2026; y++) for (const m of ["02", "05", "08", "11"]) {
  const to = new Date(Date.UTC(y, +m, 0)).toISOString().slice(0, 10);
  tPeriods.push([PX.addMonths(to.slice(0, 8) + "01", -11), to]);
}
tPeriods.push(["2022-01-01", "2026-11-30"], ["2024-12-01", "2026-11-30"], ["2026-01-01", "2026-11-30"]);
const fail = (msg) => { if (tBad < 5) console.log("  turnover problem: " + msg); tBad++; };
for (const persona of D.personas) {
  const scope = PX.scopeOf(ctx, persona);
  const lists = [scope].concat([...PX.groupBy(scope, (e) => e.department).values()].slice(0, 2));
  for (const list of lists) for (const [from, to] of tPeriods) {
    tChecked++;
    const t = PX.exitMeasures(list, from, to);
    if (t.vol.length + t.inv.length !== t.exits.length) fail("voluntary + involuntary != exits");
    if (t.reg.some((e) => e.termination_type !== "Voluntary" || e.last_rating !== "High")) fail("regretted includes a non-High or non-resignation");
    // Retention: the people on the team the day before, and who of them is still here at the end.
    const r = PX.retention(list, from, to);
    if (from > "2022-01-01") {
      const s = dayBeforeT(from);
      const start = list.filter((e) => e.hire_date <= s && (!e.termination_date || e.termination_date > s));
      const kept = start.filter((e) => !e.termination_date || e.termination_date > to).length;
      if (r.n !== start.length || r.kept !== kept) fail(`retention ${r.kept}/${r.n} vs ${kept}/${start.length}`);
      // Every start person who did not stay must be one of the period's exits.
      const exitIds = new Set(t.exits.map((e) => e.employee_id));
      if (start.filter((e) => e.termination_date && e.termination_date <= to).some((e) => !exitIds.has(e.employee_id))) fail("retention loss not among exits");
    } else if (r.rate !== null) fail("retention given for a period starting with the data");
    // First-year exits: hired inside the period, gone by its end and before their first anniversary.
    const f = PX.firstYearExits(list, from, to);
    const hires = list.filter((e) => e.hire_date >= from && e.hire_date <= to);
    const left = hires.filter((e) => {
      if (!e.termination_date || e.termination_date > to) return false;
      const h = new Date(e.hire_date + "T00:00:00Z"); h.setUTCFullYear(h.getUTCFullYear() + 1);
      return e.termination_date < h.toISOString().slice(0, 10);
    }).length;
    if (f.n !== hires.length || f.left !== left) fail(`first-year ${f.left}/${f.n} vs ${left}/${hires.length}`);
    // Rating groups add back up to the whole (people too new to rate are the remainder).
    const rr = PX.ratingRates(list, from, to);
    const rated = t.exits.filter((e) => PX.RATINGS.includes(e.last_rating));
    if (rr.reduce((a, x) => a + x.n + x.ni, 0) !== rated.length) fail("rating groups do not add up to rated exits");
    // Org cuts only ever give known bands.
    const cuts = PX.orgCuts(ctx, to);
    if (list.some((e) => !PX.SPAN_BANDS.concat(["No manager"]).includes(cuts.span.key(e)))) fail("unknown team-size band");
    // Pulse privacy: shown only when at least 3 people who resigned in the period answered in their last year,
    // and at least 3 others answered; counted here straight from the raw answers.
    const ids = new Set(list.map((e) => e.employee_id));
    const leavers = new Set(), others = new Set();
    for (const a of D.pulse) {
      if (!ids.has(a.employee_id)) continue;
      const e = ctx.byId.get(a.employee_id);
      const within = e.termination_date && e.termination_date > a.survey_date && PX.addMonths(a.survey_date, 12) >= e.termination_date;
      if (within && e.termination_type === "Voluntary" && e.termination_date >= from && e.termination_date <= to) leavers.add(e.employee_id);
      else if (!within) others.add(e.employee_id);
    }
    const g = PX.pulseGap(ctx, D.pulse, list, from, to);
    const allowed = leavers.size >= PX.MIN_GROUP && others.size >= PX.MIN_GROUP;
    if (g) { pShown++; if (!allowed || g.people !== leavers.size) puBad++; } else { pHidden++; if (allowed) fail("Pulse hidden although allowed"); }
  }
}
console.log(`turnover check: ${tChecked} scope/period combos, ${tBad} problems; Pulse ${pShown} shown, ${pHidden} held back, ${puBad} unsafe`);
// Pulse: scores recomputed from the raw answers, and the 5-answer rule checked for every persona, survey and cut,
// including inside each parent (areas of a department, teams of an area), so a total never gives a small group away.
let puChecked = 0, puShown = 0, puHeld = 0, puLeak = 0, puMath = 0;
const PCUTS = { department: [(r) => r.department, null], area: [(r) => r.area, (r) => r.department],
  team: [(r) => r.team, (r) => r.department + "|" + r.area], level: [(r) => r.level, null], gender: [(r) => r.gender, null], manager: [(r) => r.manager_id, null] };
for (const persona of D.personas) {
  const scope = PX.scopeOf(ctx, persona);
  for (const c of D.pulseCycles) {
    const rs = PX.pulseAnswers(ctx, D.pulse, scope, c.cycle_id);
    // The math, a second way.
    const sc = PX.pulseScore(rs);
    if (rs.length) {
      let fav = 0, tot = 0, pro = 0, det = 0;
      for (const r of rs) { for (const [k] of PX.PULSE_ITEMS) { tot++; if (r[k] >= 4) fav++; } if (r.recommend >= 9) pro++; if (r.recommend <= 6) det++; }
      if (Math.abs(sc.fav - fav / tot) > 1e-9 || sc.enps !== Math.round(((pro - det) / rs.length) * 100)) puMath++;
      if (rs.some((r) => !scope.some((e) => e.employee_id === r.employee_id))) puLeak++;
    }
    for (const [key, parentKey] of Object.values(PCUTS)) {
      const groups = [...PX.groupBy(rs, key).entries()];
      const sizes = groups.map(([, m]) => m.length), parents = parentKey ? groups.map(([, m]) => parentKey(m[0])) : null;
      const hide = PX.pulseProtect(sizes, parents);
      puChecked++;
      // Within a parent, the held-back groups add up to 0 or 5+ answers, unless everything in it is held back
      // (then the parent itself has fewer than 5 answers and is not shown either).
      const held = new Map(), shownIn = new Set();
      groups.forEach(([, m], i) => {
        const k = parents ? parents[i] : "";
        if (!hide[i]) { puShown++; shownIn.add(k); if (m.length < PX.PULSE_MIN) puLeak++; }
        else { puHeld++; held.set(k, (held.get(k) || 0) + m.length); }
      });
      held.forEach((n, k) => { if (n > 0 && n < PX.PULSE_MIN && shownIn.has(k)) puLeak++; });
    }
  }
  // Follow-up bands only ever use teams with 5 or more answers.
  const fu = PX.pulseFollowUp(ctx, D.pulse, scope, D.pulseCycles, "2026-11-30");
  if (fu.some((b) => b.teams && b.n < b.teams * PX.PULSE_MIN)) puLeak++;
}
console.log(`pulse check: ${puChecked} persona/survey/cut breakdowns, ${puShown} groups shown, ${puHeld} held back, ${puLeak} leaks, ${puMath} score mismatches`);
// Access: groups and exceptions recomputed by hand; who-can-see agrees with what-can-they-see; a removal never
// widens anyone; expired exceptions give nothing; usage only comes from people who had access that day.
let acBad = 0;
const AD = D.access, TODAY = "2026-11-30";
const st0 = PX.accessState(ctx, AD, [], TODAY);
const activeT = D.employees.filter((e) => PX.isActiveAt(e, TODAY));
const leadersT = activeT.filter((e) => activeT.some((c) => c.manager_id === e.employee_id)).map((e) => e.employee_id).sort();
if (JSON.stringify(st0.members.get("G-LEAD").slice().sort()) !== JSON.stringify(leadersT)) { acBad++; console.log("leaders group differs"); }
const holdersT = PX.accessHolders(st0);
const eaCache = new Map(holdersT.map((id) => [id, PX.effectiveAccess(ctx, st0, id)]));
holdersT.forEach((id) => {
  const ea = eaCache.get(id);
  ea.grants.forEach((g) => {
    const want = g.scope_type === "company" ? activeT.map((e) => e.employee_id)
      : g.scope_type === "department" ? activeT.filter((e) => e.department === g.scope_value).map((e) => e.employee_id)
      : PX.scopeOf(ctx, { role: "Leader", root_employee_id: id }).filter((e) => PX.isActiveAt(e, TODAY)).map((e) => e.employee_id);
    if (JSON.stringify(g.ids.slice().sort()) !== JSON.stringify(want.sort())) { acBad++; console.log("scope differs", id, g.name); }
  });
  if (ea.modules.access && !st0.members.get("G-PA").includes(id)) { acBad++; console.log("access module outside People Analytics", id); }
});
activeT.forEach((t) => {
  const fromWho = new Set(PX.whoCanSee(ctx, st0, t.employee_id).map((r) => r.id));
  const fromEa = new Set(holdersT.filter((id) => Object.entries(eaCache.get(id).modules).some(([m, x]) => m !== "access" && x.ids.has(t.employee_id))));
  if (fromWho.size !== fromEa.size || [...fromWho].some((id) => !fromEa.has(id))) { acBad++; console.log("who-can-see differs", t.employee_id); }
});
st0.groups.filter((g) => g.kind === "manual").forEach((g) => st0.members.get(g.group_id).forEach((id) => {
  const op = { t: "remove", g: g.group_id, e: id };
  if (PX.accessBlocked(st0, op)) return;
  const after = PX.accessState(ctx, AD, [op], TODAY);
  if (after.members.get(g.group_id).includes(id)) { acBad++; console.log("removal ignored", id); }
  if (PX.effectiveAccess(ctx, after, id).n > eaCache.get(id).n) { acBad++; console.log("removal widened", id); }
  PX.accessImpact(ctx, st0, after).forEach((r) => { if (r.id !== id) { acBad++; console.log("removal changed someone else", r.id); } });
}));
const x2 = AD.exceptions.find((x) => x.expires_at < TODAY);
if (x2 && PX.accessState(ctx, AD, [], TODAY).exceptions.some((x) => x.grant_id === x2.grant_id)) { acBad++; console.log("expired exception still counts"); }
if (x2 && !PX.accessState(ctx, AD, [], x2.expires_at).exceptions.some((x) => x.grant_id === x2.grant_id)) { acBad++; console.log("exception missing before expiry"); }
const onlyPA = st0.members.get("G-PA").slice(0, -1).map((e) => ({ t: "remove", g: "G-PA", e }));
const stPA = PX.accessState(ctx, AD, onlyPA, TODAY);
if (!PX.accessBlocked(stPA, { t: "remove", g: "G-PA", e: stPA.members.get("G-PA")[0] })) { acBad++; console.log("last admin removable"); }
const byDay = new Map();
AD.usage.forEach(([d, id, m]) => {
  if (!byDay.has(d)) { const s = PX.accessState(ctx, AD, [], d); byDay.set(d, new Set(PX.accessHolders(s))); }
  if (!byDay.get(d).has(id)) { acBad++; if (acBad < 5) console.log("usage without access", d, id); }
  if (m === "pulse" && d < "2026-04-14" && !["G-PA", "G-HR-T", "G-HR-LS", "G-HR-LE"].some((g) => AD.members.some((x) => x.group_id === g && x.employee_id === id))) { acBad++; console.log("leader pulse before April", d, id); }
});
const ub = PX.usageByPerson(AD.usage);
if ([...ub.values()].reduce((a, u) => a + u.visits, 0) !== AD.usage.filter((e) => e[3] === "view").length) { acBad++; console.log("visit count differs"); }
console.log(`access check: ${holdersT.length} people with access, ${activeT.length} people checked both ways, ${AD.usage.length} usage events, ${acBad} problems`);
// An unknown root must give an empty scope, never everyone.
const ghost = PX.scopeOf(ctx, { role: "Leader", root_employee_id: "NOPE" }).length;
console.log(`filter check: ${fChecked} persona/filter combos, ${fBad} problems; unknown leader sees ${ghost} people`);
process.exit(bad || fBad || pBad || sBad || lBad || tBad || puBad || puLeak || puMath || acBad || ghost || admin.length !== D.employees.length ? 1 : 0);
