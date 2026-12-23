// The front page: the last Barómetro at a glance, what moved beyond sampling
// error since the wave before, the long series of vote intention with the
// elections, the map of provinces, and the way into every topic.
import { d3, el, $, state, cssVar, f1, f2, fInt, fSigned1, fSigned2, fMonthYear, waveMonth, arr, loadInd, loadBy, waveIndex, waveName, fieldwork, barometers, setTitle, familiesByContinuity } from "../lib/core.js";
import { paint, colourFor, NEUTRAL, MAIN_PARTIES } from "../lib/colours.js";
import { bars } from "../lib/bars.js";
import { leaderScatter } from "../lib/scatter.js";
import { lineChart } from "../lib/linechart.js";
import { provinceMap, PROVINCES, mapDomain } from "../lib/map.js";
import { eventsToggle } from "../lib/ui.js";
import { moversBlock } from "./changes.js";

const CARDS = [
  { ind: "intencion_voto", title: "Intención directa de voto", note: "Sin estimación de voto.", top: 8, exclude: NEUTRAL },
  { ind: "valoracion_lideres", title: "Conocer y valorar a los líderes", note: "Nota media entre quienes los conocen.", rating: true, scatter: true },
  { ind: "problema_andalucia", title: "El principal problema de Andalucía", note: "Respuesta espontánea, agrupada por temas.", top: 6, exclude: ["ns", "nc", "otros", "ninguno"] },
  { ind: "economia_personal_futuro", title: "Su economía personal dentro de un año", note: "", top: 5, ordinal: true },
];

const latestOf = (ind) => {
  const waves = waveIndex();
  return arr(ind.waves).filter((w) => waves.get(w)).sort((a, b) => waves.get(a).i - waves.get(b).i).pop();
};

async function card(host, cfg) {
  const ind = state.meta.indicators.find((i) => i.id === cfg.ind);
  if (!ind) { host.remove(); return; }
  const data = await loadInd(ind.id);
  const waves = waveIndex();
  const last = latestOf(ind);
  let rows = [];
  let prev = null;
  if (cfg.scatter) {
    const pts = [];
    for (const [k, s] of (ind.series || []).entries()) {
      const e = (data.series[s.key] || {})[last];
      if (!e || !e.v.mean || !e.v.know) continue;
      prev = prev || e.prev;
      pts.push({ key: s.key, label: s.label, colour: colourFor(s.party || s.key, k, "party"), know: e.v.know, mean: e.v.mean, n: e.n, nk: e.nk, prev: null });
    }
    const lw = waves.get(last);
    const holder = el("div", { class: "card-chart" });
    host.replaceChildren(
      el("h3", {}, el("a", { href: `#/indicadores/${ind.id}`, text: cfg.title })),
      el("p", { class: "card-sub", text: `${lw.label} · ${cfg.note}` }),
      holder,
      el("a", { class: "more", href: `#/indicadores/${ind.id}`, text: "Ver cada oleada" }));
    const ys = pts.flatMap((p) => [p.mean[1], p.mean[2]]);
    leaderScatter(holder, pts, { wave: last, title: cfg.title, xDomain: [0, 100], yDomain: [Math.floor(Math.min(...ys)) - 0.5, Math.ceil(Math.max(...ys)) + 0.5], height: 300 });
    return;
  }
  if (cfg.rating) {
    for (const [k, s] of (ind.series || []).entries()) {
      const e = (data.series[s.key] || {})[last];
      if (!e || !e.v.mean) continue;
      prev = prev || e.prev;
      rows.push({ key: s.key, label: s.label, colour: colourFor(s.party || s.key, k, "party"), v: e.v.mean, d: e.d && e.d.mean });
    }
    rows.sort((a, b) => b.v[0] - a.v[0]);
  } else {
    const e = (data.series[(ind.series || [])[0].key] || {})[last];
    if (!e) { host.remove(); return; }
    prev = e.prev;
    const cats = paint(ind.categories || []);
    rows = cats.filter((c) => e.v[c.key] && !(cfg.exclude || []).includes(c.key))
      .map((c) => ({ key: c.key, label: c.label, colour: c.colour, v: e.v[c.key], d: e.d && e.d[c.key] }))
      .sort((a, b) => (cfg.ordinal ? 0 : b.v[0] - a.v[0])).slice(0, cfg.top || 8);
  }
  const lw = waves.get(last), pw = prev ? waves.get(prev) : null;
  const holder = el("div", { class: "card-chart" });
  host.replaceChildren(
    el("h3", {}, el("a", { href: `#/indicadores/${ind.id}`, text: cfg.title })),
    el("p", { class: "card-sub", text: `${lw.label}${pw ? ` · cambio desde ${pw.label}` : ""}` }),
    holder,
    el("a", { class: "more", href: `#/indicadores/${ind.id}`, text: "Ver la serie completa" }));
  const quiet = !!ind.middle || (pw && lw && pw.firm !== lw.firm);
  for (const r of rows) if (quiet) r.quiet = true;
  bars(holder, rows, { mean: !!cfg.rating, max: cfg.rating ? 10 : null, title: cfg.title, prevLabel: pw ? pw.label : "", waveLabel: waveName(lw), noise: (state.meta.noise && state.meta.noise.factor) || 1 });
}

