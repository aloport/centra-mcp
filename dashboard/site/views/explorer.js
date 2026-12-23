// Every question asked in three or more Barómetros, grouped automatically,
// and the matrix of which question was asked when.
import { d3, el, $, state, fold, loadExp, waveIndex, barometers, setTitle, batteryTitle, tidyLabel, cssVar } from "../lib/core.js";
import { paint, MAIN_PARTIES, NEUTRAL, colourFor } from "../lib/colours.js";
import { lineChart } from "../lib/linechart.js";
import { wordingBlock } from "../lib/wording.js";
import { exportButtons } from "../lib/export.js";
import { legend, tableAndCsv, sourceNote, eventsToggle, copyLinkButton, EXPORT_SOURCE, moreInfo } from "../lib/ui.js";

export function explorerList(current, query = "") {
  const q = fold(query.trim());
  const items = state.meta.explorer
    .filter((e) => !q || fold(`${e.title} ${e.wording || ""} ${(e.variables || []).join(" ")}`).includes(q))
    .sort((a, b) => b.waves.length - a.waves.length);
  $("#exp-count").textContent = `${items.length} ${items.length === 1 ? "pregunta" : "preguntas"}`;
  const row = (e) => {
    const bt = batteryTitle(e);
    return el("li", {}, el("a", { href: `#/explorador/${e.id}`, "aria-current": e.id === current ? "true" : null, title: e.title },
      bt.item ? [el("strong", { class: "item", text: bt.item }), el("span", { class: "qline", text: bt.question })] : e.title,
      el("span", { class: "meta", text: `${e.waves.length} oleadas · ${e.kind === "mean" ? "media" : "respuestas"}${e.curated ? " · tiene versión armonizada" : ""}` })));
  };
  const questions = items.filter((e) => !e.classification), classif = items.filter((e) => e.classification);
  $("#exp-list").replaceChildren(...questions.map(row), ...(classif.length ? [el("li", { class: "list-head", text: "Variables de clasificación" }), ...classif.map(row)] : []));
  // On phones a select stands for the list, so that the chart comes first.
  const sel = $("#exp-select");
  if (sel) sel.replaceChildren(...items.map((e) => { const bt = batteryTitle(e); return el("option", { value: e.id, selected: e.id === current, text: bt.item ? `${bt.item} · ${bt.question}` : e.title }); }));
}

export async function renderExplorer(id, token) {
  const list = state.meta.explorer;
  const entry = list.find((e) => e.id === id) || list.slice().sort((a, b) => b.waves.length - a.waves.length)[0];
  explorerList(entry.id, $("#exp-search").value);
  setTitle(entry.title, "Preguntas repetidas");
  const data = await loadExp(entry.id);
  if (token != null && token !== state.routeToken) return;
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
  controls.append(eventsToggle(() => renderExplorer(id)));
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
    el("p", { class: "eyebrow", text: "Pregunta repetida, agrupada automáticamente" }),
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
  notes.append(sourceNote(" Agrupación automática de preguntas."));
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
