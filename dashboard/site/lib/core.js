// Shared state, formatting and DOM helpers of the dashboard.

export const d3 = window.d3;

const es = d3.formatLocale({ decimal: ",", thousands: ".", grouping: [3], currency: ["", " €"], minus: "−" });
export const f1 = es.format(".1f");
export const f2 = es.format(".2f");
export const fInt = es.format(",d");
export const fSigned1 = es.format("+.1f");
export const fSigned2 = es.format("+.2f");
const fSigned0raw = es.format("+.0f");
export const fSigned0 = (v) => (Math.abs(v) < 0.5 ? "0" : fSigned0raw(v));

export const dateEs = d3.timeFormatLocale({
  dateTime: "%A, %e de %B de %Y, %X", date: "%d/%m/%Y", time: "%H:%M:%S", periods: ["AM", "PM"],
  days: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"],
  shortDays: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"],
  months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  shortMonths: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
});
export const fDay = dateEs.format("%-d %b %Y");
export const fDayLong = dateEs.format("%-d de %B de %Y");
export const fMonthYear = dateEs.format("%B de %Y");

export const state = {
  meta: null,
  ind: new Map(),
  exp: new Map(),
  visible: new Map(),
  geo: null,
  events: null,
  // Elections and the state of alarm are always on the charts.
  showEvents: true,
  routeToken: 0,
};
export const stale = (token) => token != null && token !== state.routeToken;

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k === "html") n.innerHTML = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}

// replaceChildren turns null into the text "null": every view goes through this.
const nativeReplace = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...kids) {
  return nativeReplace.apply(this, kids.flat(Infinity).filter((k) => k != null && k !== false));
};

export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// jsonlite writes a list of one as a plain value: list fields are made arrays.
export const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

export const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

// Search by words that find their family: a long word by its root
// ("vegetariano" finds "vegetariana" and "vegetarianos"), and a few groups of
// words that name one topic ("vegetariano" also finds "dieta" and "alimentación").
const TOPICS = [
  ["vegetarian", "vegan", "dieta", "alimenta", "comida", "carne"],
  ["vivienda", "alquiler", "hipoteca", "okupa", "ocupacion ilegal"],
  ["inmigra", "migrante", "extranjer"],
  ["paro", "desemple", "empleo"],
  ["sanidad", "sanitari", "hospital", "medic"],
  ["religio", "catolic", "iglesia", "creyente", "ateo"],
  ["igualdad", "machis", "feminis", "violencia de genero"],
  ["clima", "medioambient", "medio ambiente", "sequia"],
  ["deport", "ejercicio fisico"],
  ["vacacion", "turism", "viaj"],
  ["inteligencia artificial"],
  ["redes sociales", "instagram", "tiktok", "facebook", "whatsapp"],
  ["homosexual", "lgtb", "lgbt", "gay", "lesbiana", "transexual"],
  ["monarquia", "rey ", "corona"],
];
export function makeMatcher(query) {
  const words = fold(query).trim().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return null;
  const alts = words.map((w) => {
    const root = w.length >= 7 ? w.slice(0, -2) : w;
    const group = root.length >= 4 ? TOPICS.find((g) => g.some((t) => root.startsWith(t) || t.startsWith(root))) : null;
    return { root, group: group || [] };
  });
  // 0: no match; more when the words themselves are there, less for their topic.
  return (text) => {
    let score = 0;
    for (const a of alts) {
      if (text.includes(a.root)) score += 2;
      else if (a.group.some((t) => text.includes(t))) score += 1;
      else return 0;
    }
    return score;
  };
}

// Data and assets are read from where the code is served (aloport.github.io/centra-mcp/),
// so that the page can live at another address (aloport.github.io/pulso-andaluz/).
export const ROOT = new URL("../", import.meta.url).href;

