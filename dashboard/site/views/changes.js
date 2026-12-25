// What moved in the last Barómetro: the changes that pass the
// Benjamini-Hochberg correction, each with its 95% interval, grouped by the
// wave they are compared with; and, on their own page, every comparison.
import { d3, el, $, state, f1, f2, fInt, fSigned1, fSigned2, fMonthYear, waveMonth, arr, getJSON, waveIndex, waveName, download, setTitle } from "../lib/core.js";
import { colourFor, paint } from "../lib/colours.js";
import { waffle, reasonBars, noiseHistogram, forest, changeCards, isSig } from "../lib/explain.js";
import { trendBoard, boardItems, answerText } from "../lib/trends.js";
import { moreInfo } from "../lib/ui.js";

let TRENDS = null;
const loadTrends = async () => (TRENDS = TRENDS || (await getJSON("data/tendencias.json").catch(() => null)));

let ALL = null;
const loadAll = async () => (ALL = ALL || (await getJSON("data/cambios.json")));

// The comparisons of the last survey as the page shows them: answer by
// answer (a theme band or a party bloc, "b_...", sums answers that are
// compared one by one), each with its words, never its code.
const isBand = (c) => String(c.key || "").startsWith("b_");
const shown = (list) => arr(list).filter((c) => !isBand(c)).map((c) => ({ ...c, label: answerText(c.indicator, c.series, c.key, c.label) }));

function seriesColour(it) {
  const ind = state.meta.indicators.find((i) => i.id === it.indicator);
  if (!ind) return colourFor("x", 0);
  if (ind.kind === "rating") {
    const s = (ind.series || []).find((x) => x.key === it.series);
    return colourFor((s && s.party) || "x", 0, "party");
  }
  const c = paint(ind.categories || []).find((x) => x.key === it.key);
  return c ? c.colour : colourFor("x", 0);
}

const isMean = (it) => it.mean;
const link = (it) => {
  const ind = state.meta.indicators.find((i) => i.id === it.indicator);
  if (ind && ind.kind === "rating") return `#/indicadores/${it.indicator}?vista=lineas&ver=${it.series}${it.key === "know" ? "&medida=know" : ""}`;
  return `#/indicadores/${it.indicator}${it.key && it.key !== "mean" ? `?ver=${it.key}` : ""}`;
};

// One row per change: the answer and its question, the two values, the
// change with its 95% interval on a symmetric axis, and the change in figures.
const lo = (i) => i.lo_noise ?? i.lo, hi = (i) => i.hi_noise ?? i.hi;
// One scale for every block of a page, per unit (points of a share, points of a 1-10 mean).
export function spansOf(items) {
  const axis = (list, unit) => (list.length ? Math.max(unit, Math.ceil(d3.max(list, (i) => Math.max(Math.abs(lo(i)), Math.abs(hi(i)))) / unit) * unit) : unit);
  return { shares: axis(items.filter((i) => !isMean(i)), 5), means: axis(items.filter(isMean), 0.5) };
}
export function intervalRows(items, { compact = false, spans = null } = {}) {
  const sp = spans || spansOf(items);
  const spanS = sp.shares, spanM = sp.means;
  const list = el("ol", { class: "movers" });
  for (const it of items) {
    const mean = isMean(it);
    const span = mean ? spanM : spanS;
    const w = compact ? 120 : 170, h = 22;
    const x = d3.scaleLinear().domain([-span, span]).range([6, w - 6]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", w).attr("height", h).attr("class", "mover-bar").attr("aria-hidden", "true");
    svg.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 2).attr("y2", h - 2);
    // Thin: the interval with the usual wave-to-wave noise (the test); thick: sampling error alone.
    svg.append("line").attr("class", "whisker noise").attr("x1", x(lo(it))).attr("x2", x(hi(it))).attr("y1", h / 2).attr("y2", h / 2).attr("stroke", seriesColour(it));
    svg.append("line").attr("class", "whisker").attr("x1", x(it.lo)).attr("x2", x(it.hi)).attr("y1", h / 2).attr("y2", h / 2).attr("stroke", seriesColour(it));
    svg.append("circle").attr("cx", x(it.diff)).attr("cy", h / 2).attr("r", 4.5).attr("fill", seriesColour(it)).attr("class", "dot");
    const fmt = mean ? f2 : (v) => `${f1(v)}\u00a0%`;
    const sfmt = mean ? fSigned2 : fSigned1;
    const wv = waveIndex().get(it.prev);
    list.append(el("li", {}, el("a", { href: link(it) },
      el("span", { class: "m-label" }, el("strong", { text: it.label }), el("span", { class: "m-ind", text: it.title }),
        el("span", { class: "m-ci", text: `${fmt(it.before)} → ${fmt(it.now)}; intervalo del 95\u00a0%: ${sfmt(lo(it))} a ${sfmt(hi(it))}` })),
      el("span", { class: "m-vals", text: `${fmt(it.before)} → ${fmt(it.now)}` }),
      svg.node(),
      el("span", { class: "m-diff", title: `IC 95\u00a0% con la variación habitual entre oleadas: ${sfmt(lo(it))} a ${sfmt(hi(it))}; solo con el error de muestreo: ${sfmt(it.lo)} a ${sfmt(it.hi)}${mean ? " (puntos de nota)" : " (puntos)"}`, text: sfmt(it.diff) }),
      el("span", { class: "m-tag empty" }))));
  }
  return list;
}

