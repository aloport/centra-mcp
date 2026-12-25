// Time-series line chart with 95% bands, numbered comparability breaks,
// election reference lines, end labels and a crosshair tooltip.
import { d3, el, cssVar, f1, f2, fInt, fSigned0, fSigned1, fSigned2, waveIndex, fieldwork, waveName, state } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";
import { trendAt, JOINT_BANDWIDTH } from "./joint.js";

const DAY = 864e5;
const YEAR = 365.25 * DAY;
// A series of decades: its trend as the line (a local linear regression with
// a Gaussian of nine months), each survey a small faint dot; a gap of two
// years without the question cuts it.
const LONG_YEARS = 12, LONG_BW = 270, LONG_GAP = 730, LONG_MIN = 30;
const seOf = (p) => (p.lo != null && p.hi != null && p.hi > p.lo ? (p.hi - p.lo) / 3.92 : null);

// Runs of points without a gap of more than gapDays (and, with keyOf, without
// a change of its key: the rest of Spain before and after the joint index).
function splitRuns(pts, gapDays, keyOf = null) {
  const runs = [];
  let run = [];
  for (const p of pts) {
    const prev = run[run.length - 1];
    if (prev && (p.date - prev.date > gapDays * DAY || (keyOf && keyOf(p) !== keyOf(prev)))) { runs.push(run); run = []; }
    run.push(p);
  }
  if (run.length) runs.push(run);
  return runs;
}
function typicalSe(pts) {
  const ses = pts.map(seOf).filter((x) => x != null).sort((a, b) => a - b);
  return ses.length ? ses[Math.floor(ses.length / 2)] : 1;
}
// The trend of one run, at the date of each of its points.
function smoothRun(run, pct, typical, bw = LONG_BW) {
  const P = run.map((p) => ({ date: p.date, v: p.v, se: seOf(p) ?? typical }));
  return run.map((p) => {
    const t = trendAt(P, p.date, bw) || { v: p.v, se: typical };
    const lo = t.v - 1.96 * t.se, hi = t.v + 1.96 * t.se;
    return { date: p.date, wave: p.wave, v: pct ? Math.max(0, t.v) : t.v, lo: pct ? Math.max(0, lo) : lo, hi };
  });
}
// A party that is no longer coded is not a line at 0 %: a closing run of
// zeros goes (two waves or more, or one that ends more than a year before the chart).
function trimTail(pts, lastDate) {
  const s = pts.slice().sort((a, b) => a.date - b.date);
  let e = s.length;
  while (e > 0 && Math.abs(s[e - 1].v) < 1e-9) e--;
  const run = s.length - e;
  if (!run) return s;
  if (e === 0 || run >= 2 || lastDate - s[s.length - 1].date > YEAR) return s.slice(0, e);
  return s;
}
// Labels at the end of a line or in a key: without the parenthesis (the
// parties of a bloc); the whole label stays in the tooltip and the legend.
export const shortLabel = (label) => String(label || "").replace(/\s*\([^)]*\)\s*$/, "") || String(label || "");
// Break numbers of one badge: "1–5" for a run, "2·4" otherwise.
function runsText(ns) {
  const xs = [...new Set(ns)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < xs.length;) {
    let j = i;
    while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
    out.push(j - i >= 2 ? `${xs[i]}–${xs[j]}` : xs.slice(i, j + 1).join("·"));
    i = j + 1;
  }
  return out.join("·");
}

// Elections and the state of alarm are named; municipal and European
// elections only in the tooltip ("Cerca: ..."). Over decades, the general and
// Andalusian elections are small marks on the time axis.
const NAMED_EVENTS = new Set(["generales", "autonomicas", "pandemia"]);
const AXIS_EVENTS = new Set(["generales", "autonomicas"]);
const shortEvent = (e) => e.label.replace(/^Generales /, "Gen. ").replace(/^Andaluzas /, "And. ").replace(/^Estado de alarma$/, "Alarma");

const EVENT_TYPES = { generales: "Elecciones generales", autonomicas: "Elecciones andaluzas", municipales: "Elecciones municipales", europeas: "Elecciones europeas", pandemia: "Pandemia", gobierno: "Gobierno" };

