// The last wave at a glance: one row per answer, the estimate with its 95%
// interval, a hollow marker at the wave before and the change between them.
import { d3, el, f1, f2, fSigned1, fSigned2, waveIndex, waveName } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";

// rows: [{key, label, colour, v: [p, lo, hi], prev: number|null, d: [diff, lo, hi]|null, n}]
export function latestDots(host, rows, { mean = false, wave, prevWave, title = "", noise = 1, waveLabel = null }) {
  const width = Math.max(300, host.clientWidth || 700);
  const narrow = width < 560;
  const rowH = 30;
  const m = { t: 26, r: narrow ? 70 : 150, b: 26, l: narrow ? 118 : 210 };
  const height = m.t + m.b + rows.length * rowH;
  const iw = width - m.l - m.r;
  const lo = d3.min(rows, (r) => Math.min(r.v[1], r.prev ?? Infinity));
  const hi = d3.max(rows, (r) => Math.max(r.v[2], r.prev ?? -Infinity));
  const x = mean
    ? d3.scaleLinear().domain([Math.floor(lo * 2) / 2 - 0.25, Math.ceil(hi * 2) / 2 + 0.25]).range([0, iw])
    : d3.scaleLinear().domain([0, Math.max(10, hi)]).nice().range([0, iw]);
  const fmt = mean ? f2 : (v) => `${f1(v)}\u00a0%`;
  const sfmt = mean ? fSigned2 : fSigned1;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", title);
  svg.append("title").text(title);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  // Fewer ticks on a phone, so that the figures do not run together.
  const nTicks = narrow ? 3 : 5;
  g.append("g").attr("class", "grid").selectAll("line").data(x.ticks(nTicks)).join("line")
    .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", -6).attr("y2", rows.length * rowH);
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${rows.length * rowH})`)
    .call(d3.axisBottom(x).ticks(nTicks).tickSize(0).tickPadding(8).tickFormat(mean ? f1 : (v) => `${v}`)).call((a) => a.select(".domain").remove());
  const waves = waveIndex();
  const wv = waves.get(wave), pv = prevWave ? waves.get(prevWave) : null;
  const legend = svg.append("g").attr("class", "dots-legend").attr("transform", `translate(${m.l},12)`);
  legend.append("circle").attr("cx", 4).attr("cy", 0).attr("r", 4.5).attr("class", "now");
  const nowLabel = waveLabel || (wv ? wv.label : "");
  legend.append("text").attr("x", 13).attr("dy", "0.35em").text(nowLabel);
  if (pv) {
    // The second key after the first one's text, however long it is.
    const bx = Math.max(110, 13 + nowLabel.length * 6.4 + 18);
    legend.append("circle").attr("cx", bx).attr("cy", 0).attr("r", 4).attr("class", "before");
    legend.append("text").attr("x", bx + 9).attr("dy", "0.35em").text(pv.label);
  }
  rows.forEach((r, i) => {
    const cy = i * rowH + rowH / 2;
    const row = g.append("g").attr("class", "dot-row").attr("tabindex", 0)
      .attr("aria-label", `${r.label}: ${fmt(r.v[0])}${r.d ? `, ${sfmt(r.d[0])} desde ${pv ? pv.label : "la oleada anterior"}` : ""}`);
    row.append("rect").attr("x", -m.l).attr("y", cy - rowH / 2).attr("width", width).attr("height", rowH).attr("class", "row-hit");
    // Without the parenthesis (the parties of a bloc): the whole label is in the tooltip.
    const lab = String(r.label || "").replace(/\s*\([^)]*\)\s*$/, "") || r.label;
    row.append("text").attr("class", "row-label").attr("x", -10).attr("y", cy).attr("dy", "0.35em").attr("text-anchor", "end")
      .text(lab.length > (narrow ? 18 : 32) ? `${lab.slice(0, narrow ? 17 : 31)}…` : lab).append("title").text(r.label);
    row.append("line").attr("class", "ci").attr("x1", x(r.v[1])).attr("x2", x(r.v[2])).attr("y1", cy).attr("y2", cy).attr("stroke", r.colour);
    if (r.prev != null) {
      row.append("line").attr("class", "link").attr("x1", x(r.prev)).attr("x2", x(r.v[0])).attr("y1", cy).attr("y2", cy);
      row.append("circle").attr("class", "before").attr("cx", x(r.prev)).attr("cy", cy).attr("r", 4).attr("stroke", r.colour);
    }
    row.append("circle").attr("class", "now").attr("cx", x(r.v[0])).attr("cy", cy).attr("r", 5.5).attr("fill", r.colour);
    const t = row.append("text").attr("class", "row-value").attr("x", iw + 10).attr("y", cy).attr("dy", "0.35em");
    t.append("tspan").attr("class", "val").text(fmt(r.v[0]));
    if (r.d && !narrow) {
      // Bold when the change exceeds the usual wave-to-wave noise, not just sampling error.
      const clear = !r.quiet && Math.abs(r.d[0]) > noise * (r.d[2] - r.d[1]) / 2;
      t.append("tspan").attr("class", clear ? "chg clear" : "chg").text(`  ${sfmt(r.d[0])}`);
    }
    const tipFor = (cx, cyy) => showTip(cx, cyy, r.label, wv ? waveName(wv) : "", [
      { colour: r.colour, value: fmt(r.v[0]), label: nowLabel, ci: `IC 95\u00a0%: ${mean ? f2(r.v[1]) : f1(r.v[1])}–${mean ? f2(r.v[2]) : f1(r.v[2])}` },
      ...(r.prev != null && pv ? [{ colour: r.colour, hollow: true, value: fmt(r.prev), label: pv.label,
        ci: r.d ? `Cambio: ${sfmt(r.d[0])} (IC 95\u00a0%: ${mean ? f2(r.d[1]) : f1(r.d[1])} a ${mean ? f2(r.d[2]) : f1(r.d[2])})` : "" }] : []),
    ]);
    row.on("pointermove", (ev) => tipFor(ev.clientX, ev.clientY)).on("pointerleave", hideTip)
      .on("focus", function () { const b = this.getBoundingClientRect(); tipFor(b.left + m.l, b.bottom); }).on("blur", hideTip);
  });
  const box = el("div", { class: "chart dots" });
  box.append(svg.node());
  box.exportInfo = { svg: svg.node(), title, name: "ultima_oleada", width, height };
  host.replaceChildren(box);
  return box;
}
