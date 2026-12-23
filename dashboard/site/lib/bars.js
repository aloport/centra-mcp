// Horizontal bars for the last wave: the estimate, its 95% interval as a
// whisker, the value, and the change from the wave before in muted text.
import { d3, el, f1, f2, fSigned1, fSigned2 } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";

// rows: [{key, label, colour, v: [p, lo, hi], d: [diff, lo, hi]|null}]
export function bars(host, rows, { mean = false, max = null, title = "", prevLabel = "", waveLabel = "", noise = 1 } = {}) {
  const width = Math.max(260, host.clientWidth || 420);
  const rowH = 26;
  const labelW = Math.min(150, Math.max(90, d3.max(rows, (r) => r.label.length) * 6.6 + 8));
  const m = { t: 4, r: 96, b: 4, l: labelW };
  const height = m.t + m.b + rows.length * rowH;
  const iw = width - m.l - m.r;
  const x = d3.scaleLinear().domain([mean ? 0 : 0, max ?? Math.max(mean ? 10 : 10, d3.max(rows, (r) => r.v[2]))]).range([0, iw]);
  const fmt = mean ? f2 : (v) => `${f1(v)}\u00a0%`;
  const sfmt = mean ? fSigned2 : fSigned1;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img").attr("aria-label", title);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  rows.forEach((r, i) => {
    const y = i * rowH;
    const row = g.append("g").attr("class", "bar-row").attr("tabindex", 0)
      .attr("aria-label", `${r.label}: ${fmt(r.v[0])}${r.d ? `, ${sfmt(r.d[0])} desde ${prevLabel}` : ""}`);
    row.append("text").attr("class", "row-label").attr("x", -8).attr("y", y + rowH / 2).attr("dy", "0.35em").attr("text-anchor", "end")
      .text(r.label.length > 22 ? `${r.label.slice(0, 21)}…` : r.label);
    row.append("rect").attr("class", "bar").attr("x", 0).attr("y", y + 6).attr("height", rowH - 12).attr("rx", 3)
      .attr("width", Math.max(2, x(r.v[0]))).attr("fill", r.colour);
    row.append("line").attr("class", "whisker").attr("x1", x(r.v[1])).attr("x2", x(r.v[2])).attr("y1", y + rowH / 2).attr("y2", y + rowH / 2);
    const t = row.append("text").attr("class", "row-value").attr("x", iw + 8).attr("y", y + rowH / 2).attr("dy", "0.35em");
    t.append("tspan").attr("class", "val").text(fmt(r.v[0]));
    if (r.d) t.append("tspan").attr("class", !r.quiet && Math.abs(r.d[0]) > noise * (r.d[2] - r.d[1]) / 2 ? "chg clear" : "chg").text(` ${sfmt(r.d[0])}`);
    const tip = (cx, cy) => showTip(cx, cy, r.label, waveLabel, [
      { colour: r.colour, value: fmt(r.v[0]), label: waveLabel, ci: `IC 95\u00a0%: ${mean ? f2(r.v[1]) : f1(r.v[1])}–${mean ? f2(r.v[2]) : f1(r.v[2])}`,
        note: r.d ? `Cambio desde ${prevLabel}: ${sfmt(r.d[0])} (${mean ? f2(r.d[1]) : f1(r.d[1])} a ${mean ? f2(r.d[2]) : f1(r.d[2])})` : null }]);
    row.on("pointermove", (ev) => tip(ev.clientX, ev.clientY)).on("pointerleave", hideTip)
      .on("focus", function () { const b = this.getBoundingClientRect(); tip(b.left + m.l, b.bottom); }).on("blur", hideTip);
  });
  const box = el("div", { class: "chart bars" });
  box.append(svg.node());
  host.replaceChildren(box);
  return box;
}
