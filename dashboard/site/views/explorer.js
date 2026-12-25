// Every question of every Andalusian study of the CENTRA and of the CIS's
// barometers, by theme and subtheme, with the curated indicators in their
// subtheme: the repeated questions grouped automatically across waves, the
// rest on their own; and the matrix of what the Barómetro asked when.
import { d3, el, $, state, fold, makeMatcher, loadExp, loadQuestions, askedWhere, SERIES_NAME, waveIndex, barometers, setTitle, batteryTitle, tidyLabel, cssVar, fieldwork, fDay, fInt, f1, f2, fSigned1, download, waveName } from "../lib/core.js";
import { latestDots } from "../lib/dots.js";
import { classify, THEMES_Q, themeTitle, subTitle } from "../lib/taxonomy.js";
import { paint, MAIN_PARTIES, NEUTRAL, colourFor } from "../lib/colours.js";
import { lineChart } from "../lib/linechart.js";
import { wordingBlock } from "../lib/wording.js";
import { exportButtons } from "../lib/export.js";
import { legend, tableAndCsv, sourceNote, copyLinkButton, EXPORT_SOURCE, moreInfo } from "../lib/ui.js";

// Every question once loaded (data/preguntas.json); the repeated ones before.
let ALL = null;

const haystack = (e) => e._f || (e._f = fold(`${e.title} ${e.wording || ""} ${e.answers || ""} ${(e.variables || []).join(" ")} ${e.source || ""}`));
const plural = (n, one, many) => `${fInt(n)} ${n === 1 ? one : many}`;
const listEs = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}` : parts[0] || "");

// The block of the questionnaire a variable belongs to: P1306 and P1306_1 are
// in P130; BARVAC4_7 in BARVAC.
const block = (v) => String(v).replace(/_.*$/, "").replace(/[0-9]$/, "");
const newest = (e) => e.waves[e.waves.length - 1];

// Records of the fieldwork, not questions: the interviewer's greeting, the
// postal code, the file's weight and identifier, the CIS's notes on how the
// interview went. Hidden from the list and the search.
const FIELD_RECORD = /^(buenos dias|tipo[_ ]encuesta|resultado (de la )?encuesta|coef[_ ]?pesos?\b|id\b|ficheros? de telefonos)|codigo postal|sinceridad de la persona entrevistada|(abandonar|acabar|finalizar) la entrevista|incomod[oa] por el tema de la entrevista|en el transcurso de la entrevista/;
const isFieldRecord = (e) => FIELD_RECORD.test(fold(e.title || "").trim());

// The respondent's own data (age, sex, province...), asked in nearly every
// survey: one entry per variable in the list, the longest series, and the
// other surveys on its page. Matched on the folded title.
const RESPONDENT = [
  { key: "edad", label: "Edad", sub: "persona", re: /^(edad|rango de edad)\b|edad de la persona entrevistada|que edad (cumplio|tenia|tiene)|cuantos anos (cumplio|cumpliste|tiene|tienes)\b|grupos? de edad|ultimo cumplea/ },
  { key: "sexo", label: "Sexo", sub: "persona", re: /^sexo\b|sexo de la persona entrevistada|cual es su sexo/ },
  { key: "estudios", label: "Nivel de estudios", sub: "persona", re: /estudios de mas alto nivel|^nivel de estudios (alcanzado|de la persona)|^estudios de la persona entrevistada|^escolarizacion de la persona/ },
  { key: "nacionalidad", label: "Nacionalidad", sub: "persona", re: /^nacionalidad de la persona entrevistada|tienes? (usted )?nacionalidad espanola|si usted tiene nacionalidad espanola/ },
  { key: "pais", label: "País de nacimiento", sub: "persona", re: /en que pais ha nacido|^pais de nacimiento/ },
  { key: "estado_civil", label: "Estado civil", sub: "persona", re: /estado civil/ },
  { key: "situacion_profesional", label: "Situación profesional", sub: "trabajo", re: /^situacion profesional de la persona|usted es\W+solo para los que trabajan/ },
  { key: "situacion_laboral", label: "Situación laboral", sub: "trabajo", re: /en cual de las siguientes situaciones se encuentra (usted )?actualmente|^situacion laboral de la persona/ },
  { key: "ocupacion", label: "Ocupación", sub: "trabajo", re: /^ocupacion de la persona/ },
  { key: "provincia", label: "Provincia", sub: "lugar", re: /^provincia\b|provincia, de andalucia, a la que estoy llamando/ },
  { key: "municipio", label: "Tamaño del municipio", sub: "lugar", re: /^tamano (de )?(habitat|municipio)|^tamano habitat/ },
  { key: "padron", label: "Empadronamiento en Andalucía", sub: "lugar", re: /empadronad/ },
  { key: "hogar", label: "Tipo de hogar", sub: "hogar_datos", re: /tipo de hogar (reside|en el que)/ },
  { key: "convivencia", label: "Con quién vive", sub: "hogar_datos", re: /personas que conviven/ },
];
const PROFESSIONAL = RESPONDENT.find((r) => r.key === "situacion_profesional");
function respondentOf(e) {
  if (e._resp !== undefined) return e._resp;
  const t = fold(e.title || "").trim();
  // "¿Usted es…?" and "¿En cuál de las siguientes situaciones…?" ask for the
  // situation at work or the professional one: the answers tell which.
  const professional = (/^\W*usted es\b/.test(t) || /en cual de las siguientes situaciones se encuentra/.test(t)) && /empresario|asalariad|autonom/.test(fold(e.answers || ""));
  e._resp = professional ? PROFESSIONAL : RESPONDENT.find((r) => r.re.test(t)) || null;
  return e._resp;
}
// The theme of a question; the respondent's own data always in theirs.
function taxOf(e) {
  const r = respondentOf(e);
  return r ? { theme: "datos", sub: r.sub, title: themeTitle("datos"), subTitle: subTitle("datos", r.sub) } : classify(e);
}

// Where a curated indicator was asked: "28 Barómetros y 131 encuestas del CIS".
function indWhere(i) {
  const waves = waveIndex();
  const n = { barometro: 0, identidad: 0, cis: 0 };
  for (const w of i.waves || []) { const s = (waves.get(w) || {}).series; if (s in n) n[s]++; }
  return listEs([n.barometro ? plural(n.barometro, "Barómetro", "Barómetros") : null, n.identidad ? plural(n.identidad, "encuesta de Identidad", "encuestas de Identidad") : null,
    n.cis ? plural(n.cis, "encuesta del CIS", "encuestas del CIS") : null].filter(Boolean));
}

// The indicator a question is reviewed in. An index joins several questions:
// a question that is also an indicator of its own is sent to that one.
function curatedOf(e) {
  if (!e || !e.curated) return null;
  const inds = state.meta.indicators;
  const ind = inds.find((i) => i.id === e.curated);
  if (!ind || ind.family !== "indices") return ind || null;
  const q = fold(e.wording || e.title).slice(0, 40);
  return inds.find((i) => i.family !== "indices" && fold(i.question || "").slice(0, 40) === q) || ind;
}

// What the list holds: the curated indicators (a link to their page, in their
// subtheme), every question once, and every respondent variable once. The
// questions that an indicator stands for are not listed again.
let CAT = null;
function catalogue(all) {
  if (CAT && CAT.of === all) return CAT;
  const inds = state.meta.indicators.filter((i) => (i.waves || []).length);
  const listed = new Set(inds.map((i) => i.id));
  const items = inds.map((i) => {
    const cats = (i.categories || []).map((c) => c.label);
    return { kind: "ind", id: `ind-${i.id}`, href: `#/indicadores/${i.id}`, title: i.title, meta: `Indicador revisado · ${indWhere(i)}`, n: (i.waves || []).length,
      tax: classify({ title: i.title, wording: i.question || "", answers: cats.join(" · ") }),
      hay: fold([i.title, i.question, i.description, i.family_title, ...cats, ...(i.series || []).map((s) => s.label)].filter(Boolean).join(" ")) };
  });
  const byInd = new Map(items.map((it) => [it.id, it]));
  const standsFor = new Map();
  const groups = new Map();
  for (const e of all) {
    if (isFieldRecord(e)) continue;
    const cur = curatedOf(e);
    if (cur && listed.has(cur.id)) { standsFor.set(e.id, byInd.get(`ind-${cur.id}`)); continue; }
    const r = respondentOf(e);
    if (r) {
      if (!groups.has(r.key)) groups.set(r.key, { r, list: [] });
      groups.get(r.key).list.push(e);
      continue;
    }
    items.push({ kind: "q", id: e.id, e, href: `#/explorador/${e.id}`, n: e.waves.length, tax: classify(e), hay: haystack(e) });
  }
  // The variable's entry: the Barómetro's series when it has three waves or
  // more, else the longest.
  const lead = (e) => (e.series === "barometro" && e.waves.length >= 3 ? 1 : 0);
  const rank = (e) => ({ barometro: 0, identidad: 1, cis: 2 }[e.series] ?? 3);
  for (const { r, list } of groups.values()) {
    list.sort((a, b) => lead(b) - lead(a) || b.waves.length - a.waves.length || rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
    const studies = new Set(list.flatMap((e) => e.waves)).size;
    const it = { kind: "var", id: list[0].id, e: list[0], list, href: `#/explorador/${list[0].id}`, title: r.label, meta: `En ${plural(studies, "encuesta", "encuestas")}`, n: studies,
      tax: taxOf(list[0]), hay: fold(`${r.label} ${list.map(haystack).join(" ")}`) };
    items.push(it);
    for (const e of list) standsFor.set(e.id, it);
  }
  CAT = { of: all, items, standsFor };
  return CAT;
}