// series: [{key, label, colour, dashed, role, points: [{wave, date, v, lo, hi, n, d, prev, published}]}]
// role "joint": the joint index of two sources, one bold line without dots;
// role "faint": a source drawn thin and light under it (noTip, noLabel and
// dotsOnly leave it out of the tooltip, the end labels or the lines; with
// lineUntil, a dotsOnly source keeps its line before that date);
// role "resto": the rest of Spain, a thin dashed line under the others
// (points with adj go beside the joint index at the distance the CIS measures;
// raw and rawHere are the CIS's figures for the rest of Spain and Andalusia).
// breakKeys: the answers whose breaks cut the line (the parties of a bloc);
// endLabel: the name at the end of the line, when not its label.
export function lineChart(host, opts) {
  let { series } = opts;
  const {
    unit, mean = false, signed = false, breaks = [], breakKey = null, seriesKey = null, height = 380, compact = false, yDomain = null, title = "",
    events = state.showEvents, xDomain = null, exportName = "grafico", subtitle = "",
  } = opts;
  const waves = waveIndex();
  const width = Math.max(compact ? 180 : 300, host.clientWidth || 800);
  const narrow = width < 640;
  const pct = !mean && !signed;
  // Only what falls in the period asked for.
  if (xDomain) series = series.map((s) => ({ ...s, points: s.points.filter((p) => p.date >= xDomain[0] && p.date <= xDomain[1]) }));
  const lastData = d3.max(series.flatMap((s) => s.points), (p) => p.date);
  if (pct && lastData) series = series.map((s) => ({ ...s, points: trimTail(s.points, lastData) }));
  series = series.filter((s) => s.points.length && !(pct && s.points.every((p) => Math.abs(p.v) < 1e-9)));
  // Drawn from the bottom: the rest of Spain, the reference, the faint sources, the lines.
  const layer = (s) => (s.role === "resto" ? 0 : s.ref ? 1 : s.role === "faint" ? 2 : 3);
  series = series.map((s, i) => ({ s, i })).sort((a, b) => layer(a.s) - layer(b.s) || a.i - b.i).map((o) => o.s);
  const all = series.flatMap((s) => s.points);
  const used = [...new Set(all.map((p) => p.wave))].map((id) => waves.get(id)).filter(Boolean).sort((a, b) => a.date - b.date);
  if (!used.length) {
    host.replaceChildren(el("p", { class: "hint", text: "No hay datos para este gráfico." }));
    return null;
  }
  const span = xDomain || d3.extent(used, (w) => w.date);
  const padDays = Math.max(20, (span[1] - span[0]) / DAY * 0.015);
  const x0 = new Date(+span[0] - padDays * DAY), x1 = new Date(+span[1] + padDays * DAY);
  const yearsSpan = (span[1] - span[0]) / YEAR;
  const long = yearsSpan > LONG_YEARS;
  const evs = events && !compact ? (state.events || []) : [];
  // Events of the period shown (not of the margin before its first wave).
  const shownEvents = long ? [] : evs.filter((e) => NAMED_EVENTS.has(e.type) && e.date >= span[0] && e.date <= x1);
  const axisEvents = long ? evs.filter((e) => AXIS_EVENTS.has(e.type) && e.date >= span[0] && e.date <= x1) : [];
  const evLabel = (e) => (narrow ? shortEvent(e) : e.label);

  // Event labels sit in rows above the plot, so that close events do not overlap.
  const m = compact ? { t: 10, r: 46, b: 24, l: 34 } : { t: 22, r: narrow ? 14 : 176, b: 30, l: 44 };
  const xTmp = d3.scaleTime().domain([x0, x1]).range([0, width - m.l - m.r]);
  const rowsEnd = [];
  // Rows by the real extent of each label: near the right edge a label is
  // drawn to the left of its line.
  const plotW = width - m.l - m.r;
  const spans = [];
  const placed = shownEvents.slice().sort((a, b) => a.date - b.date).map((e) => {
    const px = xTmp(e.date);
    const w = evLabel(e).length * 5.6 + 6;
    const atEnd = px + 3 + w > plotW + (narrow ? 8 : m.r - 8);
    const x0e = atEnd ? px - 3 - w : px + 3, x1e = atEnd ? px - 3 : px + 3 + w;
    let row = 0;
    while (spans.some((sp) => sp.row === row && !(x1e < sp.x0 - 4 || x0e > sp.x1 + 4))) row++;
    spans.push({ row, x0: x0e, x1: x1e });
    if (row >= rowsEnd.length) rowsEnd.push(0);
    return { ...e, row, atEnd };
  });
  if (placed.length) m.t += rowsEnd.length * 13 + 4;

  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const x = d3.scaleTime().domain([x0, x1]).range([0, iw]);
  let y;
  if (yDomain) y = d3.scaleLinear().domain(yDomain).range([ih, 0]);
  else if (signed) {
    const lo = Math.min(0, d3.min(all, (p) => p.lo ?? p.v)), hi = Math.max(0, d3.max(all, (p) => p.hi ?? p.v));
    y = d3.scaleLinear().domain([lo - 3, hi + 3]).nice().range([ih, 0]);
  } else if (mean) {
    const lo = d3.min(all, (p) => p.lo ?? p.v), hi = d3.max(all, (p) => p.hi ?? p.v);
    const pad = Math.max(0.15, (hi - lo) * 0.15);
    y = d3.scaleLinear().domain([lo - pad, hi + pad]).nice().range([ih, 0]);
  } else {
    y = d3.scaleLinear().domain([0, Math.max(5, d3.max(all, (p) => p.hi ?? p.v) || 5)]).nice().range([ih, 0]);
  }
  const fmtV = signed ? fSigned1 : mean ? f2 : (v) => `${f1(v)} %`;
  const fmtCI = mean ? f2 : f1;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", title || "Gráfico de líneas por oleada");
  svg.append("title").text(title);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);

  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(compact ? 4 : 6)).join("line")
    .attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  const years = d3.timeYear.range(d3.timeYear.ceil(x0), x1);
  // One tick a year, or every 2, 5 or 10 over longer periods; on a phone (and
  // in small panels) every 10 years over 30, every 5 over 15, every 2 below.
  const base = yearsSpan > 30 ? 10 : yearsSpan > 15 ? 5 : yearsSpan > 7 ? 2 : 1;
  const step = narrow && yearsSpan <= 15 ? 2 : base;
  const ticks = step > 1 ? years.filter((d) => d.getFullYear() % step === 0) : years;
  // A span within one year has no 1 January to mark: the waves are the ticks.
  const xAxis = years.length
    ? d3.axisBottom(x).tickValues(ticks.length ? ticks : years.slice(0, 1)).tickFormat(d3.timeFormat("%Y"))
    : d3.axisBottom(x).tickValues(used.map((w) => w.date)).tickFormat((d) => (used.find((w) => +w.date === +d) || {}).label || "");
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(xAxis.tickSizeOuter(0));
  g.append("g").attr("class", "axis y")
    .call(d3.axisLeft(y).ticks(compact ? 4 : 6).tickSize(0).tickPadding(6).tickFormat(signed ? fSigned0 : mean ? f1 : (v) => `${v}`))
    .call((a) => a.select(".domain").remove());
  if (signed && y.domain()[0] < 0) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
  if (!compact) g.append("text").attr("class", "unit").attr("x", -m.l).attr("y", -m.t + 12).attr("text-anchor", "start").text(unit || (mean ? "media" : "%"));

  // Elections and the state of alarm: a hairline through the plot and a label above it.
  if (placed.length) {
    const eg = g.append("g").attr("class", "events");
    for (const e of placed) {
      const ex = x(e.date);
      const ly = -8 - (rowsEnd.length - 1 - e.row) * 13;
      const one = eg.append("g").attr("class", `event ${e.type}`);
      one.append("line").attr("x1", ex).attr("x2", ex).attr("y1", ly + 3).attr("y2", ih);
      one.append("text").attr("x", e.atEnd ? ex - 3 : ex + 3).attr("y", ly).attr("text-anchor", e.atEnd ? "end" : "start").text(evLabel(e));
      one.append("title").text(`${e.label}, ${d3.timeFormat("%d/%m/%Y")(e.date)}. ${e.description || ""}`);
    }
  }
  // Over decades: general elections as short strokes on the axis, Andalusian ones as small rings.
  if (axisEvents.length && !compact) {
    const ag = g.append("g").attr("class", "axis-events").attr("aria-hidden", "true");
    for (const e of axisEvents) {
      const ex = x(e.date);
      if (e.type === "generales") ag.append("line").attr("x1", ex).attr("x2", ex).attr("y1", ih - 9).attr("y2", ih).style("stroke", cssVar("--ink-2")).style("stroke-width", "1.5px");
      else ag.append("circle").attr("cx", ex).attr("cy", ih - 12).attr("r", 2.6).style("fill", cssVar("--surface")).style("stroke", cssVar("--ink-2")).style("stroke-width", "1.3px");
    }
  }

  // Comparability breaks: a numbered badge at the top of the plot, between
  // the wave before and the first wave affected (at the wave itself when the
  // one before is more than a year away); the notes carry the numbers.
  // Breaks of a survey not drawn are left out; badges that would overlap are one ("1–5").
  const numbered = breaks.map((b, k) => ({ ...b, n: b.n ?? k + 1 }));
  const drawnSeries = new Set(used.map((w) => w.series));
  if (!compact) {
    const byStudy = new Map();
    for (const b of numbered) {
      const w = waves.get(b.study);
      if (!w || !drawnSeries.has(w.series) || w.date < x0 || w.date > x1) continue;
      if (!byStudy.has(b.study)) byStudy.set(b.study, []);
      byStudy.get(b.study).push(b);
    }
    const marks = [...byStudy].map(([study, list]) => {
      const w = waves.get(study);
      const prev = used.filter((v) => v.series === w.series && v.date < w.date).pop();
      const bx = prev && w.date - prev.date <= 365 * DAY ? (x(prev.date) + x(w.date)) / 2 : x(w.date);
      return { bx, xs: [bx], list: [...list] };
    }).sort((a, b) => a.bx - b.bx);
    const half = (mk) => Math.max(14, runsText(mk.list.map((b) => b.n)).length * 6 + 8) / 2;
    const merged = [];
    for (const mk of marks) {
      merged.push(mk);
      while (merged.length > 1) {
        const b = merged[merged.length - 1], a = merged[merged.length - 2];
        if (b.bx - half(b) >= a.bx + half(a) + 4) break;
        a.list.push(...b.list);
        a.xs.push(...b.xs);
        a.bx = (Math.min(...a.xs) + Math.max(...a.xs)) / 2;
        merged.pop();
      }
    }
    for (const mk of merged) {
      const label = runsText(mk.list.map((b) => b.n));
      const bg = g.append("g").attr("class", "break").attr("transform", `translate(${mk.bx},0)`);
      bg.append("line").attr("y1", 0).attr("y2", 14).attr("class", "break-line");
      const rw = Math.max(14, label.length * 6 + 8);
      bg.append("rect").attr("x", -rw / 2).attr("y", -7).attr("width", rw).attr("height", 14).attr("rx", 7);
      bg.append("text").attr("y", 0).attr("dy", "0.35em").attr("text-anchor", "middle").attr("class", "break-n").text(label);
      bg.append("title").text(mk.list.slice().sort((a, b) => a.n - b.n).map((b) => `${b.n}. ${(waves.get(b.study) || { label: b.study }).label}: ${b.note}`).join("\n"));
    }
  }

  const line = d3.line().x((p) => x(p.date)).y((p) => y(p.v));
  const curve = d3.line().curve(d3.curveMonotoneX).x((p) => x(p.date)).y((p) => y(p.v));
  const area = d3.area().curve(d3.curveMonotoneX).x((p) => x(p.date)).y0((p) => y(p.lo)).y1((p) => y(p.hi));
  const dotR = compact ? 1.2 : 1.7;
  for (const s of series) {
    const pts = s.points.slice().sort((a, b) => a.date - b.date);
    const sg = g.append("g").attr("class", `series${s.ref ? " ref" : ""}${s.role ? ` ${s.role}` : ""}`).attr("data-key", s.key);
    if (s.role === "resto") {
      // The rest of Spain: one thin dashed line, no band and no dots; its trend
      // over decades, and beside the joint index the same trend as the index's.
      const smooth = long && pts.length >= LONG_MIN;
      const typical = typicalSe(pts);
      // Cut where its Andalusian line is cut: a wave without the question (over
      // decades, two years), or after a year without data beside the index.
      const runsR = [];
      let runR = [];
      for (const p of pts) {
        const prev = runR[runR.length - 1];
        let cut = false;
        if (prev) {
          const a = waves.get(prev.wave), b = waves.get(p.wave);
          cut = !!p.adj !== !!prev.adj || (long ? p.date - prev.date > LONG_GAP * DAY
            : p.adj ? p.date - prev.date > 400 * DAY : !a || !b || a.series !== b.series || b.seq !== a.seq + 1);
        }
        if (cut) { runsR.push(runR); runR = []; }
        runR.push(p);
      }
      if (runR.length) runsR.push(runR);
      const restoPath = (d, dotted) => sg.append("path").attr("class", "line resto-line").attr("d", d).attr("stroke", s.colour)
        .style("stroke-width", compact ? "1.2px" : "1.7px").style("stroke-dasharray", dotted ? "1.5 4" : "5 4").style("opacity", "0.9");
      // Its own survey's breaks, as on the Andalusian line: the segment across one is dotted.
      const rKeys = breakKey === "*" ? ["*"] : s.breakKeys || [breakKey || s.key];
      const rCuts = numbered.filter((b) => rKeys.includes("*") || !b.affects || [].concat(b.affects).some((a) => a === "*" || rKeys.includes(a))).map((b) => waves.get(b.study)).filter(Boolean);
      for (const r0 of runsR) {
        const asIndex = !smooth && r0[0].adj && r0.length >= 3;
        if (smooth || asIndex) {
          const r = r0.length >= 3 ? smoothRun(r0, pct, typical, smooth ? LONG_BW : JOINT_BANDWIDTH) : r0;
          if (r.length >= 2) restoPath(curve(r), false);
          continue;
        }
        for (let k = 1; k < r0.length; k++) {
          const w0 = waves.get(r0[k - 1].wave), w1 = waves.get(r0[k].wave);
          restoPath(line([r0[k - 1], r0[k]]), !!(w0 && w1 && rCuts.some((c) => c.series === w1.series && c.i > w0.i && c.i <= w1.i)));
        }
      }
      continue;
    }
    if (long && (pts.length >= LONG_MIN || s.role === "joint" || s.ref)) {
      const typical = typicalSe(pts);
      // A source drawn as dots keeps its own line only before the joint index starts.
      const linePts = s.dotsOnly ? (s.lineUntil ? pts.filter((p) => p.date < s.lineUntil) : []) : pts;
      for (const r0 of splitRuns(linePts, LONG_GAP)) {
        if (r0.length < 2) continue;
        // Over decades the joint index is drawn as the same nine-month trend as the other lines.
        const r = r0.length < 3 ? r0 : smoothRun(r0, pct, typical);
        if (!s.ref && s.role !== "faint" && r.every((p) => p.lo != null && p.hi != null)) sg.append("path").attr("class", "band").attr("d", area(r)).attr("fill", s.colour);
        // The reference keeps its own style (a grey dashed line).
        if (s.ref) { sg.append("path").attr("class", "line").attr("d", curve(r)); continue; }
        sg.append("path").attr("class", "line trend").attr("d", curve(r))
          .attr("stroke", s.colour).attr("stroke-dasharray", s.dashed ? "6 4" : null);
      }
      if (s.role !== "joint" && !s.ref) sg.selectAll("circle").data(pts).join("circle").attr("class", "raw").attr("cx", (p) => x(p.date)).attr("cy", (p) => y(p.v)).attr("r", dotR).attr("fill", s.colour);
      continue;
    }
    // Contiguous runs of waves: no line across a wave without the question.
    const runs = [];
    let run = [];
    for (const p of pts) {
      const a = waves.get(run.length ? run[run.length - 1].wave : p.wave), b = waves.get(p.wave);
      // The joint index mixes two series of waves: it breaks only after a year without data.
      const cut = s.role === "joint" ? run.length && p.date - run[run.length - 1].date > 400 * DAY : run.length && (a.series !== b.series || b.seq !== a.seq + 1);
      if (cut) { runs.push(run); run = []; }
      run.push(p);
    }
    if (run.length) runs.push(run);
    if (s.ref) {
      for (const r of runs) sg.append("path").attr("class", "line").attr("d", line(r));
      continue;
    }
    for (const r of runs) {
      if (s.role === "faint") {
        if (!s.dotsOnly && r.length > 1) sg.append("path").attr("class", "line").attr("d", line(r)).attr("stroke", s.colour).attr("stroke-dasharray", s.dashed ? "5 4" : null);
        continue;
      }
      if (s.role === "joint") {
        if (r.length > 1) sg.append("path").attr("class", "band").attr("d", area(r)).attr("fill", s.colour);
        sg.append("path").attr("class", "line").attr("d", curve(r)).attr("stroke", s.colour);
        continue;
      }
      if (r.length > 1) {
        sg.append("path").attr("class", "band")
          .attr("d", d3.area().defined((p) => p.lo != null && p.hi != null).x((p) => x(p.date)).y0((p) => y(p.lo)).y1((p) => y(p.hi))(r))
          .attr("fill", s.colour);
      } else if (r[0].lo != null) {
        // A wave on its own: its interval as a whisker, since a band needs two waves.
        sg.append("line").attr("class", "whisker").attr("x1", x(r[0].date)).attr("x2", x(r[0].date)).attr("y1", y(r[0].lo)).attr("y2", y(r[0].hi)).attr("stroke", s.colour);
      }
      // Dotted: segments that reach a figure from a published table, or that
      // cross a break affecting this answer (the two sides are not comparable).
      const keys = s.breakKeys || [breakKey || s.key];
      // A break of the same survey dated at a wave between the two points (or at the second) cuts the segment.
      const cuts = numbered.filter((b) => keys.includes("*") || !b.affects || [].concat(b.affects).some((a) => a === "*" || keys.includes(a) || (seriesKey && a === seriesKey)))
        .map((b) => waves.get(b.study)).filter(Boolean);
      for (let k = 1; k < r.length; k++) {
        const w0 = waves.get(r[k - 1].wave), w1 = waves.get(r[k].wave);
        const dotted = r[k - 1].published || r[k].published || cuts.some((c) => c.series === w1.series && c.i > w0.i && c.i <= w1.i);
        sg.append("path").attr("class", "line").attr("d", line([r[k - 1], r[k]]))
          .attr("stroke", s.colour).attr("stroke-dasharray", dotted ? "2 4" : s.dashed ? "6 4" : null);
      }
    }
    // Hollow: a figure from a published table, a small base, or an estimate of 0 %.
    const hollow = (p) => p.published || p.small || (p.lo != null && p.lo === p.hi);
    if (s.role === "joint") continue;
    sg.selectAll("circle").data(pts).join("circle").attr("cx", (p) => x(p.date)).attr("cy", (p) => y(p.v))
      .attr("r", s.role === "faint" ? (compact ? 2 : 2.6) : compact ? 3 : 4)
      .attr("fill", (p) => (hollow(p) ? cssVar("--surface") : s.colour))
      .attr("stroke", (p) => (hollow(p) ? s.colour : cssVar("--surface")))
      .attr("stroke-width", (p) => (hollow(p) ? 1.6 : 2));
  }

  // The figure at the end of each line is its last estimate, the one the
  // tooltip gives for that wave (for the joint index, its value there).
  // Only series measured in the last wave are labelled at the right edge;
  // the others are named beside their last point, and not at all when they
  // ended more than two years before the last wave.
  // The end of the chart: its last wave, or the end of the period shared by small panels.
  const lastDate = new Date(Math.max(+used[used.length - 1].date, xDomain ? +xDomain[1] : 0));
  const lastWaves = new Set(used.slice(-1).map((w) => w.id));
  const lastOf = (s) => s.points.reduce((a, p) => (!a || p.date > a.date ? p : a), null);
  const ended = (p) => lastDate - p.date > 2 * YEAR;
  // A line that stops just before the last wave is named at the right edge too.
  const nearEnd = (p) => lastWaves.has(p.wave) || lastDate - p.date <= Math.max(120 * DAY, (lastDate - span[0]) * 0.04);
  if (!compact && !narrow) {
    for (const s of series) {
      const p = lastOf(s);
      if (!p || ended(p) || nearEnd(p) || series.length === 1 || s.ref || s.noLabel || s.role === "faint" || s.role === "resto") continue;
      const lab = s.endLabel || shortLabel(s.label);
      g.append("text").attr("class", "end-label early").attr("x", x(p.date) + 7).attr("y", y(p.v) - 8).text(lab.length > 36 ? `${lab.slice(0, 35)}…` : lab);
    }
    const ends = series.filter((s) => !s.ref && !s.noLabel).map((s) => {
      const p = lastOf(s);
      // A faint source (and the rest of Spain) is named at the right edge with the others, so that its label does not collide with the index.
      return p && !ended(p) && (nearEnd(p) || s.role === "faint" || s.role === "resto") ? { s, p, y0: y(p.v), y: y(p.v) } : null;
    }).filter(Boolean).sort((a, b) => a.y0 - b.y0);
    const gap = 15;
    for (let i = 1; i < ends.length; i++) if (ends[i].y < ends[i - 1].y + gap) ends[i].y = ends[i - 1].y + gap;
    const overflow = ends.length ? ends[ends.length - 1].y - ih : 0;
    if (overflow > 0) for (const e of ends) e.y -= overflow;
    for (let i = ends.length - 2; i >= 0; i--) if (ends[i].y > ends[i + 1].y - gap) ends[i].y = ends[i + 1].y - gap;
    const lx = iw + 10;
    for (const e of ends) {
      const ex = x(e.p.date);
      const faintish = e.s.role === "faint" || e.s.role === "resto";
      g.append("path").attr("class", "leader").attr("d", `M${ex + 5},${e.y0} L${lx - 2},${e.y}`);
      g.append("line").attr("x1", lx).attr("x2", lx + 12).attr("y1", e.y).attr("y2", e.y).attr("stroke", e.s.colour).attr("stroke-width", faintish ? 1.6 : e.s.role === "joint" ? 4 : 3).attr("opacity", e.s.role === "faint" ? 0.6 : null)
        .attr("stroke-linecap", "round").attr("stroke-dasharray", e.s.dashed || e.s.role === "resto" ? "4 3" : null);
      const lab = e.s.endLabel || shortLabel(e.s.label);
      const t = g.append("text").attr("class", "end-label").attr("x", lx + 17).attr("y", e.y).attr("dy", "0.35em");
      t.append("tspan").attr("class", "val").text(fmtV(e.p.v));
      t.append("tspan").text(lab.length > 24 ? ` ${lab.slice(0, 23)}…` : ` ${lab}`);
      t.append("title").text(e.s.label);
    }
  } else if (compact) {
    const main = series.filter((s) => !s.ref && s.role !== "faint" && s.role !== "resto");
    const p = main.length === 1 ? lastOf(main[0]) : null;
    if (p && !ended(p)) g.append("text").attr("class", "end-label").attr("x", x(p.date) + 8).attr("y", y(p.v)).attr("dy", "0.35em").text(fmtV(p.v));
  }

  // Crosshair: snaps to the nearest wave and reads every series there.
  const cross = g.append("line").attr("class", "cross").attr("y1", 0).attr("y2", ih).attr("visibility", "hidden");
  const order = used;
  let current = -1;
  const read = (wi, cx, cy) => {
    const w = order[wi];
    if (!w) return;
    current = wi;
    cross.attr("x1", x(w.date)).attr("x2", x(w.date)).attr("visibility", "visible");
    const present = series.filter((s) => !s.noTip).map((s) => ({ s, p: s.points.find((p) => p.wave === w.id) })).filter((r) => r.p);
    const ns = [...new Set(present.filter((r) => !r.s.ref && r.s.role !== "resto" && !r.p.published && r.p.n != null).map((r) => r.p.n))];
    const sharedN = ns.length === 1 ? ns[0] : null;
    const rows = present
      .sort((a, b) => b.p.v - a.p.v)
      .map(({ s, p }) => {
        if (p.published) return { colour: s.colour, hollow: true, value: fmtV(p.v), label: s.label, ci: "Tabla publicada por el CENTRA (sin microdatos)" };
        if (s.ref) return { colour: cssVar("--ink-3"), value: fmtV(p.v), label: `${s.label} (total)` };
        if (s.role === "resto") {
          const ci = p.lo != null && p.hi > p.lo ? `IC 95 %: ${fmtCI(p.lo)}–${fmtCI(p.hi)}${p.n != null ? ` · n = ${fInt(p.n)}` : ""}` : "";
          return { colour: s.colour, dashed: true, value: fmtV(p.v), label: s.label, ci, note: p.adj && p.raw != null ? `En este barómetro el CIS da ${fmtV(p.raw)} al resto de España y ${fmtV(p.rawHere)} a Andalucía: la línea va a esa distancia del índice` : null };
        }
        if (p.small) return { colour: s.colour, hollow: true, value: fmtV(p.v), label: s.label, ci: `Pocas entrevistas (n = ${fInt(p.n)}): margen amplio. IC 95 %: ${fmtCI(p.lo)}–${fmtCI(p.hi)}` };
        if (p.lo != null && p.lo === p.hi) return { colour: s.colour, hollow: true, value: fmtV(p.v), label: s.label, ci: `${f1(p.v) === "0,0" ? "0 casos" : "Todos los casos"} de ${fInt(p.n)}` };
        if (p.joint) return { colour: s.colour, value: fmtV(p.v), label: s.label, ci: `Tendencia de las dos encuestas. IC 95 %: ${fmtCI(p.lo)}–${fmtCI(p.hi)}` };
        const ci = p.lo != null ? `IC 95 %: ${fmtCI(p.lo)}–${fmtCI(p.hi)}${sharedN || p.n == null ? "" : ` · n = ${fInt(p.n)}`}` : "";
        let note = null;
        if (p.d && p.prev && waves.get(p.prev)) {
          const sg = mean ? fSigned2 : fSigned1;
          note = `Cambio desde ${waves.get(p.prev).label}: ${sg(p.d[0])} (${fmtCI(p.d[1])} a ${fmtCI(p.d[2])})`;
        }
        return { colour: s.colour, dashed: s.dashed, value: fmtV(p.v), label: s.label, ci, note };
      });
    const near = (state.events || []).filter((e) => Math.abs(e.date - w.date) < 50 * DAY).map((e) => e.label);
    const svgBox = svg.node().getBoundingClientRect();
    const leftSide = cx > svgBox.left + svgBox.width * 0.55;
    showTip(cx, cy, waveName(w), `${w.start ? `Trabajo de campo: ${fieldwork(w)}` : ""}${w.firm ? ` (${w.firm})` : ""}${sharedN ? ` · n = ${fInt(sharedN)}` : ""}`,
      rows.length ? rows : [{ colour: "transparent", value: "—", label: "No se preguntó en esta oleada" }],
      near.length && !compact ? `Cerca: ${near.join(", ")}` : null, leftSide);
  };
  const nearest = (px) => d3.minIndex(order, (w) => Math.abs(x(w.date) - px));
  g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih).attr("fill", "transparent")
    .on("pointermove pointerdown", (ev) => { const [px] = d3.pointer(ev); read(nearest(px), ev.clientX, ev.clientY); })
    .on("pointerleave", () => { cross.attr("visibility", "hidden"); hideTip(); });

  const box = el("div", { class: compact ? "chart compact" : "chart", tabindex: "0", role: "group", "aria-label": `${title}. Usa las flechas izquierda y derecha para recorrer las oleadas.` });
  box.append(svg.node());
  box.addEventListener("keydown", (ev) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
    ev.preventDefault();
    let next = current < 0 ? order.length - 1 : current + (ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0);
    if (ev.key === "Home") next = 0;
    if (ev.key === "End") next = order.length - 1;
    next = Math.min(order.length - 1, Math.max(0, next));
    const r = box.getBoundingClientRect();
    read(next, r.left + (m.l + x(order[next].date)) * (r.width / width), r.top + 40);
  });
  box.addEventListener("blur", () => { cross.attr("visibility", "hidden"); hideTip(); });
  box.exportInfo = { svg: svg.node(), title, subtitle, unit, name: exportName, width, height };
  if (long && !compact) {
    const trend = series.some((s) => s.points.length >= LONG_MIN);
    const notes = [trend ? "Línea: la tendencia de las encuestas; puntos: cada encuesta." : "",
      axisEvents.length ? "Sobre el eje, las elecciones generales (rayas) y andaluzas (círculos); el periodo «Desde 2019» las nombra." : ""].filter(Boolean);
    if (notes.length) box.append(el("p", { class: "long-note", text: notes.join(" ") }));
  }
  // On phones the end labels are not drawn: a key below the chart names the series, with the same figure.
  const keyed = narrow && !compact && series.filter((s) => !s.ref && !s.noLabel).length > 1;
  const key = keyed ? el("ul", { class: "line-key" }, series.filter((s) => !s.ref && !s.noLabel).map((s) => {
    const p = lastOf(s);
    const dashed = s.dashed || s.role === "resto";
    return el("li", { title: s.label }, el("span", { class: dashed ? "sw dashed" : "sw", style: dashed ? `background:repeating-linear-gradient(90deg, ${s.colour} 0 4px, transparent 4px 6px)` : `background:${s.colour}` }),
      s.endLabel || shortLabel(s.label), p && !ended(p) ? el("span", { class: "v", text: ` ${fmtV(p.v)}` }) : null);
  })) : null;
  host.replaceChildren(box, key);
  return box;
}

