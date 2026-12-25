// Province exploration for an indicator: the provinces of one wave as dots
// with their intervals, every wave as a provinces-by-waves grid, and one
// province's series against the whole of Andalusia.
import { d3, el, cssVar, f1, f2, fInt, waveIndex, waveName } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";
import { PROVINCES, classPalette } from "./map.js";
import { lineChart } from "./linechart.js";

const CLASS_TEXT = (c) => (c == null ? "" : c > 0 ? "Por encima del resto de Andalucía" : c < 0 ? "Por debajo del resto de Andalucía" : "Sin diferencia clara con el resto");
// Axis figures with a decimal comma: as many decimals as the step of the ticks needs.
const axisFormat = (scale, n) => {
  const ticks = scale.ticks(n);
  const stepT = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
  const f = stepT >= 1 ? (v) => fInt(Math.round(v)) : stepT >= 0.1 ? f1 : f2;
  return (v) => (v < 0 ? `\u2212${f(-v)}` : f(v));
};

// The provinces of the wave shown, as dots with their 95% interval, and the
// value of Andalusia as a reference line.
export function provinceDots(host, { values, total, fmt, colour, signed, selected, onPick, unit }) {
  const rows = PROVINCES.map((p) => ({ ...p, x: values[p.key] })).filter((r) => r.x).sort((a, b) => b.x.v[0] - a.x.v[0]);
  if (!rows.length) { host.replaceChildren(el("p", { class: "hint", text: "Sin datos por provincia en esta oleada." })); return; }
  const fill = classPalette(colour, signed);
  const width = Math.max(260, host.clientWidth || 380);
  const rowH = 26, m = { t: 22, r: 92, b: 24, l: 78 };
  const ih = rows.length * rowH, height = ih + m.t + m.b, iw = width - m.l - m.r;
  const lo = d3.min(rows, (r) => r.x.v[1]), hi = d3.max(rows, (r) => r.x.v[2]);
  const pad = (hi - lo) * 0.08 || 1;
  const x = d3.scaleLinear().domain([Math.min(lo, total ? total.v[0] : lo) - pad, Math.max(hi, total ? total.v[0] : hi) + pad]).nice().range([0, iw]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `Provincias en la oleada mostrada: ${rows.map((r) => `${r.label} ${fmt(r.x.v[0])}`).join(", ")}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(x.ticks(4)).join("line").attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", ih);
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(4).tickFormat(axisFormat(x, 4)).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
  if (total) {
    g.append("line").attr("class", "pd-total").attr("x1", x(total.v[0])).attr("x2", x(total.v[0])).attr("y1", -6).attr("y2", ih);
    g.append("text").attr("class", "pd-total-label").attr("x", x(total.v[0])).attr("y", -10).attr("text-anchor", "middle").text(`Andalucía ${fmt(total.v[0])}`);
  }
  const row = g.selectAll("g.pd").data(rows).join("g").attr("class", (r) => `pd${r.key === selected ? " selected" : ""}`)
    .attr("transform", (_, i) => `translate(0,${i * rowH + rowH / 2})`).attr("tabindex", 0)
    .attr("aria-label", (r) => `${r.label}: ${fmt(r.x.v[0])}. ${CLASS_TEXT(r.x.cls)}. Pulsa para ver su serie`)
    .on("pointermove", (ev, r) => showTip(ev.clientX, ev.clientY, r.label, "", [{ colour: fill(r.x.cls ?? 0), value: fmt(r.x.v[0]), label: unit,
      ci: `IC 95 %: ${fmt(r.x.v[1])} a ${fmt(r.x.v[2])} · ${fInt(r.x.n)} entrevistas`, note: CLASS_TEXT(r.x.cls) }]))
    .on("pointerleave", hideTip)
    .on("click", (_, r) => onPick(r.key))
    .on("keydown", (ev, r) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick(r.key); } });
  row.append("rect").attr("class", "hit").attr("x", -m.l).attr("y", -rowH / 2).attr("width", width).attr("height", rowH);
  row.append("text").attr("class", "pd-label").attr("x", -10).attr("dy", "0.35em").attr("text-anchor", "end").text((r) => r.label);
  row.append("line").attr("class", "pd-ci").attr("x1", (r) => x(r.x.v[1])).attr("x2", (r) => x(r.x.v[2])).attr("stroke", (r) => fill(r.x.cls ?? 0));
  row.append("circle").attr("class", "pd-dot").attr("cx", (r) => x(r.x.v[0])).attr("r", 6).attr("fill", (r) => fill(r.x.cls ?? 0));
  row.append("text").attr("class", "pd-val").attr("x", iw + 10).attr("dy", "0.35em").text((r) => fmt(r.x.v[0]));
  row.append("text").attr("class", "pd-n").attr("x", iw + 58).attr("dy", "0.35em").text((r) => fInt(r.x.n));
  g.append("text").attr("class", "pd-head").attr("x", iw + 58).attr("y", -10).text("n");
  const chart = el("div", { class: "chart prov-dots" });
  chart.append(svg.node());
  host.replaceChildren(chart);
}

// Every wave, province by province: the cell colour is the comparison with the
// rest of Andalusia in that wave, the text the figure. A click on a cell moves
// the map to that wave; a click on a province name shows its series.
export function provinceGrid(host, { avail: allWaves, valuesAt, totalAt, fmt, colour, signed, wave, selected, onWave, onPick }) {
  const waves = waveIndex();
  const fill = classPalette(colour, signed);
  const width = Math.max(320, host.clientWidth || 900);
  const m = { t: 34, r: 8, b: 8, l: 92 };
  // As many waves as fit with their month (22 px a cell): the most recent, or
  // the stretch around the wave on the map when it is older.
  const fit = Math.max(6, Math.floor((width - m.l - m.r) / 22));
  let avail = allWaves;
  if (allWaves.length > fit) {
    const wi = allWaves.indexOf(wave);
    const end = wi >= 0 && wi < allWaves.length - fit ? Math.min(allWaves.length, wi + Math.ceil(fit / 2)) : allWaves.length;
    avail = allWaves.slice(Math.max(0, end - fit), Math.max(fit, end));
  }
  const cw = Math.max(14, (width - m.l - m.r) / avail.length), ch = 26;
  const rowsP = [{ key: "_total", label: "Andalucía" }, ...PROVINCES];
  const height = m.t + m.b + rowsP.length * ch + 6;
  const svgW = m.l + m.r + cw * avail.length;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${svgW} ${height}`).attr("width", svgW).attr("height", height)
    .attr("role", "img").attr("aria-label", "Cada provincia en cada oleada: el color marca si se separa del resto de Andalucía");
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  // A year is named over its first wave; one with too few waves to hold its name before the next year goes unnamed.
  const years = avail.filter((w, i) => i === 0 || waves.get(w).date.getFullYear() !== waves.get(avail[i - 1]).date.getFullYear())
    .filter((w, k, ys) => k === ys.length - 1 || (avail.indexOf(ys[k + 1]) - avail.indexOf(w)) * cw >= 32);
  g.selectAll("text.yr").data(years).join("text").attr("class", "pg-yr").attr("x", (w) => avail.indexOf(w) * cw + 2).attr("y", -18).text((w) => waves.get(w).date.getFullYear());
  g.selectAll("text.mo").data(avail).join("text").attr("class", "pg-mo").attr("x", (w, i) => i * cw + cw / 2).attr("y", -5).attr("text-anchor", "middle")
    .text((w) => (cw >= 22 ? waves.get(w).label.slice(0, 3) : ""));
  const showText = cw >= 34;
  rowsP.forEach((p, r) => {
    const y = r * ch + (r > 0 ? 6 : 0);
    const name = g.append("text").attr("class", `pg-row${p.key === selected ? " selected" : ""}${p.key === "_total" ? " total" : ""}`)
      .attr("x", -8).attr("y", y + ch / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(p.label);
    if (p.key !== "_total") name.attr("tabindex", 0).attr("role", "button").on("click", () => onPick(p.key))
      .on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick(p.key); } });
    avail.forEach((w, i) => {
      const x = p.key === "_total" ? totalAt(w) : valuesAt(w)[p.key];
      if (!x) return;
      const cell = g.append("g").attr("class", `pg-cell${w === wave ? " current" : ""}`).attr("transform", `translate(${i * cw},${y})`);
      const c = p.key === "_total" ? null : x.cls;
      cell.append("rect").attr("x", 1).attr("y", 1).attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3)
        .attr("fill", p.key === "_total" ? cssVar("--chip") : fill(c ?? 0));
      const dark = p.key !== "_total" && c != null && (signed ? c !== 0 : c > 0);
      if (showText) cell.append("text").attr("class", `pg-val${dark ? " on-dark" : ""}`).attr("x", cw / 2).attr("y", ch / 2).attr("dy", "0.35em").attr("text-anchor", "middle").text(fmt(x.v[0]));
      cell.on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, p.label, waveName(waves.get(w)), [{ colour: p.key === "_total" ? "transparent" : fill(c ?? 0), value: fmt(x.v[0]), label: "",
        ci: `IC 95 %: ${fmt(x.v[1])} a ${fmt(x.v[2])}${x.n ? ` · ${fInt(x.n)} entrevistas` : ""}`, note: p.key === "_total" ? "" : CLASS_TEXT(c) }], "Pulsa para ver este mapa"))
        .on("pointerleave", hideTip)
        .on("click", () => { onWave(w); if (p.key !== "_total") onPick(p.key); });
    });
  });
  const cur = avail.indexOf(wave);
  if (cur >= 0) g.append("rect").attr("class", "pg-current").attr("x", cur * cw).attr("y", -2).attr("width", cw).attr("height", rowsP.length * ch + 10).attr("rx", 4);
  const chart = el("div", { class: "chart prov-grid" });
  chart.append(svg.node());
  const shownNote = avail.length < allWaves.length ? el("p", { class: "hint", text: `Se ven ${avail.length} de las ${allWaves.length} oleadas, de ${waves.get(avail[0]).label} a ${waves.get(avail[avail.length - 1]).label}; el deslizador del mapa recorre todas.` }) : null;
  host.replaceChildren(chart, shownNote);
}

