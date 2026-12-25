// The change detector: what rises and what falls over one year and over the
// long run, one card per thing that moves, each with its series drawn small
// around the compared window.
import { d3, el, f1, f2, fSigned1, fSigned2, arr, fold, waveIndex, waveMonth, waveName, state } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";
import { saldoWordsById } from "./saldo.js";

const DAY = 864e5;
const YEAR = 365.25 * DAY;
// The smallest change a card shows, as in the build (tendencias.json gives its own).
const MIN_CHANGE = { pct: 3, saldo: 6, media: 0.2, nota: 0.3 };
// A card draws the compared window and the years just before it (a series
// back to 1979 would leave the window a sliver), and does not join two waves
// more than two years apart.
const CONTEXT_YEARS = 4;
const GAP_YEARS = 2;
// The height of a spark in pixels, whatever the width of its card.
const SPARK_H = 100;

const val = (u) => (u === "pct" ? (v) => `${f1(v)} %` : u === "saldo" ? fSigned1 : f2);
const chg = (u) => (u === "media" || u === "nota" ? fSigned2 : fSigned1);
const what = (it) => (it.unit === "saldo" ? `Diferencia: ${saldoWordsById(it.indicator).long}`
  : it.unit === "nota" ? "Valoración media, de 1 a 10" : it.unit === "media" ? "Media" : it.title);
