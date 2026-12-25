// What sets the provinces apart: the answers on which the eight provinces
// differ most in the last year and a half (data/provincias.json, built by
// dashboard/R/provinces.R from the last four waves pooled). Also what the
// territory and profile pages share: the name of an answer with its question
// ("Voto: Vox", "Clase social: media-media"), the family of questions it
// belongs to, and the rule of every list: one answer per family of questions
// and each answer once.
import { f1, f2, cssVar, getJSON, waveIndex, fold, state } from "./core.js";
import { colourFor, PARTY_ORDER } from "./colours.js";
import { provinceMap, PROVINCES } from "./map.js";
import { saldoWordsById } from "./saldo.js";

let PROV = null;
// items: the list, one answer per family; all: every answer, for the page of
// one province (it keeps what sets that province apart, even when the list
// shows another answer of the same family). alt holds, in files built from
// now on, the answers the list leaves out.
export const loadProvincias = async () => {
  if (PROV) return PROV;
  const raw = await getJSON("data/provincias.json").catch(() => ({ items: [] }));
  const items = raw.items || [];
  PROV = { ...raw, items: distinctItems(items), all: [...items, ...(raw.alt || [])].filter((it) => !lonePoint(it)) };
  return PROV;
};

export const provName = (k) => (PROVINCES.find((p) => p.key === k) || { label: k }).label;

const fmtOf = (unit) => (unit === "saldo" ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : unit === "pct" ? (v) => `${f1(v)} %` : f2);
// The smallest change worth telling, as in dashboard/R/trends.R.
export const MIN_CHANGE = { pct: 3, saldo: 6, media: 0.2, nota: 0.3 };

// ------------------------------------------------------- families of questions
// The same question in two surveys, the views of one question (its mean, its
// groups, its scale), an index and the questions it joins, the same question
// about oneself, Andalusia and Spain. dashboard/R/provinces.R keeps the same
// table and writes the family of each answer (qfamily) in the files it builds.
const FAMILIES = {
  ideologia: ["ideologia_media", "ideologia_grupos", "ideologia_escala", "identificacion_ideologica"],
  voto: ["intencion_voto", "cis_intencion_generales"],
  simpatia: ["simpatia_partido", "simpatia_partido_identidad"],
  recuerdo: ["recuerdo_2018", "recuerdo_2022", "recuerdo_2026", "participacion_recuerdo"],
  partido_problemas: ["partido_problemas_personales", "partido_problemas_andalucia", "partido_problemas_espana"],
  problema_general: ["problema_andalucia", "problema_espana"],
  problema_personal: ["problema_personal"],
  economia_personal: ["economia_personal_actual", "economia_personal_pasado", "economia_personal_futuro", "indice_economia_personal"],
  economia_general: ["economia_andalucia_actual", "economia_andalucia_pasado", "economia_andalucia_futuro", "economia_andalucia_meses", "indice_economia_andaluza", "cis_economia_espana"],
  hogar: ["ingresos_hogar"],
  empleo: ["riesgo_paro"],
  clase: ["cis_clase_subjetiva"],
  clima_politico: ["politica_andalucia_actual", "politica_andalucia_pasado", "politica_andalucia_futuro", "politica_andaluza_rumbo", "indice_clima_politico"],
  politica_espanola: ["politica_espanola_rumbo", "politica_espanola_rumbo_andalucia"],
  // A leader rated, trusted or judged by the record of his government: one story.
  "lider:juanma_moreno": ["gestion_junta", "gestion_moreno", "indice_gobierno_andaluz"],
  "lider:sanchez": ["gestion_sanchez"],
  pertenencia: ["sentimiento_pertenencia", "sentimiento_pertenencia_barometro", "escala_andaluz_espanol", "indice_identidad_andaluza"],
  provincia: ["identidad_provincial"],
  orgullo: ["orgullo_andaluz", "orgullo_espanol"],
  imagen: ["imagen_resto_espana", "imagen_evolucion_anual", "imagen_evolucion_cuatro_anos"],
  bandera: ["bandera_evoca", "bandera_ideologia_partido"],
  acento: ["critica_acento"],
  riesgo: ["disposicion_riesgo_identidad"],
  religion: ["religiosidad", "cis_religion"],
  medios: ["medios_informacion", "red_mas_usada", "redes_frecuencia", "hogar_fijo_internet"],
  simbolos: ["identificacion_simbolos"],
  presidente: ["cis_preferencia_presidente"],
};
const FAMILY_OF = new Map(Object.entries(FAMILIES).flatMap(([f, ids]) => ids.map((id) => [id, f])));
// Batteries whose items are separate objects (each symbol, each leader): a
// family per item; a leader's family is the same in every battery that rates
// him (lider:sanchez for his rating and for the trust in him).
const LEADERS = new Set(["valoracion_lideres", "cis_lideres_nacionales", "cis_confianza_lideres"]);
const BATTERY = new Set(["identificacion_simbolos", ...LEADERS]);
const isItem = (it) => BATTERY.has(it.indicator) && !!it.series && it.series !== "main";

