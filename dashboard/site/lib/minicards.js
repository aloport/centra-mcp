// Small cards for an indicator: its main lines drawn small with the latest
// figure, linking to the full indicator. Used by the front page and the
// topic pages.
import { d3, el, state, cssVar, f1, f2, fSigned1, loadInd, waveIndex } from "./core.js";
import { paint, colourFor, slotColour, formSpec, answerSizes, NEUTRAL, MAIN_PARTIES } from "./colours.js";
import { jointFor, trendAt } from "./joint.js";
import { saldoWords } from "./saldo.js";

const DAY = 864e5, YEAR = 365.25 * DAY;
// More than a year without the question breaks a line; over decades the line
// is the trend of the surveys (a Gaussian of nine months).
const GAP = 380 * DAY, LONG_YEARS = 12, LONG_MIN = 30, LONG_BW = 270;
const bare = (s) => String(s || "").replace(/\s*\([^)]*\)\s*$/, "") || String(s || "");

function runsOf(points) {
  const runs = [];
  for (const p of points) {
    const r = runs[runs.length - 1];
    if (r && p.date - r[r.length - 1].date <= GAP) r.push(p);
    else runs.push([p]);
  }
  return runs;
}
const smoothRun = (run) => {
  const P = run.map((p) => ({ date: p.date, v: p.v, se: 1 }));
  return run.map((p) => ({ ...p, v: (trendAt(P, p.date, LONG_BW) || p).v }));
};