// A fitted share stays between 0 and 100, a balance between -100 and 100, a 1-10 rating within its scale.
const BOUNDS = { pct: [0, 100], saldo: [-100, 100], nota: [0, 10] };
const clampV = (it, v) => { const b = BOUNDS[it.unit]; return v == null || !b ? v : Math.max(b[0], Math.min(b[1], v)); };
const lowerFirst = (s) => (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const isBand = (it) => String(it.key).startsWith("b_");

let IND = null;
function indOf(id) {
  if (!IND || IND.meta !== state.meta) IND = { meta: state.meta, map: new Map(arr(state.meta && state.meta.indicators).map((i) => [i.id, i])) };
  return IND.map.get(id);
}

// Whom a series is about when one question asks about several people or
// things (the confidence in Sánchez and in Feijóo); not the two sources of one question.
export function seriesWho(ind, seriesKey) {
  const ss = arr(ind && ind.series);
  if (ss.length < 2 || seriesKey === "conjunto" || arr(ind.sources).length > 1 || ss.some((s) => s.key === "cis")) return null;
  const s = ss.find((x) => x.key === seriesKey);
  return s ? s.label : null;
}

// A bare answer says of what: "Ningún partido", not "Ninguno".
function subjectOf(ind) {
  if (!ind) return null;
  const type = ind.form && ind.form.type;
  if (type === "partidos") return { one: "partido", many: "partidos", fem: false };
  if (ind.family === "lideres" && type === "nominal") return { one: "líder", many: "líderes", fem: false };
  if (/\bred(es)? social/i.test(ind.title || "")) return { one: "red social", many: "redes sociales", fem: true };
  return null;
}
const BARE = {
  ninguno: (s) => `${s.fem ? "Ninguna" : "Ningún"} ${s.one}`,
  todos: (s) => `${s.fem ? "Todas las" : "Todos los"} ${s.many}`,
  otros: (s) => `${s.fem ? "Otras" : "Otros"} ${s.many}`,
  otro: (s) => `${s.fem ? "Otra" : "Otro"} ${s.one}`,
  varios: (s) => `${s.fem ? "Varias" : "Varios"} ${s.many}`,
};
const BARE_ALIAS = { ninguna: "ninguno", todas: "todos", otras: "otros", otra: "otro", varias: "varios" };
const RESIDUAL = new Set(["ninguno", "ninguna", "todos", "todas", "todo", "otros", "otras", "otro", "otra", "varios", "varias",
  "no sabe", "no contesta", "ns", "nc", "ns/nc", "en blanco", "blanco", "nulo"]);
const isBare = (l) => RESIDUAL.has(fold(l).trim());
export function answerLabel(ind, key, label) {
  const l = String(label ?? key ?? "").trim();
  const f = fold(l).trim();
  const s = subjectOf(ind);
  const k = BARE_ALIAS[f] || f;
  if (s && BARE[k]) return BARE[k](s);
  if (ind && ind.form && ind.form.type === "partidos") {
    if (f === "en blanco" || f === "blanco") return "Voto en blanco";
    if (f === "nulo") return "Voto nulo";
  }
  return l;
}

// The words for one answer of one series wherever the page prints them:
// never a code ("b_vivienda", "saldo"), and whom it is about when one
// question asks about several ("Pedro Sánchez: mucha confianza").
export function answerText(indicatorId, seriesKey, key, label) {
  const ind = indOf(indicatorId);
  if (!ind) return String(label ?? key ?? "");
  if (ind.kind === "rating" || key === "mean") return String(label ?? "");
  let l = String(label ?? "");
  if (key === "saldo") l = saldoWordsById(indicatorId).short;
  else if (!l || l === key) {
    const cat = arr(ind.categories).find((x) => x.key === key);
    const band = arr((ind.form && ind.form.bands) || ind.bands).find((b) => `b_${b.key}` === key);
    l = (cat && cat.label) || (band && band.label) || String(key).replace(/^b_/, "").replace(/_/g, " ");
  }
  l = answerLabel(ind, key, l);
  const who = seriesWho(ind, seriesKey);
  if (who && !fold(l).includes(fold(who))) l = `${who}: ${lowerFirst(l)}`;
  return l;
}

// What a card is about: the answer, or the question of a balance or a mean
// with whom it is about.
export function headOf(it) {
  if (it.unit === "nota") return it.label;
  if (it.unit === "saldo" || it.unit === "media") {
    const who = seriesWho(indOf(it.indicator), it.series);
    return who && !fold(it.title).includes(fold(who)) ? `${it.title}: ${who}` : it.title;
  }
  const l = answerText(it.indicator, it.series, it.key, it.label);
  return isBare(l) ? `${l} (${lowerFirst(it.title)})` : l;
}

// The thing a card is about, to tell two cards of one thing from two things:
// the answer, the person rated, or the question of a balance.
function subjectKey(it) {
  if (it.unit === "nota") return fold(it.label);
  if (it.unit === "saldo" || it.unit === "media") return fold(seriesWho(indOf(it.indicator), it.series) || it.title);
  return fold(answerText(it.indicator, it.series, it.key, it.label));
}

// The change a card shows: between the ends of the fitted line held within its scale.
export function shownChange(it) {
  if (it.fit_from == null || it.fit_to == null) return it.change;
  const a = clampV(it, it.fit_from), b = clampV(it, it.fit_to);
  return a === it.fit_from && b === it.fit_to ? it.change : b - a;
}

// The end of the newest wave of each survey (the build dates a wave by its end).
let LATEST = null;
function latestEnd(series) {
  if (!LATEST || LATEST.meta !== state.meta) {
    const m = new Map();
    for (const w of waveIndex().values()) if (w.microdata !== false && w.endDate && (!m.has(w.series) || w.endDate > m.get(w.series))) m.set(w.series, w.endDate);
    LATEST = { meta: state.meta, m };
  }
  return LATEST.m.get(series);
}
// The newest wave of the surveys a trend reads (the Barómetro, the CIS, or both).
function sourceLatest(it) {
  const waves = waveIndex();
  const series = new Set(arr(it.points).filter((p) => p[4]).map((p) => waves.get(p[0])).filter(Boolean).map((w) => w.series));
  return d3.max([...series], latestEnd);
}
// A series last asked more than six months before the newest wave of its survey has no last year to compare.
export function isCurrent(it) {
  const to = waveIndex().get(it.to), last = sourceLatest(it);
  return !to || !last || last - to.endDate <= YEAR / 2;
}

// The two years a card of the last year compares: their waves and the date between them.
function yearWindows(it) {
  const waves = waveIndex();
  const from = waves.get(it.from), to = waves.get(it.to);
  const last = sourceLatest(it);
  const split = it.split ? new Date(`${it.split}T12:00:00`) : last ? new Date(last.getTime() - 365 * DAY) : null;
  if (!from || !to || !split) return null;
  const used = arr(it.points).filter((p) => p[4]).map((p) => waves.get(p[0]))
    .filter((w) => w && w.endDate >= from.endDate && w.endDate <= to.endDate).sort((a, b) => a.endDate - b.endDate);
  const before = used.filter((w) => w.endDate <= split), now = used.filter((w) => w.endDate > split);
  const pick = (id, fallback) => (id && waves.get(id)) || fallback;
  return { split, a0: from, a1: pick(it.before_to, before[before.length - 1] || from), b0: pick(it.now_from, now[0] || to), b1: to };
}

// "sep 2024", the month a wave is named after.
const monthShort = (w) => { const s = waveMonth(w); const m = /^(\p{L}+) de (\d{4})$/u.exec(s); return m ? `${m[1].slice(0, 3)} ${m[2]}` : s; };
const monthSpan = (a, b) => (monthShort(a) === monthShort(b) ? monthShort(a) : `${monthShort(a)}–${monthShort(b)}`);

export function trendLink(it) {
  if (it.unit === "nota") return `#/indicadores/${it.indicator}?vista=lineas&ver=${it.series}`;
  if (it.unit === "saldo") return `#/indicadores/${it.indicator}`;
  return `#/indicadores/${it.indicator}${it.key && it.key !== "mean" ? `?ver=${it.key}` : ""}`;
}

// The fitted line from one end of the window to the other, held within the
// scale: flat where it would leave it. A build that held the ends already
// gives the slope to find where the line meets the bound.
function fitPoints(it, t0, t1) {
  const b = BOUNDS[it.unit];
  let f0 = it.fit_from, f1 = it.fit_to;
  const at = (v) => b && (v <= b[0] || v >= b[1]);
  const yrs = (t1 - t0) / YEAR;
  if (it.slope != null && yrs > 0) {
    if (at(f0) && !at(f1)) f0 = f1 - it.slope * yrs;
    else if (at(f1) && !at(f0)) f1 = f0 + it.slope * yrs;
  }
  const ts = [t0, t1];
  if (b && f1 !== f0) for (const v of b) { const s = (v - f0) / (f1 - f0); if (s > 0 && s < 1) ts.push(t0 + s * (t1 - t0)); }
  return ts.sort((p, q) => p - q).map((t) => [t, clampV(it, f0 + ((f1 - f0) * (t - t0)) / (t1 - t0 || 1))]);
}

// The series of a card, `wpx` pixels wide: text and dots keep their size on
// wide cards (they grow at most a fifth).
function spark(it, horizon, up, wpx) {
  const waves = waveIndex();
  const all = arr(it.points).map((p) => ({ w: waves.get(p[0]), v: p[1], lo: p[2], hi: p[3], firm: p[4] })).filter((p) => p.w && p.v != null).sort((a, b) => a.w.date - b.w.date);
  if (!all.length) return null;
  const s = Math.max(1, Math.min(1.2, wpx / 420));
  const width = wpx / s, height = SPARK_H / s, m = { t: 8, r: 8, b: 18, l: 8 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const fromW = waves.get(it.from), toW = waves.get(it.to);
  const w0 = +(fromW ? fromW.date : all[0].w.date), w1 = +(toW ? toW.date : all[all.length - 1].w.date);
  let pts = all.filter((p) => +p.w.date >= w0 - CONTEXT_YEARS * YEAR);
  if (!pts.length) pts = all;
  const x0 = Math.min(w0, +pts[0].w.date), x1 = Math.max(w1, +pts[pts.length - 1].w.date);
  const x = d3.scaleTime().domain([new Date(x0), new Date(x1)]).range([0, iw]);
  const win = horizon === "medio" && it.before != null && it.now != null ? yearWindows(it) : null;
  const fit = !win && it.fit_from != null && it.fit_to != null && fromW && toW ? fitPoints(it, w0, w1) : null;
  const levels = [...pts.flatMap((p) => [p.lo ?? p.v, p.hi ?? p.v]), ...(fit ? fit.map((q) => q[1]) : []), ...(win ? [it.before, it.now] : [])].filter((v) => v != null);
  const lo = d3.min(levels), hi = d3.max(levels);
  const pad = (hi - lo) * 0.08 || 1;
  const y = d3.scaleLinear().domain([lo - pad, hi + pad]).range([ih, 0]);
  const inWin = (p) => fromW && toW && +p.w.date >= w0 && +p.w.date <= w1 && p.firm;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", wpx).attr("height", SPARK_H)
    .attr("class", `tr-spark ${up ? "up" : "down"}`).attr("role", "img")
    .attr("aria-label", `${headOf(it)}: serie de ${pts.length} oleadas, de ${monthShort(pts[0].w)} a ${monthShort(pts[pts.length - 1].w)}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  if (fromW && toW) g.append("rect").attr("class", "tr-win").attr("x", x(w0) - 4).attr("width", Math.max(8, x(w1) - x(w0) + 8)).attr("y", 0).attr("height", ih).attr("rx", 4);
  // Two waves far apart (the CIS asked some questions in the 1980s and again in 2022) are not joined.
  const seq = [];
  pts.forEach((p, i) => { if (i && p.w.date - pts[i - 1].w.date > GAP_YEARS * YEAR) seq.push(null); seq.push(p); });
  const on = (p) => p != null;
  g.append("path").attr("class", "tr-band").attr("d", d3.area().defined(on).x((p) => x(p.w.date)).y0((p) => y(p.lo ?? p.v)).y1((p) => y(p.hi ?? p.v))(seq));
  g.append("path").attr("class", "tr-line").attr("d", d3.line().defined(on).x((p) => x(p.w.date)).y((p) => y(p.v))(seq));
  if (win) {
    g.append("line").attr("class", "tr-fit").attr("x1", x(win.a0.date)).attr("x2", x(win.split)).attr("y1", y(it.before)).attr("y2", y(it.before));
    g.append("line").attr("class", "tr-fit").attr("x1", x(win.split)).attr("x2", x(win.b1.date)).attr("y1", y(it.now)).attr("y2", y(it.now));
  } else if (fit) {
    g.append("path").attr("class", "tr-fit").attr("fill", "none").attr("stroke-linejoin", "round").attr("d", d3.line().x((q) => x(new Date(q[0]))).y((q) => y(q[1]))(fit));
  }
  // Monthly CIS waves are many: smaller dots where they crowd.
  const r = Math.max(0.55, Math.min(1, iw / Math.max(1, pts.length) / 10));
  g.selectAll("circle").data(pts).join("circle").attr("class", (p) => `tr-pt${inWin(p) ? " in" : ""}${p.firm ? "" : " other"}`)
    .attr("cx", (p) => x(p.w.date)).attr("cy", (p) => y(p.v)).attr("r", (p) => (inWin(p) ? 3.2 : 2.2) * r).style("stroke-width", r < 1 ? `${(1.2 * r).toFixed(2)}px` : null)
    .on("pointermove", (ev, p) => showTip(ev.clientX, ev.clientY, headOf(it), `${it.series === "conjunto" ? `Índice conjunto en ${p.w.label}` : waveName(p.w)}${p.firm ? "" : " (otra empresa de campo)"}`, [{ colour: "transparent", value: val(it.unit)(p.v), label: "" }]))
    .on("pointerleave", hideTip);
  // A year every 1, 2, 5 or 10, by the span drawn; half as many on a phone.
  const span = (x1 - x0) / YEAR;
  let step = span <= 7 ? 1 : span <= 15 ? 2 : span <= 35 ? 5 : 10;
  if ((window.innerWidth || 1280) < 640) step *= 2;
  const years = d3.timeYear.range(d3.timeYear.ceil(new Date(x0)), new Date(x1)).filter((d) => d.getFullYear() % step === 0 && x(d) > 6 && x(d) < iw - 6);
  g.selectAll("text.tr-yr").data(years).join("text").attr("class", "tr-yr").attr("x", (d) => x(d)).attr("y", ih + 14).attr("text-anchor", "middle").text((d) => `’${String(d.getFullYear()).slice(2)}`);
  return svg.node();
}

// A spark drawn at the width of its card, once the card has one (and again
// if it changes): one observer for every spark of the page.
let RO = null;
const DRAWN = new WeakMap();
function sparkBox(it, horizon, up) {
  const box = el("div", { class: "tr-spark-box", style: `display:flow-root;height:${SPARK_H + 8}px` });
  const draw = (w) => box.replaceChildren(spark(it, horizon, up, w));
  if (typeof ResizeObserver !== "function") { draw(340); return box; }
  DRAWN.set(box, { draw, w: 0 });
  RO = RO || new ResizeObserver((entries) => {
    for (const e of entries) {
      const b = e.target, d = DRAWN.get(b);
      if (!b.isConnected || !d) { RO.unobserve(b); continue; }
      const w = Math.round(e.contentRect.width);
      if (w > 40 && Math.abs(w - d.w) >= 4) { d.w = w; d.draw(w); }
    }
  });
  RO.observe(box);
  return box;
}

// Which survey a trend reads: both (the joint index) or the CIS alone.
function sourceTag(it) {
  const ind = indOf(it.indicator);
  if (it.series === "conjunto") return el("span", { class: "src-tag", text: "Barómetro Andaluz y CIS" });
  if (ind && ind.source === "cis") return el("span", { class: "src-tag cis", text: "CIS" });
  return null;
}

export function trendCard(it, horizon, latest) {
  const waves = waveIndex();
  const change = shownChange(it);
  const up = change > 0;
  const fromW = waves.get(it.from), toW = waves.get(it.to);
  const win = horizon === "medio" && it.before != null ? yearWindows(it) : null;
  const sub = horizon === "medio" && it.before != null
    ? `${val(it.unit)(it.before)} → ${val(it.unit)(it.now)}: ${win ? `medias de ${monthSpan(win.a0, win.a1)} y de ${monthSpan(win.b0, win.b1)}` : "media del año anterior y del último"}`
    : `${val(it.unit)(clampV(it, it.fit_from))} → ${val(it.unit)(clampV(it, it.fit_to))}: tendencia de ${fromW ? monthShort(fromW) : it.from} a ${toW ? monthShort(toW) : it.to}`;
  return el("a", { class: `tr-card ${up ? "up" : "down"}`, href: trendLink(it) },
    el("div", { class: "tr-top" },
      el("div", { class: "tr-names" }, sourceTag(it), el("span", { class: "tr-what", text: what(it) }), el("strong", { class: "tr-head", text: headOf(it) })),
      el("div", { class: "tr-big" }, el("strong", { text: chg(it.unit)(change) }), el("span", { text: it.unit === "nota" || it.unit === "media" ? "puntos de nota" : "puntos" }))),
    sparkBox(it, horizon, up),
    el("p", { class: "tr-sub", text: sub }));
}

// The answers a theme band or a party bloc groups (null when the band is unknown).
function bandMembers(it) {
  const ind = indOf(it.indicator);
  const b = arr(ind && ((ind.form && ind.form.bands) || ind.bands)).find((x) => `b_${x.key}` === it.key);
  return b ? arr(b.keys) : null;
}
const sizeOf = (it, min) => Math.abs(shownChange(it)) / (min[it.unit] || 1);

// One card per thing that moves. A theme band gives way to the answers it
// groups when one of them is listed too; the same answer of several
// questions (housing as Spain's and as Andalusia's problem, Vox as the party
// closest and as the one that would best solve the problems) is shown once,
// where it moves most. `skip` leaves out what another block of the page
// shows: answers or questions by their words, or whole indicators by their id.
export function dedupeTrends(items, skip = [], minChange = MIN_CHANGE) {
  const skipped = new Set(arr(skip).map((s) => fold(s).trim()));
  const listed = new Map();
  for (const it of items) if (!isBand(it)) { if (!listed.has(it.indicator)) listed.set(it.indicator, new Set()); listed.get(it.indicator).add(it.key); }
  const ordered = items.slice().sort((a, b) => sizeOf(b, minChange) - sizeOf(a, minChange));
  const seen = new Set(), keep = new Set();
  for (const it of ordered) {
    if (skipped.has(fold(it.indicator))) continue;
    if (isBand(it)) {
      const mine = listed.get(it.indicator), members = bandMembers(it);
      if (mine && (members ? members.some((k) => mine.has(k)) : true)) continue;
    }
    const name = subjectKey(it);
    if ([name, name.replace(/ y empleo$/, ""), fold(it.title), fold(`${it.indicator}:${it.key}`)].some((n) => skipped.has(n))) continue;
    const k = `${name}|${Math.sign(shownChange(it))}`;
    if (seen.has(k)) continue;
    seen.add(k);
    keep.add(it);
  }
  return ordered.filter((it) => keep.has(it));
}

// The cards of a board, as many as it shows (the tabs count these).
export function boardItems(h, skip = [], minChange = MIN_CHANGE) {
  let items = arr(h && h.items);
  if (h && h.id === "medio") items = items.filter(isCurrent);
  // A fitted line held within its scale can move less than the minimum.
  items = items.filter((it) => Math.abs(shownChange(it)) >= (minChange[it.unit] ?? 0) - 0.005);
  return dedupeTrends(items, skip, minChange);
}

// Rising on one side, falling on the other.
export function trendBoard(host, h, latest, { limit = 6, skip = [], minChange = MIN_CHANGE } = {}) {
  const items = boardItems(h, skip, minChange || MIN_CHANGE);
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
  const ups = items.filter((it) => shownChange(it) > 0), downs = items.filter((it) => shownChange(it) < 0);
  host.replaceChildren(el("div", { class: "tr-board" }, ups.length ? col(ups, "up", "Sube") : null, downs.length ? col(downs, "down", "Baja") : null));
}