// One province against the whole of Andalusia, over every wave.
export function provinceSeries(host, { prov, avail, valuesAt, totalAt, unit, mean, signed, colour, breaks = [], title = "" }) {
  const waves = waveIndex();
  const p = PROVINCES.find((x) => x.key === prov);
  if (!p) { host.replaceChildren(el("p", { class: "hint prov-prompt", text: "Pulsa una provincia en el mapa, en la lista o en la tabla de oleadas para ver su serie frente al conjunto de Andalucía." })); return null; }
  const pts = (get) => avail.map((w) => { const x = get(w); const wv = waves.get(w); return x ? { wave: w, date: wv.date, v: x.v[0], lo: x.v[1], hi: x.v[2], n: x.n } : null; }).filter(Boolean);
  const series = [
    { key: prov, label: p.label, colour: colour || cssVar("--azulejo"), points: pts((w) => valuesAt(w)[prov]) },
    { key: "_total", label: "Andalucía", colour: cssVar("--ink-3"), dashed: true, points: pts(totalAt) },
  ];
  const holder = el("div");
  host.replaceChildren(holder);
  return lineChart(holder, { series, unit, mean, signed, breaks, height: 320, title: `${title}: ${p.label} frente a Andalucía`, exportName: `serie_${prov}` });
}

