// Every question of every Andalusian study of the CENTRA: the repeated ones
// grouped automatically across waves, the rest on their own; and the matrix
// of which question was asked when.
import { d3, el, $, state, fold, makeMatcher, loadExp, loadQuestions, askedWhere, SERIES_NAME, waveIndex, barometers, setTitle, batteryTitle, tidyLabel, cssVar, fieldwork, fDay, fInt, f1, f2, fSigned1, download, waveName } from "../lib/core.js";
import { latestDots } from "../lib/dots.js";
import { classify, THEMES_Q } from "../lib/taxonomy.js";
import { paint, MAIN_PARTIES, NEUTRAL, colourFor } from "../lib/colours.js";
import { lineChart } from "../lib/linechart.js";
import { wordingBlock } from "../lib/wording.js";
import { exportButtons } from "../lib/export.js";
import { legend, tableAndCsv, sourceNote, copyLinkButton, EXPORT_SOURCE, moreInfo } from "../lib/ui.js";

// Every question once loaded (data/preguntas.json); the repeated ones before.
let ALL = null;
const open = new Set();

const haystack = (e) => e._f || (e._f = fold(`${e.title} ${e.wording || ""} ${e.answers || ""} ${(e.variables || []).join(" ")} ${e.source || ""}`));

// The block of the questionnaire a variable belongs to: P1306 and P1306_1 are
// in P130; BARVAC4_7 in BARVAC.
const block = (v) => String(v).replace(/_.*$/, "").replace(/[0-9]$/, "");
const newest = (e) => e.waves[e.waves.length - 1];

