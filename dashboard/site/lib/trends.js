// The change detector: what rises and what falls over one year and over the
// long run, one card per series, each with its whole series drawn small.
import { d3, el, f1, f2, fSigned1, fSigned2, waveIndex, waveMonth, waveName, state } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";
import { saldoWordsById } from "./saldo.js";

const val = (u) => (u === "pct" ? (v) => `${f1(v)} %` : u === "saldo" ? fSigned1 : f2);
const chg = (u) => (u === "media" || u === "nota" ? fSigned2 : fSigned1);
const what = (it) => (it.unit === "saldo" ? `Diferencia: ${saldoWordsById(it.indicator).long}`
  : it.unit === "nota" ? "Valoración media, de 1 a 10" : it.unit === "media" ? "Media" : it.title);
// A fitted share stays between 0 and 100, a balance between -100 and 100, a 1-10 rating within its scale.
const clampV = (it, v) => (v == null ? v : it.unit === "pct" ? Math.max(0, Math.min(100, v)) : it.unit === "saldo" ? Math.max(-100, Math.min(100, v)) : it.unit === "nota" ? Math.max(0, Math.min(10, v)) : v);
const head = (it) => (it.unit === "saldo" || it.unit === "media" ? it.title : it.label);

export function trendLink(it) {
  if (it.unit === "nota") return `#/indicadores/${it.indicator}?vista=lineas&ver=${it.series}`;
  if (it.unit === "saldo") return `#/indicadores/${it.indicator}`;
  return `#/indicadores/${it.indicator}${it.key && it.key !== "mean" ? `?ver=${it.key}` : ""}`;
}