export async function getJSON(url) {
  const r = await fetch(new URL(url, ROOT));
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

// Promises are cached, so that two views asking for the same file at once
// share one download; a failed download is forgotten, so it can be retried.
const pending = new Map();
function once(key, load) {
  if (!pending.has(key)) pending.set(key, load().catch((e) => { pending.delete(key); throw e; }));
  return pending.get(key);
}

export function loadInd(id) {
  return once(`ind:${id}`, async () => {
    const d = await getJSON(`data/ind/${id}.json`);
    d.checks = arr(d.checks);
    state.ind.set(id, d);
    return d;
  });
}

// The groups of an indicator (breakdowns, provinces) live in their own file,
// read the first time a breakdown or a map is shown, and merged into the
// estimates of the indicator.
export function loadBy(id) {
  return once(`by:${id}`, async () => {
    const d = await loadInd(id);
    const by = await getJSON(`data/ind/${id}.by.json`);
    for (const [s, waves] of Object.entries(by.series || {})) {
      for (const [w, groups] of Object.entries(waves || {})) if (d.series[s] && d.series[s][w]) d.series[s][w].by = groups;
    }
    return d;
  });
}

// Every question of every study (data/preguntas.json), read the first time
// someone searches or opens the questions; the repeated ones in meta if the
// file is missing.
let QUESTIONS = null;
export async function loadQuestions() {
  if (!QUESTIONS) {
    const { isTechnical, harmonizeBatteries } = await import("./taxonomy.js");
    QUESTIONS = (await getJSON("data/preguntas.json").catch(() => state.meta.explorer || [])).filter((e) => !isTechnical(e));
    // A battery's items in one subtheme.
    harmonizeBatteries(QUESTIONS);
    BATTERY = null;
  }
  return QUESTIONS;
}
export const SERIES_NAME = { barometro: "Barómetro Andaluz", cis: "Barómetros del CIS (entrevistados de Andalucía)", identidad: "Identidad de Andalucía", electorales: "Estudios electorales", tendencias: "Estudios de tendencias sociales", otros: "Otros estudios" };
// Where a question was asked, in a few words: "5 Barómetros", or its study.
export function askedWhere(e) {
  const n = (e.waves || []).length;
  if (e.series === "barometro" || (!e.series && n)) return n === 1 ? "1 Barómetro" : `${n} Barómetros`;
  if (e.series === "identidad") return n === 1 ? "1 encuesta de Identidad" : `${n} encuestas de Identidad`;
  if (e.series === "cis") return n === 1 ? "1 barómetro del CIS" : `${n} barómetros del CIS`;
  // A study by its short name: "Jóvenes andaluces 2021", not its whole title.
  const src = (e.source || "").replace(/\s*\((?:[^)]*)\)\s*$/, "").split(/\.\s|:\s/)[0];
  return src ? (src.length > 48 ? `${src.slice(0, 46)}…` : src) : SERIES_NAME[e.series] || "";
}

export function loadExp(id) {
  return once(`exp:${id}`, async () => {
    const d = await getJSON(`data/explorer/${id}.json`);
    state.exp.set(id, d);
    return d;
  });
}

export async function loadAssets() {
  if (!state.geo) state.geo = await getJSON("assets/andalucia-provincias.geojson").catch(() => null);
  if (!state.events) {
    const ev = await getJSON("assets/events.json").catch(() => ({ events: [] }));
    // Elections and the state of alarm are drawn on every series; government
    // formations (optional) only on the timeline of the waves.
    state.allEvents = arr(ev.events).map((e) => ({ ...e, date: new Date(`${e.date}T12:00:00`) })).sort((a, b) => a.date - b.date);
    state.events = state.allEvents.filter((e) => !e.optional);
  }
}

// The waves, with their dates and their position within their survey series
// (seq): a gap in seq is a wave of that series without the question.
let WAVES = null;
export function waveIndex() {
  if (WAVES) return WAVES;
  const m = new Map();
  const seq = {};
  state.meta.waves.forEach((w, i) => {
    const s = w.start ? new Date(`${w.start}T12:00:00`) : null;
    const e = w.end ? new Date(`${w.end}T12:00:00`) : s;
    const ym = w.id.replace("barometro-", "");
    const mid = s && e ? new Date((s.getTime() + e.getTime()) / 2) : new Date(`${ym}-15T12:00:00`);
    const series = w.series || "barometro";
    seq[series] = (seq[series] ?? -1) + 1;
    m.set(w.id, { ...w, series, i, seq: seq[series], date: mid, startDate: s, endDate: e });
  });
  WAVES = m;
  return m;
}

export const barometers = () => [...waveIndex().values()].filter((w) => w.series === "barometro").sort((a, b) => a.i - b.i);

export function fieldwork(w) {
  if (!w || !w.startDate) return "";
  const same = w.endDate && w.startDate.getMonth() === w.endDate.getMonth() && w.startDate.getFullYear() === w.endDate.getFullYear();
  const a = same ? dateEs.format("%-d")(w.startDate) : fDay(w.startDate);
  return `${a}–${fDay(w.endDate || w.startDate)}`;
}