// An item that a file writes before its question in brackets ("Feliz. [Para
// comenzar, considerando una escala…]").
const ITEM_STEM = /^([^[\]¿?]{3,80}?)\.?\s+\[([^[\]]{12,})\]?\s*$/;
// A title without the number or code it has in the questionnaire ("17. ¿Y
// podría decirme…", "PC4 A.- ¿Y qué edad…").
const uncode = (t) => String(t || "").trim().replace(/^(?:[A-Z]{1,4}\d+[A-Z]?(?:\s?[A-Z])?(?:\.-|\.|\s?-)\s*|\d{1,3}\.\s+)(?=[¿¡A-Za-zÁÉÍÓÚÑáéíóúñ«"])/, "");
// A question's item and its question: a battery's item ("Valoración: Juanma
// Moreno") or a bracketed one; notes and codes out of both.
function titleParts(e) {
  const bt = batteryTitle(e);
  if (bt.item) return { item: tidyLabel(bt.item), question: tidyLabel(uncode(bt.question)) };
  const m = ITEM_STEM.exec(uncode(e.title));
  if (m) return { item: tidyLabel(m[1]), question: tidyLabel(m[2].replace(/\.{3}$/, "…")) };
  return { item: null, question: tidyLabel(uncode(e.title)) };
}

const KIND = { ind: 0, var: 1, q: 2 };
const itemTitle = (it) => it.title || it.e.title;

export function explorerList(current, query = "") {
  const all = ALL || state.meta.explorer;
  const { items, standsFor } = catalogue(all);
  const match = makeMatcher(query);
  // The question open is in the list, also when an indicator stands for it.
  const here = current && standsFor.get(current);
  const extra = here && here.kind === "ind" ? all.filter((e) => e.id === current).map((e) => ({ kind: "q", id: e.id, e, href: `#/explorador/${e.id}`, n: e.waves.length, tax: classify(e), hay: haystack(e), curated: true })) : [];
  const pool = [...items, ...extra];
  // A search scores the words found in all the text; more when they are in the
  // title, most when the title is the search ("edad", "sexo"); and the curated
  // indicators, the longest and checked series, a point more.
  const asked = fold(query).trim();
  const scoreOf = (it) => {
    const s = match(it.hay);
    if (!s) return 0;
    const t = fold(itemTitle(it));
    return s + (match(t) ? 1 : 0) + (t === asked ? 2 : 0) + (it.kind === "ind" ? 1 : 0);
  };
  const scored = match ? pool.map((it) => ({ it, s: scoreOf(it) })).filter((x) => x.s > 0) : pool.map((it) => ({ it, s: 0 }));
  const found = scored.sort((a, b) => b.s - a.s || KIND[a.it.kind] - KIND[b.it.kind] || b.it.n - a.it.n || (itemTitle(a.it) < itemTitle(b.it) ? -1 : 1)).map((x) => x.it);
  const score = new Map(scored.map((x) => [x.it.id, x.s]));
  const isCurrent = (it) => it.kind !== "ind" && current && (it.id === current || (it.kind === "var" && it.list.some((e) => e.id === current)));
  // Next to what was found: the questions of the same block of the same questionnaire.
  let near = [];
  if (match && found.length && found.length <= 60) {
    const ids = new Set(found.map((it) => it.id));
    const keys = new Set(found.filter((it) => it.kind === "q").flatMap((it) => (it.e.variables || []).map((v) => `${newest(it.e)}|${block(v)}`)));
    near = items.filter((it) => it.kind === "q" && !ids.has(it.id) && (it.e.variables || []).some((v) => keys.has(`${newest(it.e)}|${block(v)}`))).slice(0, 30);
  }
  const side = $("#exp-list") && $("#exp-list").closest(".side");
  if (side) side.classList.toggle("searching", !!match);
  const nInd = found.filter((it) => it.kind === "ind").length, nQ = found.length - nInd;
  $("#exp-count").textContent = `${plural(nQ, "pregunta", "preguntas")}${nInd ? ` y ${plural(nInd, "indicador", "indicadores")}` : ""}${ALL ? "" : " (cargando todas…)"}`;
  const row = (it) => {
    if (it.kind === "ind") return el("li", { class: "ind-item" }, el("a", { href: it.href, title: it.title }, el("strong", { class: "item", text: it.title }), el("span", { class: "meta", text: it.meta })));
    if (it.kind === "var") return el("li", {}, el("a", { href: it.href, "aria-current": isCurrent(it) ? "true" : null, title: `${it.title}: la serie más larga; las demás encuestas, en su página` }, it.title, el("span", { class: "meta", text: it.meta })));
    const e = it.e;
    const tp = titleParts(e);
    return el("li", {}, el("a", { href: it.href, "aria-current": isCurrent(it) ? "true" : null, title: tidyLabel(e.title) },
      tp.item ? [el("strong", { class: "item", text: tp.item }), el("span", { class: "qline", text: tp.question })] : tp.question,
      el("span", { class: "meta", text: `${askedWhere(e)}${it.curated ? " · también en los indicadores" : ""}` })));
  };
  // By theme and subtheme: what belongs together is read together.
  const groups = new Map();
  for (const it of found) {
    const t = it.tax;
    const k = `${t.theme}|${t.sub}`;
    if (!groups.has(k)) groups.set(k, { t, list: [], best: 0 });
    const g = groups.get(k);
    g.list.push(it);
    g.best = Math.max(g.best, score.get(it.id) || 0);
  }
  const themeOrder = THEMES_Q.map((t) => t.id).concat(["otros"]);
  const subOrder = (t) => { const th = THEMES_Q.find((x) => x.id === t.theme); return th ? th.subs.findIndex(([k]) => k === t.sub) : 99; };
  const curItem = found.find(isCurrent);
  const curTax = curItem ? curItem.tax : null;
  const kids = [];
  if (match) {
    // A search: the groups with the best answers first (on a tie, those with an
    // indicator), each with its questions.
    const hasInd = (g) => (g.list.some((it) => it.kind === "ind") ? 1 : 0);
    for (const g of [...groups.values()].sort((a, b) => b.best - a.best || hasInd(b) - hasInd(a) || b.list.length - a.list.length)) {
      kids.push(el("li", { class: "list-head", text: `${g.t.title} › ${g.t.subTitle} (${g.list.length})` }));
      kids.push(...g.list.slice(0, 40).map(row));
    }
  } else {
    // The whole catalogue: themes, then subthemes, folded; the current one
    // open. In each subtheme the indicators first, then the longest series.
    const byTheme = new Map();
    for (const g of groups.values()) {
      if (!byTheme.has(g.t.theme)) byTheme.set(g.t.theme, []);
      byTheme.get(g.t.theme).push(g);
      g.list.sort((a, b) => KIND[a.kind] - KIND[b.kind] || b.n - a.n || (itemTitle(a) < itemTitle(b) ? -1 : 1));
    }
    for (const th of themeOrder) {
      const subs = (byTheme.get(th) || []).sort((a, b) => subOrder(a.t) - subOrder(b.t));
      if (!subs.length) continue;
      const total = subs.reduce((n, g) => n + g.list.length, 0);
      const openTheme = curTax && curTax.theme === th;
      kids.push(el("li", { class: "tax-theme" }, el("details", { open: openTheme }, el("summary", { text: `${subs[0].t.title} (${total.toLocaleString("es-ES")})` }),
        el("ul", { class: "list" }, subs.map((g) => el("li", { class: "tax-sub" }, el("details", { open: openTheme && curTax.sub === g.t.sub },
          el("summary", { text: `${g.t.subTitle} (${g.list.length.toLocaleString("es-ES")})` }),
          el("ul", { class: "list" }, g.list.slice(0, 200).map(row)))))))));
    }
  }
  if (near.length) {
    kids.push(el("li", { class: "list-head", text: `En el mismo bloque del cuestionario (${near.length})` }));
    kids.push(...near.map(row));
  }
  $("#exp-list").replaceChildren(...kids);
  // On phones a select stands for the list, so that the chart comes first;
  // an indicator's option leads to its page (renderExplorer sends it there).
  const sel = $("#exp-select");
  if (sel) {
    sel.replaceChildren(...found.slice(0, 500).map((it) => {
      const tp = it.kind === "q" ? titleParts(it.e) : null;
      const text = it.kind === "ind" ? `${it.title} (indicador)` : it.kind === "var" ? it.title : tp.item ? `${tp.item} · ${tp.question}` : tp.question;
      return el("option", { value: it.id, selected: isCurrent(it), text });
    }));
  }
}

// The other surveys of a respondent variable (age, sex...), on its page.
function sameVariable(entry) {
  const it = CAT && CAT.standsFor.get(entry.id);
  if (!it || it.kind !== "var" || it.list.length < 2) return null;
  // Each by the survey it was asked in: its wave, or its waves from first to
  // last; the longest series first, then the newest.
  const waves = waveIndex();
  const dated = (e) => e.waves.map((w) => waves.get(w)).filter(Boolean).sort((a, b) => a.date - b.date);
  const last = (e) => { const ws = dated(e); return ws.length ? +ws[ws.length - 1].date : 0; };
  const others = it.list.filter((e) => e.id !== entry.id).sort((a, b) => b.waves.length - a.waves.length || last(b) - last(a));
  const where = (e) => {
    const ws = dated(e);
    if (ws.length === 1) return waveName(ws[0]);
    if (ws.length > 1) return `${askedWhere(e)}, de ${ws[0].label} a ${ws[ws.length - 1].label}`;
    return askedWhere(e);
  };
  return moreInfo(`${it.title}: la misma variable en ${plural(others.length, "pregunta más", "preguntas más")}`,
    el("ul", { class: "same-var" }, others.map((e) => el("li", {}, el("a", { href: `#/explorador/${e.id}`, text: where(e) }), ` · ${tidyLabel(uncode(e.title))}${e.kind === "mean" ? " (media)" : ""}`))));
}

// The question shown when none is asked for: the longest series of the
// Barómetro among the questions no indicator stands for.
function firstQuestion(all) {
  const q = catalogue(all).items.filter((it) => it.kind === "q").sort((a, b) => (b.e.series === "barometro") - (a.e.series === "barometro") || b.n - a.n)[0];
  return q ? q.e : all[0];
}

export async function renderExplorer(id, token) {
  // An indicator chosen in the phone's select: its own page.
  if (id && id.startsWith("ind-")) { location.replace(`#/indicadores/${id.slice(4)}`); return; }
  if (!ALL) {
    explorerList(id, $("#exp-search").value);
    ALL = await loadQuestions();
    if (token != null && token !== state.routeToken) return;
  }
  const list = ALL;
  const entry = list.find((e) => e.id === id) || state.meta.explorer.find((e) => e.id === id) || firstQuestion(list);
  explorerList(entry.id, $("#exp-search").value);
  setTitle(tidyLabel(entry.title), "Preguntas");
  const data = await loadExp(entry.id);
  if (token != null && token !== state.routeToken) return;
  // A question of one wave, or of a study that is not a wave of the panel: its answers.
  const panelWaves = Object.keys(data.waves).filter((w) => waveIndex().get(w));
  if (panelWaves.length < 2) { renderOneStudy(entry, data); return; }
  const panel = $("#exp-panel");
  const waves = waveIndex();
  const isMean = data.kind === "mean";
  const cats = isMean ? [] : paint(data.categories.map((c) => ({ ...c, label: tidyLabel(c.label) })));
  const pts = (pickV) => Object.entries(data.waves).filter(([w]) => waves.get(w)).map(([w, e]) => {
    const v = pickV(e);
    return v ? { wave: w, date: waves.get(w).date, v: v[0], lo: v[1], hi: v[2], n: e.n } : null;
  }).filter(Boolean);
  const params = new URLSearchParams((location.hash.split("?")[1]) || "");
  // Graduated answers: one line, their balance, unless the answers are asked for.
  const hasSaldo = !isMean && !!data.saldo && Object.values(data.waves).filter((e) => e.v && e.v.saldo).length >= 3;
  const balance = hasSaldo && params.get("medida") !== "respuestas" && (params.get("medida") === "saldo" || !params.get("ver"));
  const options = isMean
    ? [{ key: "mean", label: "Media", colour: colourFor("x", 0), points: pts((e) => e.v.mean) }]
    : balance ? [{ key: "saldo", label: "A favor \u2212 en contra", colour: cssVar("--ord-pos-strong"), points: pts((e) => e.v.saldo) }]
    : cats.map((c) => ({ ...c, points: pts((e) => e.v[c.key]) })).filter((o) => o.points.length);
  const memo = `exp:${entry.id}`;
  const wanted = (params.get("ver") || "").split(",").filter((k) => options.some((o) => o.key === k));
  if (wanted.length) state.visible.set(memo, new Set(wanted));
  if (!state.visible.has(memo)) {
    const vis = new Set();
    const parties = options.filter((o) => MAIN_PARTIES.includes(o.key));
    (parties.length >= 3 ? parties : options.filter((o) => !NEUTRAL.includes(o.key)).sort((a, b) => d3.max(b.points, (p) => p.v) - d3.max(a.points, (p) => p.v)).slice(0, 6)).forEach((o) => vis.add(o.key));
    state.visible.set(memo, vis);
  }
  const visible = state.visible.get(memo);
  const chartHost = el("div", { class: "chart-host" });
  const actions = el("div", { class: "actions" });
  const tableHost = el("div");
  const notes = el("div", { class: "notes" });
  const ordered = Object.keys(data.waves).filter((w) => waves.get(w)).sort((a, b) => waves.get(a).i - waves.get(b).i);
  const newest = data.waves[ordered[ordered.length - 1]];
  const controls = el("div", { class: "controls" });
  if (hasSaldo) {
    const goM = (m) => { const p = new URLSearchParams(params); p.delete("ver"); m ? p.set("medida", m) : p.delete("medida"); location.hash = `#/explorador/${entry.id}${p.toString() ? `?${p}` : ""}`; };
    controls.append(el("div", { class: "control" }, "Medida", el("div", { class: "seg", role: "group", "aria-label": "Medida" },
      el("button", { type: "button", "aria-pressed": balance ? "true" : "false", onclick: () => goM(null), text: "A favor \u2212 en contra" }),
      el("button", { type: "button", "aria-pressed": balance ? "false" : "true", onclick: () => goM("respuestas"), text: "Respuestas" }))));
  }
  const word = (k) => { const c = cats.find((x) => x.key === k); return c ? c.label.toLowerCase() : k.replace(/_/g, " "); };
  const saldoDef = balance ? el("p", { class: "saldo-def" }, el("strong", { text: "A favor \u2212 en contra: " }),
    `% que responde ${(data.saldo.pos || []).map(word).join(" + ")}, menos % que responde ${(data.saldo.neg || []).map(word).join(" + ")}. Va de \u2212100 a +100; las demás respuestas cuentan como 0.`) : null;
  const curated = curatedOf(entry);
  const bases = new Set(Object.values(data.waves).map((e) => e.base).filter(Boolean));
  const isFlag = Object.values(data.waves).some((e) => e.flag);
  const flagBase = isFlag
    ? `Una sola línea: el porcentaje que da esta respuesta. ${bases.has("bateria") ? "En las oleadas cuyo fichero deja vacías las no menciones, la base es quien respondió a alguna opción de la misma pregunta; en las demás, quien tiene un código en esta." : bases.has("todos") ? "Cuando el fichero deja vacías las no menciones, la base es toda la muestra." : "La base es quien respondió a la pregunta."}`
    : bases.has("todos") ? "Porcentaje sobre todos los entrevistados de cada oleada: el fichero no distingue a quien no se le preguntó." : bases.has("preguntados") ? "Porcentaje sobre quienes respondieron a la pregunta." : null;
  const scale = (Object.values(data.waves).find((e) => e.scale) || {}).scale;
  panel.replaceChildren(...[
    el("p", { class: "eyebrow", text: `${taxOf(entry).title} › ${taxOf(entry).subTitle} · ${entry.series === "cis" ? "pregunta repetida en los barómetros del CIS" : "pregunta repetida"}` }),
    (() => { const tp = titleParts(entry); return tp.item ? el("h2", {}, el("span", { class: "item-head", text: `${tp.item}. ` }), el("span", { class: "q-head", text: tp.question })) : el("h2", { text: tidyLabel(uncode(data.title)) }); })(),
    curated ? el("p", { class: "curated-link" }, "Versión revisada: ", el("a", { href: `#/indicadores/${curated.id}`, text: curated.title })) : null,
    el("p", { class: "sub", text: `${ordered.length} oleadas, de ${waves.get(ordered[0]).label} a ${waves.get(ordered[ordered.length - 1]).label}` }),
    newest && newest.wording ? el("p", { class: "question" }, el("span", { class: "tag", text: "Pregunta, en la última oleada" }), newest.wording) : null,
    controls, saldoDef, chartHost, actions, tableHost, notes].filter(Boolean));
  let box = null;
  let shown;
  let showAll = false;
  const draw = () => {
    shown = options.filter((o) => visible.has(o.key) || options.length === 1);
    const holder = el("div");
    const ranked = options.slice().sort((a, b) => d3.max(b.points, (p) => p.v) - d3.max(a.points, (p) => p.v));
    const shownChips = showAll || ranked.length <= 12 ? options : options.filter((o) => ranked.slice(0, 10).includes(o) || visible.has(o.key));
    const lg = options.length > 1 ? legend(shownChips, visible, (k) => {
      visible.has(k) ? visible.delete(k) : visible.add(k);
      const p = new URLSearchParams((location.hash.split("?")[1]) || "");
      p.set("ver", [...visible].join(","));
      if (hasSaldo) p.set("medida", "respuestas");
      history.replaceState(null, "", `#/explorador/${entry.id}?${p}`);
      draw(); tableHost.replaceChildren(); actions.replaceChildren(); addActions();
      const chip = chartHost.querySelector(`.chip[data-key="${CSS.escape(k)}"]`);
      if (chip) chip.focus();
    }) : null;
    if (lg && shownChips.length < options.length) {
      const more = el("button", { type: "button", class: "chip more-chips", text: `${options.length - shownChips.length} respuestas más` });
      more.addEventListener("click", () => { showAll = true; draw(); });
      lg.append(more);
    }
    chartHost.replaceChildren(...[lg, holder].filter(Boolean));
    box = lineChart(holder, { series: shown, unit: isMean ? (scale ? `Media (escala ${scale.replace("-", " a ")})` : "media") : balance ? "A favor \u2212 en contra, en puntos (de \u2212100 a +100)" : "% de entrevistados", mean: isMean, signed: balance, title: balance ? `${titleParts(entry).item || tidyLabel(data.title)}: saldo` : titleParts(entry).item || tidyLabel(data.title), subtitle: "Pregunta agrupada automáticamente entre oleadas. Intervalos de confianza del 95\u00a0%.", exportName: entry.id });
  };
  const addActions = () => {
    tableAndCsv(actions, tableHost, shown || [], { mean: isMean, name: balance ? `${entry.id}_saldo` : entry.id, valueName: balance ? "saldo" : null });
    actions.append(...exportButtons(() => box, () => EXPORT_SOURCE), copyLinkButton());
  };
  draw();
  addActions();
  const noteBox = [el("p", { text: "Esta pregunta se ha agrupado entre oleadas por su etiqueta y sus respuestas, que se alinean por su texto. Antes de leerla como una serie, compara la redacción de cada oleada." }),
    flagBase ? el("p", { text: flagBase }) : null];
  const wording = {};
  for (const [w, e] of Object.entries(data.waves)) wording[w] = { variable: e.variable, text: e.wording || e.label, verbatim: !!e.wording };
  const wb = wordingBlock(wording, waves, { open: false });
  notes.append(moreInfo("Cómo se preguntó en cada oleada y notas", ...noteBox, wb));
  const same = sameVariable(entry);
  if (same) notes.append(same);
  notes.append(entry.series === "cis"
    ? el("p", { class: "source", text: "Origen de los datos: Centro de Investigaciones Sociológicas (CIS), barómetros mensuales: sus entrevistados de Andalucía, con la ponderación autonómica del CIS; el CIS no participa en este panel. Cálculo propio a partir de los microdatos. Agrupación automática de preguntas." })
    : sourceNote(" Agrupación automática de preguntas."));
}

// A question of one study (or of one wave): its answers with their intervals.
function renderOneStudy(entry, data) {
  const panel = $("#exp-panel");
  const [sid, e] = Object.entries(data.waves)[0] || [];
  if (!e) { panel.replaceChildren(el("p", { class: "hint", text: "Esta pregunta no tiene estimaciones." })); return; }
  const w = waveIndex().get(sid);
  const st = (data.studies || {})[sid] || {};
  const day = (x) => (x && x.length >= 10 ? fDay(new Date(`${x.slice(0, 10)}T12:00:00`)) : x || "");
  const studyTitle = w ? (w.series === "barometro" ? `Barómetro Andaluz de ${w.label}` : waveName(w)) : st.title || sid;
  const when = w ? fieldwork(w) : st.start ? `${day(st.start)}${st.end && st.end !== st.start ? `–${day(st.end)}` : ""}` : "";
  const isMean = data.kind === "mean";
  const cats = isMean ? [] : paint(data.categories.map((c) => ({ ...c, label: tidyLabel(c.label) })));
  let rows = isMean ? [{ key: "mean", label: "Media", colour: colourFor("x", 0), v: e.v.mean, n: e.n }]
    : cats.filter((c) => e.v[c.key]).map((c) => ({ key: c.key, label: c.label, colour: c.colour, v: e.v[c.key], n: e.n }));
  // Ordered answers keep their order; the rest go from the largest down, non-answers last.
  if (!data.saldo) rows = rows.sort((a, b) => (NEUTRAL.includes(a.key) - NEUTRAL.includes(b.key)) || b.v[0] - a.v[0]);
  const tp = titleParts(entry);
  const curated = curatedOf(entry);
  const holder = el("div", { class: "chart-host" });
  const scale = e.scale ? ` (escala ${e.scale.replace("-", " a ")})` : "";
  const base = e.flag ? "El porcentaje que da esta respuesta." : e.base === "todos" ? "Porcentaje sobre todos los entrevistados: el fichero no distingue a quien no se le preguntó." : isMean ? `Media${scale} de quienes respondieron.` : "Porcentaje sobre quienes respondieron a la pregunta, con «No sabe» y «No contesta» como respuestas.";
  const source = entry.series === "cis" ? `Origen de los datos: Centro de Investigaciones Sociológicas (CIS), ${studyTitle}: sus entrevistados de Andalucía, con la ponderación autonómica del CIS. Cálculo propio a partir de los microdatos, con intervalos de confianza del 95\u00a0%.`
    : `Fuente: Fundación Centro de Estudios Andaluces (CENTRA), ${studyTitle}. Cálculo propio a partir de los microdatos, con intervalos de confianza del 95\u00a0%.`;
  const csv = () => {
    const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const lines = [["estudio", "variable", "respuesta", isMean ? "media" : "porcentaje", "ic95_inf", "ic95_sup", "n"].join(",")];
    for (const r of rows) lines.push([q(studyTitle), e.variable, q(r.label), r.v[0], r.v[1], r.v[2], r.n ?? ""].join(","));
    download(`${entry.id}.csv`, `\ufeff${lines.join("\n")}`, "text/csv;charset=utf-8");
  };
  panel.replaceChildren(...[
    el("p", { class: "eyebrow", text: `${taxOf(entry).title} › ${taxOf(entry).subTitle} · ${SERIES_NAME[entry.series] || "pregunta"}` }),
    tp.item ? el("h2", {}, el("span", { class: "item-head", text: `${tp.item}. ` }), el("span", { class: "q-head", text: tp.question })) : el("h2", { text: tidyLabel(uncode(data.title)) }),
    curated ? el("p", { class: "curated-link" }, "Versión revisada: ", el("a", { href: `#/indicadores/${curated.id}`, text: curated.title })) : null,
    el("p", { class: "sub", text: `${studyTitle}${when ? ` · trabajo de campo: ${when}` : ""}${e.n ? ` · ${fInt(e.n)} respuestas` : ""}` }),
    e.wording ? el("p", { class: "question" }, el("span", { class: "tag", text: "Pregunta" }), e.wording) : null,
    holder,
    e.v.saldo ? el("p", { class: "hint", text: `Respuestas favorables menos desfavorables: ${fSigned1(e.v.saldo[0])} puntos (IC 95\u00a0%: ${f1(e.v.saldo[1])} a ${f1(e.v.saldo[2])}).` }) : null,
    el("div", { class: "actions" }, el("button", { type: "button", onclick: csv, text: "Descargar CSV" }), copyLinkButton()),
    el("div", { class: "notes" }, moreInfo("Cómo se calcula", el("p", { text: base }), el("p", { text: `Variable ${e.variable} del fichero de microdatos.${st.n ? ` Muestra del estudio: ${fInt(st.n)} entrevistas.` : ""}` })),
      sameVariable(entry),
      el("p", { class: "source", text: source }))].filter(Boolean));
  latestDots(holder, rows, { mean: isMean, wave: sid, waveLabel: w ? w.label : st.title || sid, title: tidyLabel(data.title) });
}

// The rows of the matrix: the opinion questions of the Barómetro asked in
// three or more waves, by their curated title where there is one.
let COV = null;
function coverageRows() {
  if (COV && COV.of === state.meta.coverage) return COV.rows;
  const byId = new Map(state.meta.explorer.map((e) => [e.id, e]));
  // An item without the question it hangs from: "Feliz. [Para comenzar…]" is "Feliz".
  const clean = (t) => { const m = ITEM_STEM.exec(String(t || "").trim()); return tidyLabel(m ? m[1] : t); };
  const stem = (t) => { const m = ITEM_STEM.exec(String(t || "").trim()); return fold(m ? m[2] : t).slice(0, 40); };
  // The respondent's own data (age, sex, province...) are asked in every wave: not here.
  let rows = state.meta.coverage.map((r) => ({ e: byId.get(r.id) || { id: r.id, title: r.title, variables: [] }, ids: [r.id], waves: r.waves.map(Boolean) }))
    .filter(({ e }) => !e.classification && !respondentOf(e) && !isFieldRecord(e));
  // One question that the automatic grouping split in two (its label changed
  // between waves): the two rows share a variable, never a wave, and read the
  // same. One row.
  const vars = (row) => new Set((row.e.variables || []).map((v) => String(v).toLowerCase()));
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i], b = rows[j];
      if (!a || !b || a.e.kind !== b.e.kind || (a.e.curated || null) !== (b.e.curated || null)) continue;
      if (a.waves.some((on, k) => on && b.waves[k])) continue;
      const va = vars(a);
      if (![...vars(b)].some((v) => va.has(v))) continue;
      if (fold(clean(a.e.title)) !== fold(clean(b.e.title)) && stem(a.e.title) !== stem(b.e.title)) continue;
      a.waves = a.waves.map((on, k) => on || b.waves[k]);
      a.ids.push(...b.ids);
      rows[j] = null;
    }
  }
  rows = rows.filter(Boolean);
  // The curated title when the indicator stands for one row; the question's
  // own (its item first) when it stands for several, as the leaders.
  for (const r of rows) r.ind = curatedOf(r.e);
  const perInd = d3.rollup(rows.filter((r) => r.ind), (v) => v.length, (r) => r.ind.id);
  for (const r of rows) {
    const ind = r.ind;
    const bt = batteryTitle(r.e);
    r.title = ind && perInd.get(ind.id) === 1 ? ind.title : clean(bt.item ? `${bt.item} · ${bt.question}` : r.e.title);
    r.href = ind ? `#/indicadores/${ind.id}` : `#/explorador/${r.ids[0]}`;
    r.full = tidyLabel(r.e.title);
    r.total = r.waves.filter(Boolean).length;
  }
  // Long rows that begin the same read the same once cut to the width of the
  // column: what tells them apart goes early in the line (their answers when
  // these differ, else the waves they were asked in).
  const bars = barometers();
  const head = (t) => fold(t).slice(0, 50);
  const groups = d3.groups(rows.filter((r) => r.title.length > 80), (r) => head(r.title)).filter(([, v]) => v.length > 1);
  for (const [, group] of groups) {
    const answers = (r) => String(r.e.answers || "").split(" · ").map(tidyLabel).filter(Boolean).slice(0, 3).join(", ");
    const byAnswers = new Set(group.map(answers)).size === group.length && group.every((r) => answers(r));
    for (const r of group) {
      const on = r.waves.map((x, k) => (x ? bars[k] : null)).filter(Boolean);
      const cut = `${r.title.slice(0, 36).trim()}…`;
      r.title = byAnswers ? `${cut}: ${answers(r)}…` : `${cut} (${on[0].label} a ${on[on.length - 1].label})`;
    }
  }
  rows.sort((a, b) => b.total - a.total);
  for (const r of rows) r.hay = fold(`${r.title} ${r.full} ${r.e.answers || ""}`);
  COV = { of: state.meta.coverage, rows };
  return rows;
}