function miniLines(series, { single = false, fmt, width = 320, labelChars = 13 }) {
  const height = single ? 96 : 124;
  const mr = single ? 10 : Math.min(Math.round(width * 0.46), Math.max(112, 34 + labelChars * 6));
  const m = { t: 8, r: mr, b: 16, l: 6 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const all = series.flatMap((s) => s.points);
  const x = d3.scaleTime().domain(d3.extent(all, (p) => p.date)).range([0, iw]);
  const ext = d3.extent(all, (p) => p.v);
  const pad = (ext[1] - ext[0]) * 0.1 || 1;
  const y = d3.scaleLinear().domain([ext[0] - pad, ext[1] + pad]).range([ih, 0]);
  const years = (x.domain()[1] - x.domain()[0]) / YEAR;
  const long = years > LONG_YEARS;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("class", "mini-lines").attr("aria-hidden", "true");
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  if (single && ext[0] < 0 && ext[1] > 0) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
  const ends = [];
  const line = d3.line().curve(long ? d3.curveMonotoneX : d3.curveLinear).x((p) => x(p.date)).y((p) => y(p.v));
  for (const s of series) {
    for (const r of runsOf(s.points)) {
      if (r.length === 1) { g.append("circle").attr("cx", x(r[0].date)).attr("cy", y(r[0].v)).attr("r", 1.8).attr("fill", s.colour); continue; }
      const drawn = long && r.length >= LONG_MIN ? smoothRun(r) : r;
      g.append("path").attr("d", line(drawn)).attr("fill", "none").attr("stroke", s.colour).attr("stroke-width", 2).attr("stroke-linejoin", "round");
    }
    // The dot and the figure are the last survey, as on the indicator's page.
    const last = s.points[s.points.length - 1];
    g.append("circle").attr("cx", x(last.date)).attr("cy", y(last.v)).attr("r", 3).attr("fill", s.colour);
    ends.push({ s, y: y(last.v), last });
  }
  if (!single) {
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
    const room = Math.max(6, Math.floor((m.r - 40) / 6));
    for (const e of ends) {
      const t = g.append("text").attr("class", "mini-end").attr("x", iw + 8).attr("y", e.y).attr("dy", "0.35em");
      t.append("tspan").attr("class", "v").text(fmt(e.last.v));
      t.append("tspan").attr("dx", 4).text(e.s.label.length > room ? `${e.s.label.slice(0, room - 1)}…` : e.s.label);
    }
  }
  // A year each, or every 2 if they do not fit; over decades, every 5 or 10 years.
  const yrs = d3.timeYear.range(d3.timeYear.ceil(x.domain()[0]), x.domain()[1]);
  const step = years > 30 ? 10 : years > LONG_YEARS ? 5 : iw / Math.max(1, yrs.length) < 22 ? 2 : 1;
  const marks = yrs.filter((d) => d.getFullYear() % step === 0);
  g.selectAll("text.yr").data(marks).join("text").attr("class", "mini-yr").attr("x", (d) => x(d)).attr("y", ih + 13).attr("text-anchor", "middle")
    .text((d) => (step >= 5 ? `${d.getFullYear()}` : `’${String(d.getFullYear()).slice(2)}`));
  return svg.node();
}

// Card titles that would read like their neighbour's.
const CARD_TITLES = { religiosidad: "Cuán religiosos se sienten", cis_religion: "Católicos, agnósticos y ateos (CIS)" };
// The three problem questions are read by theme: one card per big theme,
// with its share as a problem of Spain, of Andalusia and of oneself.
const PROBLEM_TRIO = ["problema_espana", "problema_personal", "problema_andalucia"];
const TRIO_LINE = { problema_espana: "España", problema_andalucia: "Andalucía", problema_personal: "Personal" };

async function trioCard(host, cfg) {
  const inds = PROBLEM_TRIO.map((id) => state.meta.indicators.find((i) => i.id === id)).filter(Boolean);
  const datas = await Promise.all(inds.map((i) => loadInd(i.id)));
  const waves = waveIndex();
  const lead = inds[0];
  const bands = ((lead.form || {}).bands || []);
  const ptsOf = (ind, data, key) => {
    const j = (ind.sources || []).length > 1 ? jointFor(ind, data, key) : null;
    if (j) return j.points.map((p) => ({ date: p.date, label: waves.get(p.wave).label, v: p.v }));
    const main = data.series[(ind.series || [])[0].key] || {};
    return Object.entries(main).map(([w, e]) => ({ w: waves.get(w), e })).filter((o) => o.w && o.e && o.e.v && o.e.v[key])
      .map((o) => ({ date: o.w.date, label: o.w.label, v: o.e.v[key][0] })).sort((a, b) => a.date - b.date);
  };
  // The themes by their latest share as a problem of Spain.
  const ranked = bands.map((b) => {
    const p = ptsOf(lead, datas[0], `b_${b.key}`);
    return { b, last: p.length ? p[p.length - 1].v : -1 };
  }).sort((a, b) => b.last - a.last);
  const pick = ranked[cfg.rank];
  if (!pick || pick.last < 0) { host.remove(); return; }
  const key = `b_${pick.b.key}`;
  const series = inds.map((ind, k) => ({ label: TRIO_LINE[ind.id] || ind.title, colour: slotColour(k), points: ptsOf(ind, datas[k], key) })).filter((s) => s.points.length >= 3);
  if (!series.length) { host.remove(); return; }
  const fmt = (v) => `${f1(v)} %`;
  const lastP = series[0].points[series[0].points.length - 1];
  const self = state.meta.indicators.find((i) => i.id === cfg.ind) || lead;
  host.replaceChildren(el("a", { class: "big-link", href: `#/indicadores/${self.id}?ver=${key}`, "aria-label": `${pick.b.label} como problema: ${series.map((s) => `${s.label} ${fmt(s.points[s.points.length - 1].v)}`).join(", ")}, en ${lastP.label}` },
    el("div", { class: "big-head" }, el("h3", { text: `${bare(pick.b.label)}, como problema` })),
    el("p", { class: "big-sub", text: `% que lo cita como problema de España, de Andalucía o propio · ${lastP.label}` }),
    miniLines(series, { single: false, fmt, width: Math.max(240, (host.clientWidth || 300) - 28), labelChars: 9 })));
}

// cfg: {ind, title, unit, key | rating | bands | parties, top, exclude};
// for leaders, keys (the series to draw, in that order, all of them) and
// labels ({key: label}, short: about 14 characters) are optional.
export async function bigCard(host, cfg) {
  const ind = state.meta.indicators.find((i) => i.id === cfg.ind);
  if (!ind) { host.remove(); return; }
  if (cfg.trio) { await trioCard(host, cfg); return; }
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
  let labelChars = 13;
  const fmt = cfg.rating || cfg.key === "mean" ? f2 : cfg.key === "saldo" ? fSigned1 : (v) => `${f1(v)} %`;
  if (cfg.rating) {
    // Leaders: the ones asked for, in that order, or those of the last wave, best rated first.
    const keyed = Array.isArray(cfg.keys) && cfg.keys.length > 0;
    const list = keyed ? cfg.keys.map((k) => (ind.series || []).find((s) => s.key === k)).filter(Boolean) : (ind.series || []);
    series = list.map((s, k) => ({ key: s.key, label: (cfg.labels && cfg.labels[s.key]) || s.label.split(" ").slice(-1)[0], full: s.label, colour: colourFor(s.party || s.key, k, "party"), points: pts(data.series[s.key], "mean") }))
      .filter((s) => s.points.length >= (keyed ? 1 : 3));
    if (!keyed) {
      const lastDate = d3.max(series, (s) => s.points[s.points.length - 1].date);
      series = series.filter((s) => +s.points[s.points.length - 1].date === +lastDate).sort((a, b) => b.points[b.points.length - 1].v - a.points[a.points.length - 1].v).slice(0, cfg.top);
    }
    labelChars = Math.min(18, d3.max(series, (s) => s.label.length) || 13);
  } else if (cfg.key === "mean" && (ind.series || []).length > 1 && !two) {
    // Two scales of one question (how Andalusian, how Spanish): both lines.
    series = ind.series.map((s, k) => ({ label: bare(s.label), full: s.label, colour: slotColour(k), points: pts(data.series[s.key], "mean") })).filter((s) => s.points.length);
  } else if (cfg.key) {
    series = [{ label: ind.title, colour: cssVar("--azulejo"), points: pts(data.series[(ind.series || [])[0].key], cfg.key) }];
  } else if (cfg.bands) {
    // Blocs or big themes: one line each.
    const BLOC = { derecha: "pp", izquierda: "psoe", andalucistas: "aa" };
    const main = data.series[(ind.series || [])[0].key];
    series = cfg.bands.map((b, i) => ({ label: bare(b.label), full: b.label, colour: BLOC[b.key] ? colourFor(BLOC[b.key], 0, "party") : colourFor(`band-${b.key}`, i), points: pts(main, `b_${b.key}`) }))
      .filter((s) => s.points.length >= 3);
    const lastDate = d3.max(series, (s) => s.points[s.points.length - 1].date);
    series = series.filter((s) => +s.points[s.points.length - 1].date === +lastDate).sort((a, b) => b.points[b.points.length - 1].v - a.points[a.points.length - 1].v).slice(0, cfg.top || 4);
  } else {
    const main = data.series[(ind.series || [])[0].key];
    const cats = paint(ind.categories || [], answerSizes(data)).filter((c) => !(cfg.exclude || NEUTRAL).includes(c.key) && !NEUTRAL.includes(c.key) && (!cfg.parties || MAIN_PARTIES.includes(c.key)));
    series = cats.map((c) => ({ label: bare(c.label).replace(/\s*\(espontánea\)$/i, ""), full: c.label, colour: c.colour, points: pts(main, c.key) })).filter((s) => s.points.length >= 3);
    const lastDate = d3.max(series, (s) => s.points[s.points.length - 1].date);
    series = series.filter((s) => +s.points[s.points.length - 1].date === +lastDate).sort((a, b) => b.points[b.points.length - 1].v - a.points[a.points.length - 1].v).slice(0, cfg.top);
  }
  if (!series.length || !series[0].points.length) { host.remove(); return; }
  const single = series.length === 1;
  const lastP = series[0].points[series[0].points.length - 1];
  const dates = series.flatMap((s) => s.points.map((p) => +p.date));
  const nWaves = new Set(dates).size;
  const since = new Date(d3.min(dates)).getFullYear();
  const longRun = (d3.max(dates) - d3.min(dates)) / YEAR > LONG_YEARS;
  // A few old surveys and then a recent run (as the indicator's page opens):
  // the card draws the recent run, and says since when the series goes.
  const sorted = [...new Set(dates)].sort((a, b) => a - b);
  const runs = [];
  for (const d of sorted) { const r = runs[runs.length - 1]; if (r && d - r.to <= 2 * YEAR) { r.to = d; r.n++; } else runs.push({ from: d, to: d, n: 1 }); }
  const spanD = sorted[sorted.length - 1] - sorted[0];
  const covered = d3.sum(runs, (r) => r.to - r.from) / Math.max(DAY, spanD);
  const lastRun = runs[runs.length - 1];
  const outside = 1 - lastRun.n / sorted.length;
  const sparse = spanD > LONG_YEARS * YEAR && runs.length > 1 && lastRun.from - sorted[0] > 6 * YEAR && (covered < 0.35 || (covered < 0.5 && outside < 0.15));
  const drawn = sparse ? series.map((s) => ({ ...s, points: s.points.filter((p) => +p.date >= lastRun.from) })).filter((s) => s.points.length) : series;
  const fromYear = new Date(lastRun.from).getFullYear();
  const title = cfg.title || CARD_TITLES[ind.id] || ind.title;
  host.replaceChildren(el("a", { class: "big-link", href: `#/indicadores/${ind.id}`, "aria-label": `${title}: ${series.map((s) => `${s.full || s.label} ${fmt(s.points[s.points.length - 1].v)}`).join(", ")} en ${lastP.label}` },
    el("div", { class: "big-head" }, el("h3", { text: title }), single ? el("strong", { class: "big-num", text: fmt(lastP.v) }) : null),
    el("p", { class: "big-sub", text: `${single && cfg.unit ? `${cfg.unit} · ` : ""}${lastP.label} · ${nWaves} ${two ? "estimaciones de dos encuestas" : "oleadas"}${longRun ? ` desde ${since}` : ""}${sparse ? `; el gráfico, desde ${fromYear}` : ""}` }),
    miniLines(drawn, { single, fmt, width: Math.max(240, (host.clientWidth || 300) - 28), labelChars })));
}


// The card that suits an indicator: its balance, its mean, its leaders or its
// main answers (the three problem questions, one big theme each).
export function autoCfg(ind) {
  const trio = PROBLEM_TRIO.indexOf(ind.id);
  if (trio >= 0 && PROBLEM_TRIO.every((id) => state.meta.indicators.some((i) => i.id === id && (i.waves || []).length))) return { ind: ind.id, trio: true, rank: trio };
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
