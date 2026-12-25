// How the answers to one question are shared out in each wave.
//
// columnsChart: one column per wave at its real date, the answers stacked in
// the order of the scale (no rescaling: "no sabe o no contesta" is a thin grey
// band on top, so each column has the base of the published tables), and an
// empty slot where the question was not asked. For rated scales (diverging),
// the favourable answers go up from zero and the unfavourable ones down, the
// middle answer straddles zero, and the balance runs on top as a line with its
// interval. stackBars: the same reading as horizontal bars, one per wave.
import { d3, el, f1, fInt, fSigned1, waveIndex, waveName } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";

const YEAR = 365.25 * 864e5;
const pct = (v) => `${f1(v)} %`;
// Break numbers of one mark: "1–5" for a run, "2·4" otherwise.
function runsText(ns) {
  const xs = [...new Set(ns)].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < xs.length;) {
    let j = i;
    while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
    out.push(j - i >= 2 ? `${xs[i]}\u2013${xs[j]}` : xs.slice(i, j + 1).join("·"));
    i = j + 1;
  }
  return out.join("·");
}
const margin = (x) => (x && x.lo != null && x.hi != null && x.lo !== x.hi ? `margen: entre ${f1(x.lo)} y ${f1(x.hi)}` : "");

// segs: [{key, label, colour, at: Map(wave -> {v, lo, hi, n})}] from the low end to the high end.
// diverging: {pos: [keys, nearest zero first], neg: [keys, nearest zero first], mid: [keys]}.
// line: {label, at: Map(wave -> {v, lo, hi})} drawn over the columns (the balance, or the headline band).
// xDomain: the period shown (the waves outside it are left out).
export function columnsChart(host, { segs, rest = null, diverging = null, line = null, flags = new Set(), breaks = [], title = "", height = 380, exportName = "reparto", xDomain = null }) {
  const waves = waveIndex();
  const inPeriod = (w) => { const wv = waves.get(w); return !!wv && (!xDomain || (wv.date >= xDomain[0] && wv.date <= xDomain[1])); };
  const ids = [...new Set(segs.flatMap((s) => [...s.at.keys()]))].filter(inPeriod).sort((a, b) => waves.get(a).date - waves.get(b).date);
  if (ids.length < 2) { host.replaceChildren(el("p", { class: "hint", text: "No hay oleadas suficientes para este gráfico." })); return null; }
  const width = Math.max(300, host.clientWidth || 800);
  const narrow = width < 640;
  const m = { t: 26, r: narrow ? 10 : 200, b: 34, l: 44 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const dates = ids.map((w) => waves.get(w).date);
  const x = d3.scaleTime().domain(d3.extent(dates)).range([10, iw - 10]);
  // Columns as wide as the usual gap between waves allows (two barometers in one month may touch).
  const gaps = dates.slice(1).map((d, i) => x(d) - x(dates[i])).filter((g) => g > 0).sort((a, b) => a - b);
  const cw = Math.max(3, Math.min(34, 0.72 * (gaps.length ? gaps[Math.floor(gaps.length / 2)] : 20)));
  const val = (s, w) => (s.at.get(w) || null);
  const v = (s, w) => (val(s, w) ? val(s, w).v : 0);
  const byKey = new Map(segs.map((s) => [s.key, s]));
  // Stack each wave: [{s, y0, y1}] in data units.
  const stackOf = (w) => {
    const out = [];
    if (diverging) {
      const half = d3.sum(diverging.mid, (k) => v(byKey.get(k), w)) / 2;
      let up = half, down = -half;
      for (const k of diverging.mid) { const s = byKey.get(k); const h = v(s, w); out.push({ s, y0: -h / 2, y1: h / 2 }); }
      for (const k of diverging.pos) { const s = byKey.get(k); const h = v(s, w); out.push({ s, y0: up, y1: up + h }); up += h; }
      for (const k of diverging.neg) { const s = byKey.get(k); const h = v(s, w); out.push({ s, y0: down - h, y1: down }); down -= h; }
    } else {
      let y0 = 0;
      for (const s of segs) { const h = v(s, w); out.push({ s, y0, y1: y0 + h }); y0 += h; }
      if (rest) { const h = rest.at.get(w) ? rest.at.get(w).v : 0; if (h > 0) out.push({ s: rest, y0, y1: y0 + h }); }
    }
    return out;
  };
  const stacks = new Map(ids.map((w) => [w, stackOf(w)]));
  const all = [...stacks.values()].flat();
  const lineVals = line ? ids.map((w) => line.at.get(w)).filter(Boolean) : [];
  let y;
  if (diverging) {
    const lo = Math.min(d3.min(all, (d) => d.y0), d3.min(lineVals, (p) => p.lo ?? p.v) ?? 0);
    const hi = Math.max(d3.max(all, (d) => d.y1), d3.max(lineVals, (p) => p.hi ?? p.v) ?? 0);
    y = d3.scaleLinear().domain([Math.floor(lo / 10) * 10, Math.ceil(hi / 10) * 10]).range([ih, 0]);
  } else {
    y = d3.scaleLinear().domain([0, 100]).range([ih, 0]);
  }
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "group")
    .attr("aria-label", `${title}: reparto de las respuestas en cada oleada, de ${waves.get(ids[0]).label} a ${waves.get(ids[ids.length - 1]).label}. Usa las flechas para recorrer las oleadas.`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  // The same ticks as the line charts: a year, or every 2, 5 or 10 years over
  // longer periods; on a phone every 10 over 30 years, every 5 over 15, every 2 below.
  const yearsSpan = (dates[dates.length - 1] - dates[0]) / YEAR;
  const years = d3.timeYear.range(d3.timeYear.ceil(x.domain()[0]), x.domain()[1]);
  const base = yearsSpan > 30 ? 10 : yearsSpan > 15 ? 5 : yearsSpan > 7 ? 2 : 1;
  const step = narrow && yearsSpan <= 15 ? 2 : base;
  const ticks = step > 1 ? years.filter((d) => d.getFullYear() % step === 0) : years;
  const xAxis = years.length ? d3.axisBottom(x).tickValues(ticks.length ? ticks : years.slice(0, 1)).tickFormat(d3.timeFormat("%Y"))
    : d3.axisBottom(x).tickValues(dates).tickFormat((d) => (waves.get(ids[dates.findIndex((z) => +z === +d)]) || {}).label || "");
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(xAxis.tickSizeOuter(0));
  g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5).tickFormat((d) => (diverging ? `${d > 0 ? "+" : ""}${d}` : `${d} %`)).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
  if (diverging) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
  // Breaks of the question, numbered as in the notes: only those of the survey
  // drawn, and one mark for breaks that would overlap ("1–3").
  const drawn = new Set(ids.map((w) => waves.get(w).series));
  const marks = [];
  const half = (ns) => Math.max(14, runsText(ns).length * 6 + 8) / 2;
  breaks.map((b, i) => ({ ...b, n: b.n ?? i + 1 })).forEach((b) => {
    const w = waves.get(b.study);
    if (!w || !drawn.has(w.series) || w.date < dates[0] || w.date > dates[dates.length - 1]) return;
    const bx = x(w.date) - cw / 2 - 3;
    const last = marks[marks.length - 1];
    if (last && bx - half([b.n]) < last.bx + half(last.ns) + 4) { last.ns.push(b.n); last.notes.push(b); return; }
    marks.push({ bx, ns: [b.n], notes: [b] });
  });
  for (const mk of marks) {
    const label = runsText(mk.ns);
    const rw = Math.max(14, label.length * 6 + 8);
    g.append("line").attr("class", "comp-break").attr("x1", mk.bx).attr("x2", mk.bx).attr("y1", -8).attr("y2", ih);
    if (label.length <= 2) g.append("circle").attr("class", "comp-break-dot").attr("cx", mk.bx).attr("cy", -14).attr("r", 7);
    else g.append("rect").attr("class", "comp-break-dot").attr("x", mk.bx - rw / 2).attr("y", -21).attr("width", rw).attr("height", 14).attr("rx", 7);
    g.append("text").attr("class", "comp-break-n").attr("x", mk.bx).attr("y", -14).attr("dy", "0.35em").attr("text-anchor", "middle").text(label)
      .append("title").text(mk.notes.map((b) => `${b.n}. ${(waves.get(b.study) || { label: b.study }).label}: ${b.note}`).join("\n"));
  }
  const tipFor = (ev, w, cx, cy) => {
    const wv = waves.get(w);
    const rows = stacks.get(w).slice().sort((a, b) => b.y1 - a.y1).map((d) => {
      const x0 = val(d.s, w) || (d.s === rest ? rest.at.get(w) : null);
      return { colour: d.s.colour, value: pct(x0 ? x0.v : 0), label: d.s.label, ci: margin(x0) };
    });
    const lv = line && line.at.get(w);
    if (lv) rows.unshift({ colour: "var(--ink)", value: diverging ? fSigned1(lv.v) : pct(lv.v), label: line.label, ci: margin(lv) });
    const n = (val(segs[0], w) || {}).n;
    showTip(cx ?? ev.clientX, cy ?? ev.clientY, waveName(wv), `${n ? `${fInt(n)} entrevistas` : ""}${flags.has(w) ? " · muestra de otra composición: compara con cuidado" : ""}`, rows);
  };
  const cols = g.append("g").selectAll("g.comp-col").data(ids).join("g").attr("class", (w) => `comp-col${flags.has(w) ? " flagged" : ""}`)
    .attr("transform", (w) => `translate(${x(waves.get(w).date) - cw / 2},0)`).attr("tabindex", -1)
    .attr("aria-label", (w) => `${waveName(waves.get(w))}: ${stacks.get(w).map((d) => `${d.s.label} ${pct(d.y1 - d.y0)}`).join(", ")}`);
  cols.each(function (w) {
    const c = d3.select(this);
    for (const d of stacks.get(w)) {
      if (d.y1 - d.y0 <= 0) continue;
      c.append("rect").attr("class", d.s === rest ? "comp-rest" : "comp-seg").attr("x", 0).attr("width", cw).attr("y", y(d.y1)).attr("height", Math.max(0.5, y(d.y0) - y(d.y1))).attr("fill", d.s.colour);
    }
    c.append("rect").attr("class", "hit").attr("x", -2).attr("width", cw + 4).attr("y", 0).attr("height", ih).attr("fill", "transparent");
    if (flags.has(w)) c.append("rect").attr("class", "comp-flag").attr("x", cw / 2 - 3.5).attr("y", ih + 20).attr("width", 7).attr("height", 7);
  });
  cols.on("pointermove", (ev, w) => tipFor(ev, w)).on("pointerleave", hideTip)
    .on("focus", function (ev, w) { const r = this.getBoundingClientRect(); tipFor(ev, w, r.right + 6, r.top + 20); }).on("blur", hideTip);
  // The line on top: the balance, or the headline band.
  if (line && lineVals.length) {
    const pts = ids.map((w) => ({ w, p: line.at.get(w) })).filter((d) => d.p);
    const run = d3.line().x((d) => x(waves.get(d.w).date)).y((d) => y(d.p.v));
    const band = d3.area().x((d) => x(waves.get(d.w).date)).y0((d) => y(d.p.lo ?? d.p.v)).y1((d) => y(d.p.hi ?? d.p.v));
    // Two years without the question cut the line.
    const runs = [];
    for (const d of pts) {
      const r = runs[runs.length - 1];
      if (r && waves.get(d.w).date - waves.get(r[r.length - 1].w).date <= 730 * 864e5) r.push(d);
      else runs.push([d]);
    }
    for (const r of runs) {
      g.append("path").attr("class", "comp-line-band").attr("d", band(r));
      g.append("path").attr("class", "comp-line-halo").attr("d", run(r));
      g.append("path").attr("class", "comp-line").attr("d", run(r));
    }
    g.selectAll("circle.comp-line-pt").data(pts).join("circle").attr("class", "comp-line-pt").attr("cx", (d) => x(waves.get(d.w).date)).attr("cy", (d) => y(d.p.v)).attr("r", ids.length > 60 ? 1.8 : 2.6);
  }
  // Labels at the right: the last wave.
  const lastW = ids[ids.length - 1];
  const labels = [];
  if (!narrow) {
    for (const d of stacks.get(lastW)) if (d.y1 - d.y0 >= 2 && !(line && line.key && line.key === d.s.key)) labels.push({ y: y((d.y0 + d.y1) / 2), text: `${pct(d.y1 - d.y0)} ${d.s.label}`, cls: d.s === rest ? "rest" : "" });
    if (line && line.at.get(lastW)) labels.push({ y: y(line.at.get(lastW).v), text: `${diverging ? fSigned1(line.at.get(lastW).v) : pct(line.at.get(lastW).v)} ${line.label}`, cls: "line" });
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
    for (const l of labels) g.append("text").attr("class", `comp-label ${l.cls}`).attr("x", iw + 10).attr("y", l.y).attr("dy", "0.35em").text(l.text);
  }
  const chart = el("div", { class: "chart composition", tabindex: 0, "aria-label": `${title}. Pulsa las flechas para recorrer las oleadas.` });
  chart.append(svg.node());
  // Arrows move through the columns.
  let at = ids.length - 1;
  chart.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    ev.preventDefault();
    at = Math.max(0, Math.min(ids.length - 1, at + (ev.key === "ArrowLeft" ? -1 : 1)));
    const node = cols.nodes()[at];
    const r = node.getBoundingClientRect();
    tipFor(ev, ids[at], r.right + 6, r.top + 20);
  });
  chart.addEventListener("blur", hideTip);
  if (narrow) {
    const keyRows = (diverging ? [...diverging.pos.slice().reverse(), ...diverging.mid, ...diverging.neg].map((k) => byKey.get(k)) : segs.slice().reverse()).filter(Boolean);
    const lastStack = new Map(stacks.get(lastW).map((d) => [d.s.key, d.y1 - d.y0]));
    chart.append(el("ul", { class: "line-key" },
      line && line.at.get(lastW) ? el("li", {}, el("span", { class: "sw", style: "background:var(--ink)" }), el("span", { class: "v", text: diverging ? fSigned1(line.at.get(lastW).v) : pct(line.at.get(lastW).v) }), line.label) : null,
      keyRows.map((s) => el("li", {}, el("span", { class: "sw", style: `background:${s.colour};height:10px` }), el("span", { class: "v", text: pct(lastStack.get(s.key) || 0) }), s.label))));
  }
  host.replaceChildren(chart);
  chart.exportInfo = { svg: svg.node(), title, subtitle: "Reparto de las respuestas en cada oleada", unit: diverging ? "puntos" : "% de entrevistados", name: exportName, width, height };
  return chart;
}