// The front page block: what rises and falls most over the last year.
// The home page shows the long run: what has risen or fallen steadily since the question is asked the same way.
export async function moversBlock(host, { horizon = "largo", limit = 4, skip = [] } = {}) {
  const tr = await loadTrends();
  const h = tr && arr(tr.horizons).find((x) => x.id === horizon);
  if (!h || !arr(h.items).length) { host.remove(); return; }
  const board = el("div");
  // Each card says its own window: the long run starts in a different year for each series.
  host.replaceChildren(
    el("div", { class: "section-head" }, el("div", {}, el("h2", { text: horizon === "largo" ? "La tendencia de fondo" : "Qué está cambiando" }),
      el("p", { class: "sub", text: horizon === "largo" ? "Lo que sube o baja de forma sostenida en los últimos años, sin contar los vaivenes de cada oleada." : "Lo que más sube y más baja en el último año frente al anterior." }))),
    board,
    el("a", { class: "more", href: `#/cambios?plazo=${horizon}`, text: "Ver todas las tendencias" }));
  trendBoard(board, h, tr.latest, { limit, skip, minChange: tr.min_change });
}

export async function renderChanges(token) {
  setTitle("Qué está cambiando");
  const host = $("#changes");
  const ch = state.meta.changes;
  const waves = waveIndex();
  const [all, tr] = await Promise.all([ch ? loadAll() : null, loadTrends()]);
  if (token != null && token !== state.routeToken) return;
  const params = new URLSearchParams((location.hash.split("?")[1]) || "");
  const horizons = tr ? arr(tr.horizons) : [];
  const plazo = ["corto", ...horizons.map((h) => h.id)].includes(params.get("plazo")) ? params.get("plazo") : (horizons.find((h) => h.id === "medio") ? "medio" : "corto");
  const lw = ch ? waves.get(ch.latest) : null;
  const comps = all ? shown(all.comparisons) : [];
  const kept = comps.filter((c) => c.kept);
  const sig = kept.filter((c) => c.q_bh != null && c.q_bh < 0.05);
  const excluded = comps.filter((c) => !c.kept);
  // The CIS: its last barometer against the one before, for its own questions.
  const chCis = state.meta.changes_cis;
  const lwCis = chCis ? waves.get(chCis.latest) : null;
  const compsCis = all ? shown(all.comparisons_cis) : [];
  const sigCis = compsCis.filter((c) => c.kept && c.q_bh != null && c.q_bh < 0.05);
  const keptCis = compsCis.filter((c) => c.kept);
  const byReason = d3.group(excluded, (c) => c.reason);
  // The year and the long run first: they rest on many surveys. The last
  // survey against the one before is one survey, with its noise: last.
  // Each tab counts the cards it shows.
  const minChange = (tr && tr.min_change) || undefined;
  const tabs = [
    ...horizons.map((h) => ({ id: h.id, label: h.id === "medio" ? "Último año" : h.id === "largo" ? "Últimos años" : h.label,
      sub: h.id === "medio" ? "frente al año anterior, oleada a oleada" : "tendencia de fondo, sin los vaivenes de cada oleada", n: boardItems(h, [], minChange).length })),
    lw ? { id: "corto", label: "Última encuesta", sub: "una sola encuesta frente a la anterior: más ruido", n: sig.length + sigCis.length } : null,
  ].filter(Boolean);
  const go = (id) => { location.hash = `#/cambios${id === "medio" ? "" : `?plazo=${id}`}`; };
  const tabBar = el("div", { class: "tr-tabs", role: "tablist", "aria-label": "Plazo" }, tabs.map((t) => el("button", {
    type: "button", role: "tab", "aria-selected": t.id === plazo ? "true" : "false", class: t.id === plazo ? "on" : "", onclick: () => go(t.id) },
    el("span", { class: "t", text: t.label }), el("span", { class: "s", text: t.sub }), el("span", { class: "n", text: `${fInt(t.n)} ${t.n === 1 ? "cambio claro" : "cambios claros"}` }))));
  const body = el("div", { class: "tr-body" });
  const csv = () => {
    const head = ["indicador", "titulo", "serie", "respuesta", "etiqueta", "oleada_anterior", "antes", "ahora", "cambio", "ic95_inf", "ic95_sup", "p", "q_bh", "p_holm", "comparada", "motivo_exclusion", "cifras_comprobadas"];
    const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const lines = [head.join(",")];
    for (const c of comps) lines.push([c.indicator, q(c.title), c.series, c.key, q(c.label), c.prev, c.before, c.now, c.diff, c.lo, c.hi, c.p, c.q_bh ?? "", c.p_holm ?? "", c.kept ? "sí" : "no", q(c.reason || ""), c.checked ? "sí" : "no"].join(","));
    download(`cambios_${ch.latest}.csv`, `\ufeff${lines.join("\n")}`, "text/csv;charset=utf-8");
  };
  const tech = el("div");
  host.replaceChildren(
    el("h2", { text: "Qué está cambiando" }),
    el("p", { class: "lede-sm", text: "Lo que sube y lo que baja en el Barómetro Andaluz y en los barómetros del CIS. Solo aparecen los cambios claros: los que van más allá de lo que las cifras se mueven por azar de una oleada a otra." }),
    tabBar, body,
    moreInfo("Cómo se detectan los cambios",
      el("p", { text: "Última oleada: cada cifra se compara con la última oleada que hizo la misma pregunta, con la misma empresa de campo. Como las cifras del Barómetro se mueven bastante de una oleada a otra aunque nada cambie, el margen de cada comparación se multiplica por esa variación habitual, y se corrige por el número de comparaciones. Se compara respuesta a respuesta: los grandes temas de los problemas y los bloques de partidos suman respuestas que ya se comparan una a una." }),
      el("p", { text: "Último año: la media de las oleadas de los últimos doce meses frente a la de los doce anteriores, con el mismo margen. Una pregunta que no se ha hecho en los últimos seis meses no entra: le falta el último año. Cada tarjeta dice qué oleadas promedia." }),
      el("p", { text: `Tendencia de fondo: si las oleadas posteriores tienden a dar cifras más altas (o más bajas) que las anteriores, con una prueba que no supone una línea recta y da poco peso a una oleada rara (Mann-Kendall); el tamaño es la pendiente mediana entre todas las parejas de oleadas, y la línea no baja de 0 % ni pasa de 100 %. Solo cuentan las oleadas de ${tr ? tr.firm : "COTESA"}, la empresa de campo con más Barómetros, y las posteriores al último cambio de la pregunta, así que cada serie empieza cuando puede: cada tarjeta dice su periodo.` }),
      el("p", { text: "El CIS entra de dos formas. Sus preguntas propias (la economía de España, el líder preferido, el voto en unas generales...) se leen en sus barómetros mensuales, con su propia variación habitual entre oleadas. Donde el CIS y el Barómetro hacen la misma pregunta, la tendencia se lee en las dos encuestas juntas, con las cifras del CIS puestas en la escala del Barómetro (como el índice conjunto de los gráficos) y cada año pesado por la precisión de cada estimación." }),
      el("p", { text: `En los dos plazos largos se corrige por el número de series, y un cambio solo se muestra si además mueve al menos ${tr ? `${tr.min_change.pct} puntos un porcentaje, ${tr.min_change.saldo} un saldo o ${f1(tr.min_change.nota)} una nota` : "unos puntos"}.` })),
    ch ? moreInfo(`Detalles técnicos de la última oleada (${fInt(comps.length)} comparaciones)`, tech) : null);

  if (plazo === "corto") {
    const cards = el("div", { class: "chg-cards" });
    const cardsCis = el("div", { class: "chg-cards" });
    body.replaceChildren(
      el("h3", { class: "chg-src" }, el("span", { class: "src-tag", text: "Barómetro Andaluz" }), `${waveName(lw)} frente a la oleada anterior`),
      sig.length ? cards : el("p", { class: "tr-empty", text: `Ninguna cifra cambia de forma clara en ${waveMonth(lw)} respecto a la oleada anterior.` }),
      el("p", { class: "hint", text: `Se compararon ${fInt(kept.length)} cifras; ${sig.length === 1 ? "una cambia" : `${fInt(sig.length)} cambian`} de forma clara y las demás quedan dentro de lo habitual.` }),
      ...(lwCis ? [
        el("h3", { class: "chg-src" }, el("span", { class: "src-tag cis", text: "CIS" }), `${waveName(lwCis)} frente al anterior, sus entrevistados de Andalucía`),
        sigCis.length ? cardsCis : el("p", { class: "tr-empty", text: `Ninguna cifra del CIS cambia de forma clara en ${waveMonth(lwCis)} respecto al barómetro anterior.` }),
        el("p", { class: "hint", text: `Se compararon ${fInt(keptCis.length)} cifras de las preguntas del CIS, con la variación habitual entre sus barómetros (${f1(chCis.noise || 1)} veces el error de muestreo).` }),
      ] : []));
    if (sig.length) await changeCards(cards, sig, { link, latest: waveMonth(lw) });
    if (sigCis.length) await changeCards(cardsCis, sigCis, { link, latest: waveMonth(lwCis) });
  } else {
    trendBoard(body, horizons.find((h) => h.id === plazo), tr.latest, { minChange });
  }

  if (ch) {
    const waffleHost = el("div"), reasonsHost = el("div"), noiseHost = el("div"), forestShares = el("div"), forestMeans = el("div");
    tech.append(
      el("h3", { text: `Las ${fInt(comps.length)} comparaciones posibles con la oleada anterior` }), waffleHost,
      el("h3", { text: `Por qué se dejaron fuera ${fInt(excluded.length)}` }), reasonsHost,
      state.meta.noise ? el("h3", { text: "Cuánto se mueven las cifras de una oleada a otra" }) : null, noiseHost,
      el("h3", { text: `Las ${fInt(kept.length)} cifras comparadas` }),
      el("p", { class: "hint", text: "El punto es el cambio; la línea fina, su margen con la variación habitual entre oleadas, y la gruesa, solo con el error de muestreo. En color, los que superan la prueba." }),
      forestShares, forestMeans,
      el("div", { class: "actions" }, el("button", { type: "button", onclick: csv, text: "Descargar todas las comparaciones (CSV)" })),
      el("details", { class: "fold" }, el("summary", { text: `Las ${fInt(excluded.length)} excluidas, por motivo` }),
        [...byReason].sort((a, b) => b[1].length - a[1].length).map(([reason, list]) => el("div", { class: "reason" },
          el("h4", { text: `${reason[0].toUpperCase()}${reason.slice(1)} (${fInt(list.length)})` }),
          el("p", { class: "hint", text: [...new Set(list.map((c) => c.title))].join(" · ") })))));
    // Drawn when the box is opened, so that the charts know their width.
    const box = tech.closest("details");
    let drawn = false;
    const drawTech = () => {
      if (drawn || !box.open) return;
      drawn = true;
      waffle(waffleHost, comps, { link });
      reasonBars(reasonsHost, excluded);
      if (state.meta.noise) noiseHistogram(noiseHost, state.meta.noise);
      forest(forestShares, kept.filter((c) => !c.mean), { link });
      forest(forestMeans, kept.filter((c) => c.mean), { link, mean: true });
    };
    box.addEventListener("toggle", drawTech);
  }
}
