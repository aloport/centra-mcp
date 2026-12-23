// Leaders in one wave: how many know them (x) and how they rate them (y), each
// with its 95% interval, and a faint trail from where they stood the last
// time both were asked.
import { d3, el, f1, f2, fInt, waveIndex, waveName } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";

// points: [{key, label, colour, know: [p, lo, hi], mean: [m, lo, hi], n, nk, prev: {know, mean, wave}|null}]
export function leaderScatter(host, points, { wave, title = "", xDomain = [0, 100], yDomain = [2, 8], height: fixedHeight = null }) {
  const width = Math.max(300, Math.min(host.clientWidth || 800, 900));
  const height = fixedHeight || Math.round(Math.min(560, Math.max(380, width * 0.62)));
  const m = { t: 30, r: 24, b: 44, l: 52 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const x = d3.scaleLinear().domain(xDomain).range([0, iw]);
  const y = d3.scaleLinear().domain(yDomain).range([ih, 0]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", title);
  svg.append("title").text(title);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(6)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  g.append("g").attr("class", "grid").selectAll("line").data(x.ticks(5)).join("line").attr("y1", 0).attr("y2", ih).attr("x1", (d) => x(d)).attr("x2", (d) => x(d));
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(5).tickFormat((v) => `${v}\u00a0%`).tickSizeOuter(0));
  g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(6).tickFormat(f1).tickSize(0).tickPadding(6)).call((a) => a.select(".domain").remove());
  g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", ih + 36).attr("text-anchor", "end").text("% que lo conoce");
  g.append("text").attr("class", "axis-title").attr("x", -m.l).attr("y", -16).attr("text-anchor", "start").text("Valoración media entre quienes lo conocen (1 a 10)");
  if (yDomain[0] < 5.5 && yDomain[1] > 5.5) {
    g.append("line").attr("class", "mid5").attr("x1", 0).attr("x2", iw).attr("y1", y(5.5)).attr("y2", y(5.5));
    g.append("text").attr("class", "axis-title").attr("x", iw).attr("y", y(5.5) + 14).attr("text-anchor", "end").text("punto medio de la escala (5,5)");
  }

  const waves = waveIndex();
  const placed = [];
  for (const p of points) {
    const pg = g.append("g").attr("class", "leader").attr("tabindex", 0)
      .attr("aria-label", `${p.label}: lo conoce el ${f1(p.know[0])} %, valoración ${f2(p.mean[0])}`);
    if (p.prev) {
      pg.append("line").attr("class", "trail").attr("x1", x(p.prev.know)).attr("y1", y(p.prev.mean)).attr("x2", x(p.know[0])).attr("y2", y(p.mean[0])).attr("stroke", p.colour);
      pg.append("circle").attr("class", "prev").attr("cx", x(p.prev.know)).attr("cy", y(p.prev.mean)).attr("r", 3.5).attr("stroke", p.colour);
    }
    pg.append("line").attr("class", "ci").attr("x1", x(p.know[1])).attr("x2", x(p.know[2])).attr("y1", y(p.mean[0])).attr("y2", y(p.mean[0])).attr("stroke", p.colour);
    pg.append("line").attr("class", "ci").attr("x1", x(p.know[0])).attr("x2", x(p.know[0])).attr("y1", y(p.mean[1])).attr("y2", y(p.mean[2])).attr("stroke", p.colour);
    pg.append("circle").attr("class", "now").attr("cx", x(p.know[0])).attr("cy", y(p.mean[0])).attr("r", 6.5).attr("fill", p.colour);
    // Labels beside the point (to the left near the right edge), moved down
    // while they overlap a label already placed.
    const wLab = p.label.length * 6.6;
    const left = x(p.know[0]) + 10 + wLab > iw;
    const x0l = left ? x(p.know[0]) - 10 - wLab : x(p.know[0]) + 10, x1l = x0l + wLab;
    let ly = y(p.mean[0]);
    while (placed.some((q) => !(x1l < q.x0 || x0l > q.x1) && Math.abs(q.y - ly) < 14)) ly += 14;
    placed.push({ x0: x0l, x1: x1l, y: ly });
    pg.append("text").attr("class", "leader-label").attr("x", left ? x(p.know[0]) - 10 : x(p.know[0]) + 10).attr("y", ly).attr("dy", "0.35em")
      .attr("text-anchor", left ? "end" : "start").text(p.label);
    const tip = (cx, cy) => showTip(cx, cy, p.label, waveName(waves.get(wave)), [
      { colour: p.colour, value: `${f1(p.know[0])}\u00a0%`, label: "lo conoce", ci: `IC 95\u00a0%: ${f1(p.know[1])}–${f1(p.know[2])} · n = ${fInt(p.nk ?? p.n)}` },
      { colour: p.colour, value: f2(p.mean[0]), label: "valoración media", ci: `IC 95\u00a0%: ${f2(p.mean[1])}–${f2(p.mean[2])} · n = ${fInt(p.n)}` },
      ...(p.prev ? [{ colour: p.colour, hollow: true, value: `${f1(p.prev.know)}\u00a0% · ${f2(p.prev.mean)}`, label: `en ${waves.get(p.prev.wave).label}` }] : []),
    ]);
    pg.on("pointermove", (ev) => tip(ev.clientX, ev.clientY)).on("pointerleave", hideTip)
      .on("focus", function () { const b = this.getBoundingClientRect(); tip(b.right, b.top); }).on("blur", hideTip);
  }
  const box = el("div", { class: "chart scatter" });
  box.append(svg.node());
  box.exportInfo = { svg: svg.node(), title, name: `lideres_${wave}`, width, height };
  host.replaceChildren(box);
  return box;
}