// The month a Barómetro is named after (its id), which can differ from its
// fieldwork (December 2025 was in the field in November): "diciembre de 2025".
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function waveMonth(w) {
  const m = /^barometro-(\d{4})-(\d{2})$/.exec(w.id || "");
  if (m) return `${MONTHS[+m[2] - 1]} de ${m[1]}`;
  // A CIS barometer is named by its month ("jul 2023"), which may start the last days of the month before.
  const c = w.series === "cis" && /^([a-z]{3}) (\d{4})$/.exec(w.label || "");
  const SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  if (c && SHORT.includes(c[1])) return `${MONTHS[SHORT.indexOf(c[1])]} de ${c[2]}`;
  return fMonthYear(w.date);
}
// The label of a wave in running text: "Barómetro de septiembre de 2026".
export const waveName = (w) => (w.series === "barometro" ? `Barómetro de ${waveMonth(w)}` : w.series === "cis" ? (w.title ? `${w.title} (CIS)` : `Barómetro del CIS de ${waveMonth(w)}`) : `Identidad de Andalucía ${w.date.getFullYear()}`);

export function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function setTitle(...parts) {
  document.title = [...parts.filter(Boolean), "Pulso Andaluz"].join(" · ");
}

// Battery questions of the explorer share their question and differ in the
// item after the last colon: show the item first.
let BATTERY = null;
export function batteryTitle(entry) {
  if (!BATTERY) {
    BATTERY = new Map();
    for (const e of QUESTIONS || state.meta.explorer) {
      const i = e.title.lastIndexOf(": ");
      if (i > 20) BATTERY.set(e.title.slice(0, i), (BATTERY.get(e.title.slice(0, i)) || 0) + 1);
    }
  }
  const i = entry.title.lastIndexOf(": ");
  if (i > 20 && (BATTERY.get(entry.title.slice(0, i)) || 0) > 1) {
    const item = entry.title.slice(i + 2).trim();
    if (item && item.length < 90) return { item, question: entry.title.slice(0, i) };
  }
  return { item: null, question: entry.title };
}

// Answer labels written in capitals in some files ("PODEMOS", "OTROS
// PARTIDOS") in sentence case; acronyms stay as they are.
const ACRONYMS = new Set(["PP", "PSOE", "IU", "PACMA", "UPYD", "SALF", "ERC", "PNV", "BNG", "CS", "NS", "NC", "ESO", "FP", "UE", "EEUU", "ONG", "COVID", "ERTE", "IA"]);
export function tidyLabel(label) {
  const raw = String(label || "").trim();
  // Notes for the interviewer are not part of the text: "(NO LEER)" anywhere,
  // "No leer" or "- NO LEER" at the end, "[recodificada]" and "[agrupada]",
  // and the "-" or "]" an item keeps from the question it was split from.
  // Letters lost to a wrong encoding in some files come back ("cumplea\uFFFDos").
  const s = raw
    .replace(/\(\s*no\s+leer\s*\)?/giu, " ")
    .replace(/[\s.,;:\-–—]*\bno\s+leer\b[\s.]*$/iu, "")
    .replace(/\s*\[(?:recodificad|agrupad)[ao]s?\]/giu, " ")
    .replace(/^[\]\-–—]+\s*(?=[\p{L}¿¡«"(])/u, "")
    .replace(/cumplea\uFFFDos/g, "cumpleaños").replace(/ning\uFFFDn/g, "ningún").replace(/a\uFFFDo(s?)\b/g, "año$1")
    .replace(/(E|e)spa\uFFFD(a|ol)/g, "$1spañ$2")
    .replace(/\s{2,}/g, " ")
    .trim() || raw;
  if (s.length < 4 || s !== s.toUpperCase() || !/[A-ZÁÉÍÓÚÑ]{4}/.test(s)) return s;
  return s.split(/(\s+)/).map((w, k) => {
    const bare = w.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, "");
    if (ACRONYMS.has(bare.toUpperCase()) && bare.length <= 5) return w;
    const low = w.toLowerCase();
    // The first letter in capitals, also after "¿" or "«".
    return k === 0 ? low.replace(/\p{L}/u, (c) => c.toUpperCase()) : low;
  }).join("");
}

// Indicators in order of continuity: topics by their longest series and, within
// each topic, the indicators asked in more waves first.
export function familiesByContinuity() {
  const m = state.meta;
  const byId = new Map(m.indicators.map((i) => [i.id, i]));
  const n = (i) => (i.waves || []).length;
  return m.families.map((f, k) => {
    const items = f.indicators.map((id) => byId.get(id)).filter((i) => i && n(i))
      .map((i, j) => ({ i, j })).sort((a, b) => n(b.i) - n(a.i) || a.j - b.j).map((x) => x.i);
    return { f, k, items, max: items.length ? n(items[0]) : 0 };
  }).filter((g) => g.items.length).sort((a, b) => b.max - a.max || a.k - b.k);
}
