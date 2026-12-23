// Profiles: how opinion changes with age (three bands), sex and university
// education. A picker of little figures builds a profile and shows what sets it
// apart from Andalusia as a whole; below, the biggest gaps on each of the three.
// Data: data/perfiles.json (dashboard/R/profiles.R), the last four waves of
// each question within the last year and a half pooled.
import { d3, el, $, state, f1, f2, fInt, getJSON, setTitle, cssVar } from "../lib/core.js";
import { figure, profileName, AGE, SEX, EDU } from "../lib/pictos.js";
import { itemTitle, itemSub, itemPeriod } from "../lib/provcontrasts.js";
import { saldoWordsById } from "../lib/saldo.js";
import { moreInfo } from "../lib/ui.js";
import { showTip, hideTip } from "../lib/tooltip.js";

let PERF = null;
const loadPerfiles = async () => (PERF = PERF || (await getJSON("data/perfiles.json").catch(() => null)));

const MIN = { pct: 3, saldo: 6, media: 0.2, nota: 0.3 };
const fmtOf = (unit) => (unit === "saldo" ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : unit === "pct" ? (v) => `${f1(v)} %` : f2);
const BREAKDOWN = { edad: "desg_edad", sexo: "desg_sexo", estudios: "desg_estudios" };

// The figure of a group of one dimension.
const groupFigure = (dim, key, size) => figure({ age: dim === "edad" ? key : null, sex: dim === "sexo" ? key : null, uni: dim === "estudios" ? key : null, size });

