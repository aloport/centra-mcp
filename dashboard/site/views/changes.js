// What moved in the last Barómetro: the changes that pass the
// Benjamini-Hochberg correction, each with its 95% interval, grouped by the
// wave they are compared with; and, on their own page, every comparison.
import { d3, el, $, state, f1, f2, fInt, fSigned1, fSigned2, fMonthYear, waveMonth, arr, getJSON, waveIndex, waveName, download, setTitle } from "../lib/core.js";
import { colourFor, paint } from "../lib/colours.js";

let ALL = null;
const loadAll = async () => (ALL = ALL || (await getJSON("data/cambios.json")));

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
      it.checked && !compact ? el("span", { class: "m-tag", title: `Las dos cifras (${wv ? wv.label : it.prev} y la última) coinciden con las tablas publicadas por el CENTRA`, text: "cifras comprobadas" }) : el("span", { class: "m-tag empty" }))));
  }
  return list;
}

// The front page block: per comparison wave, the larger changes (3 points or
// more, 0,25 on a 1-10 scale), one row per question, five at most.
export function moversBlock(host) {
  const ch = state.meta.changes;
  if (!ch || !arr(ch.blocks).length) { host.remove(); return; }
  const waves = waveIndex();
  const lw = waves.get(ch.latest);
  const parts = [];
  const spans = spansOf(arr(ch.blocks).flatMap((b) => arr(b.items)));
  for (const b of arr(ch.blocks)) {
    const items = arr(b.items).filter((i) => Math.abs(i.diff) >= (isMean(i) ? 0.25 : 3));
    const best = new Map();
    for (const it of items) if (!best.has(it.indicator) || Math.abs(it.diff) > Math.abs(best.get(it.indicator).diff)) best.set(it.indicator, it);
    const rows = [...best.values()];
    if (!rows.length) continue;
    const pw = waves.get(b.prev);
    const limit = window.innerWidth < 640 ? 3 : 5;
    const shown = rows.slice(0, limit);
    const listHost = el("div");
    listHost.append(intervalRows(shown, { compact: window.innerWidth < 640, spans }));
    const more = rows.length > limit ? el("button", { type: "button", class: "linkish", text: `y ${rows.length - limit} más` }) : null;
    if (more) more.addEventListener("click", () => { listHost.replaceChildren(intervalRows(rows, { spans })); more.remove(); });
    parts.push(el("div", { class: "mover-block" },
      el("h3", { text: `Frente a ${pw ? waveMonth(pw) : b.prev}` }),
      b.context ? el("p", { class: "hint context", text: b.context }) : null,
      listHost, more));
  }
  if (!parts.length) { host.remove(); return; }
  host.replaceChildren(
    el("div", { class: "section-head" }, el("div", {},
      el("h2", { text: `Qué se ha movido en ${waveMonth(lw)}` }),
      el("p", { class: "sub", text: `Cambios de 3 puntos o más (0,25 en las notas de 1 a 10) mayores que la variación habitual entre oleadas, después de corregir por las ${fInt(ch.n_kept)} comparaciones (Benjamini-Hochberg, 5\u00a0%). Cada cifra se compara con la oleada anterior que hizo la misma pregunta, con la misma empresa de campo. El punto es el cambio; la línea fina, su intervalo del 95\u00a0% con esa variación habitual, y la gruesa, solo con el error de muestreo.` }))),
    ...parts,
    el("a", { class: "more", href: "#/cambios", text: ch.n_sig === 1 ? "Ver el cambio y todas las comparaciones" : `Ver los ${fInt(ch.n_sig)} cambios y todas las comparaciones` }));
}

