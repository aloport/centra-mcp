// How a question was asked in each wave: waves with the same wording are
// grouped, and each new wording shows what changed from the one before,
// word by word.
import { el, fold } from "./core.js";

const tokens = (s) => String(s || "").split(/(\s+)/).filter((t) => t.length);

// Instructions to the interviewer: a parenthesis in capitals, such as
// (RESPUESTA ESPONTÁNEA) or (LEER). They are not read to the respondent, so
// they do not make a new wording; they are shown apart, in grey.
const INSTRUCTION = /\((?:(?=[^)]*[A-ZÁÉÍÓÚÑ]{3})[^a-záéíóúñ)]*|\s*(?:no leer|leer|respuesta espont[aá]nea|espont[aá]nea|s[oó]lo una respuesta|una sola respuesta|m[aá]ximo (?:dos|tres) respuestas|respuesta m[uú]ltiple|anotar[^)]*|preguntar a todos[^)]*|mostrar tarjeta[^)]*)\.?\s*)\)/gi;
// Also a run of three or more words in capitals outside parentheses
// ("FILTRADO POR AQUELLOS QUE ... P1003.", "ESPONTÁNEA. NO LEER."), allowing
// short connectors in lower case.
const CAPS_RUN = /(?:(?:[“"«'(]?[A-ZÁÉÍÓÚÑÜ0-9][A-ZÁÉÍÓÚÑÜ0-9.,;:¿?¡!«»“”"'\/()-]*|y|o|e|a|de|en|la|el)\s+){2,}[“"«'(]?[A-ZÁÉÍÓÚÑÜ0-9][A-ZÁÉÍÓÚÑÜ0-9.,;:¿?¡!«»“”"'\/()-]*(?=\s|$)/g;
const isInstruction = (m) => (m.match(/[A-ZÁÉÍÓÚÑÜ]{2,}/g) || []).length >= 3;
const spoken = (s) => String(s || "").replace(INSTRUCTION, " ").replace(CAPS_RUN, (m) => (isInstruction(m) ? " " : m)).replace(/\s+/g, " ").trim();
const instructions = (s) => {
  const t = String(s || "");
  return [...(t.match(INSTRUCTION) || []), ...(t.replace(INSTRUCTION, " ").match(CAPS_RUN) || []).filter(isInstruction).map((m) => m.trim())];
};
const key = (t) => fold(t).replace(/[«»"“”().,;:¿?¡!]/g, "");

// Word-level diff by longest common subsequence (questions are short).
export function diffWords(a, b) {
  const A = tokens(a).filter((t) => t.trim()), B = tokens(b).filter((t) => t.trim());
  const n = A.length, m = B.length;
  if (n * m > 250000) return [{ type: "same", text: b }];
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    L[i][j] = key(A[i]) === key(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const out = [];
  const push = (type, text) => {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += ` ${text}`; else out.push({ type, text });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (key(A[i]) === key(B[j])) { push("same", B[j]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { push("del", A[i]); i++; }
    else { push("ins", B[j]); j++; }
  }
  while (i < n) push("del", A[i++]);
  while (j < m) push("ins", B[j++]);
  return out;
}

function diffNode(prev, text) {
  const parts = diffWords(prev, text);
  const changed = parts.some((p) => p.type !== "same");
  return {
    changed,
    node: el("div", { class: "wtext" }, parts.map((p, k) => {
      const sep = k ? " " : "";
      if (p.type === "same") return `${sep}${p.text}`;
      return [sep, el(p.type === "ins" ? "ins" : "del", { text: p.text })];
    })),
  };
}

// wording: {wave id: {variable, number, text, item, answers, verbatim, note}}
export function wordingBlock(wording, waves, { open = false, title = "Cómo se preguntó en cada oleada" } = {}) {
  const ids = [...waves.values()].sort((a, b) => a.i - b.i).map((w) => w.id).filter((id) => wording[id] && wording[id].text);
  if (!ids.length) return null;
  const groups = [];
  for (const id of ids) {
    const w = wording[id];
    const full = [spoken(w.text), w.item].filter(Boolean).join(" ");
    const k = key(full).replace(/\s+/g, " ");
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.ids.push(id);
    else groups.push({ key: k, full, w, ids: [id] });
  }
  const span = (g) => {
    const a = waves.get(g.ids[0]).label, b = waves.get(g.ids[g.ids.length - 1]).label;
    return g.ids.length === 1 ? a : `${a} – ${b} (${g.ids.length} oleadas)`;
  };
  const anyVerbatim = groups.some((g) => g.w.verbatim);
  return el("details", { class: "wording", open },
    el("summary", {}, title, el("span", { class: "count", text: ` · ${groups.length} ${groups.length > 1 ? "redacciones distintas" : "redacción"}` })),
    groups.length > 1 ? el("p", { class: "hint legend-diff" }, "Cada redacción se compara con la anterior: ",
      el("ins", { text: "texto añadido" }), " y ", el("del", { text: "texto suprimido" }), ".") : null,
    groups.map((g, k) => {
      const head = el("div", { class: "when" }, span(g), g.w.number ? ` · pregunta ${g.w.number}` : "", ` · variable ${g.w.variable}`);
      const body = k > 0 ? diffNode(groups[k - 1].full, g.full).node : el("div", { class: "wtext" }, spoken(g.w.text), g.w.item ? [" ", el("span", { class: "item", text: g.w.item })] : null);
      const instr = instructions(wording[g.ids[g.ids.length - 1]].text);
      if (instr.length) body.append(" ", el("span", { class: "instr", title: "Instrucción al entrevistador", text: instr.join(" ") }));
      const answers = g.w.answers && g.w.answers.length ? el("details", { class: "answers" }, el("summary", { text: "Respuestas impresas en el cuestionario" }),
        el("ul", {}, (Array.isArray(g.w.answers) ? g.w.answers : [g.w.answers]).map((a) => el("li", { text: a })))) : null;
      // Notes of the waves of the group, each once, with the waves it belongs to.
      const notes = new Map();
      for (const id of g.ids) { const t = wording[id].note; if (t) notes.set(t, [...(notes.get(t) || []), waves.get(id).label]); }
      const noteNodes = [...notes].map(([t, ws]) => el("div", { class: "wnote", text: notes.size > 1 || g.ids.length > 1 ? `${ws.join(", ")}: ${t}` : t }));
      return el("div", { class: "w" }, head, body, answers, noteNodes);
    }),
    el("p", { class: "hint", text: anyVerbatim
      ? "Redacción literal de los cuestionarios publicados por el CENTRA, revisada palabra por palabra. En gris, las instrucciones al entrevistador, que no cuentan como cambio de redacción. Las respuestas aparecen como se imprimieron; los códigos del fichero pueden ser otros."
      : "Redacción tomada de los cuestionarios publicados por el CENTRA." }));
}