// A question the table does not know joins another whose title shares most of its words.
const STOP = new Set(["que", "los", "las", "del", "con", "por", "una", "uno", "sus", "mas", "para", "como", "cis", "encuesta", "entre"]);
const titleWords = (s) => [...new Set(fold(String(s || "").replace(/\([^)]*\)/g, " ")).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.slice(0, 5)))];
const byTitle = new Map();
function titleFamily(id) {
  if (byTitle.has(id)) return byTitle.get(id);
  const inds = (state.meta && state.meta.indicators) || [];
  const me = inds.find((i) => i.id === id);
  let fam = id;
  if (me) {
    const a = titleWords(me.title);
    let best = 0;
    for (const o of inds) {
      if (o.id === id) continue;
      const b = titleWords(o.title), common = a.filter((w) => b.includes(w)).length;
      const r = common / Math.max(1, Math.min(a.length, b.length));
      if (common >= 2 && r >= 0.75 && r > best) { best = r; fam = FAMILY_OF.get(o.id) || [id, o.id].sort()[0]; }
    }
  }
  byTitle.set(id, fam);
  return fam;
}

export function qFamily(it) {
  if (it.qfamily) return it.qfamily;
  if (isItem(it)) return `${LEADERS.has(it.indicator) ? "lider" : FAMILY_OF.get(it.indicator) || it.indicator}:${it.series}`;
  return FAMILY_OF.get(it.indicator) || titleFamily(it.indicator);
}
// The answer itself, to show it once: the party, the problem, the leader.
const answerKey = (it) => (isItem(it) ? fold(it.series_label || it.series).trim() : it.key === "saldo" || it.key === "mean" ? null : fold(it.label).trim());
// A single point of a 1-10 scale ("6") says nothing on its own.
export const lonePoint = (it) => /^punto_\d+$/.test(it.key || "") || /^\d+$/.test(String(it.label || "").trim());

// The rule of every list (in its order): one answer per family of questions,
// each answer once (Vox once, whether as the vote, the closest party or the
// party for one's problems) and at most two items of one battery.
export function distinctItems(items, { perIndicator = 2 } = {}) {
  const fams = new Set(), answers = new Set(), perInd = new Map(), out = [];
  for (const it of items || []) {
    if (lonePoint(it)) continue;
    const f = qFamily(it), a = answerKey(it), n = perInd.get(it.indicator) || 0;
    if (fams.has(f) || (a && answers.has(a)) || n >= perIndicator) continue;
    fams.add(f);
    if (a) answers.add(a);
    perInd.set(it.indicator, n + 1);
    out.push(it);
  }
  return out;
}