// Small multiples sharing one y scale and one time axis. Each panel draws the
// item with its faint sources (the two surveys under a joint index) and,
// with a reference, the whole of Andalusia.
export function panels(host, items, opts) {
  const grid = el("div", { class: opts.columns ? `panels cols-${opts.columns}` : "panels" });
  host.replaceChildren(grid);
  const extra = (it) => (it.faint || []).filter((f) => f.role !== "resto");
  const inRange = (p) => !opts.xDomain || (p.date >= opts.xDomain[0] && p.date <= opts.xDomain[1]);
  const all = [...items.flatMap((it) => [it, ...extra(it)]), ...(opts.reference ? [opts.reference] : [])].flatMap((i) => i.points).filter(inRange);
  const waves = waveIndex();
  let domain;
  if (opts.signed) {
    const lo = Math.min(0, d3.min(all, (p) => p.lo ?? p.v)), hi = Math.max(0, d3.max(all, (p) => p.hi ?? p.v));
    domain = [Math.floor(lo / 10) * 10, Math.ceil(hi / 10) * 10];
  } else if (opts.mean) {
    const lo = d3.min(all, (p) => p.lo ?? p.v), hi = d3.max(all, (p) => p.hi ?? p.v);
    domain = [Math.floor(lo * 2) / 2, Math.ceil(hi * 2) / 2];
  } else domain = [0, Math.max(5, d3.max(all, (p) => p.hi ?? p.v) || 5)];
  const dates = [...new Set(all.map((p) => p.wave))].map((id) => waves.get(id)).filter(Boolean).map((w) => w.date);
  const xDomain = opts.xDomain || d3.extent(dates);
  for (const it of items) {
    const cell = el("div", { class: "panel-cell" }, el("h4", { title: it.label }, el("span", { class: "sw", style: `background:${it.colour}` }), shortLabel(it.label)));
    const holder = el("div");
    cell.append(holder);
    grid.append(cell);
    // A source that is faint beside the joint index is the line of its own panel.
    const main = it.role === "faint" ? { ...it, role: null, noTip: false, noLabel: false, dotsOnly: false } : it;
    lineChart(holder, { series: [...(opts.reference ? [opts.reference] : []), ...extra(it), main], unit: opts.unit, mean: opts.mean, signed: opts.signed, breaks: opts.breaks, breakKey: opts.breakKey || null, seriesKey: opts.seriesKey || null, height: 170, compact: true, yDomain: domain, xDomain, title: it.label });
  }
}

export { EVENT_TYPES };
