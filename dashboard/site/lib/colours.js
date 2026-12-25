// Colours: parties keep their validated colour everywhere; other answers take
// the categorical slots in a fixed order; non-answers are greys.
import { cssVar, d3 } from "./core.js";
import { saldoWords } from "./saldo.js";

// Party keys in the order validated for colour-blind separation (light and dark).
export const PARTY_ORDER = ["pp", "psoe", "por_andalucia", "vox", "aa", "aa_coalicion", "cs", "salf", "podemos", "sumar", "iu", "pacma"];
export const NEUTRAL = ["otros", "ninguno", "blanco", "nulo", "no_votaria", "no_voto", "no_edad", "ns", "nc", "no_procede", "ns_nc"];
export const MAIN_PARTIES = ["pp", "psoe", "por_andalucia", "vox", "aa", "aa_coalicion", "cs", "salf"];

export function colourFor(key, index, palette) {
  if (palette === "party" || PARTY_ORDER.includes(key)) {
    const v = cssVar(`--party-${key}`);
    if (v) return v;
  }
  const n = NEUTRAL.indexOf(key);
  if (n >= 0) return cssVar(`--neutral-${(n % 4) + 1}`);
  return slotColour(index);
}

// The categorical slots in order; a slot used a second time takes a deeper
// tone of its colour and a third time a paler one (never a dash: dashed lines
// are the rest of Spain).
export function slotColour(index) {
  const k = Math.max(0, index | 0);
  const base = cssVar(`--slot-${(k % 8) + 1}`);
  const tier = Math.floor(k / 8) % 3;
  if (!tier || !base) return base;
  const c = d3.lab(base);
  const dark = d3.lab(cssVar("--surface") || "#fff").l < 50;
  const shift = tier === 1 ? (dark ? 18 : -20) : (dark ? -16 : 18);
  return d3.lab(Math.max(18, Math.min(86, c.l + shift)), c.a * (tier === 2 ? 0.8 : 1), c.b * (tier === 2 ? 0.8 : 1)).formatHex();
}

// How large each answer gets in any wave of any series of an indicator: with
// it, paint() gives the first (most distinct) slots to the largest answers, so
// that the answers drawn first never share a colour.
export function answerSizes(data) {
  const best = new Map();
  for (const byWave of Object.values((data && data.series) || {})) {
    for (const e of Object.values(byWave || {})) {
      for (const [k, v] of Object.entries((e && e.v) || {})) if (v && v[0] > (best.get(k) ?? -1)) best.set(k, v[0]);
    }
  }
  return best;
}

// Categories in display order: parties in the validated order, then the rest
// as the spec gives them, neutral answers last.
export function orderCategories(cats) {
  const party = cats.filter((c) => PARTY_ORDER.includes(c.key)).sort((a, b) => PARTY_ORDER.indexOf(a.key) - PARTY_ORDER.indexOf(b.key));
  const neutral = cats.filter((c) => NEUTRAL.includes(c.key));
  const rest = cats.filter((c) => !PARTY_ORDER.includes(c.key) && !NEUTRAL.includes(c.key));
  return [...party, ...rest, ...neutral];
}

// Ordered answers, from the favourable end to the unfavourable one; a nested
// list is the middle option. Their colours run from deep blue to deep orange
// through a grey, dashed midpoint (validated for colour-blind readers in light
// and dark mode).
const ORDINAL_SCALES = [
  ["muy_buena", "buena", ["ni_buena_ni_mala", "regular"], "mala", "muy_mala"],
  ["mucho_mejor", "mejor", ["ni_mejor_ni_peor"], "peor", "mucho_peor"],
  ["mejorado_mucho", "mejorado_algo", ["igual"], "empeorado_algo", "empeorado_mucho"],
  ["mejor", ["igual"], "peor"],
  ["mejorara", ["igual"], "empeorara"],
  ["mejorado", ["igual"], "empeorado"],
  ["positiva", ["ni_positiva_ni_negativa"], "negativa"],
  ["bien", ["ni_bien_ni_mal"], "mal"],
  ["muy", "bastante", ["ni_mucho_ni_poco"], "poco", "nada"],
  ["muy_identificado", "identificado", ["ni_mucho_ni_poco"], "poco_identificado", "nada_identificado"],
  ["confortable", "llega", "dificultades", "muchas_dificultades"],
  ["nada_probable", "poco_probable", ["probable"], "bastante_probable", "muy_probable"],
  ["mucha", "bastante", "poca", "ninguna"],
];

function ordinalColours(keys) {
  const set = new Set(keys);
  for (const scale of ORDINAL_SCALES) {
    const flat = scale.flat();
    if (flat.filter((k) => set.has(k)).length < 3) continue;
    // Not an ordered scale if other answers are mixed in (religiosity has
    // "muy", "poco" and "nada" next to "atea" and "algo").
    if (keys.filter((k) => !flat.includes(k) && !NEUTRAL.includes(k)).length > 1) continue;
    const mid = scale.findIndex((x) => Array.isArray(x));
    const pos = (mid >= 0 ? scale.slice(0, mid) : scale.slice(0, Math.ceil(scale.length / 2))).filter((k) => set.has(k));
    const neg = (mid >= 0 ? scale.slice(mid + 1) : scale.slice(Math.ceil(scale.length / 2))).filter((k) => set.has(k));
    const out = {};
    pos.forEach((k, i) => { out[k] = { colour: cssVar(pos.length > 1 && i === pos.length - 1 ? "--ord-pos" : "--ord-pos-strong") }; });
    neg.forEach((k, i) => { out[k] = { colour: cssVar(neg.length > 1 && i === 0 ? "--ord-neg" : "--ord-neg-strong") }; });
    if (mid >= 0) for (const k of scale[mid]) if (set.has(k)) out[k] = { colour: cssVar("--ord-mid"), dashed: true };
    return out;
  }
  return null;
}

