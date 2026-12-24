// The balance of a graded question, in the words of the question: instead of
// "saldo", "Buena − mala" or "Mejor − peor", and an example with the figures
// of the last wave ("47 % buena o muy buena − 36 % mala o muy mala = +11").
import { el, f1, fSigned1, arr, state } from "./core.js";

const STRONG = /^(muy|mucho|mucha|solo|sólo|totalmente)\b/i;

function labelOf(ind, k) {
  const c = (ind.categories || []).find((x) => x.key === k);
  return c ? c.label : k;
}

// The word of one side: its mild answer ("buena", not "muy buena"), short.
function word(ind, keys) {
  const labels = keys.map((k) => labelOf(ind, k));
  const mild = labels.find((l) => !STRONG.test(l)) || labels[0] || "";
  return mild.length <= 26 ? mild.toLowerCase() : null;
}

// Sides whose answers have no plain word of their own.
const WORDS = {
  identificacion_ideologica: { pos: "derecha", neg: "izquierda" },
  cis_confianza_lideres: { pos: "confianza", neg: "desconfianza" },
};

export function saldoWords(ind) {
  if (!ind || !ind.saldo) return { short: "A favor − en contra", pos: "a favor", neg: "en contra", long: "% a favor − % en contra" };
  const pos = arr(ind.saldo.pos), neg = arr(ind.saldo.neg);
  const fixed = WORDS[ind.id] || {};
  const p = fixed.pos || word(ind, pos), n = fixed.neg || word(ind, neg);
  const side = (keys) => keys.map((k) => labelOf(ind, k).toLowerCase()).join(" o ");
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return {
    pos: p || "a favor", neg: n || "en contra",
    short: p && n ? `${cap(p)} − ${n}` : "A favor − en contra",
    long: `% ${side(pos)} − % ${side(neg)}`,
    posSide: side(pos), negSide: side(neg),
  };
}

export const saldoWordsById = (id) => saldoWords((state.meta.indicators || []).find((i) => i.id === id));

// The two shares of a wave and their difference.
export function saldoParts(ind, entry) {
  if (!entry || !entry.v || !ind.saldo) return null;
  const sum = (keys) => arr(keys).reduce((a, k) => a + (entry.v[k] ? entry.v[k][0] : 0), 0);
  return { pos: sum(ind.saldo.pos), neg: sum(ind.saldo.neg), saldo: entry.v.saldo ? entry.v.saldo[0] : null };
}

// "Cómo se lee": the last wave's two shares, the subtraction and the result.
export function saldoExplainer(ind, entry, waveLabel) {
  const w = saldoWords(ind);
  const p = saldoParts(ind, entry);
  if (!p || p.saldo == null) return el("p", { class: "saldo-def" }, el("strong", { text: `${w.short} = ` }), w.long);
  return el("div", { class: "saldo-explain", role: "note" },
    el("span", { class: "se-t", text: `Cómo se lee${waveLabel ? ` (${waveLabel})` : ""}:` }),
    el("span", { class: "se-pos" }, el("b", { text: `${f1(p.pos)} %` }), ` ${w.posSide}`),
    el("span", { class: "se-op", text: "−" }),
    el("span", { class: "se-neg" }, el("b", { text: `${f1(p.neg)} %` }), ` ${w.negSide}`),
    el("span", { class: "se-op", text: "=" }),
    el("span", { class: "se-res" }, el("b", { text: fSigned1(p.saldo) }), " puntos"),
    el("span", { class: "se-note", text: p.saldo > 0 ? `Más «${w.pos}» que «${w.neg}».` : p.saldo < 0 ? `Más «${w.neg}» que «${w.pos}».` : "Empate." }));
}
