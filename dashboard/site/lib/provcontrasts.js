// What sets the provinces apart: the answers on which the eight provinces
// differ most in the last year and a half (data/provincias.json, built by
// dashboard/R/provinces.R from the last four waves pooled).
import { el, f1, f2, cssVar, getJSON, waveIndex } from "./core.js";
import { colourFor, PARTY_ORDER } from "./colours.js";
import { provinceMap, PROVINCES } from "./map.js";
import { saldoWordsById } from "./saldo.js";

let PROV = null;
export const loadProvincias = async () => (PROV = PROV || (await getJSON("data/provincias.json").catch(() => ({ items: [] }))));

export const provName = (k) => (PROVINCES.find((p) => p.key === k) || { label: k }).label;

const fmtOf = (unit) => (unit === "saldo" ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : unit === "pct" ? (v) => `${f1(v)} %` : f2);

// The title of a map: the answer (Paro y empleo), the leader, or the question for a balance.
const perSeries = (it) => it.series && it.series !== "main" && it.key === "mean";
export function itemTitle(it) {
  if (perSeries(it) && /lider|valoraci/i.test(it.title)) return it.series_label || it.series;
  // A battery (the symbols, the two scales of identity): the item names the card.
  const item = it.series && it.series !== "main" && it.series_label ? it.series_label : null;
  if (it.key === "saldo" || it.key === "mean") return item ? `${it.title}: ${item}` : it.title;
  return item ? `${it.label} (${item})` : it.label;
}
export function itemSub(it) {
  if (perSeries(it)) return `${it.title} · nota media de 1 a 10`;
  if (it.key === "saldo") return `Diferencia en puntos: ${saldoWordsById(it.indicator).long}`;
  if (it.key === "mean") return it.unit === "nota" ? "Nota media de 1 a 10" : "Media";
  return it.title;
}
// Chips on the home page: short, and told apart when two answers share a name (Vox).
export function chipLabels(items) {
  const n = new Map();
  for (const it of items) n.set(itemTitle(it), (n.get(itemTitle(it)) || 0) + 1);
  return items.map((it) => (n.get(itemTitle(it)) > 1 ? `${itemTitle(it)} (${it.title.toLowerCase()})` : itemTitle(it)));
}

export function itemPeriod(it) {
  const w = waveIndex();
  const a = w.get(it.from), b = w.get(it.to);
  if (!a || !b) return "";
  const n = (it.waves || []).length;
  return `${n} oleadas juntas, de ${a.label} a ${b.label}`;
}

export function itemSentence(it) {
  const fmt = fmtOf(it.unit);
  const hi = it.values[it.high], lo = it.values[it.low];
  return `Más alto en ${provName(it.high)} (${fmt(hi.v)}), más bajo en ${provName(it.low)} (${fmt(lo.v)}). Andalucía: ${fmt(it.total)}.`;
}

export function itemHref(it) {
  const q = new URLSearchParams({ vista: "mapa" });
  if (it.series && it.series !== "main") q.set("serie", it.series);
  if (it.key === "saldo") q.set("forma", "saldo");
  else if (it.key !== "mean" && !it.key.startsWith("b_")) { q.set("cat", it.key); q.set("forma", "respuestas"); }
  if (it.series && it.series !== "main" && it.key === "mean") q.set("cat", it.series);
  return `#/indicadores/${it.indicator}?${q}`;
}

export function contrastMap(host, it, { compact = false, selected = null, onPick = null } = {}) {
  const values = {};
  for (const [k, x] of Object.entries(it.values)) values[k] = { v: [x.v, x.lo, x.hi], n: x.n, cls: x.cls };
  const vs = Object.values(it.values).map((x) => x.v);
  const signed = it.unit === "saldo";
  const mean = it.unit === "media" || it.unit === "nota";
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (signed) { const m = Math.ceil(Math.max(Math.abs(lo), Math.abs(hi)) / 5) * 5; lo = -m; hi = m; }
  else if (mean) { lo = Math.floor(lo * 10) / 10; hi = Math.ceil(hi * 10) / 10; }
  else { lo = Math.max(0, Math.floor(lo)); hi = Math.ceil(hi); }
  if (hi <= lo) hi = lo + 1;
  const colour = PARTY_ORDER.includes(it.key) ? colourFor(it.key, 0, "party") : cssVar("--ord-pos-strong");
  return provinceMap(host, { values, colour, mean, signed, domain: [lo, hi], title: itemTitle(it), unit: signed ? `${saldoWordsById(it.indicator).short}, en puntos` : mean ? (it.unit === "nota" ? "nota de 1 a 10" : "media") : "% de entrevistados",
    waveLabel: itemPeriod(it), exportName: `provincias_${it.indicator}_${it.key}`, compact, selected, onPick });
}