export function explorerList(current, query = "") {
  const all = ALL || state.meta.explorer;
  const match = makeMatcher(query);
  const scored = match ? all.map((e) => ({ e, s: match(haystack(e)) })).filter((x) => x.s > 0) : all.map((e) => ({ e, s: 0 }));
  const items = scored.sort((a, b) => b.s - a.s || b.e.waves.length - a.e.waves.length || (a.e.title < b.e.title ? -1 : 1)).map((x) => x.e);
  const score = new Map(scored.map((x) => [x.e.id, x.s]));
  // Next to what was found: the questions of the same block of the same questionnaire.
  let near = [];
  if (match && items.length && items.length <= 60) {
    const found = new Set(items.map((e) => e.id));
    const keys = new Set(items.flatMap((e) => (e.variables || []).map((v) => `${newest(e)}|${block(v)}`)));
    near = all.filter((e) => !found.has(e.id) && (e.variables || []).some((v) => keys.has(`${newest(e)}|${block(v)}`))).slice(0, 30);
  }
  const side = $("#exp-list") && $("#exp-list").closest(".side");
  if (side) side.classList.toggle("searching", !!match);
  $("#exp-count").textContent = `${items.length.toLocaleString("es-ES")} ${items.length === 1 ? "pregunta" : "preguntas"}${ALL ? "" : " (cargando todas…)"}`;
  const row = (e) => {
    const bt = batteryTitle(e);
    return el("li", {}, el("a", { href: `#/explorador/${e.id}`, "aria-current": e.id === current ? "true" : null, title: e.title },
      bt.item ? [el("strong", { class: "item", text: bt.item }), el("span", { class: "qline", text: bt.question })] : e.title,
      el("span", { class: "meta", text: `${askedWhere(e)}${e.curated ? " · también en los indicadores" : ""}` })));
  };
  // By theme and subtheme: what belongs together is read together.
  const groups = new Map();
  for (const e of items) {
    const t = classify(e);
    const k = `${t.theme}|${t.sub}`;
    if (!groups.has(k)) groups.set(k, { t, list: [], best: 0 });
    const g = groups.get(k);
    g.list.push(e);
    g.best = Math.max(g.best, score.get(e.id) || 0);
  }
  const themeOrder = THEMES_Q.map((t) => t.id).concat(["otros"]);
  const subOrder = (t) => { const th = THEMES_Q.find((x) => x.id === t.theme); return th ? th.subs.findIndex(([k]) => k === t.sub) : 99; };
  const cur = current ? all.find((e) => e.id === current) : null;
  const curTax = cur ? classify(cur) : null;
  const kids = [];
  if (match) {
    // A search: the groups with the best answers first, each with its questions.
    for (const g of [...groups.values()].sort((a, b) => b.best - a.best || b.list.length - a.list.length)) {
      kids.push(el("li", { class: "list-head", text: `${g.t.title} › ${g.t.subTitle} (${g.list.length})` }));
      kids.push(...g.list.slice(0, 40).map(row));
    }
  } else {
    // The whole catalogue: themes, then subthemes, folded; the current one open.
    const byTheme = new Map();
    for (const g of groups.values()) {
      if (!byTheme.has(g.t.theme)) byTheme.set(g.t.theme, []);
      byTheme.get(g.t.theme).push(g);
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
  // On phones a select stands for the list, so that the chart comes first.
  const sel = $("#exp-select");
  if (sel) sel.replaceChildren(...items.slice(0, 500).map((e) => { const bt = batteryTitle(e); return el("option", { value: e.id, selected: e.id === current, text: bt.item ? `${bt.item} · ${bt.question}` : e.title }); }));
}

export async function renderExplorer(id, token) {
  if (!ALL) {
    explorerList(id, $("#exp-search").value);
    ALL = await loadQuestions();
    if (token != null && token !== state.routeToken) return;
  }
  const list = ALL;
  const entry = list.find((e) => e.id === id) || state.meta.explorer.find((e) => e.id === id) || state.meta.explorer.slice().sort((a, b) => b.waves.length - a.waves.length)[0];
  explorerList(entry.id, $("#exp-search").value);
  setTitle(entry.title, "Preguntas");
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
  const curated = entry.curated && state.meta.indicators.find((i) => i.id === entry.curated);
  const bases = new Set(Object.values(data.waves).map((e) => e.base).filter(Boolean));
  const isFlag = Object.values(data.waves).some((e) => e.flag);
  const flagBase = isFlag
    ? `Una sola línea: el porcentaje que da esta respuesta. ${bases.has("bateria") ? "En las oleadas cuyo fichero deja vacías las no menciones, la base es quien respondió a alguna opción de la misma pregunta; en las demás, quien tiene un código en esta." : bases.has("todos") ? "Cuando el fichero deja vacías las no menciones, la base es toda la muestra." : "La base es quien respondió a la pregunta."}`
    : bases.has("todos") ? "Porcentaje sobre todos los entrevistados de cada oleada: el fichero no distingue a quien no se le preguntó." : bases.has("preguntados") ? "Porcentaje sobre quienes respondieron a la pregunta." : null;
  const scale = (Object.values(data.waves).find((e) => e.scale) || {}).scale;
  panel.replaceChildren(...[
    el("p", { class: "eyebrow", text: `${classify(entry).title} › ${classify(entry).subTitle} · ${entry.series === "cis" ? "pregunta repetida en los barómetros del CIS" : "pregunta repetida"}` }),
    (() => { const bt = batteryTitle(entry); return bt.item ? el("h2", {}, el("span", { class: "item-head", text: `${bt.item}. ` }), el("span", { class: "q-head", text: bt.question })) : el("h2", { text: data.title }); })(),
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
    box = lineChart(holder, { series: shown, unit: isMean ? (scale ? `Media (escala ${scale.replace("-", " a ")})` : "media") : balance ? "A favor \u2212 en contra, en puntos (de \u2212100 a +100)" : "% de entrevistados", mean: isMean, signed: balance, title: balance ? `${data.title}: saldo` : data.title, subtitle: "Pregunta agrupada automáticamente entre oleadas. Intervalos de confianza del 95\u00a0%.", exportName: entry.id });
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
  const bt = batteryTitle(entry);
  const curated = entry.curated && state.meta.indicators.find((i) => i.id === entry.curated);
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
    el("p", { class: "eyebrow", text: `${classify(entry).title} › ${classify(entry).subTitle} · ${SERIES_NAME[entry.series] || "pregunta"}` }),
    bt.item ? el("h2", {}, el("span", { class: "item-head", text: `${bt.item}. ` }), el("span", { class: "q-head", text: bt.question })) : el("h2", { text: data.title }),
    curated ? el("p", { class: "curated-link" }, "Versión revisada: ", el("a", { href: `#/indicadores/${curated.id}`, text: curated.title })) : null,
    el("p", { class: "sub", text: `${studyTitle}${when ? ` · trabajo de campo: ${when}` : ""}${e.n ? ` · ${fInt(e.n)} respuestas` : ""}` }),
    e.wording ? el("p", { class: "question" }, el("span", { class: "tag", text: "Pregunta" }), e.wording) : null,
    holder,
    e.v.saldo ? el("p", { class: "hint", text: `Respuestas favorables menos desfavorables: ${fSigned1(e.v.saldo[0])} puntos (IC 95\u00a0%: ${f1(e.v.saldo[1])} a ${f1(e.v.saldo[2])}).` }) : null,
    el("div", { class: "actions" }, el("button", { type: "button", onclick: csv, text: "Descargar CSV" }), copyLinkButton()),
    el("div", { class: "notes" }, moreInfo("Cómo se calcula", el("p", { text: base }), el("p", { text: `Variable ${e.variable} del fichero de microdatos.${st.n ? ` Muestra del estudio: ${fInt(st.n)} entrevistas.` : ""}` })),
      el("p", { class: "source", text: source }))].filter(Boolean));
  latestDots(holder, rows, { mean: isMean, wave: sid, waveLabel: w ? w.label : st.title || sid, title: data.title });
}

export function renderCoverage() {
  setTitle("Qué se preguntó y cuándo");
  const host = $("#coverage");
  const bars = barometers();
  const q = fold(($("#cov-search").value || "").trim());
  const rows = state.meta.coverage.filter((r) => !q || fold(r.title).includes(q));
  $("#cov-count").textContent = `${rows.length} ${rows.length === 1 ? "pregunta" : "preguntas"}`;
  const years = [];
  bars.forEach((w, i) => { const y = w.date.getFullYear(); if (!years.length || years[years.length - 1].y !== y) years.push({ y, from: i, n: 1 }); else years[years.length - 1].n++; });
  // Rows are display: contents wrappers, so that the grid keeps its layout
  // and screen readers can move by row and column.
  const grid = el("div", { class: "cov-grid", role: "table", "aria-label": "Preguntas por oleada", style: `grid-template-columns: minmax(240px, 420px) repeat(${bars.length}, 18px) 40px` },
    el("div", { class: "row", "aria-hidden": "true" }, el("div", { class: "y0" }), years.map((y) => el("div", { class: "yr", style: `grid-column: span ${y.n}`, text: y.y })), el("div")),
    el("div", { class: "row", role: "row" },
      el("div", { class: "h0", role: "columnheader", text: "Pregunta" }),
      bars.map((w) => el("div", { class: "h", role: "columnheader", "aria-label": w.label, title: w.label, text: w.label.slice(0, 3) })),
      el("div", { class: "h n", role: "columnheader", text: "Total" })));
  for (const r of rows) {
    const bt = batteryTitle(r);
    grid.append(el("div", { class: "row", role: "row" },
      el("a", { class: "t", role: "rowheader", href: `#/explorador/${r.id}`, title: r.title, text: bt.item ? `${bt.item} · ${bt.question}` : r.title }),
      r.waves.map((on, i) => el("div", { role: "cell", class: `c${on ? " on" : ""}`, "aria-label": `${bars[i].label}: ${on ? "se preguntó" : "no se preguntó"}`, title: `${bars[i].label}: ${on ? "se preguntó" : "no se preguntó"}` })),
      el("div", { class: "n", role: "cell", text: d3.sum(r.waves) })));
  }
  host.replaceChildren(grid);
}