// Categories with their colours, in display order: the slots are assigned
// to the non-party, non-neutral answers in order (or, given the size of each
// answer from answerSizes(), from the largest down), so a hidden answer never
// repaints the others; ordered answers take the ordinal colours.
export function paint(cats, sizes = null) {
  const ordinal = ordinalColours(cats.map((c) => c.key));
  const free = orderCategories(cats).filter((c) => !PARTY_ORDER.includes(c.key) && !NEUTRAL.includes(c.key));
  const bySize = sizes ? free.map((c, i) => ({ c, i, s: sizes.get(c.key) ?? -1 })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c.key) : free.map((c) => c.key);
  const slotOf = new Map(bySize.map((k, i) => [k, i]));
  return orderCategories(cats).map((c) => {
    if (ordinal && ordinal[c.key]) return { ...c, colour: ordinal[c.key].colour, dashed: !!ordinal[c.key].dashed, ordinal: true };
    const party = PARTY_ORDER.includes(c.key);
    const neutral = NEUTRAL.includes(c.key);
    const colour = colourFor(c.key, party || neutral ? 0 : slotOf.get(c.key));
    return { ...c, colour, dashed: c.key === "aa_coalicion" };
  });
}

// A sequential ramp of one hue for maps: from a pale tint of the colour to a
// deeper shade of it, interpolated in Lab so steps look even.
export function ramp(colour) {
  const base = d3.lab(colour);
  const surface = d3.lab(cssVar("--surface") || "#fff");
  const dark = surface.l < 50;
  const pale = d3.interpolateLab(surface, base)(dark ? 0.22 : 0.12);
  const deep = d3.lab(base.l + (dark ? 8 : -14), base.a, base.b);
  return d3.interpolateLab(pale, deep);
}

// A diverging scale for balances: unfavourable orange through a pale neutral
// to favourable blue, centred on zero.
export function divergingRamp() {
  const surface = d3.lab(cssVar("--surface") || "#fff");
  const mid = d3.interpolateLab(surface, d3.lab(cssVar("--ord-mid")))(0.18);
  return d3.interpolateRgbBasis([cssVar("--ord-neg-strong"), cssVar("--ord-neg"), mid, cssVar("--ord-pos"), cssVar("--ord-pos-strong")]);
}

// How an ordered question is drawn as a composition: its segments from the
// low end of the scale to the high end, their colours, the answers left on
// top as "no sabe o no contesta", and the line drawn over the columns.
export function formSpec(ind) {
  const f = ind.form || {};
  const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  const cats = ind.categories || [];
  const lab = (k) => ((cats.find((c) => c.key === k) || {}).label || k);
  const restKeys = cats.map((c) => c.key).filter((k) => NEUTRAL.includes(k));
  if (f.type === "valorada" && ind.saldo) {
    const pos = arr(ind.saldo.pos).slice().reverse(), neg = arr(ind.saldo.neg);
    const mid = arr(f.order).filter((k) => !pos.includes(k) && !neg.includes(k));
    const tone = (list, i, strong, mild) => cssVar(list.length > 1 && i === 0 ? mild : strong);
    const segs = [
      ...neg.map((k, i) => ({ key: k, label: lab(k), colour: tone(neg, i, "--ord-neg-strong", "--ord-neg") })).reverse(),
      ...mid.map((k) => ({ key: k, label: lab(k), colour: cssVar("--neutral-3") })),
      ...pos.map((k, i) => ({ key: k, label: lab(k), colour: tone(pos, i, "--ord-pos-strong", "--ord-pos") })),
    ];
    return { type: "valorada", segs, diverging: { pos, neg, mid }, line: { key: "saldo", label: saldoWords(ind).short }, rest: null };
  }
  if (["intensidad", "bipolar", "escala_numerica"].includes(f.type)) {
    const bands = arr(f.bands);
    const items = bands.length ? bands.map((b) => ({ key: `b_${b.key}`, label: b.label })) : arr(f.order).map((k) => ({ key: k, label: lab(k) }));
    const r = ramp(cssVar("--ord-pos-strong"));
    const n = items.length;
    const segs = items.map((it, i) => ({ ...it, colour: r(n === 1 ? 1 : 0.22 + (0.78 * i) / (n - 1)) }));
    const hl = f.headline ? bands.find((b) => b.key === f.headline) : null;
    return { type: f.type, segs, diverging: null, rest: restKeys.length ? { keys: restKeys, label: "No sabe o no contesta", colour: cssVar("--neutral-3") } : null,
      line: hl ? { key: `b_${hl.key}`, label: hl.label } : null };
  }
  return null;
}

// The answers of an ordered question in the order of its scale, coloured from
// light to dark; other questions as paint() gives them.
export function paintForm(ind, sizes = null) {
  const fs = formSpec(ind);
  const order = ((ind.form || {}).order) || null;
  if (!fs || fs.type === "valorada" || !order) return paint(ind.categories || [], sizes);
  const keys = Array.isArray(order) ? order : [order];
  const r = ramp(cssVar("--ord-pos-strong"));
  const cats = ind.categories || [];
  const inOrder = keys.map((k) => cats.find((c) => c.key === k)).filter(Boolean);
  const rest = cats.filter((c) => !keys.includes(c.key));
  const n = inOrder.length;
  return [
    ...inOrder.map((c, i) => ({ ...c, colour: r(n === 1 ? 1 : 0.22 + (0.78 * i) / (n - 1)), ordinal: true })),
    ...rest.map((c, i) => ({ ...c, colour: cssVar(`--neutral-${(i % 4) + 1}`), ordinal: true })),
  ];
}
