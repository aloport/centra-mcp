// "Lo esencial": one sentence and one badge per indicator, read from the trend
// summary the build writes (data/resumen.json). The long run is read on the
// waves of one firm after the last break of the question; the last year is
// compared with the year before. A reviewed sentence in the spec wins.
import { el, f1, getJSON, waveIndex } from "./core.js";
import { formSpec } from "./colours.js";
import { saldoWords } from "./saldo.js";

let RESUMEN = null;
export const loadResumen = async () => (RESUMEN = RESUMEN || (await getJSON("data/resumen.json").catch(() => ({}))));

const BADGE = {
  sube: { text: "Sube", glyph: "↗" },
  baja: { text: "Baja", glyph: "↘" },
  estable: { text: "Estable", glyph: "→" },
  no_clara: { text: "Sin tendencia clara", glyph: "∼" },
  sin_lectura: { text: "Sin lectura", glyph: "·" },
};

const yearOf = (w) => {
  const x = waveIndex().get(w);
  return x ? x.date.getFullYear() : null;
};
const amount = (e) => (e.unit === "pct" || e.unit === "saldo" ? `${f1(Math.abs(e.change))} puntos` : `${f1(Math.abs(e.change))}`);
const level = (v, unit) => (unit === "pct" ? `${f1(v)} %` : unit === "saldo" ? `${v > 0 ? "+" : ""}${f1(v)}` : f1(v));
const moving = (e) => !!e && (e.verdict === "sube" || e.verdict === "baja");
// Labels without the parenthesis (the parties of a bloc).
const bare = (s) => String(s || "").replace(/\s*\([^)]*\)\s*$/, "") || String(s || "");

// The line the page leads with: the balance, the headline band, or the series mean.
function mainKey(ind) {
  const fs = formSpec(ind);
  if (fs && fs.line) return fs.line.key;
  if (ind.saldo) return "saldo";
  if (ind.kind === "mean" || ind.kind === "rating") return "mean";
  return null;
}