// A dot track: one row per group, its figure, its value and its margin, and Andalusia as a dashed line.
function groupRows(host, it, dim, groups) {
  const fmt = fmtOf(it.unit);
  const vals = it.groups.flatMap((g) => [g.lo, g.hi]).concat([it.total]);
  let lo = d3.min(vals), hi = d3.max(vals);
  if (it.unit === "pct") lo = Math.max(0, lo - (hi - lo) * 0.25);
  const pad = (hi - lo) * 0.08 || 1;
  const width = Math.max(220, host.clientWidth || 300), rowH = 40, labW = dim === "estudios" ? 74 : dim === "sexo" ? 62 : 52, valW = 58;
  const x = d3.scaleLinear().domain([lo - pad, hi + pad]).range([labW + 34, width - valW]);
  const SHORT = { "18_44": "18-44", "45_64": "45-64", "65_mas": "65 o más", mujer: "Mujeres", hombre: "Hombres", uni: "Univ.", no_uni: "Sin univ." };
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${groups.length * rowH + 16}`).attr("width", width).attr("height", groups.length * rowH + 16).attr("class", "group-rows")
    .attr("role", "img").attr("aria-label", it.groups.map((g) => `${groups.find((x0) => x0.key === g.key).label}: ${fmt(g.v)}`).join(", ") + `. Andalucía: ${fmt(it.total)}`);
  const tx = x(it.total);
  svg.append("line").attr("class", "gr-total").attr("x1", tx).attr("x2", tx).attr("y1", 2).attr("y2", groups.length * rowH + 2);
  svg.append("text").attr("class", "gr-total-l").attr("x", tx).attr("y", groups.length * rowH + 13).attr("text-anchor", "middle").text(`Andalucía ${fmt(it.total)}`);
  groups.forEach((gr, i) => {
    const g = it.groups.find((x0) => x0.key === gr.key);
    if (!g) return;
    const y = i * rowH + rowH / 2;
    const fig = groupFigure(dim, gr.key, 30);
    fig.setAttribute("x", 0); fig.setAttribute("y", y - 15);
    svg.node().append(fig);
    svg.append("text").attr("class", "gr-lab").attr("x", 22).attr("y", y).attr("dy", "0.35em").text(SHORT[gr.key] || gr.label);
    svg.append("line").attr("class", "gr-track").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", y).attr("y2", y);
    svg.append("line").attr("class", "gr-ci").attr("x1", x(g.lo)).attr("x2", x(g.hi)).attr("y1", y).attr("y2", y);
    svg.append("circle").attr("class", `gr-dot${gr.key === it.high ? " hi" : gr.key === it.low ? " lo" : ""}`).attr("cx", x(g.v)).attr("cy", y).attr("r", 6.5)
      .on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, gr.label, itemTitle(it), [{ colour: cssVar("--ord-pos-strong"), value: fmt(g.v), label: "", ci: `IC 95 %: ${fmt(g.lo)} a ${fmt(g.hi)} · ${fInt(g.n)} entrevistas` }]))
      .on("pointerleave", hideTip);
    svg.append("text").attr("class", "gr-val").attr("x", width - 2).attr("y", y).attr("dy", "0.35em").attr("text-anchor", "end").text(fmt(g.v));
  });
  host.replaceChildren(svg.node());
}

// Combines the twelve profile cells of the chosen groups, weighted by interviews.
function combine(item, cells, sel) {
  let sw = 0, sv = 0, sse = 0, n = 0;
  cells.forEach((ck) => {
    const [a, s, u] = ck.split(".");
    if ((sel.age && a !== sel.age) || (sel.sex && s !== sel.sex) || (sel.uni && u !== sel.uni)) return;
    const c = item.cells[ck];
    if (!c) return;
    sw += c[2]; sv += c[2] * c[0]; n += c[2];
  });
  if (!sw) return null;
  cells.forEach((ck) => {
    const [a, s, u] = ck.split(".");
    if ((sel.age && a !== sel.age) || (sel.sex && s !== sel.sex) || (sel.uni && u !== sel.uni)) return;
    const c = item.cells[ck];
    if (c) sse += (c[2] / sw) ** 2 * c[1] ** 2;
  });
  return { v: sv / sw, se: Math.sqrt(sse), n };
}

// How much a topic counts: parties, government, politics, economy, problems
// and identity in full; ideology a little less; recalled past vote less;
// media and social networks much less (and at most one of them per list).
const TOPIC = { partidos_simpatia: 1, partidos_intencion: 1, partidos_recuerdo: 0.6, lideres: 1, politica: 1, economia: 1, problemas: 1, ideologia: 0.85, identidad: 1, medios: 0.35 };
const topicWeight = (it) => TOPIC[it.family] ?? 0.8;

// What sets a profile apart: differences beyond sampling error (Benjamini-Hochberg over every answer) and of a reportable size.
function standOut(perfil, sel) {
  const rows = [];
  for (const it of perfil.items) {
    const c = combine(it, perfil.cells, sel);
    if (!c) continue;
    const d = c.v - it.total;
    const z = d / (c.se || 1e-9);
    const p = 2 * (1 - normalCdf(Math.abs(z)));
    rows.push({ it, v: c.v, n: c.n, d, p, rel: Math.abs(d) / MIN[it.unit], score: (Math.abs(d) / MIN[it.unit]) * topicWeight(it) });
  }
  const sorted = rows.slice().sort((a, b) => a.p - b.p);
  const m = sorted.length;
  let kmax = 0;
  sorted.forEach((r, i) => { if (r.p <= ((i + 1) / m) * 0.05) kmax = i + 1; });
  const keep = new Set(sorted.slice(0, kmax));
  // One answer per question: the one that moves most.
  const best = new Map();
  for (const r of rows) {
    if (!keep.has(r) || r.rel < 1) continue;
    const k = `${r.it.indicator}.${r.it.series}`;
    if (!best.has(k) || best.get(k).score < r.score) best.set(k, r);
  }
  const out = [], perLabel = new Map(), perInd = new Map();
  let media = 0;
  for (const r of [...best.values()].sort((a, b) => b.score - a.score)) {
    const l = itemTitle(r.it), n0 = perLabel.get(l) || 0, i0 = perInd.get(r.it.indicator) || 0;
    // At most two cards of one question (a battery of symbols counts as one) and of one answer.
    if (n0 >= 2 || i0 >= 2) continue;
    if (r.it.family === "medios") { if (media >= 1) continue; media++; }
    perLabel.set(l, n0 + 1);
    perInd.set(r.it.indicator, i0 + 1);
    out.push(r);
  }
  return out;
}

// The portrait of a profile: the same key questions for every profile, with
// Andalusia beside each figure and an arrow where the gap is clear.
const PORTRAIT = [
  { title: "Votaría en unas autonómicas", indicator: "intencion_voto", keys: ["pp", "psoe", "vox", "por_andalucia", "aa", "salf"], top: 3 },
  { title: "Gestión de Juanma Moreno", indicator: "gestion_moreno", keys: ["saldo"] },
  { title: "Su economía personal", indicator: "economia_personal_actual", keys: ["saldo"] },
  { title: "Ideología (1 izquierda, 10 derecha)", indicator: "ideologia_media", keys: ["mean"] },
  { title: "Primer problema de Andalucía", indicator: "problema_andalucia", keys: null, top: 2 },
  { title: "Se siente andaluz", indicator: "sentimiento_pertenencia", keys: null, top: 1, prefer: /andaluz/ },
];

function portrait(perfil, sel) {
  const tiles = [];
  for (const p of PORTRAIT) {
    const items = perfil.items.filter((it) => it.indicator === p.indicator && (!it.series || it.series === "main" || it.series === (perfil.items.find((x) => x.indicator === p.indicator) || {}).series));
    if (!items.length) continue;
    let rows = items.map((it) => ({ it, c: combine(it, perfil.cells, sel) })).filter((r) => r.c);
    if (p.keys) rows = rows.filter((r) => p.keys.includes(r.it.key)).sort((a, b) => p.keys.indexOf(a.it.key) - p.keys.indexOf(b.it.key));
    if (p.prefer) rows = rows.filter((r) => p.prefer.test(String(r.it.label).toLowerCase())).concat(rows.filter((r) => !p.prefer.test(String(r.it.label).toLowerCase())));
    if (!p.keys || p.top) rows = rows.slice().sort((a, b) => (p.prefer ? 0 : b.c.v - a.c.v)).slice(0, p.top || 3);
    if (!rows.length) continue;
    const isSaldo = rows[0].it.key === "saldo";
    tiles.push(el("a", { class: "pt-tile", href: `#/indicadores/${p.indicator}` },
      el("span", { class: "pt-t", text: p.title }),
      el("div", { class: "pt-rows" }, rows.map((r) => {
        const fmt = fmtOf(r.it.unit);
        const d = r.c.v - r.it.total, z = d / (r.c.se || 1e-9);
        const clear = Math.abs(z) > 2.5 && Math.abs(d) >= MIN[r.it.unit];
        const name = isSaldo ? saldoWordsById(r.it.indicator).short : r.it.key === "mean" ? "Media" : itemTitle(r.it);
        return el("div", { class: "pt-row" },
          el("span", { class: "pt-n", text: name }),
          el("b", { class: `pt-v${clear ? (d > 0 ? " up" : " down") : ""}`, text: `${clear ? (d > 0 ? "\u25B2 " : "\u25BC ") : ""}${fmt(r.c.v)}` }),
          el("span", { class: "pt-a", text: `Andalucía ${fmt(r.it.total)}` }));
      }))));
  }
  return tiles.length ? el("div", { class: "pt-grid" }, tiles) : null;
}

