/* Proximal - small chart helpers (HTML/SVG strings, no libraries). */
(function (root) {
  "use strict";

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const COLORS = { blue: "#4F86D6", rose: "#D9628C", purple: "#7A63C9", ink: "#1F2A44" };

  /* ---------- colour ---------- */
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");
  function ramp(stops, t) {
    t = Math.max(0, Math.min(1, t));
    const s = t * (stops.length - 1), i = Math.min(Math.floor(s), stops.length - 2);
    return mix(stops[i], stops[i + 1], s - i);
  }
  /* Readable text colour on a given fill. */
  function ink(hex) {
    const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.38 ? COLORS.ink : "#FFFFFF";
  }
  /* Department hues: validated as a set (light surface, CVD separation >= 11, contrast >= 3:1). Assigned in a fixed order. */
  const CATEGORICAL = ["#4F86D6", "#D9628C", "#7A63C9", "#2E9E8F", "#C98420", "#3F5E9C", "#7C9A35"];
  const SCALES = {
    diverging: ["#B83D68", "#EDB3C7", "#EFECF5", "#B5CDF0", "#2F62B0"], // shrinking (rose) to growing (blue)
    rose: ["#F6F1F8", "#F0C2D2", "#D9628C", "#962A55"],
    blue: ["#F0F4FB", "#B9D0F1", "#4F86D6", "#284B8A"],
  };

  /* Axis max that lands on 4 round ticks (e.g. 0, 5, 10, 15, 20). */
  function axisMax(v) {
    if (v <= 0) return 4;
    const raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p * 4;
  }

  let uid = 0;

  /* Horizontal bars as HTML. rows: [{label, value, text, tip, sub}]. opts.ref: {value, label} draws a marker on every row. */
  function hbars(rows, opts) {
    opts = opts || {};
    const color = opts.color || COLORS.blue;
    const max = opts.max || Math.max(1, ...rows.map((r) => r.value), opts.ref ? opts.ref.value : 0);
    const ref = opts.ref ? `<i class="ref" style="left:${(opts.ref.value / max) * 100}%"></i>` : "";
    const key = opts.ref ? `<div class="refkey"><i></i>${esc(opts.ref.label)}</div>` : "";
    return `${key}<div class="hbars">${rows.map((r) => `
      <div class="hrow${r.action ? " clickable" + (r.selected ? " sel" : "") : ""}" data-tip="${esc(r.tip || "")}"${r.action ? ` ${r.action} tabindex="0" role="button" aria-pressed="${!!r.selected}"` : ""}>
        <div class="hlabel" title="${esc(r.label)}">${esc(r.label)}</div>
        <div class="htrack">${r.segs
          // Split bar (r.segs: [{value, color}]): one bar in parts, a 2px surface gap between them.
          ? `<div class="hseg">${r.segs.filter((s) => s.value > 0).map((s, i, a) => `<div class="hbar" style="width:${(s.value / max) * 100}%;background:${s.color};border-radius:${i === a.length - 1 ? "0 6px 6px 0" : "0"}"></div>`).join("")}</div>`
          : `<div class="hbar${r.muted ? " muted" : ""}" style="width:${(r.value / max) * 100}%;background:${r.muted ? "" : r.color || color}"></div>`}${ref}</div>
        <div class="hvalue">${esc(r.text != null ? r.text : r.value)}${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</div>
      </div>`).join("")}</div>`;
  }

  function legend(items) {
    return `<div class="legend">${items.map((i) => `<span><i style="background:${i.color}"></i>${esc(i.name)}</span>`).join("")}</div>`;
  }

  /* Colour-scale legend: stops, three labels (low, middle, high) and optional extra swatches. */
  function scaleLegend(title, stops, labels, extras) {
    return `<div class="scale"><span class="scale-t">${esc(title)}</span>
      <span class="scale-bar"><i style="background:linear-gradient(90deg,${stops.join(",")})"></i>
      <span class="scale-l">${labels.map((l) => `<em>${esc(l)}</em>`).join("")}</span></span>
      ${(extras || []).map((x) => `<span class="scale-x"><i class="${x.cls}"></i>${esc(x.label)}</span>`).join("")}</div>`;
  }

  /* Line chart. points: [{label, value|null, tip}]. opts: color, area, yFmt, notes:[{i, text}], height, label. */
  function line(points, opts) {
    opts = opts || {};
    const W = opts.width || 960, H = opts.height || 260, m = { l: 44, r: 18, t: 30, b: 30 };
    const color = opts.color || COLORS.blue;
    const cmp = opts.compare || null; // optional second series, same length, drawn as a dashed grey line
    // opts.extra: more solid series [{values, color, name}], each named at its last point. opts.range: fixed [min, max] axis.
    const extra = opts.extra || [];
    const vals = points.map((p) => p.value).concat(cmp || [], ...extra.map((s) => s.values)).filter((v) => v != null);
    // opts.tight: the axis spans the data, not zero to max. Used for levels (headcount) where change is the story.
    let yMin = 0, yMax = axisMax(Math.max(...vals, 0) * 1.08);
    if (opts.tight && vals.length) {
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const raw = Math.max(hi - lo, 4) / 3;
      const stepV = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => s >= raw) || 1000;
      yMin = Math.max(0, Math.floor((lo - stepV * 0.5) / stepV) * stepV);
      yMax = yMin + stepV * 4;
      while (yMax < hi + stepV * 0.3) yMax += stepV;
    }
    if (opts.range) [yMin, yMax] = opts.range;
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const step = points.length > 1 ? iw / (points.length - 1) : iw;
    const x = (i) => m.l + i * step;
    const y = (v) => m.t + ih - ((v - yMin) / (yMax - yMin)) * ih;
    const fmt = opts.yFmt || ((v) => v);
    let grid = "";
    for (let t = 0; t <= 4; t++) {
      const v = yMin + ((yMax - yMin) / 4) * t;
      grid += `<line class="gl${t === 0 ? " base" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text class="axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(Math.round(v * 100) / 100))}</text>`;
    }
    const every = Math.ceil(points.length / (W < 800 ? 6 : 8));
    const xl = points.map((p, i) => (i % every === 0 ? `<text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.label)}</text>` : "")).join("");
    const segs = [];
    let cur = null;
    points.forEach((p, i) => {
      if (p.value == null) { cur = null; return; }
      if (!cur) segs.push((cur = []));
      cur.push([x(i), y(p.value)]);
    });
    const path = segs.map((s) => s.map((pt, k) => `${k ? "L" : "M"}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join("")).join("");
    let defs = "", area = "";
    if (opts.area) {
      const id = "ga" + ++uid;
      defs = `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".20"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
      area = segs.map((s) => `<path d="M${s[0][0]},${y(yMin)}${s.map((pt) => `L${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join("")}L${s[s.length - 1][0]},${y(yMin)}Z" fill="url(#${id})"/>`).join("");
    }
    const notes = (opts.notes || []).filter((n) => points[n.i] && points[n.i].value != null).map((n) => {
      const px = x(n.i), py = y(points[n.i].value);
      const anchor = px > W - 120 ? "end" : px < 120 ? "start" : "middle";
      const ty = Math.max(12, py - 16);
      return `<g class="note-mark"><circle cx="${px}" cy="${py}" r="4" fill="#fff" stroke="${color}" stroke-width="2"/>
        <text class="anno" x="${px + (anchor === "end" ? 6 : anchor === "start" ? -6 : 0)}" y="${ty}" text-anchor="${anchor}">${esc(n.text)}</text></g>`;
    }).join("");
    const hits = points.map((p, i) => p.value == null ? "" : `
      <g class="hit" data-tip="${esc(p.tip || "")}">
        <rect x="${x(i) - step / 2}" y="${m.t}" width="${Math.max(step, 8)}" height="${ih}" fill="transparent"/>
        <line class="guide" x1="${x(i)}" x2="${x(i)}" y1="${m.t}" y2="${m.t + ih}"/>
        <circle class="dot" cx="${x(i)}" cy="${y(p.value)}" r="5" fill="${color}"/>
      </g>`).join("");
    let cpath = "";
    if (cmp) {
      let pen = false;
      cmp.forEach((v, i) => { if (v == null) { pen = false; return; } cpath += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
      cpath = `<path d="${cpath}" fill="none" stroke="#A39CB8" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>`;
    }
    const xpaths = extra.map((s) => {
      let d = "", pen = false, last = -1;
      s.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; last = i; });
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>` +
        (last >= 0 ? `<circle cx="${x(last)}" cy="${y(s.values[last])}" r="3.5" fill="${s.color}"/>` : "");
    }).join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Line chart")}">
      ${defs}${grid}${xl}${area}${cpath}${xpaths}<path d="${path}" fill="none" stroke="${color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>${notes}${hits}</svg>`;
  }

  /* Tiny trend line without axes. */
  function spark(values, opts) {
    opts = opts || {};
    const W = 200, H = 44, pad = 4, color = opts.color || COLORS.blue;
    const vals = values.filter((v) => v != null);
    if (vals.length < 2) return "";
    const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    const x = (i) => pad + (i / (values.length - 1)) * (W - 2 * pad);
    const y = (v) => pad + (1 - (v - lo) / span) * (H - 2 * pad);
    let d = "", pen = false, last = null;
    values.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true; last = [x(i), y(v)];
    });
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="${color}"/></svg>`;
  }

  function topRounded(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }

  /* Stacked columns. cats: [{label, parts:[{name,color,value}], tip}] */
  function stacked(cats, opts) {
    opts = opts || {};
    const W = opts.width || 1400, H = opts.height || 280, m = { l: 36, r: 10, t: 22, b: 30 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const totals = cats.map((c) => c.parts.reduce((a, p) => a + p.value, 0));
    let yMax = axisMax(Math.max(...totals, 1) * 1.05);
    // Counts get whole-number ticks: never 0.5 of a person.
    if (opts.integer) yMax = Math.max(4, Math.ceil(yMax / 4) * 4);
    const slot = iw / cats.length, bw = Math.min(slot * 0.5, 34);
    const y = (v) => m.t + ih - (v / yMax) * ih;
    let grid = "";
    for (let t = 0; t <= 4; t++) {
      const v = (yMax / 4) * t;
      grid += `<line class="gl${t === 0 ? " base" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text class="axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v * 10) / 10}</text>`;
    }
    const every = Math.ceil(cats.length / 10);
    let bars = "";
    cats.forEach((c, i) => {
      const cx = m.l + slot * i + slot / 2;
      let acc = 0;
      const live = c.parts.filter((p) => p.value > 0);
      live.forEach((p, k) => {
        const y0 = y(acc + p.value), h = y(acc) - y0;
        const gap = k > 0 ? 2 : 0;
        bars += k === live.length - 1
          ? `<path d="${topRounded(cx - bw / 2, y0, bw, Math.max(h - gap, 1), 4)}" fill="${p.color}"/>`
          : `<rect x="${cx - bw / 2}" y="${y0 + gap}" width="${bw}" height="${Math.max(h - gap, 1)}" fill="${p.color}"/>`;
        acc += p.value;
      });
      if (c.hide) bars += `<text class="axis" x="${cx}" y="${y(0) - 6}" text-anchor="middle">–</text>`;
      else if (totals[i] > 0 && opts.totals !== false) bars += `<text class="val" x="${cx}" y="${y(totals[i]) - 6}" text-anchor="middle">${totals[i]}</text>`;
      bars += `<rect class="hitcol" x="${cx - slot / 2}" y="${m.t}" width="${slot}" height="${ih}" fill="transparent" data-tip="${esc(c.tip || "")}"/>`;
      if (i % every === 0) bars += `<text class="axis" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(c.label)}</text>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Stacked column chart")}">${grid}${bars}</svg>`;
  }

  function bottomRounded(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    return `M${x},${y}H${x + w}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}Z`;
  }

  /* Mirrored columns: hires up, exits down, net change as a connected dot line on the same axis.
     cats: [{label, up, down, hideDown, tip}] */
  function mirror(cats, opts) {
    opts = opts || {};
    const W = opts.width || 960, H = opts.height || 300, m = { l: 40, r: 12, t: 24, b: 34 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    // Hidden values do not set the scale, so the axis gives nothing away. hideUp hides the joiners too
    // (used where joiners plus headcount would reveal the leavers); the net is then shown, being visible elsewhere.
    const netOf = (c) => (c.hideDown && !c.hideUp ? 0 : c.up - c.down);
    const maxUp = Math.max(1, ...cats.map((c) => Math.max(c.hideUp ? 0 : c.up, netOf(c))));
    const maxDown = Math.max(1, ...cats.map((c) => Math.max(c.hideDown ? 0 : c.down, -netOf(c))));
    // A whole, round step (1, 2, 5, 10, 20, 50...), so the axis reads 0, 2, 4, 6 rather than 0, 3, 5, 8.
    const rough = Math.max(maxUp, maxDown) / 4, mag = Math.pow(10, Math.floor(Math.log10(Math.max(rough, 1))));
    const step = [1, 2, 5, 10].map((s) => s * mag).find((s) => s >= rough) || 10 * mag;
    const top = Math.ceil(maxUp / step) * step, bot = Math.ceil(maxDown / step) * step;
    const k = ih / (top + bot), zero = m.t + top * k;
    const y = (v) => zero - v * k;
    let g = "";
    for (let v = -bot; v <= top + 1e-9; v += step) {
      g += `<line class="gl${v === 0 ? " base" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text class="axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${Math.abs(Math.round(v))}</text>`;
    }
    const slot = iw / cats.length, bw = Math.min(slot * 0.56, 26);
    const every = Math.ceil(cats.length / 12);
    let bars = "", net = "", pen = false;
    cats.forEach((c, i) => {
      const cx = m.l + slot * i + slot / 2;
      const stub = Math.min(2 * k, 10); // a fixed small marker: its height must not read as a value
      if (c.hideUp) bars += `<path d="${topRounded(cx - bw / 2, zero - stub - 1, bw, stub, 3)}" fill="url(#hatchp)"/>`;
      else if (c.up > 0) bars += `<path d="${topRounded(cx - bw / 2, y(c.up), bw, zero - y(c.up) - 1, 4)}" fill="${COLORS.blue}"/>`;
      if (c.hideDown) bars += `<path d="${bottomRounded(cx - bw / 2, zero + 1, bw, stub, 3)}" fill="url(#hatchp)"/><text class="axis" x="${cx}" y="${zero + stub + 14}" text-anchor="middle">–</text>`;
      else if (c.down > 0) bars += `<path d="${bottomRounded(cx - bw / 2, zero + 1, bw, c.down * k - 1, 4)}" fill="${COLORS.rose}"/>`;
      if (c.hideDown && !c.hideUp) pen = false;
      else { net += `${pen ? "L" : "M"}${cx.toFixed(1)},${y(c.up - c.down).toFixed(1)}`; pen = true; }
      if (i % every === 0) bars += `<text class="axis" x="${cx}" y="${H - 10}" text-anchor="middle">${esc(c.label)}</text>`;
    });
    const dots = cats.map((c, i) => c.hideDown && !c.hideUp ? "" : `<circle cx="${m.l + slot * i + slot / 2}" cy="${y(c.up - c.down)}" r="4" fill="${COLORS.ink}" stroke="#fff" stroke-width="2"/>`).join("");
    const hits = cats.map((c, i) => `<rect class="hitcol" x="${m.l + slot * i}" y="${m.t}" width="${slot}" height="${ih}" fill="transparent" data-tip="${esc(c.tip || "")}"/>`).join("");
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Hires and exits")}">
      <defs><pattern id="hatchp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#F3F1F8"/><rect width="2" height="6" fill="#D9D3E6"/></pattern></defs>
      ${g}${bars}<path d="${net}" fill="none" stroke="${COLORS.ink}" stroke-width="1.5" stroke-dasharray="3 3"/>${dots}${hits}</svg>`;
  }

  /* Columns with optional highlighted band of categories. cats: [{label, value, color, tip}]; opts.band: {from, to, label} (indexes). */
  function columns(cats, opts) {
    opts = opts || {};
    const W = opts.width || 640, H = opts.height || 260, m = { l: 34, r: 8, t: 26, b: 40 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const yMax = opts.max || axisMax(Math.max(1, ...cats.map((c) => c.value)) * 1.1); // opts.max: a fixed top, such as 100 for percentages
    const y = (v) => m.t + ih - (v / yMax) * ih;
    const slot = iw / cats.length, bw = Math.min(slot * 0.7, 34);
    let g = "";
    for (let t = 0; t <= 4; t++) {
      const v = (yMax / 4) * t;
      g += `<line class="gl${t === 0 ? " base" : ""}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text class="axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${esc((opts.yFmt || ((z) => z))(Math.round(v * 10) / 10))}</text>`;
    }
    let band = "";
    if (opts.band) {
      const x0 = m.l + slot * opts.band.from, x1 = m.l + slot * (opts.band.to + 1);
      band = `<rect x="${x0}" y="${m.t - 18}" width="${x1 - x0}" height="${ih + 18}" fill="#EEF3FC" rx="6"/>
        <text class="anno" x="${(x0 + x1) / 2}" y="${m.t - 5}" text-anchor="middle">${esc(opts.band.label)}</text>`;
    }
    let bars = "";
    const anySel = cats.some((c) => c.selected);
    cats.forEach((c, i) => {
      const cx = m.l + slot * i + slot / 2;
      const fill = anySel && !c.selected ? "#B9CDEE" : c.color || COLORS.blue;
      if (c.value > 0) {
        bars += `<path d="${topRounded(cx - bw / 2, y(c.value), bw, y(0) - y(c.value), 4)}" fill="${fill}"/>` +
          `<text class="val" x="${cx}" y="${y(c.value) - 6}" text-anchor="middle">${esc(c.text != null ? c.text : c.value)}</text>`;
      }
      const act = c.action ? ` ${c.action} tabindex="0" role="button" aria-pressed="${!!c.selected}" aria-label="${esc(c.tip || c.label)}"` : "";
      // c.sub: a second, smaller line under the label (a count behind a percentage, say).
      bars += `<text class="axis${c.selected ? " sel" : ""}" x="${cx}" y="${H - 22}" text-anchor="middle">${esc(c.label)}</text>` +
        (c.sub ? `<text class="axis" x="${cx}" y="${H - 7}" text-anchor="middle" style="font-size:10.5px">${esc(c.sub)}</text>` : "") +
        `<rect class="hitcol${c.action ? " clickable" : ""}" x="${cx - slot / 2}" y="${m.t}" width="${slot}" height="${ih}" fill="transparent" data-tip="${esc(c.tip || "")}"${act}/>`;
    });
    const xt = opts.xTitle ? `<text class="axis" x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">${esc(opts.xTitle)}</text>` : "";
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || "Column chart")}">${band}${g}${bars}${xt}</svg>`;
  }

  /* Two-part 100% bars. rows: [{label, a, b, text, tip}]; opts.colors [a, b]. */
  function split(rows, opts) {
    opts = opts || {};
    const [ca, cb] = opts.colors || [COLORS.blue, COLORS.purple];
    return `<div class="hbars">${rows.map((r) => {
      const tot = r.a + r.b || 1;
      return `<div class="hrow" data-tip="${esc(r.tip || "")}"><div class="hlabel" title="${esc(r.label)}">${esc(r.label)}</div>
        <div class="split"><i style="width:${(r.a / tot) * 100}%;background:${ca}"></i><i style="width:${(r.b / tot) * 100}%;background:${cb}"></i></div>
        <div class="hvalue">${esc(r.text)}</div></div>`;
    }).join("")}</div>`;
  }

  /* Headcount bridge as an equation: start + joined - left = end. Only the two movements get bars, on one shared scale,
     so a small change is not drawn against a large base. joined/left may be null when hidden. */
  function bridge(o) {
    const max = Math.max(1, o.joined || 0, o.left || 0);
    const bar = (v, color) => (v == null ? `<span class="br-bar hatch"></span>` : `<span class="br-bar" style="width:${Math.max(3, (v / max) * 100)}%;background:${color}"></span>`);
    const step = (k, v, cls, b) => `<div class="br-step ${cls}"><div class="br-k">${esc(k)}</div><div class="br-v">${esc(v)}</div>${b || ""}</div>`;
    return `<div class="bridge">${step(o.startLabel, o.start, "tot")}<span class="br-op">+</span>
      ${step("Joined", o.joined == null ? "hidden" : o.joined, "mv", bar(o.joined, COLORS.blue))}<span class="br-op">−</span>
      ${step("Left", o.left == null ? "hidden" : o.left, "mv", bar(o.left, COLORS.rose))}<span class="br-op">=</span>
      ${step(o.endLabel, o.end, "tot")}</div>`;
  }

  /* 100% stacked horizontal bars. rows: [{label, values: [..], tip}]; series: [{name, color}]. */
  /* opts.action(row, i) returns the attributes that make segment i of a row clickable; opts.selected(row, i) marks it. */
  function stack100(rows, series, opts) {
    opts = opts || {};
    return `<div class="hbars">${rows.map((r) => {
      const tot = r.values.reduce((a, b) => a + b, 0) || 1;
      return `<div class="hrow s100" data-tip="${esc(r.tip || "")}"><div class="hlabel" title="${esc(r.label)}">${esc(r.label)}</div>
        <div class="split">${r.values.map((v, i) => {
          const w = (v / tot) * 100;
          const act = opts.action ? ` ${opts.action(r, i)} tabindex="0" role="button" aria-label="${esc(r.label + ", " + series[i].name + ": " + v)}"` : "";
          const sel = opts.selected && opts.selected(r, i) ? " sel" : "";
          return v ? `<i class="${opts.action ? "clickable" : ""}${sel}" style="width:${w}%;background:${series[i].color};color:${ink(series[i].color)}"${act}>${w >= 9 ? Math.round(w) + "%" : ""}</i>` : "";
        }).join("")}</div><div class="hvalue">${r.side != null ? r.side : tot}</div></div>`;
    }).join("")}</div>`;
  }

  /* Dumbbell rows: two values per row on one shared scale. rows: [{label, a, b}]; a = first series, b = second. */
  function dumbbell(rows, opts) {
    opts = opts || {};
    const lo = opts.min != null ? opts.min : 0, hi = opts.max != null ? opts.max : 1;
    const x = (v) => ((v - lo) / (hi - lo)) * 100;
    const [ca, cb] = opts.colors || [COLORS.blue, COLORS.rose];
    const ticks = [];
    for (let v = Math.ceil(lo); v <= hi; v++) ticks.push(v);
    // opts.head: [label column, value column] titles, so the number on the right says what it is.
    const head = opts.head ? `<div class="dumb-row dumb-head"><div>${esc(opts.head[0])}</div><div></div><div>${esc(opts.head[1])}</div></div>` : "";
    return `<div class="dumb">${head}${rows.map((r) => {
      const l = Math.min(x(r.a), x(r.b)), w = Math.abs(x(r.a) - x(r.b));
      const gap = r.b - r.a;
      return `<div class="dumb-row" data-tip="${esc(`${r.label}: stayed ${r.a.toFixed(2)}, resigned ${r.b.toFixed(2)}`)}">
        <div class="hlabel">${esc(r.label)}</div>
        <div class="dumb-track">${ticks.map((t) => `<i class="dumb-tick" style="left:${x(t)}%"></i>`).join("")}
          <span class="dumb-link" style="left:${l}%;width:${w}%"></span>
          <span class="dumb-dot" style="left:${x(r.a)}%;background:${ca}"></span><span class="dumb-dot" style="left:${x(r.b)}%;background:${cb}"></span></div>
        <div class="hvalue">${Math.abs(gap) < 0.05 ? "0.0" : (gap > 0 ? "+" : "−") + Math.abs(gap).toFixed(1)}</div></div>`;
    }).join("")}<div class="dumb-row dumb-axis"><div></div><div class="dumb-track">${ticks.map((t) => `<em style="left:${x(t)}%">${t}</em>`).join("")}</div><div></div></div></div>`;
  }

  /* Squarified treemap layout. items need .value; returns copies with x, y, w, h. */
  function squarify(items, x, y, w, h) {
    const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
    const total = list.reduce((a, i) => a + i.value, 0);
    const out = [];
    if (!total || w <= 0 || h <= 0) return out;
    const k = (w * h) / total;
    let rest = list.map((i) => ({ item: i, a: i.value * k }));
    while (rest.length) {
      const side = Math.min(w, h);
      const worst = (row) => {
        const s = row.reduce((a, r) => a + r.a, 0), mx = Math.max(...row.map((r) => r.a)), mn = Math.min(...row.map((r) => r.a));
        return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
      };
      const row = [rest[0]];
      let n = 1;
      while (n < rest.length && worst(row.concat(rest[n])) <= worst(row)) row.push(rest[n++]);
      const s = row.reduce((a, r) => a + r.a, 0);
      if (w >= h) {
        const cw = s / h; let cy = y;
        row.forEach((r) => { const ch = r.a / cw; out.push(Object.assign({}, r.item, { x, y: cy, w: cw, h: ch })); cy += ch; });
        x += cw; w -= cw;
      } else {
        const ch = s / w; let cx = x;
        row.forEach((r) => { const cw = r.a / ch; out.push(Object.assign({}, r.item, { x: cx, y, w: cw, h: ch })); cx += cw; });
        y += ch; h -= ch;
      }
      rest = rest.slice(n);
    }
    return out;
  }

  /* Two-level treemap. groups: [{label, value, text, children:[{label, value, text, color, cls, tip}]}] */
  function treemap(groups, opts) {
    opts = opts || {};
    const W = 1000, H = opts.height || 420, HEAD = 26, P = 4;
    const box = (x, y, w, h) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%;width:${(w / W) * 100}%;height:${(h / H) * 100}%`;
    const drill = (c) => (c.drill ? ` data-drill="${esc(c.drill)}" tabindex="0" role="button" aria-label="Open ${esc(c.label)}"` : "");
    const cell = (c, x, y, w, h) => {
      const fill = c.color || "#DCE6F6";
      const fg = c.cls ? COLORS.ink : ink(fill);
      return `<div class="tm-cell${c.cls ? " " + c.cls : ""}${c.drill ? " drill" : ""}" style="${box(x, y, w, h)};${c.cls ? "" : `background:${fill};`}color:${fg}${c.mark ? `;box-shadow:inset 5px 0 0 ${c.mark}` : ""}" data-tip="${esc(c.tip || "")}"${drill(c)}>` +
        `<span class="tm-l">${esc(c.label)}</span><span class="tm-v">${esc(c.text != null ? c.text : c.value)}</span></div>`;
    };
    let html = "";
    if (opts.flat) {
      squarify(groups, 0, 0, W, H).forEach((c) => { html += cell(c, c.x + 2, c.y + 2, c.w - 4, c.h - 4); });
      return `<div class="treemap flat" style="height:${H}px" role="img" aria-label="${esc(opts.label || "Treemap")}">${html}</div>`;
    }
    squarify(groups, 0, 0, W, H).forEach((g) => {
      const head = g.h > HEAD * 2 && g.w > 90;
      html += `<div class="tm-group" style="${box(g.x + 1, g.y + 1, g.w - 2, g.h - 2)}">${head
        ? `<div class="tm-head"><span>${esc(g.label)}</span><b>${esc(g.text != null ? g.text : g.value)}</b></div>` : ""}</div>`;
      const top = head ? HEAD : P;
      // Both labels are always written; fitTreemapLabels() hides what does not fit once the real size is known.
      squarify(g.children, g.x + P, g.y + top, g.w - 2 * P, g.h - top - P).forEach((c) => { html += cell(c, c.x + 1.5, c.y + 1.5, c.w - 3, c.h - 3); });
    });
    return `<div class="treemap" style="height:${H}px" role="img" aria-label="${esc(opts.label || "Treemap")}">${html}</div>`;
  }

  /* After render: name and number when both fit, the number alone when not, nothing in the tiniest blocks (tooltip still works). */
  function fitTreemapLabels(scope) {
    (scope || document).querySelectorAll(".tm-cell, .tm-head").forEach((el) => {
      const kids = [...el.children];
      kids.forEach((k) => (k.hidden = false));
      const over = () => el.scrollHeight > el.clientHeight + 1 || kids.some((k) => !k.hidden && k.scrollWidth > k.clientWidth + 1);
      if (el.classList.contains("tm-head")) { if (over() && kids[1]) kids[1].hidden = true; if (over()) kids[0].hidden = true; return; }
      if (over()) kids[0].hidden = true;
      if (over()) kids[1].hidden = true;
    });
  }

  function table(headers, rows) {
    return `<table class="dtable"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>` +
      `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }

  root.PXC = { esc, COLORS, CATEGORICAL, SCALES, ramp, mix, ink, hbars, legend, scaleLegend, line, spark, stacked, mirror, columns, split, dumbbell, bridge, stack100, squarify, treemap, fitTreemapLabels, table };
})(window);