// ------------------------------------------------------------------ the names
// The question in a few words, before its answer ("Voto: Vox"). A lead that
// ends in a space reads straight on ("Se informa por televisión").
const LEAD = {
  intencion_voto: "Voto", cis_intencion_generales: "Voto en generales",
  simpatia_partido: "Partido más cercano", simpatia_partido_identidad: "Partido más cercano",
  recuerdo_2018: "Votó en 2018", recuerdo_2022: "Votó en 2022", recuerdo_2026: "Votó en 2026", participacion_recuerdo: "Autonómicas de 2018",
  partido_problemas_personales: "Mejor partido para sus problemas", partido_problemas_andalucia: "Mejor partido para Andalucía", partido_problemas_espana: "Mejor partido para España",
  problema_andalucia: "Problema de Andalucía", problema_espana: "Problema de España", problema_personal: "Problema que más le afecta",
  red_mas_usada: "Red social más usada", medios_informacion: "Se informa por ", redes_frecuencia: "Redes sociales", hogar_fijo_internet: "En casa",
  cis_clase_subjetiva: "Clase social", cis_religion: "Religión", religiosidad: "Religiosidad",
  cis_preferencia_presidente: "Preferido como presidente", bandera_evoca: "La bandera evoca", bandera_ideologia_partido: "La bandera evoca",
  critica_acento: "Si critican su acento",
};
// Shorter still, for the chips.
const CHIP_LEAD = {
  partido_problemas_personales: "Partido para sus problemas", partido_problemas_andalucia: "Partido para Andalucía", partido_problemas_espana: "Partido para España",
  problema_personal: "Problema personal", cis_preferencia_presidente: "Presidente preferido", red_mas_usada: "Red más usada",
};
// Answers that need words of their own.
const ANSWER = {
  ideologia_grupos: { izquierda: "Se sitúan a la izquierda (1 a 4)", centro: "Se sitúan en el centro (5 y 6)", derecha: "Se sitúan a la derecha (7 a 10)" },
  religiosidad: { b_nada_atea: "Nada religiosos o ateos" },
  redes_frecuencia: { b_tres: "Redes sociales, 3 horas o más al día" },
  bandera_evoca: { nada: "La bandera no le evoca nada" },
};
const CHIP_ANSWER = {
  ideologia_grupos: { izquierda: "A la izquierda (1 a 4)", centro: "En el centro (5 y 6)", derecha: "A la derecha (7 a 10)" },
};
const BARE = {
  ideologia_grupos: { izquierda: "Izquierda (1 a 4)", centro: "Centro (5 y 6)", derecha: "Derecha (7 a 10)" },
};
// Balances, means and indices by a short title where the question is long.
const TITLE = {
  politica_andaluza_rumbo: "La política andaluza, ¿positiva para el futuro?",
  politica_espanola_rumbo: "La política española, ¿positiva para el futuro?",
  politica_espanola_rumbo_andalucia: "La política española, ¿positiva para Andalucía?",
  gestion_moreno: "Gestión de Juanma Moreno", gestion_junta: "Gestión del Gobierno andaluz", gestion_sanchez: "Gestión del Gobierno de Sánchez",
  economia_andalucia_meses: "Economía andaluza frente a la española",
  sentimiento_pertenencia: "Más andaluz o más español", sentimiento_pertenencia_barometro: "Más andaluz o más español",
  identidad_provincial: "Más de su provincia o más andaluz",
  identificacion_ideologica: "Se definen de derechas o de izquierdas", ideologia_media: "Ideología media",
  ingresos_hogar: "Cómo llega el hogar a fin de mes", riesgo_paro: "Riesgo de perder el empleo",
  imagen_resto_espana: "Cómo se habla de Andalucía fuera",
  imagen_evolucion_anual: "La imagen de Andalucía, en el último año", imagen_evolucion_cuatro_anos: "La imagen de Andalucía, en cuatro años",
  disposicion_riesgo_identidad: "Disposición a asumir riesgos",
};
const CHIP = {
  economia_personal_actual: "Economía personal", economia_personal_pasado: "Economía personal, último año", economia_personal_futuro: "Economía personal, próximo año",
  economia_andalucia_actual: "Economía andaluza", cis_economia_espana: "Economía de España",
  ingresos_hogar: "Llegar a fin de mes", politica_andalucia_actual: "Situación política", politica_andalucia_futuro: "Política, próximo año",
  politica_andalucia_pasado: "Política, último año", politica_andaluza_rumbo: "Política andaluza y futuro",
  identificacion_ideologica: "Derechas o izquierdas", ideologia_media: "Ideología media",
  indice_economia_personal: "Índice de economía personal", indice_clima_politico: "Índice del clima político",
  gestion_moreno: "Gestión de Moreno", gestion_junta: "Gestión de la Junta", gestion_sanchez: "Gestión de Sánchez",
};
// The items of a battery by their own name.
const ARTICLE = { Bandera: "la bandera", Himno: "el himno", Escudo: "el escudo", Su: "su" };
const SERIES_TITLE = {
  identificacion_simbolos: (l) => `Identificación con ${l.replace(/^(Bandera|Himno|Escudo|Su)\b/, (m) => ARTICLE[m])}`,
  cis_confianza_lideres: (l) => `Confianza en ${l}`,
  cis_lideres_nacionales: (l) => `Valoración de ${l}`,
  valoracion_lideres: (l) => `Valoración de ${l}`,
  escala_andaluz_espanol: (l, s) => (s === "andaluz" ? "Cuán andaluz se siente" : s === "espanol" ? "Cuán español se siente" : l),
};
// Balances whose two sides need shorter words than their answers.
const BALANCE = {
  sentimiento_pertenencia: ["más andaluz", "más español"], sentimiento_pertenencia_barometro: ["más andaluz", "más español"],
  identidad_provincial: ["más de su provincia", "más andaluz"],
  orgullo_andaluz: ["orgulloso", "poco o nada"], orgullo_espanol: ["orgulloso", "poco o nada"],
  identificacion_simbolos: ["identificado", "poco o nada"],
  riesgo_paro: ["improbable", "probable"], ingresos_hogar: ["le llega", "con dificultades"],
  imagen_evolucion_cuatro_anos: ["ha mejorado", "ha empeorado"],
};
const MEAN_SUB = {
  ideologia_media: "Media de 1 (izquierda) a 10 (derecha)", escala_andaluz_espanol: "Media de 0 (nada) a 10 (mucho)",
  disposicion_riesgo_identidad: "Media de 0 a 10",
};
// Names kept as they are written (parties, networks, people).
const PROPER = new Set([...PARTY_ORDER, "whatsapp", "facebook", "instagram", "x_twitter", "tiktok", "youtube", "telegram", "linkedin", "bluesky", "blas_infante"]);