// The big series: the longest and richest questions, one per big topic,
// each drawn small with its latest figure.
const BIG = [
  { ind: "intencion_voto", title: "Intención de voto", top: 4, parties: true },
  { ind: "simpatia_partido", title: "Partido más cercano", top: 4, parties: true },
  { ind: "gestion_moreno", title: "Gestión de Juanma Moreno", key: "saldo", unit: "saldo de buenas menos malas" },
  { ind: "valoracion_lideres", title: "Valoración de los líderes", rating: true, top: 4 },
  { ind: "problema_andalucia", title: "Principal problema de Andalucía", top: 3, exclude: ["ns", "nc", "otros", "ninguno", "ningun_problema"] },
  { ind: "economia_personal_futuro", title: "Su economía dentro de un año", key: "saldo", unit: "saldo de mejor menos peor" },
  { ind: "ingresos_hogar", title: "Cómo llega el hogar a fin de mes", key: "saldo", unit: "saldo de bien menos con dificultades" },
  { ind: "ideologia_media", title: "Ideología media", key: "mean", unit: "de 1 (izquierda) a 10 (derecha)" },
];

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

async function bigCard(host, cfg) {
  const ind = state.meta.indicators.find((i) => i.id === cfg.ind);
  if (!ind) { host.remove(); return; }
  const data = await loadInd(ind.id);
  const waves = waveIndex();
  const pts = (byWave, key) => Object.entries(byWave || {}).map(([w, e]) => ({ w: waves.get(w), e })).filter((o) => o.w && o.w.series === "barometro" && o.e && o.e.v && o.e.v[key])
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
    el("div", { class: "big-head" }, el("h3", { text: cfg.title }), single ? el("strong", { class: "big-num", text: fmt(lastP.v) }) : null),
    el("p", { class: "big-sub", text: single ? `${cfg.unit} · ${lastP.label}` : `${lastP.label} · ${nWaves} oleadas` }),
    miniLines(series, { single, fmt, width: Math.max(240, (host.clientWidth || 300) - 28) })));
}

async function featured(host) {
  const ind = state.meta.indicators.find((i) => i.id === "intencion_voto");
  if (!ind) { host.remove(); return; }
  const data = await loadInd(ind.id);
  const waves = waveIndex();
  const cats = paint(ind.categories || []).filter((c) => MAIN_PARTIES.includes(c.key));
  const series = cats.map((c) => ({ ...c, points: Object.entries(data.series.main || {}).filter(([w, e]) => waves.get(w) && e.v[c.key])
    .map(([w, e]) => ({ wave: w, date: waves.get(w).date, v: e.v[c.key][0], lo: e.v[c.key][1], hi: e.v[c.key][2], n: e.n, d: e.d && e.d[c.key], prev: e.prev })) }))
    .filter((s) => s.points.length);
  const holder = el("div");
  const redraw = () => lineChart(holder, { series, unit: "% de entrevistados", breaks: arr(ind.breaks), title: "Intención directa de voto en las elecciones andaluzas", exportName: "intencion_voto", height: 420 });
  host.replaceChildren(
    el("div", { class: "section-head" },
      el("div", {}, el("h2", { text: "La intención de voto, desde 2019" }),
        el("p", { class: "sub", text: "Porcentaje de entrevistados que dicen que votarían a cada partido en unas elecciones andaluzas (respuesta directa, sin estimación de voto), con su intervalo de confianza del 95\u00a0%. Las líneas verticales discontinuas marcan las elecciones y el estado de alarma; los números en círculo, los cambios de la pregunta." })),
      eventsToggle(() => { redraw(); })),
    holder,
    el("p", { class: "hint" }, "Los números en círculo señalan cambios de la pregunta o de sus categorías; se explican en ", el("a", { href: "#/indicadores/intencion_voto", text: "la ficha del indicador" }), "."));
  redraw();
}