export function renderCoverage() {
  setTitle("Qué se preguntó y cuándo");
  const host = $("#coverage");
  const bars = barometers();
  // What the page covers: the Barómetro Andaluz, its opinion questions.
  const sub = $("#view-cobertura .sub");
  if (sub) sub.textContent = `Solo el Barómetro Andaluz: cada fila es una pregunta de opinión que se hizo en tres o más de sus ${bars.length} oleadas, y cada columna, una oleada. Los datos de la persona entrevistada (edad, sexo, provincia, estudios, trabajo), que se preguntan en todas, no están. Pulsa una pregunta para ver sus resultados.`;
  const all = coverageRows();
  const q = fold(($("#cov-search").value || "").trim());
  const rows = all.filter((r) => !q || r.hay.includes(q));
  $("#cov-count").textContent = `${rows.length} ${rows.length === 1 ? "pregunta" : "preguntas"}`;
  const years = [];
  bars.forEach((w, i) => { const y = w.date.getFullYear(); if (!years.length || years[years.length - 1].y !== y) years.push({ y, from: i, n: 1 }); else years[years.length - 1].n++; });
  // On a phone each question goes above its row of waves, which fill the width.
  const narrow = (host.clientWidth || window.innerWidth) < 640;
  const cols = narrow ? `repeat(${bars.length}, minmax(0, 1fr)) 30px` : `minmax(240px, 520px) repeat(${bars.length}, 18px) 40px`;
  // Rows are display: contents wrappers, so that the grid keeps its layout
  // and screen readers can move by row and column.
  const grid = el("div", { class: `cov-grid${narrow ? " narrow" : ""}`, role: "table", "aria-label": "Preguntas del Barómetro Andaluz por oleada", style: `grid-template-columns: ${cols}` },
    el("div", { class: "row", "aria-hidden": "true" }, narrow ? null : el("div", { class: "y0" }),
      years.map((y) => el("div", { class: "yr", style: `grid-column: span ${y.n}`, text: narrow && y.y % 2 ? "" : y.y })), narrow ? el("div", { class: "h n", text: "Total" }) : el("div")),
    narrow ? null : el("div", { class: "row", role: "row" },
      el("div", { class: "h0", role: "columnheader", text: "Pregunta" }),
      bars.map((w) => el("div", { class: "h", role: "columnheader", "aria-label": w.label, title: w.label, text: w.label.slice(0, 3) })),
      el("div", { class: "h n", role: "columnheader", text: "Total" })));
  for (const r of rows) {
    grid.append(el("div", { class: "row", role: "row" },
      el("a", { class: "t", role: "rowheader", href: r.href, title: r.ids.length > 1 ? `${r.full} (dos preguntas del explorador que son la misma)` : r.full, text: r.title, style: narrow ? "grid-column: 1 / -1" : null }),
      r.waves.map((on, i) => el("div", { role: "cell", class: `c${on ? " on" : ""}`, "aria-label": `${bars[i].label}: ${on ? "se preguntó" : "no se preguntó"}`, title: `${bars[i].label}: ${on ? "se preguntó" : "no se preguntó"}` })),
      el("div", { class: "n", role: "cell", text: r.total })));
  }
  host.replaceChildren(grid);
}