function normalCdf(z) {
  // Abramowitz and Stegun 7.1.26.
  const t = 1 / (1 + 0.3275911 * z / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return 0.5 * (1 + y);
}

function diffRow(r) {
  const fmt = fmtOf(r.it.unit);
  const lo = Math.min(r.v, r.it.total, r.it.unit === "pct" ? 0 : Infinity), hi = Math.max(r.v, r.it.total);
  const pad = (hi - lo) * 0.12 || 1;
  const w = 150, x = d3.scaleLinear().domain([lo - (r.it.unit === "pct" ? 0 : pad), hi + pad]).range([6, w - 6]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${w} 18`).attr("width", w).attr("height", 18).attr("class", "diff-track").attr("aria-hidden", "true");
  svg.append("line").attr("class", "dt-track").attr("x1", 6).attr("x2", w - 6).attr("y1", 9).attr("y2", 9);
  svg.append("line").attr("class", "dt-gap").attr("x1", x(r.it.total)).attr("x2", x(r.v)).attr("y1", 9).attr("y2", 9);
  svg.append("circle").attr("class", "dt-all").attr("cx", x(r.it.total)).attr("cy", 9).attr("r", 4.5);
  svg.append("circle").attr("class", "dt-me").attr("cx", x(r.v)).attr("cy", 9).attr("r", 5.5);
  const q = new URLSearchParams();
  if (r.it.series && r.it.series !== "main") q.set("serie", r.it.series);
  return el("a", { class: "diff-row", href: `#/indicadores/${r.it.indicator}${q.toString() ? `?${q}` : ""}` },
    el("span", { class: "dr-text" }, el("strong", { text: itemTitle(r.it) }), el("span", { text: itemSub(r.it) })),
    svg.node(),
    el("span", { class: "dr-vals" }, el("b", { text: fmt(r.v) }), ` frente a ${fmt(r.it.total)}`));
}

export async function renderProfiles(params, token) {
  setTitle("Perfiles");
  const host = $("#profiles");
  const data = await loadPerfiles();
  if (token != null && token !== state.routeToken) return;
  if (!data || !data.perfil || !(data.perfil.items || []).length) {
    host.replaceChildren(el("section", { class: "block" }, el("h2", { text: "Perfiles" }), el("p", { class: "hint", text: "Los perfiles todavía no están disponibles." })));
    return;
  }
  const pick = (name, allowed) => (allowed.includes(params.get(name)) ? params.get(name) : null);
  let sel = { age: pick("edad", Object.keys(AGE)), sex: pick("sexo", Object.keys(SEX)), uni: pick("estudios", Object.keys(EDU)) };
  if (!params.toString()) sel = { age: "18_44", sex: null, uni: null };
  const go = (patch) => {
    const next = { ...sel, ...patch };
    const q = new URLSearchParams();
    if (next.age) q.set("edad", next.age);
    if (next.sex) q.set("sexo", next.sex);
    if (next.uni) q.set("estudios", next.uni);
    if (!next.age && !next.sex && !next.uni) q.set("todos", "1");
    location.hash = `#/perfiles?${q}`;
  };
  const choice = (title, dimKey, options, allLabel) => el("div", { class: "pf-choice", role: "group", "aria-label": title },
    el("span", { class: "pf-choice-t", text: title }),
    el("div", { class: "pf-opts" },
      ...Object.entries(options).map(([k, label]) => el("button", { type: "button", class: "pf-opt", "aria-pressed": sel[dimKey] === k ? "true" : "false", "data-focus": `pf-${dimKey}-${k}`,
        onclick: () => go({ [dimKey]: sel[dimKey] === k ? null : k }) },
        figure({ age: dimKey === "age" ? k : null, sex: dimKey === "sex" ? k : null, uni: dimKey === "uni" ? k : null, size: 44 }), el("span", { text: label }))),
      el("button", { type: "button", class: "pf-opt all", "aria-pressed": sel[dimKey] ? "false" : "true", onclick: () => go({ [dimKey]: null }) }, el("span", { text: allLabel }))));
  const rows = standOut(data.perfil, sel);
  const anySel = sel.age || sel.sex || sel.uni;
  const nAll = combine(data.perfil.items[0], data.perfil.cells, sel);
  const more = rows.filter((r) => r.d > 0).slice(0, 6), less = rows.filter((r) => r.d < 0).slice(0, 6);
  const result = el("div", { class: "pf-result" },
    el("div", { class: "pf-who" },
      figure({ age: sel.age, sex: sel.sex, uni: sel.uni, size: 120, title: profileName(sel) }),
      el("p", { class: "pf-name", text: anySel ? profileName(sel) : "Todos los andaluces" }),
      nAll ? el("p", { class: "pf-n", text: `${fInt(nAll.n)} entrevistas en las últimas oleadas` }) : null),
    anySel ? el("div", { class: "pf-body" },
      el("h3", { class: "pf-h", text: "Retrato" }),
      portrait(data.perfil, sel),
      el("h3", { class: "pf-h", text: "Lo que más le distingue" }),
      el("div", { class: "pf-lists" },
      el("div", {}, el("h3", { class: "pf-h up", text: "Más que el conjunto de Andalucía" }), more.length ? el("div", { class: "diff-list" }, more.map(diffRow)) : el("p", { class: "hint", text: "Nada destaca por encima." })),
      el("div", {}, el("h3", { class: "pf-h down", text: "Menos que el conjunto de Andalucía" }), less.length ? el("div", { class: "diff-list" }, less.map(diffRow)) : el("p", { class: "hint", text: "Nada destaca por debajo." }))))
      : el("p", { class: "hint pf-empty", text: "Elige una edad, un sexo o unos estudios (o los tres) para ver en qué se distingue ese perfil del conjunto de Andalucía." }));
  const legend = el("p", { class: "pf-legend" }, el("span", { class: "lg-me" }), "este perfil", el("span", { class: "lg-all" }), "Andalucía");
  const dimsHost = el("div");
  host.replaceChildren(
    el("section", { class: "block" },
      el("h2", { text: "Perfiles" }),
      el("p", { class: "sub", text: "Cómo cambia la opinión con la edad, el sexo y los estudios. Elige un perfil y mira en qué se distingue del conjunto de Andalucía." }),
      el("div", { class: "pf-picker" },
        choice("Edad", "age", AGE, "Todas"),
        choice("Sexo", "sex", SEX, "Ambos"),
        choice("Estudios", "uni", { uni: "Universitarios", no_uni: "Sin universidad" }, "Todos")),
      result,
      anySel ? legend : null,
      moreInfo("Cómo se calcula", el("p", { text: "Se juntan las cuatro últimas oleadas de cada pregunta dentro del último año y medio. Cada perfil combina los doce cruces de edad, sexo y estudios según sus entrevistas. Solo salen las diferencias con el conjunto de Andalucía que superan el error de muestreo (con la corrección de Benjamini y Hochberg por todas las respuestas a la vez) y que tienen un tamaño que merece contarse: 3 puntos en porcentajes, 6 en saldos, 0,2 en medias y 0,3 en notas." }))),
    dimsHost);
  // The biggest gaps on each dimension, as figures on a line.
  for (const d of data.dims || []) {
    if (!(d.items || []).length) continue;
    const grid = el("div", { class: "pf-grid" });
    const groups = d.groups.map((g) => ({ ...g, label: g.key === "no_uni" ? "Sin universidad" : g.label }));
    const showN = 6;
    const sec = el("section", { class: "block" },
      el("div", { class: "section-head" }, el("div", {},
        el("h2", { text: d.id === "edad" ? "Lo que más cambia con la edad" : d.id === "sexo" ? "Lo que más separa a mujeres y hombres" : "Lo que más separa a universitarios y no universitarios" }),
        el("p", { class: "sub", text: "De la diferencia más grande y estable a la menor. Pulsa una tarjeta para ver la serie entera por grupos." }))),
      grid);
    d.items.forEach((it, k) => {
      const rowsHost = el("div", { class: "pf-card-rows" });
      const q = new URLSearchParams({ desglose: BREAKDOWN[d.id] });
      if (it.series && it.series !== "main") q.set("serie", it.series);
      if (it.key === "saldo") q.set("forma", "saldo");
      else if (it.key !== "mean" && !it.key.startsWith("b_")) { q.set("cat", it.key); q.set("forma", "respuestas"); }
      const card = el("a", { class: `pf-card${k >= showN ? " extra" : ""}`, href: `#/indicadores/${it.indicator}?${q}` },
        el("h3", { text: itemTitle(it) }), el("p", { class: "sub", text: itemSub(it) }), rowsHost,
        el("p", { class: "prov-period", text: itemPeriod(it) }));
      grid.append(card);
      groupRows(rowsHost, it, d.id, groups);
    });
    if (d.items.length > showN) sec.append(el("button", { type: "button", class: "linkish more-btn", onclick: (e) => { grid.classList.add("all"); e.target.remove(); }, text: `Ver ${d.items.length - showN} más` }));
    dimsHost.append(sec);
  }
}