// keys: the answers (or "saldo", "mean", the bloc keys) the chart draws;
// series: for leaders, the ones drawn. Without them, the line the page leads with.
export function takeaway(ind, seriesKey = null, { keys = null, series = null } = {}) {
  if (ind.resumen && ind.resumen.text) return { verdict: ind.resumen.verdict || "no_clara", text: ind.resumen.text, reviewed: true };
  const all = (RESUMEN && RESUMEN[ind.id]) || [];
  if (!all.length) return null;
  const rating = ind.kind === "rating";
  const two = (ind.sources || []).length > 1;
  // Several series that are not two sources of one question (leaders, symbols, the two identity scales).
  const named = !two && (ind.series || []).length > 1;
  let sKeys;
  if (rating) sKeys = series && series.length ? series : (ind.series || []).map((s) => s.key);
  else {
    let sKey = seriesKey || (ind.series && ind.series[0] && ind.series[0].key);
    // Two sources of one question: the joint series leads, when the build read one.
    if (two && sKey !== "cis" && all.some((e) => e.series === "conjunto")) sKey = "conjunto";
    sKeys = [sKey];
  }
  const key = mainKey(ind);
  const wanted = keys && keys.length ? new Set(keys) : key ? new Set([key]) : null;
  const mine = all.filter((e) => sKeys.includes(e.series) && (!wanted || wanted.has(e.key)));
  if (!mine.length) {
    if (!key) return null;
    const skip = all.find((e) => sKeys.includes(e.series) && e.verdict === "sin_lectura");
    if (skip && skip.reason === "no_se_pregunta") return { verdict: "sin_lectura", text: "Ya no se pregunta: la serie no llega al último año." };
    if (skip && skip.reason === "pocas_oleadas") return { verdict: "sin_lectura", text: "Todavía hay pocas oleadas para leer una tendencia." };
    return null;
  }
  // Several answers (a party, a problem, a leader): the one that moves most clearly leads.
  const MINC = { pct: 3, saldo: 6, media: 0.2, nota: 0.3 };
  const strength = (e) => (moving(e) ? 100 : 0) + Math.abs(e.change || 0) / (MINC[e.unit] || 1);
  const same = (a, b) => a && b && a.key === b.key && a.series === b.series;
  const best = (h) => mine.filter((e) => e.horizon === h).sort((a, b) => strength(b) - strength(a))[0];
  let largo = best("largo");
  let medio = largo ? mine.find((e) => e.horizon === "medio" && same(e, largo)) : best("medio");
  // A clear change in the last year can lead when nothing moves over the long run.
  if (largo && !moving(largo) && !moving(medio)) {
    const m2 = mine.filter((e) => e.horizon === "medio" && moving(e)).sort((a, b) => strength(b) - strength(a))[0];
    const l2 = m2 && mine.find((e) => e.horizon === "largo" && same(e, m2));
    if (m2 && l2 && !moving(l2)) { largo = l2; medio = m2; }
  }
  const lead = largo || medio;
  if (!lead) return null;
  const k0 = lead.key;
  const sw = saldoWords(ind);
  const seriesLabel = ((ind.series || []).find((s) => s.key === lead.series) || {}).label || lead.label || "";
  let subject;
  if (rating) subject = `La valoración de ${seriesLabel}`;
  else if (k0 === "saldo") subject = `La diferencia entre «${sw.pos}» y «${sw.neg}»${named && seriesLabel ? ` (${seriesLabel})` : ""}`;
  else if (k0 === "mean") subject = named && seriesLabel ? `La media de «${bare(seriesLabel)}»` : "La media";
  else subject = `«${bare(lead.label || ind.title)}»`;
  if (largo) {
    const since = yearOf(largo.from);
    const span = `su línea de tendencia va de ${level(largo.fit_from, largo.unit)} a ${level(largo.fit_to, largo.unit)}`;
    if (moving(largo)) {
      let text = `${subject} ${largo.verdict} desde ${since}: ${span}.`;
      if (moving(medio)) text += medio.verdict === largo.verdict ? ` En el último año ${medio.verdict} ${amount(medio)} frente al año anterior.` : ` En el último año, en cambio, ${medio.verdict} ${amount(medio)} frente al anterior.`;
      return { verdict: largo.verdict, text, horizon: "largo", entry: largo };
    }
    // Nothing clear over the long run: the last year leads if it moved, so the sentence never says "stable" and "rises" at once.
    if (moving(medio)) {
      const before = largo.verdict === "estable" ? `desde ${since} se había movido poco, en torno a ${level(largo.fit_to, largo.unit)}` : `desde ${since} subía y bajaba sin una tendencia clara`;
      return { verdict: medio.verdict, text: `${subject} ${medio.verdict} ${amount(medio)} en el último año frente al anterior; ${before}.`, horizon: "medio", entry: medio };
    }
    const text = largo.verdict === "estable" ? `${subject} se mantiene estable desde ${since}, en torno a ${level(largo.fit_to, largo.unit)}.`
      : `${subject} no muestra una tendencia clara desde ${since}: sube y baja de una oleada a otra.`;
    return { verdict: largo.verdict, text, horizon: "largo", entry: largo };
  }
  const text = moving(medio) ? `${subject} ${medio.verdict} ${amount(medio)} en el último año frente al anterior.`
    : medio.verdict === "estable" ? `${subject} se mantiene en el último año, igual que el anterior.` : `${subject} no se separa con claridad del año anterior.`;
  return { verdict: medio.verdict, text, horizon: "medio", entry: medio };
}

export function badge(verdict, small = false) {
  const b = BADGE[verdict] || BADGE.sin_lectura;
  return el("span", { class: `trend-badge v-${verdict}${small ? " small" : ""}` }, el("span", { class: "g", "aria-hidden": "true", text: b.glyph }), b.text);
}

export function takeawayBlock(ind, seriesKey = null, opts = {}) {
  const t = takeaway(ind, seriesKey, opts);
  if (!t) return null;
  return el("p", { class: "takeaway" }, el("span", { class: "tk-label", text: "Lo esencial" }), badge(t.verdict), el("span", { class: "tk-text", text: t.text }));
}
