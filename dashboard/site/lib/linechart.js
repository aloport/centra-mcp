// Time-series line chart with 95% bands, numbered comparability breaks,
// election reference lines, end labels and a crosshair tooltip.
import { d3, el, cssVar, f1, f2, fInt, fSigned0, fSigned1, fSigned2, waveIndex, fieldwork, waveName, state } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";

const EVENT_TYPES = { generales: "Elecciones generales", autonomicas: "Elecciones andaluzas", municipales: "Elecciones municipales", europeas: "Elecciones europeas", pandemia: "Pandemia", gobierno: "Gobierno" };

// series: [{key, label, colour, dashed, role, points: [{wave, date, v, lo, hi, n, d, prev, published}]}]
// role "joint": the joint index of two sources, one bold line without dots;
// role "faint": a source drawn thin and light under it (noTip, noLabel and
// dotsOnly leave it out of the tooltip, the end labels or the lines).
export function lineChart(host, opts) {
  const {
    series, unit, mean = false, signed = false, breaks = [], breakKey = null, seriesKey = null, height = 380, compact = false, yDomain = null, title = "",
    events = state.showEvents, xDomain = null, exportName = "grafico", subtitle = "",
  } = opts;
  const waves = waveIndex();
  const width = Math.max(compact ? 180 : 300, host.clientWidth || 800);
  const narrow = width < 640;
  const evs = events && !compact ? (state.events || []) : [];
  const all = series.flatMap((s) => s.points);
  const used = [...new Set(all.map((p) => p.wave))].map((id) => waves.get(id)).filter(Boolean).sort((a, b) => a.date - b.date);
  if (!used.length) {
    host.replaceChildren(el("p", { class: "hint", text: "No hay datos para este gráfico." }));
    return null;
  }
  const span = xDomain || d3.extent(used, (w) => w.date);
  const padDays = Math.max(20, (span[1] - span[0]) / 864e5 * 0.015);
  const x0 = new Date(+span[0] - padDays * 864e5), x1 = new Date(+span[1] + padDays * 864e5);
  const shownEvents = evs.filter((e) => e.date >= x0 && e.date <= x1);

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
    const w = e.label.length * 5.6 + 6;
    const atEnd = px + 3 + w > plotW + (narrow ? 8 : m.r - 8);
    const x0e = atEnd ? px - 3 - w : px + 3, x1e = atEnd ? px - 3 : px + 3 + w;
    let row = 0;
    while (spans.some((sp) => sp.row === row && !(x1e < sp.x0 - 4 || x0e > sp.x1 + 4))) row++;
    spans.push({ row, x0: x0e, x1: x1e });
    if (row >= rowsEnd.length) rowsEnd.push(0);
    return { ...e, row, atEnd };
  });
  if (placed.length && !narrow) m.t += rowsEnd.length * 13 + 4;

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
  const fmtV = signed ? fSigned1 : mean ? f2 : (v) => `${f1(v)}\u00a0%`;
  const fmtCI = mean ? f2 : f1;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", title || "Gráfico de líneas por oleada");
  svg.append("title").text(title);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);

  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(compact ? 4 : 6)).join("line")
    .attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  const years = d3.timeYear.range(d3.timeYear.ceil(x0), x1);
  // A span within one year has no 1 January to mark: the waves are the ticks.
  const xAxis = years.length
    ? d3.axisBottom(x).tickValues(narrow && years.length > 5 ? years.filter((d, i) => i % 2 === 0) : years).tickFormat(d3.timeFormat("%Y"))
    : d3.axisBottom(x).tickValues(used.map((w) => w.date)).tickFormat((d) => (used.find((w) => +w.date === +d) || {}).label || "");
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(xAxis.tickSizeOuter(0));
  g.append("g").attr("class", "axis y")
    .call(d3.axisLeft(y).ticks(compact ? 4 : 6).tickSize(0).tickPadding(6).tickFormat(signed ? fSigned0 : mean ? f1 : (v) => `${v}`))
    .call((a) => a.select(".domain").remove());
  if (signed && y.domain()[0] < 0) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
  if (!compact) g.append("text").attr("class", "unit").attr("x", -m.l).attr("y", -m.t + 12).attr("text-anchor", "start").text(unit || (mean ? "media" : "%"));

  // Elections and other events: a hairline through the plot and a label above it.
  if (placed.length) {
    const eg = g.append("g").attr("class", "events");
    for (const e of placed) {
      const ex = x(e.date);
      const ly = narrow ? 0 : -8 - (rowsEnd.length - 1 - e.row) * 13;
      const one = eg.append("g").attr("class", `event ${e.type}`);
      one.append("line").attr("x1", ex).attr("x2", ex).attr("y1", ly + 3).attr("y2", ih);
      if (narrow) { one.append("title").text(`${e.label}, ${d3.timeFormat("%d/%m/%Y")(e.date)}`); continue; }
      const atEnd = e.atEnd;
      one.append("text").attr("x", atEnd ? ex - 3 : ex + 3).attr("y", ly).attr("text-anchor", atEnd ? "end" : "start").text(e.label);
      one.append("title").text(`${e.label}, ${d3.timeFormat("%d/%m/%Y")(e.date)}. ${e.description || ""}`);
    }
  }

  // Comparability breaks: a numbered badge at the top of the plot, between
  // the wave before and the first wave affected; the notes carry the numbers.
  // Breaks of the same wave share one badge ("2·3").
  const byWave = new Map();
  breaks.forEach((b, k) => {
    if (!byWave.has(b.study)) byWave.set(b.study, []);
    byWave.get(b.study).push({ ...b, n: k + 1 });
  });
  const marks = [];
  for (const [study, list] of byWave) {
    const w = waves.get(study);
    if (!w || w.date < x0 || w.date > x1) continue;
    const prev = used.filter((v) => v.date < w.date).pop();
    const bx = prev ? (x(prev.date) + x(w.date)) / 2 : x(w.date);
    const last = marks[marks.length - 1];
    if (last && bx - last.bx < (compact ? 6 : 22)) { last.list.push(...list); last.labels.push(w.label); continue; }
    marks.push({ bx, list: [...list], labels: [w.label] });
  }
  for (const { bx, list, labels } of marks) {
    const w = { label: labels.join(" y ") };
    const bg = g.append("g").attr("class", "break").attr("transform", `translate(${bx},0)`);
    bg.append("line").attr("y1", 0).attr("y2", compact ? 6 : 14).attr("class", "break-line");
    if (!compact) {
      const label = list.map((b) => b.n).join("·");
      const rw = Math.max(14, label.length * 6 + 8);
      bg.append("rect").attr("x", -rw / 2).attr("y", -7).attr("width", rw).attr("height", 14).attr("rx", 7);
      bg.append("text").attr("y", 0).attr("dy", "0.35em").attr("text-anchor", "middle").attr("class", "break-n").text(label);
    }
    bg.append("title").text(list.map((b) => `${b.n}. ${(waves.get(b.study) || w).label}: ${b.note}`).join("\n"));
  }

  for (const s of series) {
    // Contiguous runs of waves: no line across a wave without the question.
    const pts = s.points.slice().sort((a, b) => a.date - b.date);
    const runs = [];
    let run = [];
    for (const p of pts) {
      const a = waves.get(run.length ? run[run.length - 1].wave : p.wave), b = waves.get(p.wave);
      // The joint index mixes two series of waves: it breaks only after a year without data.
      const cut = s.role === "joint" ? run.length && p.date - run[run.length - 1].date > 400 * 864e5 : run.length && (a.series !== b.series || b.seq !== a.seq + 1);
      if (cut) { runs.push(run); run = []; }
      run.push(p);
    }
    if (run.length) runs.push(run);
    const sg = g.append("g").attr("class", `series${s.ref ? " ref" : ""}${s.role ? ` ${s.role}` : ""}`).attr("data-key", s.key);
    if (s.ref) {
      for (const r of runs) sg.append("path").attr("class", "line").attr("d", d3.line().x((p) => x(p.date)).y((p) => y(p.v))(r));
      continue;
    }
    for (const r of runs) {
      if (s.role === "faint") {
        if (!s.dotsOnly && r.length > 1) sg.append("path").attr("class", "line").attr("d", d3.line().x((p) => x(p.date)).y((p) => y(p.v))(r)).attr("stroke", s.colour).attr("stroke-dasharray", s.dashed ? "5 4" : null);
        continue;
      }
      if (s.role === "joint") {
        if (r.length > 1) sg.append("path").attr("class", "band").attr("d", d3.area().curve(d3.curveMonotoneX).x((p) => x(p.date)).y0((p) => y(p.lo)).y1((p) => y(p.hi))(r)).attr("fill", s.colour);
        sg.append("path").attr("class", "line").attr("d", d3.line().curve(d3.curveMonotoneX).x((p) => x(p.date)).y((p) => y(p.v))(r)).attr("stroke", s.colour);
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
      const key = breakKey || s.key;
      // A break dated at a wave between the two points (or at the second) cuts the segment.
      const cuts = breaks.filter((b) => key === "*" || !b.affects || [].concat(b.affects).some((a) => a === "*" || a === key || (seriesKey && a === seriesKey)))
        .map((b) => (waves.get(b.study) || {}).i).filter((i) => i != null);
      for (let k = 1; k < r.length; k++) {
        const i0 = waves.get(r[k - 1].wave).i, i1 = waves.get(r[k].wave).i;
        const dotted = r[k - 1].published || r[k].published || cuts.some((i) => i > i0 && i <= i1);
        sg.append("path").attr("class", "line").attr("d", d3.line().x((p) => x(p.date)).y((p) => y(p.v))([r[k - 1], r[k]]))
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

  // Only series measured in the last wave are labelled at the right edge;
  // the others are named beside their last point.
  const lastWaves = new Set(used.slice(-1).map((w) => w.id));
  if (!compact && !narrow) {
    const lastOf = (s) => s.points.slice().sort((a, b) => b.date - a.date)[0];
    // Series that ended earlier are named beside their last point.
    for (const s of series) {
      const p = lastOf(s);
      if (!p || lastWaves.has(p.wave) || series.length === 1 || s.ref || s.noLabel || s.role === "faint") continue;
      g.append("text").attr("class", "end-label early").attr("x", x(p.date) + 7).attr("y", y(p.v) - 8).text(s.label.length > 36 ? `${s.label.slice(0, 35)}…` : s.label);
    }
    const ends = series.filter((s) => !s.ref && !s.noLabel).map((s) => {
      const p = lastOf(s);
      // A faint source is named at the right edge with the others, so that its label does not collide with the index.
      return p && (lastWaves.has(p.wave) || s.role === "faint") ? { s, p, y0: y(p.v), y: y(p.v) } : null;
    }).filter(Boolean).sort((a, b) => a.y0 - b.y0);
    const gap = 15;
    for (let i = 1; i < ends.length; i++) if (ends[i].y < ends[i - 1].y + gap) ends[i].y = ends[i - 1].y + gap;
    const overflow = ends.length ? ends[ends.length - 1].y - ih : 0;
    if (overflow > 0) for (const e of ends) e.y -= overflow;
    for (let i = ends.length - 2; i >= 0; i--) if (ends[i].y > ends[i + 1].y - gap) ends[i].y = ends[i + 1].y - gap;
    const lx = iw + 10;
    for (const e of ends) {
      const ex = x(e.p.date);
      g.append("path").attr("class", "leader").attr("d", `M${ex + 5},${e.y0} L${lx - 2},${e.y}`);
      g.append("line").attr("x1", lx).attr("x2", lx + 12).attr("y1", e.y).attr("y2", e.y).attr("stroke", e.s.colour).attr("stroke-width", e.s.role === "faint" ? 1.6 : e.s.role === "joint" ? 4 : 3).attr("opacity", e.s.role === "faint" ? 0.6 : null)
        .attr("stroke-linecap", "round").attr("stroke-dasharray", e.s.dashed ? "4 3" : null);
      const t = g.append("text").attr("class", "end-label").attr("x", lx + 17).attr("y", e.y).attr("dy", "0.35em");
      t.append("tspan").attr("class", "val").text(fmtV(e.p.v));
      t.append("tspan").text(e.s.label.length > 24 ? ` ${e.s.label.slice(0, 23)}…` : ` ${e.s.label}`);
      t.append("title").text(e.s.label);
    }
  } else if (compact && series.length === 1) {
    const p = series[0].points.slice().sort((a, b) => b.date - a.date)[0];
    if (p) g.append("text").attr("class", "end-label").attr("x", x(p.date) + 8).attr("y", y(p.v)).attr("dy", "0.35em").text(fmtV(p.v));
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
    const ns = [...new Set(present.filter((r) => !r.s.ref && !r.p.published && r.p.n != null).map((r) => r.p.n))];
    const sharedN = ns.length === 1 ? ns[0] : null;
    const rows = present
      .sort((a, b) => b.p.v - a.p.v)
      .map(({ s, p }) => {
        if (p.published) return { colour: s.colour, hollow: true, value: fmtV(p.v), label: s.label, ci: "Tabla publicada por el CENTRA (sin microdatos)" };
        if (s.ref) return { colour: cssVar("--ink-3"), value: fmtV(p.v), label: `${s.label} (total)` };
        if (p.small) return { colour: s.colour, hollow: true, value: fmtV(p.v), label: s.label, ci: `Pocas entrevistas (n = ${fInt(p.n)}): margen amplio. IC 95\u00a0%: ${fmtCI(p.lo)}–${fmtCI(p.hi)}` };
        if (p.lo != null && p.lo === p.hi) return { colour: s.colour, hollow: true, value: fmtV(p.v), label: s.label, ci: `${f1(p.v) === "0,0" ? "0 casos" : "Todos los casos"} de ${fInt(p.n)}` };
        if (p.joint) return { colour: s.colour, value: fmtV(p.v), label: s.label, ci: `Tendencia de las dos encuestas. IC 95\u00a0%: ${fmtCI(p.lo)}–${fmtCI(p.hi)}` };
        const ci = p.lo != null ? `IC 95\u00a0%: ${fmtCI(p.lo)}–${fmtCI(p.hi)}${sharedN || p.n == null ? "" : ` · n = ${fInt(p.n)}`}` : "";
        let note = null;
        if (p.d && p.prev && waves.get(p.prev)) {
          const sg = mean ? fSigned2 : fSigned1;
          note = `Cambio desde ${waves.get(p.prev).label}: ${sg(p.d[0])} (${fmtCI(p.d[1])} a ${fmtCI(p.d[2])})`;
        }
        return { colour: s.colour, dashed: s.dashed, value: fmtV(p.v), label: s.label, ci, note };
      });
    const near = (state.events || []).filter((e) => Math.abs(e.date - w.date) < 50 * 864e5).map((e) => e.label);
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
  // On phones the end labels are not drawn: a key below the chart names the series.
  const keyed = narrow && !compact && series.filter((s) => !s.ref && !s.noLabel).length > 1;
  const key = keyed ? el("ul", { class: "line-key" }, series.filter((s) => !s.ref && !s.noLabel).map((s) => {
    const p = s.points.slice().sort((a, b) => b.date - a.date)[0];
    return el("li", {}, el("span", { class: s.dashed ? "sw dashed" : "sw", style: s.dashed ? `background:repeating-linear-gradient(90deg, ${s.colour} 0 4px, transparent 4px 6px)` : `background:${s.colour}` }),
      s.label, p ? el("span", { class: "v", text: ` ${fmtV(p.v)}` }) : null);
  })) : null;
  host.replaceChildren(box, key);
  return box;
}

// Small multiples sharing one y scale and one time axis.
export function panels(host, items, opts) {
  const grid = el("div", { class: opts.columns ? `panels cols-${opts.columns}` : "panels" });
  host.replaceChildren(grid);
  const all = [...items, ...(opts.reference ? [opts.reference] : [])].flatMap((i) => i.points);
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
  const xDomain = d3.extent(dates);
  for (const it of items) {
    const cell = el("div", { class: "panel-cell" }, el("h4", {}, el("span", { class: "sw", style: `background:${it.colour}` }), it.label));
    const holder = el("div");
    cell.append(holder);
    grid.append(cell);
    lineChart(holder, { series: opts.reference ? [opts.reference, it] : [it], unit: opts.unit, mean: opts.mean, signed: opts.signed, breaks: opts.breaks, breakKey: opts.breakKey || null, seriesKey: opts.seriesKey || null, height: 170, compact: true, yDomain: domain, xDomain, title: it.label });
  }
}

export { EVENT_TYPES };