// The groups of a breakdown in one wave, as dots with their intervals, and
// the whole of Andalusia as a reference line.
export function groupDots(host, { rows, total, fmt, unit, wave }) {
  if (!rows.length) { host.remove(); return; }
  const width = Math.max(300, host.clientWidth || 700);
  const narrow = width < 560;
  const rowH = 30, m = { t: 26, r: 70, b: 24, l: narrow ? 120 : 230 };
  const ih = rows.length * rowH, height = ih + m.t + m.b, iw = width - m.l - m.r;
  const lo = d3.min(rows, (r) => r.v[1]), hi = d3.max(rows, (r) => r.v[2]);
  const vals = total ? [lo, hi, total.v[0]] : [lo, hi];
  const pad = (d3.max(vals) - d3.min(vals)) * 0.08 || 1;
  const x = d3.scaleLinear().domain([d3.min(vals) - pad, d3.max(vals) + pad]).nice().range([0, iw]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `${wave}: ${rows.map((r) => `${r.label} ${fmt(r.v[0])}`).join(", ")}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(x.ticks(5)).join("line").attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", ih);
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(5).tickFormat(axisFormat(x, 5)).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
  if (total) {
    g.append("line").attr("class", "pd-total").attr("x1", x(total.v[0])).attr("x2", x(total.v[0])).attr("y1", -6).attr("y2", ih);
    g.append("text").attr("class", "pd-total-label").attr("x", x(total.v[0])).attr("y", -10).attr("text-anchor", "middle").text(`Andalucía ${fmt(total.v[0])}`);
  }
  const row = g.selectAll("g.gd").data(rows).join("g").attr("class", "gd").attr("transform", (_, i) => `translate(0,${i * rowH + rowH / 2})`)
    .on("pointermove", (ev, r) => showTip(ev.clientX, ev.clientY, r.label, wave, [{ colour: r.colour, value: fmt(r.v[0]), label: unit,
      ci: `Margen de error: ${fmt(r.v[1])} a ${fmt(r.v[2])}${r.n ? ` · ${fInt(r.n)} entrevistas` : ""}` }]))
    .on("pointerleave", hideTip);
  row.append("rect").attr("class", "hit").attr("x", -m.l).attr("y", -rowH / 2).attr("width", width).attr("height", rowH);
  const fit = Math.floor((m.l - 14) / 6.6);
  row.append("text").attr("class", "pd-label").attr("x", -10).attr("dy", "0.35em").attr("text-anchor", "end").text((r) => (r.label.length > fit ? `${r.label.slice(0, fit - 1)}…` : r.label));
  row.append("line").attr("class", "pd-ci").attr("x1", (r) => x(r.v[1])).attr("x2", (r) => x(r.v[2])).attr("stroke", (r) => r.colour);
  row.append("circle").attr("class", "pd-dot").attr("cx", (r) => x(r.v[0])).attr("r", 7).attr("fill", (r) => r.colour);
  row.append("text").attr("class", "pd-val").attr("x", iw + 10).attr("dy", "0.35em").text((r) => fmt(r.v[0]));
  const chart = el("div", { class: "chart prov-dots group-dots" });
  chart.append(svg.node());
  host.replaceChildren(chart);
}