async function mapTeaser(host) {
  const ind = state.meta.indicators.find((i) => i.id === "valoracion_lideres");
  if (!ind || !state.geo) { host.remove(); return; }
  const data = await loadBy(ind.id);
  const waves = waveIndex();
  const s = (ind.series || []).find((x) => x.key === "juanma_moreno") || ind.series[0];
  const byWave = data.series[s.key] || {};
  const avail = Object.keys(byWave).filter((w) => waves.get(w) && byWave[w].by && byWave[w].by.desg_provincia).sort((a, b) => waves.get(a).i - waves.get(b).i);
  if (!avail.length) { host.remove(); return; }
  const last = avail[avail.length - 1];
  const values = {};
  for (const p of PROVINCES) { const e = byWave[last].by.desg_provincia[p.key]; if (e && e.v.mean) values[p.key] = { v: e.v.mean, n: e.n, cls: e.cls ? e.cls.mean : null }; }
  const all = avail.flatMap((w) => PROVINCES.map((p) => byWave[w].by.desg_provincia[p.key]).filter((e) => e && e.v.mean).map((e) => e.v.mean[0]));
  const holder = el("div");
  host.replaceChildren(
    el("h2", { text: `${s.label}, provincia a provincia` }),
    el("p", { class: "sub", text: `Valoración media de 1 a 10, ${waveMonth(waves.get(last))}. En color, las provincias que se separan claramente del resto.` }),
    holder,
    el("a", { class: "more", href: `#/indicadores/valoracion_lideres?vista=mapa&cat=${s.key}`, text: "Explorar las provincias en cada oleada (o pulsa una provincia)" }));
  provinceMap(holder, { values, colour: colourFor(s.party || "pp", 0, "party"), mean: true, classes: true, domain: mapDomain(all, true), title: `Valoración de ${s.label}`, unit: "media de 1 a 10", waveLabel: waveName(waves.get(last)),
    onPick: (k) => { location.hash = `#/indicadores/valoracion_lideres?vista=mapa&cat=${s.key}&prov=${k}`; } });
}

function topics(host) {
  const meta = state.meta;
  const byId = new Map(meta.indicators.map((i) => [i.id, i]));
  host.replaceChildren(
    el("h2", { text: "Explora por temas" }),
    el("div", { class: "topic-grid" }, familiesByContinuity().map(({ f, items, max }) => {
      return el("a", { class: "topic", href: `#/indicadores/${items[0].id}` },
        el("span", { class: "t", text: f.title }),
        el("span", { class: "n", text: `${items.length} ${items.length === 1 ? "indicador" : "indicadores"} · hasta ${max} oleadas` }),
        el("span", { class: "list", text: items.slice(0, 4).map((i) => i.title).join(" · ") + (items.length > 4 ? " …" : "") }));
    }),
    el("a", { class: "topic alt", href: "#/explorador" }, el("span", { class: "t", text: "Todas las preguntas repetidas" }), el("span", { class: "n", text: `${meta.explorer.length} preguntas en tres o más Barómetros` }), el("span", { class: "list", text: "Agrupadas automáticamente, con la redacción de cada oleada." })),
    el("a", { class: "topic alt", href: "#/cobertura" }, el("span", { class: "t", text: "Qué se preguntó y cuándo" }), el("span", { class: "n", text: "La matriz de preguntas y oleadas" }), el("span", { class: "list", text: "Para encontrar series largas y huecos." })),
    el("a", { class: "topic alt", href: "#/oleadas" }, el("span", { class: "t", text: "Las oleadas" }), el("span", { class: "n", text: "Fechas, muestras y ponderación" }), el("span", { class: "list", text: "Con las elecciones en la misma cronología." }))));
}