const isCis = (it) => /^cis_/.test(it.indicator || "") || /\(CIS\)\s*$/.test(it.title || "");
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// An answer after its question: in lower case, unless it is a name.
function lowerAnswer(it) {
  const l = String(it.label || "");
  const head = l.replace(/\s*\(.*$/, "");
  // A name: a party, a network, an acronym (PP, X), or a person ("Pedro Sánchez").
  const named = PROPER.has(it.key) || /^[^a-záéíóúñü]{2}/.test(l) || /^[A-ZÁÉÍÓÚÑ]/.test(head.split(/\s+/)[1] || "");
  return named ? l : l.charAt(0).toLowerCase() + l.slice(1);
}
const joinLead = (lead, answer) => (lead.endsWith(" ") ? `${lead}${answer}` : `${lead}: ${answer}`);
const questionTitle = (it) => TITLE[it.indicator] || it.title;

// The balance of a question in its words: "Buena − mala", "% buena − % mala, en puntos".
function balanceWords(id) {
  if (BALANCE[id]) return BALANCE[id];
  const w = saldoWordsById(id);
  return [w.pos, w.neg];
}
export const balanceLabel = (id) => { const [p, n] = balanceWords(id); return `${cap(p)} − ${n}`; };
export const balanceSub = (id) => { const [p, n] = balanceWords(id); return `% ${p} − % ${n}, en puntos`; };

// The title of a card: the answer with its question, or the question of a
// balance or a mean, or the item of a battery.
export function itemTitle(it) {
  const s = it.series && it.series !== "main" ? it.series : null;
  if (s && SERIES_TITLE[it.indicator]) return SERIES_TITLE[it.indicator](it.series_label || s, s);
  if (it.key === "saldo" || it.key === "mean") return s && it.series_label ? `${questionTitle(it)}: ${it.series_label}` : questionTitle(it);
  const own = ANSWER[it.indicator] && ANSWER[it.indicator][it.key];
  if (own) return own;
  return LEAD[it.indicator] ? joinLead(LEAD[it.indicator], lowerAnswer(it)) : it.label;
}
// The line under it: the question of an answer, the two sides of a balance,
// the scale of a mean (and the CIS, when the title does not say it).
export function itemSub(it) {
  if (it.key !== "saldo" && it.key !== "mean") return it.title;
  const src = isCis(it) && !/\(CIS\)/.test(itemTitle(it)) ? " · CIS" : "";
  if (it.key === "saldo") return `${balanceSub(it.indicator)}${src}`;
  if (it.unit === "nota") return `Nota media de 1 a 10${src}`;
  if (/^indice_/.test(it.indicator)) return "Índice de 0 a 10";
  return `${MEAN_SUB[it.indicator] || "Media"}${src}`;
}
// The answer alone, under a heading that names its question.
export function answerLabel(it) {
  if (isItem(it)) return it.series_label || it.series;
  if (it.key === "saldo") return balanceLabel(it.indicator);
  if (it.key === "mean") return it.unit === "nota" ? "Nota media" : "Media";
  return (BARE[it.indicator] && BARE[it.indicator][it.key]) || it.label;
}
// Chips: a few words that say the question and the answer.
export function chipLabel(it) {
  const s = it.series && it.series !== "main" ? it.series : null;
  if (s && it.indicator === "identificacion_simbolos") return it.series_label || s;
  if (s && SERIES_TITLE[it.indicator]) return SERIES_TITLE[it.indicator](it.series_label || s, s);
  if (it.key === "saldo" || it.key === "mean") return CHIP[it.indicator] || questionTitle(it);
  const own = (CHIP_ANSWER[it.indicator] && CHIP_ANSWER[it.indicator][it.key]) || (ANSWER[it.indicator] && ANSWER[it.indicator][it.key]);
  if (own) return own;
  const lead = CHIP_LEAD[it.indicator] || LEAD[it.indicator];
  return lead ? joinLead(lead, lowerAnswer(it)) : `${it.title}: ${lowerAnswer(it)}`;
}
export function chipLabels(items) {
  const labels = items.map(chipLabel);
  const n = new Map();
  for (const l of labels) n.set(l, (n.get(l) || 0) + 1);
  return labels.map((l, k) => (n.get(l) > 1 ? `${l} · ${questionTitle(items[k])}` : l));
}

export function itemPeriod(it) {
  const w = waveIndex();
  const a = w.get(it.from), b = w.get(it.to);
  if (!a || !b) return "";
  const n = (it.waves || []).length;
  return `${n} oleadas juntas, de ${a.label} a ${b.label}`;
}

// The sentence under a map: the highest and the lowest province, or, on the
// page of one province, that province beside Andalusia.
export function itemSentence(it, prov = null) {
  const fmt = fmtOf(it.unit);
  if (prov && it.values[prov]) return `${provName(prov)} ${fmt(it.values[prov].v)} · Andalucía ${fmt(it.total)}`;
  const hi = it.values[it.high], lo = it.values[it.low];
  return `Más alto en ${provName(it.high)} (${fmt(hi.v)}), más bajo en ${provName(it.low)} (${fmt(lo.v)}). Andalucía: ${fmt(it.total)}.`;
}
// How far a province is from Andalusia, in smallest changes worth telling.
export const provGap = (it, prov) => (it.values[prov] ? (it.values[prov].v - it.total) / (MIN_CHANGE[it.unit] || 1) : 0);
// How much a topic counts in the order of a list, as in dashboard/R/provinces.R:
// media and social networks much less, recalled vote and ideology a little less.
const TOPIC = { partidos_simpatia: 1, partidos_intencion: 1, partidos_recuerdo: 0.6, lideres: 1, politica: 1, economia: 1, problemas: 1, ideologia: 0.85, identidad: 1, medios: 0.35 };
export const topicWeight = (it) => TOPIC[it.family] ?? 0.8;
// The order of the page of one province: its own gap, weighted by topic.
export const provRank = (it, prov) => Math.abs(provGap(it, prov)) * topicWeight(it);

export function itemHref(it) {
  const q = new URLSearchParams({ vista: "mapa" });
  if (it.series && it.series !== "main") q.set("serie", it.series);
  if (it.key === "saldo") q.set("forma", "saldo");
  else if (it.key !== "mean" && !it.key.startsWith("b_")) { q.set("cat", it.key); q.set("forma", "respuestas"); }
  if (it.series && it.series !== "main" && it.key === "mean") q.set("cat", it.series);
  return `#/indicadores/${it.indicator}?${q}`;
}

// The colour scale of a map: the range of its figures, but never narrower than
// 1 point of a mean or 10 points of a share or a balance, so that a small gap
// is not painted from the lightest colour to the darkest. Balances stay
// centred on zero.
export function mapSpan(vs, unit) {
  const v = vs.filter((x) => x != null && !Number.isNaN(x));
  if (!v.length) return [0, 1];
  let lo = Math.min(...v), hi = Math.max(...v);
  if (unit === "saldo") {
    const m = Math.max(5, Math.ceil(Math.max(Math.abs(lo), Math.abs(hi)) / 5) * 5);
    return [-m, m];
  }
  const mean = unit === "media" || unit === "nota", span = mean ? 1 : 10;
  if (hi - lo < span) { const c = (lo + hi) / 2; lo = c - span / 2; hi = c + span / 2; }
  if (mean) { lo = Math.floor(lo * 10 + 1e-9) / 10; hi = Math.ceil(hi * 10 - 1e-9) / 10; return [Math.max(0, lo), hi]; }
  lo = Math.floor(lo); hi = Math.ceil(hi);
  if (lo < 0) { hi -= lo; lo = 0; }
  if (hi > 100) { lo = Math.max(0, lo - (hi - 100)); hi = 100; }
  return [lo, hi];
}

export function contrastMap(host, it, { compact = false, selected = null, onPick = null } = {}) {
  const values = {};
  for (const [k, x] of Object.entries(it.values)) values[k] = { v: [x.v, x.lo, x.hi], n: x.n, cls: x.cls };
  const signed = it.unit === "saldo";
  const mean = it.unit === "media" || it.unit === "nota";
  const domain = mapSpan(Object.values(it.values).map((x) => x.v), it.unit);
  const colour = PARTY_ORDER.includes(it.key) ? colourFor(it.key, 0, "party") : cssVar("--ord-pos-strong");
  return provinceMap(host, { values, colour, mean, signed, domain, title: itemTitle(it), unit: signed ? `${balanceLabel(it.indicator)}, en puntos` : mean ? (it.unit === "nota" ? "nota de 1 a 10" : "media") : "% de entrevistados",
    waveLabel: itemPeriod(it), exportName: `provincias_${it.indicator}_${it.key}`, compact, selected, onPick });
}
