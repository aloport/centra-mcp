// Small cards for an indicator: its main lines drawn small with the latest
// figure, linking to the full indicator. Used by the front page and the
// topic pages.
import { d3, el, state, cssVar, f1, f2, fSigned1, loadInd, waveIndex } from "./core.js";
import { paint, colourFor, formSpec, NEUTRAL, MAIN_PARTIES } from "./colours.js";
import { jointFor } from "./joint.js";
import { saldoWords } from "./saldo.js";

function miniLines(series, { single = false, fmt, width = 320 }) {
  const height = single ? 96 : 124, m = { t: 8, r: single ? 10 : 112, b: 16, l: 6 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const all = series.flatMap((s) => s.points);
  const x = d3.scaleTime().domain(d3.extent(all, (p) => p.date)).range([0, iw]);
  const ext = d3.extent(all, (p) => p.v);
  const pad = (ext[1] - ext[0]) * 0.1 || 1;
  const y = d3.scaleLinear().domain([ext[0] - pad, ext[1] + pad]).range([ih, 0]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("class", "mini-lines").attr("aria-hidden", "true");
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  if (single && ext[0] < 0 && ext[1] > 0) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
  const ends = [];
  for (const s of series) {
    g.append("path").attr("d", d3.line().x((p) => x(p.date)).y((p) => y(p.v))(s.points)).attr("fill", "none").attr("stroke", s.colour).attr("stroke-width", 2).attr("stroke-linejoin", "round");
    const last = s.points[s.points.length - 1];
    g.append("circle").attr("cx", x(last.date)).attr("cy", y(last.v)).attr("r", 3).attr("fill", s.colour);
    ends.push({ s, y: y(last.v), last });
  }
  if (!single) {
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
    for (const e of ends) {
      const t = g.append("text").attr("class", "mini-end").attr("x", iw + 8).attr("y", e.y).attr("dy", "0.35em");
      t.append("tspan").attr("class", "v").text(fmt(e.last.v));
      t.append("tspan").attr("dx", 4).text(e.s.label.length > 13 ? `${e.s.label.slice(0, 12)}…` : e.s.label);
    }
  }
  const years = d3.timeYear.range(d3.timeYear.ceil(x.domain()[0]), x.domain()[1]);
  g.selectAll("text.yr").data(years).join("text").attr("class", "mini-yr").attr("x", (d) => x(d)).attr("y", ih + 13).attr("text-anchor", "middle").text((d) => `’${String(d.getFullYear()).slice(2)}`);
  return svg.node();
}

export async function bigCard(host, cfg) {
  const ind = state.meta.indicators.find((i) => i.id === cfg.ind);
  if (!ind) { host.remove(); return; }
  const data = await loadInd(ind.id);
  const waves = waveIndex();
  const identity = ind.series_type === "identidad";
  // An indicator with two sources is drawn with its joint index.
  const two = (ind.sources || []).length > 1;
  const jointPts = (key) => {
    const j = two ? jointFor(ind, data, key) : null;
    return j ? j.points.map((p) => ({ date: p.date, label: waves.get(p.wave).label, v: p.v })) : null;
  };
  const pts = (byWave, key) => jointPts(key) || Object.entries(byWave || {}).map(([w, e]) => ({ w: waves.get(w), e })).filter((o) => o.w && (identity || o.w.series === "barometro" || (ind.source === "cis" && o.w.series === "cis")) && o.e && o.e.v && o.e.v[key])
    .map((o) => ({ date: o.w.date, label: o.w.label, v: o.e.v[key][0] })).sort((a, b) => a.date - b.date);
  let series = [];
  const fmt = cfg.rating || cfg.key === "mean" ? f2 : cfg.key === "saldo" ? fSigned1 : (v) => `${f1(v)}\u00a0%`;
  if (cfg.rating) {
    series = (ind.series || []).map((s, k) => ({ label: s.label.split(" ").slice(-1)[0], full: s.label, colour: colourFor(s.party || s.key, k, "party"), points: pts(data.series[s.key], "mean") }))
      .filter((s) => s.points.length >= 3);
    const lastDate = d3.max(series, (s) => s.points[s.points.length - 1].date);
    series = series.filter((s) => +s.points[s.points.length - 1].date === +lastDate).sort((a, b) => b.points[b.points.length - 1].v - a.points[a.points.length - 1].v).slice(0, cfg.top);
  } else if (cfg.key) {
    series = [{ label: ind.title, colour: cssVar("--azulejo"), points: pts(data.series[(ind.series || [])[0].key], cfg.key) }];
  } else if (cfg.bands) {
    // Blocs or big themes: one line each.
    const BLOC = { derecha: "pp", izquierda: "psoe", andalucistas: "aa" };
    const main = data.series[(ind.series || [])[0].key];
    series = cfg.bands.map((b, i) => ({ label: b.label.replace(/\s*\(.*\)$/, ""), full: b.label, colour: BLOC[b.key] ? colourFor(BLOC[b.key], 0, "party") : colourFor(`band-${b.key}`, i), points: pts(main, `b_${b.key}`) }))
      .filter((s) => s.points.length >= 3);
    const lastDate = d3.max(series, (s) => s.points[s.points.length - 1].date);
    series = series.filter((s) => +s.points[s.points.length - 1].date === +lastDate).sort((a, b) => b.points[b.points.length - 1].v - a.points[a.points.length - 1].v).slice(0, cfg.top || 4);
  } else {
    const main = data.series[(ind.series || [])[0].key];
    const cats = paint(ind.categories || []).filter((c) => !(cfg.exclude || NEUTRAL).includes(c.key) && !NEUTRAL.includes(c.key) && (!cfg.parties || MAIN_PARTIES.includes(c.key)));
    series = cats.map((c) => ({ label: c.label, colour: c.colour, points: pts(main, c.key) })).filter((s) => s.points.length >= 3);
    const lastDate = d3.max(series, (s) => s.points[s.points.length - 1].date);
    series = series.filter((s) => +s.points[s.points.length - 1].date === +lastDate).sort((a, b) => b.points[b.points.length - 1].v - a.points[a.points.length - 1].v).slice(0, cfg.top);
  }
  if (!series.length || !series[0].points.length) { host.remove(); return; }
  const single = series.length === 1;
  const lastP = series[0].points[series[0].points.length - 1];
  const nWaves = new Set(series.flatMap((s) => s.points.map((p) => +p.date))).size;
  host.replaceChildren(el("a", { class: "big-link", href: `#/indicadores/${ind.id}`, "aria-label": `${cfg.title}: ${series.map((s) => `${s.full || s.label} ${fmt(s.points[s.points.length - 1].v)}`).join(", ")} en ${lastP.label}` },
    el("div", { class: "big-head" }, el("h3", { text: cfg.title || ind.title }), single ? el("strong", { class: "big-num", text: fmt(lastP.v) }) : null),
    el("p", { class: "big-sub", text: `${single && cfg.unit ? `${cfg.unit} · ` : ""}${lastP.label} · ${nWaves} ${two ? "estimaciones de dos encuestas" : "oleadas"}` }),
    miniLines(series, { single, fmt, width: Math.max(240, (host.clientWidth || 300) - 28) })));
}


// The card that suits an indicator: its balance, its mean, its leaders or its
// main answers.
export function autoCfg(ind) {
  if (ind.kind === "rating") return { ind: ind.id, rating: true, top: 4 };
  if (ind.kind === "mean") return { ind: ind.id, key: "mean", unit: "media" };
  if (ind.saldo) return { ind: ind.id, key: "saldo", unit: `${saldoWords(ind).short}, en puntos` };
  // An ordered question with a headline share: that share, as one line.
  const fs = formSpec(ind);
  if (fs && fs.line) return { ind: ind.id, key: fs.line.key, unit: `% ${fs.line.label.toLowerCase()}` };
  const keys = (ind.categories || []).map((c) => c.key);
  if (ind.form && ind.form.band_kind && (ind.form.bands || []).length) return { ind: ind.id, top: 4, bands: ind.form.bands };
  return { ind: ind.id, top: 4, parties: keys.filter((k) => MAIN_PARTIES.includes(k)).length >= 3 };
}