// One tile per Barómetro, the latest in albero: the series at a glance.
function waveTiles(list) {
  const per = Math.ceil(list.length / 2), s = 17, gap = 5;
  const w = per * (s + gap) - gap, h = 2 * (s + gap) - gap;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", w).attr("height", h).attr("class", "wave-tiles")
    .attr("role", "img").attr("aria-label", `${list.length} Barómetros, de ${list[0].label} a ${list[list.length - 1].label}`);
  list.forEach((wv, i) => {
    const last = i === list.length - 1;
    const g = svg.append("a").attr("href", "#/oleadas").append("g").attr("transform", `translate(${(i % per) * (s + gap)},${Math.floor(i / per) * (s + gap)})`).attr("class", `wt${last ? " last" : ""}`);
    g.append("title").text(`Barómetro de ${wv.label}${wv.n ? ` · ${fInt(wv.n)} entrevistas` : ""}`);
    g.append("rect").attr("width", s).attr("height", s).attr("rx", 3);
    g.append("rect").attr("class", "st").attr("x", s * 0.3).attr("y", s * 0.3).attr("width", s * 0.4).attr("height", s * 0.4);
    g.append("rect").attr("class", "st").attr("x", s * 0.3).attr("y", s * 0.3).attr("width", s * 0.4).attr("height", s * 0.4).attr("transform", `rotate(45 ${s / 2} ${s / 2})`);
  });
  return el("div", { class: "tiles-wrap" }, svg.node(), el("p", { class: "tiles-cap", text: `${list.length} Barómetros desde ${list[0].label}` }));
}

export async function renderOverview(token) {
  setTitle("");
  const host = $("#overview");
  const meta = state.meta;
  const bars_ = barometers();
  const lw = bars_[bars_.length - 1];
  const c = meta.checks || {};
  const comparable = (c.reproducida || 0) + (c.documentada || 0) + (c.difiere || 0);
  const cardsHost = el("div", { class: "cards" }, CARDS.map(() => el("article", { class: "card loading" })));
  const moversHost = el("section", { class: "block" });
  const bigHost = el("div", { class: "big-grid" }, BIG.map(() => el("article", { class: "big-card loading" })));
  const mapHost = el("section", { class: "block map-teaser" });
  const topicsHost = el("section", { class: "block" });
  host.replaceChildren(
    el("section", { class: "hero" },
      el("div", { class: "hero-text" },
        el("p", { class: "eyebrow", text: "Panel independiente · Datos del Barómetro Andaluz (Fundación CENTRA)" }),
        el("h2", { class: "hero-title" }, "Lo que piensa Andalucía, ", el("span", { class: "accent", text: "oleada a oleada" })),
        el("p", { class: "lede", text: `La opinión de los andaluces desde 2019, en gráficos: ${bars_.length} Barómetros y ${fInt(d3.sum(meta.waves, (w) => w.n || 0))} entrevistas.` }),
        el("p", { class: "trust" }, el("strong", { text: "Cifras comprobadas" }), " con las tablas del CENTRA. ", el("a", { href: "#/metodo", text: "Cómo" }))),
      el("div", { class: "hero-latest" },
        waveTiles(bars_),
        el("p", { class: "eyebrow", text: "Última oleada" }),
        el("p", { class: "big", text: lw.label }),
        el("p", { class: "sub", text: `Trabajo de campo: ${fieldwork(lw)}` }),
        el("p", { class: "sub", text: `${fInt(lw.n)} entrevistas telefónicas` }),
        el("button", { type: "button", class: "search-cta", onclick: () => import("../lib/palette.js").then((m) => m.openPalette()) }, "Buscar un indicador o una pregunta", el("kbd", { text: "/" })))),
    el("section", { class: "block" },
      el("h2", { text: "Las grandes series" }),
      el("p", { class: "sub", text: "Las preguntas que más se repiten, una por gran tema. Pulsa para verlas enteras." }),
      bigHost),
    moversHost,
    el("section", { class: "block" },
      el("h2", { text: `${waveName(lw)}, en cuatro preguntas` }),
      cardsHost),
    mapHost, topicsHost);
  topics(topicsHost);
  moversBlock(moversHost);
  await Promise.all([
    ...BIG.map((cfg, k) => bigCard(bigHost.children[k], cfg).then(() => bigHost.children[k] && bigHost.children[k].classList.remove("loading")).catch((e) => console.error(e))),
    ...CARDS.map((cfg, k) => card(cardsHost.children[k], cfg).then(() => cardsHost.children[k] && cardsHost.children[k].classList.remove("loading")).catch((e) => console.error(e))),
    mapTeaser(mapHost).catch((e) => console.error(e)),
  ]);
}