function spark(it, horizon, latest, up) {
  const waves = waveIndex();
  const pts = it.points.map((p) => ({ w: waves.get(p[0]), id: p[0], v: p[1], lo: p[2], hi: p[3], firm: p[4] })).filter((p) => p.w).sort((a, b) => a.w.date - b.w.date);
  const width = 340, height = 96, m = { t: 8, r: 8, b: 18, l: 8 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const x = d3.scaleTime().domain(d3.extent(pts, (p) => p.w.date)).range([0, iw]);
  const fitVals = [it.fit_from, it.fit_to, it.before, it.now].filter((v) => v != null).map((v) => clampV(it, v));
  const lo = d3.min([...pts.map((p) => p.lo ?? p.v), ...fitVals]), hi = d3.max([...pts.map((p) => p.hi ?? p.v), ...fitVals]);
  const pad = (hi - lo) * 0.08 || 1;
  const y = d3.scaleLinear().domain([lo - pad, hi + pad]).range([ih, 0]);
  const fromW = waves.get(it.from), toW = waves.get(it.to);
  const inWin = (p) => fromW && toW && p.w.date >= fromW.date && p.w.date <= toW.date && p.firm;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("class", `tr-spark ${up ? "up" : "down"}`).attr("role", "img")
    .attr("aria-label", `${head(it)}: serie de ${pts.length} oleadas`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  if (fromW && toW) g.append("rect").attr("class", "tr-win").attr("x", x(fromW.date) - 4).attr("width", Math.max(8, x(toW.date) - x(fromW.date) + 8)).attr("y", 0).attr("height", ih).attr("rx", 4);
  g.append("path").attr("class", "tr-band").attr("d", d3.area().x((p) => x(p.w.date)).y0((p) => y(p.lo ?? p.v)).y1((p) => y(p.hi ?? p.v))(pts));
  g.append("path").attr("class", "tr-line").attr("d", d3.line().x((p) => x(p.w.date)).y((p) => y(p.v))(pts));
  if (horizon === "medio" && it.before != null) {
    const cut = new Date(new Date(latest).getTime() - 365 * 864e5);
    const a = fromW ? fromW.date : x.domain()[0], b = toW ? toW.date : x.domain()[1];
    g.append("line").attr("class", "tr-fit").attr("x1", x(a)).attr("x2", x(cut)).attr("y1", y(it.before)).attr("y2", y(it.before));
    g.append("line").attr("class", "tr-fit").attr("x1", x(cut)).attr("x2", x(b)).attr("y1", y(it.now)).attr("y2", y(it.now));
  } else if (it.fit_from != null && fromW && toW) {
    g.append("line").attr("class", "tr-fit").attr("x1", x(fromW.date)).attr("x2", x(toW.date)).attr("y1", y(clampV(it, it.fit_from))).attr("y2", y(clampV(it, it.fit_to)));
  }
  g.selectAll("circle").data(pts).join("circle").attr("class", (p) => `tr-pt${inWin(p) ? " in" : ""}${p.firm ? "" : " other"}`)
    .attr("cx", (p) => x(p.w.date)).attr("cy", (p) => y(p.v)).attr("r", (p) => (inWin(p) ? 3.2 : 2.2))
    .on("pointermove", (ev, p) => showTip(ev.clientX, ev.clientY, head(it), `${it.series === "conjunto" ? `Índice conjunto en ${p.w.label}` : waveName(p.w)}${p.firm ? "" : " (otra empresa de campo)"}`, [{ colour: "transparent", value: val(it.unit)(p.v), label: "" }]))
    .on("pointerleave", hideTip);
  const years = d3.timeYear.range(d3.timeYear.ceil(x.domain()[0]), x.domain()[1]);
  g.selectAll("text.yr").data(years).join("text").attr("class", "tr-yr").attr("x", (d) => x(d)).attr("y", ih + 14).attr("text-anchor", "middle").text((d) => `’${String(d.getFullYear()).slice(2)}`);
  return svg.node();
}

// Which survey a trend reads: both (the joint index) or the CIS alone.
function sourceTag(it) {
  const ind = (state.meta.indicators || []).find((i) => i.id === it.indicator);
  if (it.series === "conjunto") return el("span", { class: "src-tag", text: "Barómetro Andaluz y CIS" });
  if (ind && ind.source === "cis") return el("span", { class: "src-tag cis", text: "CIS" });
  return null;
}

export function trendCard(it, horizon, latest) {
  const waves = waveIndex();
  const up = it.change > 0;
  const fromW = waves.get(it.from), toW = waves.get(it.to);
  const sub = horizon === "medio" && it.before != null
    ? `${val(it.unit)(it.before)} → ${val(it.unit)(it.now)}: media del año anterior y del último`
    : `${val(it.unit)(clampV(it, it.fit_from))} → ${val(it.unit)(clampV(it, it.fit_to))}: tendencia de ${fromW ? waveMonth(fromW) : it.from} a ${toW ? waveMonth(toW) : it.to}`;
  return el("a", { class: `tr-card ${up ? "up" : "down"}`, href: trendLink(it) },
    el("div", { class: "tr-top" },
      el("div", { class: "tr-names" }, sourceTag(it), el("span", { class: "tr-what", text: what(it) }), el("strong", { class: "tr-head", text: head(it) })),
      el("div", { class: "tr-big" }, el("strong", { text: chg(it.unit)(it.change) }), el("span", { text: it.unit === "nota" || it.unit === "media" ? "puntos de nota" : "puntos" }))),
    spark(it, horizon, latest, up),
    el("p", { class: "tr-sub", text: sub }));
}

// Rising on one side, falling on the other.
export function trendBoard(host, h, latest, { limit = 6 } = {}) {
  const items = h.items || [];
  if (!items.length) { host.replaceChildren(el("p", { class: "tr-empty", text: "Ninguna serie cambia de forma clara en este plazo." })); return; }
  const col = (list, cls, title) => {
    const box = el("div", { class: `tr-col ${cls}` }, el("h3", { class: "tr-col-head" }, el("span", { class: "tr-arrow", "aria-hidden": "true", text: cls === "up" ? "▲" : "▼" }), `${title} (${list.length})`));
    const grid = el("div", { class: "tr-grid" });
    const show = (n) => grid.replaceChildren(...list.slice(0, n).map((it) => trendCard(it, h.id, latest)));
    show(limit);
    box.append(grid);
    if (list.length > limit) {
      const more = el("button", { type: "button", class: "linkish", text: `Ver ${list.length - limit} más` });
      more.addEventListener("click", () => { show(list.length); more.remove(); });
      box.append(more);
    }
    return box;
  };
  const ups = items.filter((it) => it.change > 0), downs = items.filter((it) => it.change < 0);
  host.replaceChildren(el("div", { class: "tr-board" }, ups.length ? col(ups, "up", "Sube") : null, downs.length ? col(downs, "down", "Baja") : null));
}