// Horizontal bars, one per row (a wave), the same segments and colours.
// rows: [{label, at: Map(key -> {v, lo, hi}), n}].
export function stackBars(host, { rows, segs, diverging = null, line = null, rest = null }) {
  if (!rows.length) { host.remove(); return; }
  const width = Math.max(280, host.clientWidth || 600);
  const narrow = width < 560;
  const rowH = 34, m = { t: 6, r: 8, b: 8, l: narrow ? 74 : 120 };
  const height = m.t + m.b + rows.length * rowH;
  const iw = width - m.l - m.r;
  const valOf = (r, k) => (r.at.get(k) ? r.at.get(k).v : 0);
  let x;
  if (diverging) {
    const ext = rows.map((r) => {
      const half = d3.sum(diverging.mid, (k) => valOf(r, k)) / 2;
      return [-(half + d3.sum(diverging.neg, (k) => valOf(r, k))), half + d3.sum(diverging.pos, (k) => valOf(r, k))];
    });
    const lim = Math.max(10, Math.ceil(d3.max(ext.flat(), Math.abs) / 10) * 10);
    x = d3.scaleLinear().domain([-lim, lim]).range([0, iw]);
  } else {
    x = d3.scaleLinear().domain([0, 100]).range([0, iw]);
  }
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", rows.map((r) => `${r.label}: ${segs.map((s) => `${s.label} ${pct(valOf(r, s.key))}`).join(", ")}`).join(". "));
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  if (diverging) g.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", rows.length * rowH);
  rows.forEach((r, i) => {
    const gy = i * rowH;
    g.append("text").attr("class", "sb-label").attr("x", -8).attr("y", gy + rowH / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(r.label);
    const parts = [];
    if (diverging) {
      const half = d3.sum(diverging.mid, (k) => valOf(r, k)) / 2;
      let right = half, left = -half;
      for (const k of diverging.mid) parts.push({ k, a: -valOf(r, k) / 2, b: valOf(r, k) / 2 });
      for (const k of diverging.pos) { parts.push({ k, a: right, b: right + valOf(r, k) }); right += valOf(r, k); }
      for (const k of diverging.neg) { parts.push({ k, a: left - valOf(r, k), b: left }); left -= valOf(r, k); }
    } else {
      let a = 0;
      for (const s of segs) { parts.push({ k: s.key, a, b: a + valOf(r, s.key) }); a += valOf(r, s.key); }
      if (rest && r.rest) parts.push({ k: "_rest", a, b: a + r.rest });
    }
    const segOf = new Map(segs.map((s) => [s.key, s]));
    for (const p of parts) {
      const s = p.k === "_rest" ? rest : segOf.get(p.k);
      if (!s || p.b - p.a <= 0) continue;
      const rect = g.append("rect").attr("class", p.k === "_rest" ? "comp-rest" : "comp-seg").attr("x", x(p.a)).attr("width", Math.max(0.5, x(p.b) - x(p.a))).attr("y", gy + 5).attr("height", rowH - 10).attr("fill", s.colour);
      rect.on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, s.label, r.label, [{ colour: s.colour, value: pct(p.b - p.a), label: "", ci: margin(r.at.get(p.k)) }])).on("pointerleave", hideTip);
      if (x(p.b) - x(p.a) > 34) g.append("text").attr("class", "sb-val").attr("x", (x(p.a) + x(p.b)) / 2).attr("y", gy + rowH / 2).attr("dy", "0.35em").attr("text-anchor", "middle").text(Math.round(p.b - p.a));
    }
  });
  const chart = el("div", { class: "chart stack-bars" });
  chart.append(svg.node());
  host.replaceChildren(chart);
}