export async function renderChanges(token) {
  setTitle("Qué se ha movido");
  const host = $("#changes");
  const ch = state.meta.changes;
  if (!ch) { host.replaceChildren(el("p", { text: "No hay comparaciones." })); return; }
  const waves = waveIndex();
  const lw = waves.get(ch.latest);
  const all = await loadAll();
  if (token != null && token !== state.routeToken) return;
  const comps = arr(all.comparisons);
  const kept = comps.filter((c) => c.kept);
  const sig = kept.filter((c) => c.q_bh != null && c.q_bh < 0.05);
  const notSig = kept.filter((c) => !(c.q_bh != null && c.q_bh < 0.05));
  const excluded = comps.filter((c) => !c.kept);
  const byReason = d3.group(excluded, (c) => c.reason);
  const csv = () => {
    const head = ["indicador", "titulo", "serie", "respuesta", "etiqueta", "oleada_anterior", "antes", "ahora", "cambio", "ic95_inf", "ic95_sup", "p", "q_bh", "p_holm", "comparada", "motivo_exclusion", "cifras_comprobadas"];
    const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const lines = [head.join(",")];
    for (const c of comps) lines.push([c.indicator, q(c.title), c.series, c.key, q(c.label), c.prev, c.before, c.now, c.diff, c.lo, c.hi, c.p, c.q_bh ?? "", c.p_holm ?? "", c.kept ? "sí" : "no", q(c.reason || ""), c.checked ? "sí" : "no"].join(","));
    download(`cambios_${ch.latest}.csv`, `﻿${lines.join("\n")}`, "text/csv;charset=utf-8");
  };
  host.replaceChildren(
    el("h2", { text: `Qué se ha movido en el Barómetro de ${waveMonth(lw)}` }),
    el("p", { class: "lede-sm", text: `Se comparan ${fInt(kept.length)} cifras del Barómetro de ${waveMonth(lw)} con la oleada anterior que hizo la misma pregunta. Antes de mirar los datos se dejaron fuera ${fInt(excluded.length)} comparaciones, por los motivos que se listan abajo.` }),
    state.meta.noise ? el("p", { class: "lede-sm", text: `Las cifras del Barómetro se mueven de una oleada a la siguiente mucho más de lo que explica el error de muestreo, también con la misma empresa de campo y la misma pregunta: en ${fInt(state.meta.noise.n)} cambios entre oleadas consecutivas, la dispersión es ${f1(state.meta.noise.factor)} veces la que daría el muestreo, y el ${f1(100 * state.meta.noise.beyond)}\u00a0% de esos cambios supera su margen de error. Por eso cada cambio se contrasta con esa variación habitual: su error típico se multiplica por ${f1(ch.noise || state.meta.noise.factor)}. Con tantas comparaciones, alguna diferencia aparecería por azar: la corrección de Benjamini-Hochberg limita al 5\u00a0% la proporción esperada de falsas alarmas. ${sig.length === 0 ? "Ningún cambio supera la prueba" : sig.length === 1 ? "1 cambio supera la prueba" : `${fInt(sig.length)} cambios superan la prueba`}${ch.n_holm != null && sig.length > 0 ? ` (${ch.n_holm === sig.length ? (sig.length === 1 ? "también" : "todos también") : `${fInt(ch.n_holm)} también`} la de Holm, más estricta)` : ""}; solo con el error de muestreo ${(ch.n_sig_sampling ?? 0) === 1 ? "sería 1" : `serían ${fInt(ch.n_sig_sampling ?? 0)}`}.` }) : null,
    ...arr(ch.blocks).map((b) => {
      const pw = waves.get(b.prev);
      return el("section", { class: "mover-block" },
        el("h3", { text: `Frente al ${pw ? waveName(pw) : b.prev}` }),
        b.context ? el("p", { class: "hint context", text: b.context }) : null,
        intervalRows(arr(b.items), { spans: spansOf(arr(ch.blocks).flatMap((x) => arr(x.items))) }));
    }),
    el("details", { class: "fold" }, el("summary", { text: `Sin cambios mayores que el error de muestreo (${fInt(notSig.length)})` }),
      el("ul", { class: "plain" }, notSig.sort((a, b) => a.title.localeCompare(b.title)).map((c) => el("li", {}, el("a", { href: link(c) }, `${c.title}: ${c.label}`), ` · ${isMean(c) ? f2(c.before) : f1(c.before)} → ${isMean(c) ? f2(c.now) : f1(c.now)} (${isMean(c) ? fSigned2(c.diff) : fSigned1(c.diff)}; IC 95\u00a0%: ${isMean(c) ? fSigned2(c.lo) : fSigned1(c.lo)} a ${isMean(c) ? fSigned2(c.hi) : fSigned1(c.hi)})`)))),
    el("details", { class: "fold" }, el("summary", { text: `Comparaciones excluidas de antemano (${fInt(excluded.length)})` }),
      [...byReason].sort((a, b) => b[1].length - a[1].length).map(([reason, list]) => el("div", { class: "reason" },
        el("h4", { text: `${reason[0].toUpperCase()}${reason.slice(1)} (${fInt(list.length)})` }),
        el("p", { class: "hint", text: [...new Set(list.map((c) => c.title))].join(" · ") })))),
    el("div", { class: "actions" }, el("button", { type: "button", onclick: csv, text: "Descargar todas las comparaciones (CSV)" })));
}
