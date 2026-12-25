// The joint index of two sources that ask the same question: the Barómetro
// Andaluz (CENTRA) and the CIS barometers (their Andalusian respondents).
//
// 1. The CIS is put on the level of the Barómetro Andaluz: its mean
//    difference with the Barómetro in the weeks both were in the field (its
//    "house effect") is subtracted from every CIS estimate.
// 2. The index is the trend of all the estimates, a local linear regression
//    at the date of every wave: each estimate weighs by its precision (the
//    inverse of its variance) and by its distance in time (a Gaussian of 60
//    days), so a point leans on the two or three months around it.
// Before the CIS joins, the index is the trend of the Barómetro alone; it
// starts with the Barómetro (2019): the CIS before it keeps its own line.
import { waveIndex } from "./core.js";

const DAY = 864e5;
export const JOINT_WINDOW = 46; // days around a CIS estimate to read the Barómetro, for the house effect
export const JOINT_BANDWIDTH = 60; // days, the standard deviation of the time weights of the trend
const MIN_PAIRS = 3;

const seOf = (lo, hi) => (lo != null && hi != null && hi > lo ? (hi - lo) / 3.92 : null);

function pointsOf(byWave, key) {
  const waves = waveIndex();
  const out = [];
  for (const [w, e] of Object.entries(byWave || {})) {
    const wv = waves.get(w);
    const v = e && e.v && e.v[key];
    if (!wv || !v) continue;
    out.push({ wave: w, date: wv.date, v: v[0], se: seOf(v[1], v[2]), n: e.n });
  }
  out.sort((a, b) => a.date - b.date);
  // An estimate of 0 % has no interval: it takes the typical precision of its source.
  const known = out.map((p) => p.se).filter((s) => s != null).sort((a, b) => a - b);
  const typical = known.length ? known[Math.floor(known.length / 2)] : 1;
  for (const p of out) if (p.se == null) p.se = typical;
  return out;
}

// The precision-weighted average of the estimates within the window of a date.
function local(points, t) {
  let sw = 0, swx = 0, svar = 0, k = 0;
  for (const p of points) {
    const d = Math.abs(p.date - t) / DAY;
    if (d > JOINT_WINDOW) continue;
    const w = (1 - d / (JOINT_WINDOW + 1)) / (p.se * p.se);
    sw += w;
    swx += w * p.v;
    svar += w * w * p.se * p.se;
    k++;
  }
  return sw ? { v: swx / sw, se: Math.sqrt(svar) / sw, k } : null;
}

// The trend at a date: a local linear regression with Gaussian time weights
// and precision weights (a local mean where the points do not allow a slope).
export function trendAt(points, t, bw = JOINT_BANDWIDTH) {
  const rows = [];
  let s0 = 0, s1 = 0, s2 = 0;
  for (const p of points) {
    const d = (p.date - t) / DAY;
    if (Math.abs(d) > 3 * bw) continue;
    const w = Math.exp(-0.5 * (d / bw) ** 2) / (p.se * p.se);
    rows.push({ d, w, p });
    s0 += w; s1 += w * d; s2 += w * d * d;
  }
  if (!rows.length) return null;
  const det = s0 * s2 - s1 * s1;
  const linear = rows.length >= 3 && det > 1e-6 * s0 * s2;
  let v = 0, varv = 0;
  for (const r of rows) {
    const l = linear ? (r.w * (s2 - s1 * r.d)) / det : r.w / s0;
    v += l * r.p.v;
    varv += l * l * r.p.se * r.p.se;
  }
  return { v, se: Math.sqrt(varv), k: rows.length };
}

// The mean difference of the second source from the first where both were in the field.
function houseOffset(ref, other) {
  let sw = 0, swd = 0, pairs = 0;
  for (const p of other) {
    const r = local(ref, p.date);
    if (!r) continue;
    const w = 1 / (p.se * p.se + r.se * r.se);
    sw += w;
    swd += w * (p.v - r.v);
    pairs++;
  }
  return pairs >= MIN_PAIRS ? { d: swd / sw, se: Math.sqrt(1 / sw), pairs } : null;
}

// The sources of an indicator: the Barómetro series and the CIS series.
export function sourcesOf(ind) {
  const ss = ind.series || [];
  const ref = ss.find((s) => s.source !== "cis"), other = ss.find((s) => s.source === "cis");
  return ref && other ? { ref, other } : null;
}

const cache = new WeakMap();

// The joint index of one answer (or "saldo", or "mean"), or null when the two
// sources do not overlap enough to measure their difference.
export function jointFor(ind, data, key) {
  const src = sourcesOf(ind);
  if (!src || !data || !data.series) return null;
  let byKey = cache.get(data);
  if (!byKey) cache.set(data, (byKey = new Map()));
  if (byKey.has(key)) return byKey.get(key);
  const a = pointsOf(data.series[src.ref.key], key), b = pointsOf(data.series[src.other.key], key);
  let out = null;
  const pct = key !== "mean" && key !== "saldo";
  // Small answers (under 1.5 % in either source) are left to each source.
  const level = (ps) => ps.reduce((s, p) => s + p.v, 0) / (ps.length || 1);
  if (a.length >= 3 && b.length >= 3 && (!pct || (level(a) >= 1.5 && level(b) >= 1.5))) {
    const h = houseOffset(a, b);
    if (h) {
      // From the first Barómetro on: decades of CIS before it are the CIS's own line.
      const start = a[0].date - 60 * DAY;
      const all = [...a, ...b.filter((p) => p.date >= start).map((p) => ({ ...p, v: p.v - h.d }))].sort((x, y) => x.date - y.date);
      const seen = new Set();
      const points = [];
      for (const p of all) {
        if (seen.has(+p.date)) continue;
        seen.add(+p.date);
        const r = trendAt(all, p.date);
        const lo = r.v - 1.96 * r.se, hi = r.v + 1.96 * r.se;
        points.push({ wave: p.wave, date: p.date, v: pct ? Math.max(0, r.v) : r.v, lo: pct ? Math.max(0, lo) : lo, hi, n: null, k: r.k, joint: true });
      }
      out = { points, offset: h.d, offsetSe: h.se, pairs: h.pairs, unit: key === "mean" ? "media" : key === "saldo" ? "saldo" : "pct" };
    }
  }
  byKey.set(key, out);
  return out;
}

// The house effect in words: "el CIS da de media 0,7 puntos menos".
export function offsetWords(j, fmt) {
  if (!j) return "";
  const d = j.offset;
  const amount = fmt(Math.abs(d));
  const unit = j.unit === "media" ? (Math.abs(d) === 1 ? " punto de la escala" : " puntos de la escala") : " puntos";
  return Math.abs(d) < 0.05 ? "el CIS y el Barómetro Andaluz dan, de media, lo mismo"
    : `el CIS da, de media, ${amount}${unit} ${d > 0 ? "más" : "menos"} que el Barómetro Andaluz`;
}
