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
const amount = (e) => (e.unit === "pct" ? `${f1(Math.abs(e.change))} puntos` : e.unit === "saldo" ? `${f1(Math.abs(e.change))} puntos` : `${f1(Math.abs(e.change))}`);
const level = (v, unit) => (unit === "pct" ? `${f1(v)} %` : unit === "saldo" ? `${v > 0 ? "+" : ""}${f1(v)}` : f1(v));

// The line the page leads with: the balance, the headline band, or the series mean.
function mainKey(ind) {
  const fs = formSpec(ind);
  if (fs && fs.line) return fs.line.key;
  if (ind.saldo) return "saldo";
  if (ind.kind === "mean") return "mean";
  return null;
}

export function takeaway(ind, seriesKey = null) {
  if (ind.resumen && ind.resumen.text) return { verdict: ind.resumen.verdict || "no_clara", text: ind.resumen.text, reviewed: true };
  const all = (RESUMEN && RESUMEN[ind.id]) || [];
  if (!all.length) return null;
  let sKey = seriesKey || (ind.series && ind.series[0] && ind.series[0].key);
  // Two sources of one question: the joint series leads, when the build read one.
  if ((ind.sources || []).length > 1 && sKey !== "cis" && all.some((e) => e.series === "conjunto")) sKey = "conjunto";
  const key = mainKey(ind);
  const mine = all.filter((e) => (!sKey || e.series === sKey) && (!key || e.key === key));
  if (!mine.length) return null;
  // Several answers (a party, a problem): the one that moves most clearly leads.
  const MINC = { pct: 3, saldo: 6, media: 0.2, nota: 0.3 };
  const strength = (e) => (e.verdict === "sube" || e.verdict === "baja" ? 100 : 0) + Math.abs(e.change || 0) / (MINC[e.unit] || 1);
  const pick = (h) => mine.filter((e) => e.horizon === h).sort((a, b) => strength(b) - strength(a))[0];
  const largo = pick("largo");
  const medio = key ? mine.find((e) => e.horizon === "medio") : mine.filter((e) => e.horizon === "medio" && largo && e.key === largo.key)[0] || pick("medio");
  const skip = mine.find((e) => e.verdict === "sin_lectura");
  const lead = largo || medio || mine[0];
  const k0 = lead.key;
  const sw = saldoWords(ind);
  const subject = k0 === "saldo" ? `La diferencia entre «${sw.pos}» y «${sw.neg}»` : k0 === "mean" ? "La media" : `«${lead.label || ind.title}»`;
  if (largo) {
    const since = yearOf(largo.from);
    const span = `su línea de tendencia va de ${level(largo.fit_from, largo.unit)} a ${level(largo.fit_to, largo.unit)}`;
    let text;
    if (largo.verdict === "sube" || largo.verdict === "baja") text = `${subject} ${largo.verdict} desde ${since}: ${span}.`;
    else if (largo.verdict === "estable") text = `${subject} se mantiene estable desde ${since}, en torno a ${level(largo.fit_to, largo.unit)}.`;
    else text = `${subject} no muestra una tendencia clara desde ${since}: sube y baja de una oleada a otra.`;
    if (medio && (medio.verdict === "sube" || medio.verdict === "baja")) text += ` En el último año ${medio.verdict} ${amount(medio)} frente al año anterior.`;
    return { verdict: largo.verdict, text, horizon: "largo", entry: largo };
  }
  if (medio) {
    const text = medio.verdict === "sube" || medio.verdict === "baja" ? `${subject} ${medio.verdict} ${amount(medio)} en el último año frente al anterior.`
      : medio.verdict === "estable" ? `${subject} se mantiene en el último año, igual que el anterior.` : `${subject} no se separa con claridad del año anterior.`;
    return { verdict: medio.verdict, text, horizon: "medio", entry: medio };
  }
  // Without a main line (a list of answers), a note about minor answers says nothing.
  if (!key) return null;
  if (skip && skip.reason === "no_se_pregunta") return { verdict: "sin_lectura", text: "Ya no se pregunta: la serie no llega al último año." };
  if (skip && skip.reason === "pocas_oleadas") return { verdict: "sin_lectura", text: "Todavía hay pocas oleadas para leer una tendencia." };
  return null;
}

export function badge(verdict, small = false) {
  const b = BADGE[verdict] || BADGE.sin_lectura;
  return el("span", { class: `trend-badge v-${verdict}${small ? " small" : ""}` }, el("span", { class: "g", "aria-hidden": "true", text: b.glyph }), b.text);
}

export function takeawayBlock(ind, seriesKey = null) {
  const t = takeaway(ind, seriesKey);
  if (!t) return null;
  return el("p", { class: "takeaway" }, el("span", { class: "tk-label", text: "Lo esencial" }), badge(t.verdict), el("span", { class: "tk-text", text: t.text }));
}
