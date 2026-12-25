// Profiles: how opinion changes with age (three bands), sex and university
// education. A picker builds a profile and shows what sets it
// apart from Andalusia as a whole; below, the biggest gaps on each of the three.
// Data: data/perfiles.json (dashboard/R/profiles.R), the last four waves of
// each question within the last year and a half pooled.
import { d3, el, $, state, f1, f2, fInt, getJSON, setTitle, cssVar } from "../lib/core.js";
import { profileName, AGE, SEX, EDU } from "../lib/pictos.js";
import { itemTitle, itemSub, itemPeriod, answerLabel, balanceLabel, distinctItems, lonePoint } from "../lib/provcontrasts.js";
import { moreInfo } from "../lib/ui.js";
import { showTip, hideTip } from "../lib/tooltip.js";

let PERF = null;
const loadPerfiles = async () => (PERF = PERF || (await getJSON("data/perfiles.json").catch(() => null)));

const MIN = { pct: 3, saldo: 6, media: 0.2, nota: 0.3 };
const fmtOf = (unit) => (unit === "saldo" ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : unit === "pct" ? (v) => `${f1(v)} %` : f2);
const BREAKDOWN = { edad: "desg_edad", sexo: "desg_sexo", estudios: "desg_estudios" };
// An axis never narrower than 1 point of a mean or 10 of a share or a balance:
// a small gap is drawn small.
function widen(lo, hi, unit) {
  const s = unit === "media" || unit === "nota" ? 1 : 10;
  if (hi - lo >= s) return [lo, hi];
  const c = (lo + hi) / 2;
  return unit === "pct" ? [Math.max(0, c - s / 2), Math.max(0, c - s / 2) + s] : [c - s / 2, c + s / 2];
}


// A dot track: one row per group, its figure, its value and its margin, and Andalusia as a dashed line.
function groupRows(host, it, dim, groups) {
  const fmt = fmtOf(it.unit);
  const vals = it.groups.flatMap((g) => [g.lo, g.hi]).concat([it.total]);
  let [lo, hi] = widen(d3.min(vals), d3.max(vals), it.unit);
  if (it.unit === "pct") lo = Math.max(0, lo - (hi - lo) * 0.25);
  const pad = (hi - lo) * 0.08 || 1;
  const width = Math.max(220, host.clientWidth || 300), rowH = 40, labW = dim === "estudios" ? 74 : dim === "sexo" ? 62 : 52, valW = 58;
  const x = d3.scaleLinear().domain([lo - pad, hi + pad]).range([labW + 12, width - valW]);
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
    svg.append("text").attr("class", "gr-lab").attr("x", 0).attr("y", y).attr("dy", "0.35em").text(SHORT[gr.key] || gr.label);
    svg.append("line").attr("class", "gr-track").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", y).attr("y2", y);
    svg.append("line").attr("class", "gr-ci").attr("x1", x(g.lo)).attr("x2", x(g.hi)).attr("y1", y).attr("y2", y);
    svg.append("circle").attr("class", `gr-dot${gr.key === it.high ? " hi" : gr.key === it.low ? " lo" : ""}`).attr("cx", x(g.v)).attr("cy", y).attr("r", 6.5)
      .on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, gr.label, itemTitle(it), [{ colour: cssVar("--ord-pos-strong"), value: fmt(g.v), label: "", ci: `IC 95 %: ${fmt(g.lo)} a ${fmt(g.hi)} · ${fInt(g.n)} entrevistas` }]))
      .on("pointerleave", hideTip);
    svg.append("text").attr("class", "gr-val").attr("x", width - 2).attr("y", y).attr("dy", "0.35em").attr("text-anchor", "end").text(fmt(g.v));
  });
  host.replaceChildren(svg.node());
}

// Combines the profile cells of the chosen groups, weighted by interviews:
// the twelve of age, sex and education, or, when the place or the ideology is
// chosen, the 72 that add them (only the Barómetro's questions have those).
const DIM_KEYS = ["age", "sex", "uni", "hab", "ideo"];
function combine(item, perfil, sel) {
  const wide = !!(sel.hab || sel.ideo);
  const keys = wide ? perfil.cellsx : perfil.cells;
  const cells = wide ? item.cellsx : item.cells;
  if (!keys || !cells) return null;
  const take = keys.filter((ck) => {
    const parts = ck.split(".");
    return DIM_KEYS.every((d, i) => !sel[d] || i >= parts.length || parts[i] === sel[d]);
  }).map((ck) => cells[ck]).filter(Boolean);
  const sw = take.reduce((a, c) => a + c[2], 0);
  if (!sw) return null;
  const v = take.reduce((a, c) => a + c[2] * c[0], 0) / sw;
  const sse = take.reduce((a, c) => a + (c[2] / sw) ** 2 * c[1] ** 2, 0);
  // infl: how much more than sampling error this answer moves from wave to wave.
  return { v, se: Math.sqrt(sse) * (item.infl || 1), n: sw };
}
// Ideology chosen: the questions on ideology say only what was chosen.
const tautological = (it, sel) => sel.ideo && /^(ideologia_|identificacion_ideologica)/.test(it.indicator);

// How much a topic counts: parties, government, politics, economy, problems
// and identity in full; ideology a little less; recalled past vote less;
// media and social networks much less (and at most one of them per list).
const TOPIC = { partidos_simpatia: 1, partidos_intencion: 1, partidos_recuerdo: 0.6, lideres: 1, politica: 1, economia: 1, problemas: 1, ideologia: 0.85, identidad: 1, medios: 0.35 };
const topicWeight = (it) => TOPIC[it.family] ?? 0.8;

// What sets a profile apart: differences beyond sampling error (Benjamini-Hochberg over every answer) and of a reportable size.
function standOut(perfil, sel) {
  const rows = [];
  for (const it of perfil.items) {
    if (tautological(it, sel) || lonePoint(it)) continue;
    const c = combine(it, perfil, sel);
    if (!c) continue;
    const d = c.v - it.total;
    const z = d / (c.se || 1e-9);
    const p = 2 * (1 - normalCdf(Math.abs(z)));
    rows.push({ it, v: c.v, n: c.n, d, p, rel: Math.abs(d) / MIN[it.unit], score: (Math.abs(d) / MIN[it.unit]) * topicWeight(it) });
  }
  return pickRows(rows);
}

// Two profiles against each other: the same test on the gap between them.
function versus(perfil, a, b) {
  const rows = [];
  for (const it of perfil.items) {
    if (tautological(it, a) || tautological(it, b) || lonePoint(it)) continue;
    const ca = combine(it, perfil, a), cb = combine(it, perfil, b);
    if (!ca || !cb) continue;
    const d = ca.v - cb.v, se = Math.sqrt(ca.se ** 2 + cb.se ** 2);
    const p = 2 * (1 - normalCdf(Math.abs(d / (se || 1e-9))));
    rows.push({ it, v: ca.v, w: cb.v, n: ca.n, m: cb.n, d, p, rel: Math.abs(d) / MIN[it.unit], score: (Math.abs(d) / MIN[it.unit]) * topicWeight(it) });
  }
  return pickRows(rows);
}

function pickRows(rows) {
  const sorted = rows.slice().sort((a, b) => a.p - b.p);
  const m = sorted.length;
  let kmax = 0;
  sorted.forEach((r, i) => { if (r.p <= ((i + 1) / m) * 0.05) kmax = i + 1; });
  const keep = new Set(sorted.slice(0, kmax));
  // One answer per question: the one that moves most (a question both surveys
  // ask counts once).
  const best = new Map();
  for (const r of rows) {
    if (!keep.has(r) || r.rel < 1) continue;
    const k = r.it.series === "cis" || r.it.series === "main" ? r.it.indicator : `${r.it.indicator}.${r.it.series}`;
    if (!best.has(k) || best.get(k).score < r.score) best.set(k, r);
  }
  // Then, as on the cards, one per family of questions and each answer once:
  // the PP of the closest party once, whether from the Barómetro or from the
  // Identidad survey; the personal economy once, now, a year ago or next year.
  const order = [...best.values()].sort((a, b) => b.score - a.score);
  const kept = new Set(distinctItems(order.map((r) => r.it)));
  return order.filter((r) => kept.has(r.it));
}

// The portrait of a profile: the same key questions for every profile, with
// Andalusia beside each figure and an arrow where the gap is clear.
const PORTRAIT = [
  { title: "Votaría en unas autonómicas", indicator: "intencion_voto", keys: ["pp", "psoe", "vox", "por_andalucia", "aa", "salf"], top: 3 },
  { title: "Gestión de Juanma Moreno", indicator: "gestion_moreno", keys: ["saldo"] },
  { title: "Su economía personal", indicator: "economia_personal_actual", keys: ["saldo"] },
  { title: "Ideología (1 izquierda, 10 derecha)", indicator: "ideologia_media", keys: ["mean"] },
  { title: "Primer problema de Andalucía", indicator: "problema_andalucia", keys: null, top: 2 },
  { title: "Más andaluz o más español", indicator: "sentimiento_pertenencia", keys: ["saldo"], name: "Andaluz − español" },
  // From the CIS's barometers (their Andalusian respondents).
  { title: "Votaría en unas generales", indicator: "cis_intencion_generales", keys: ["pp", "psoe", "vox", "sumar", "podemos", "salf"], top: 3, cis: true },
  { title: "Prefiere como presidente", indicator: "cis_preferencia_presidente", keys: null, top: 2, cis: true },
  { title: "Confianza en Pedro Sánchez", indicator: "cis_confianza_lideres", series: "sanchez", keys: ["saldo"], cis: true },
  { title: "Economía de España", indicator: "cis_economia_espana", keys: ["saldo"], cis: true },
  { title: "Religión", indicator: "cis_religion", keys: null, top: 2, cis: true },
  { title: "Clase social", indicator: "cis_clase_subjetiva", keys: null, top: 1, cis: true },
];

function portrait(perfil, sel) {
  const tiles = [];
  for (const p of PORTRAIT) {
    // The ideology of a profile chosen by its ideology says only what was chosen.
    if (tautological({ indicator: p.indicator }, sel)) continue;
    const first = (perfil.items.find((x) => x.indicator === p.indicator) || {}).series;
    const items = perfil.items.filter((it) => it.indicator === p.indicator && (p.series ? it.series === p.series : !it.series || it.series === "main" || it.series === first));
    if (!items.length) continue;
    let rows = items.map((it) => ({ it, c: combine(it, perfil, sel) })).filter((r) => r.c);
    if (p.keys) rows = rows.filter((r) => p.keys.includes(r.it.key)).sort((a, b) => p.keys.indexOf(a.it.key) - p.keys.indexOf(b.it.key));
    if (!p.keys || p.top) rows = rows.filter((r) => !["ns", "nc", "otros", "ninguno", "ningun_problema", "otras", "no_votaria", "blanco"].includes(r.it.key))
      .sort((a, b) => b.c.v - a.c.v).slice(0, p.top || 3);
    if (!rows.length) continue;
    tiles.push(el("a", { class: "pt-tile", href: `#/indicadores/${p.indicator}` },
      el("span", { class: "pt-t" }, p.cis ? el("span", { class: "src-tag cis", text: "CIS" }) : null, p.title),
      el("div", { class: "pt-rows" }, rows.map((r) => {
        const fmt = fmtOf(r.it.unit);
        const d = r.c.v - r.it.total, z = d / (r.c.se || 1e-9);
        const clear = Math.abs(z) > 2.5 && Math.abs(d) >= MIN[r.it.unit];
        // The answer alone (the tile names the question); a balance by its two sides, short.
        const name = p.name || (r.it.key === "saldo" ? balanceLabel(r.it.indicator) : r.it.key === "mean" ? "Media" : answerLabel(r.it));
        return el("div", { class: "pt-row", title: name },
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

// flip: in the column of the second profile, its figure goes first.
function diffRow(r, flip = false) {
  const fmt = fmtOf(r.it.unit);
  const other = r.w != null ? r.w : r.it.total;
  let [lo, hi] = widen(Math.min(r.v, other), Math.max(r.v, other), r.it.unit);
  if (r.it.unit === "pct") lo = 0;
  const pad = (hi - lo) * 0.12 || 1;
  const w = 150, x = d3.scaleLinear().domain([lo - (r.it.unit === "pct" ? 0 : pad), hi + pad]).range([6, w - 6]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${w} 18`).attr("width", w).attr("height", 18).attr("class", "diff-track").attr("aria-hidden", "true");
  svg.append("line").attr("class", "dt-track").attr("x1", 6).attr("x2", w - 6).attr("y1", 9).attr("y2", 9);
  svg.append("line").attr("class", "dt-gap").attr("x1", x(other)).attr("x2", x(r.v)).attr("y1", 9).attr("y2", 9);
  svg.append("circle").attr("class", r.w != null ? "dt-b" : "dt-all").attr("cx", x(other)).attr("cy", 9).attr("r", r.w != null ? 5.5 : 4.5);
  svg.append("circle").attr("class", "dt-me").attr("cx", x(r.v)).attr("cy", 9).attr("r", 5.5);
  const q = new URLSearchParams();
  if (r.it.series && r.it.series !== "main") q.set("serie", r.it.series);
  return el("a", { class: "diff-row", href: `#/indicadores/${r.it.indicator}${q.toString() ? `?${q}` : ""}` },
    el("span", { class: "dr-text" }, el("strong", { text: itemTitle(r.it) }), el("span", { text: itemSub(r.it) })),
    svg.node(),
    el("span", { class: "dr-vals" }, el("b", { text: fmt(flip ? other : r.v) }), ` frente a ${fmt(flip ? r.v : other)}`));
}

// The questions that matter when two populations are compared, whatever their
// gap: the vote, ideology, religion, identity and the government.
const KEY_QUESTIONS = [
  { indicator: "intencion_voto", keys: ["pp", "psoe", "vox", "aa", "por_andalucia"], title: "Votaría en unas autonómicas" },
  { indicator: "cis_intencion_generales", keys: ["pp", "psoe", "vox", "sumar"], title: "Votaría en unas generales (CIS)" },
  { indicator: "cis_religion", keys: ["catolico_practicante", "catolico_no_practicante", "agnostico", "ateo"], title: "Religión (CIS)" },
  { indicator: "sentimiento_pertenencia", keys: ["saldo"], title: "Andaluz − español" },
  { indicator: "gestion_moreno", keys: ["saldo"], title: "Gestión de Moreno: buena − mala" },
  { indicator: "economia_personal_actual", keys: ["saldo"], title: "Su economía: buena − mala" },
  { indicator: "cis_economia_espana", keys: ["saldo"], title: "Economía de España (CIS)" },
  { indicator: "ideologia_media", keys: ["mean"], title: "Ideología (1 izquierda, 10 derecha)" },
];
const COL_A = () => cssVar("--slot-1"), COL_B = () => cssVar("--slot-2");

// Two profiles on the key questions: one panel per kind of figure (shares,
// balances, means), each with its own axis; a dot for each profile.
function keyChart(host, perfil, a, b, nameA, nameB) {
  const panels = { pct: [], saldo: [], media: [] };
  for (const q of KEY_QUESTIONS) {
    // Two profiles chosen by their ideology: their ideology says only what was chosen.
    if (tautological({ indicator: q.indicator }, a) || tautological({ indicator: q.indicator }, b)) continue;
    const items = perfil.items.filter((it) => it.indicator === q.indicator && (it.series === "main" || it.series === (perfil.items.find((x) => x.indicator === q.indicator) || {}).series));
    const rows = q.keys.map((k) => items.find((it) => it.key === k)).filter(Boolean)
      .map((it) => ({ it, ca: combine(it, perfil, a), cb: combine(it, perfil, b) })).filter((r) => r.ca && r.cb);
    if (!rows.length) continue;
    const unit = rows[0].it.unit === "nota" ? "media" : rows[0].it.unit;
    (panels[unit] || (panels[unit] = [])).push({ title: q.title, rows });
  }
  const kids = [];
  for (const [unit, groups] of Object.entries(panels)) {
    if (!groups.length) continue;
    const box = el("div", { class: "kc-panel" });
    kids.push(box);
    box.dataset.unit = unit;
    box._groups = groups;
  }
  if (!kids.length) { host.replaceChildren(el("p", { class: "hint", text: "No hay datos de estas preguntas para estos perfiles." })); return; }
  // Each dot with its name, so that a long name wraps as one piece.
  host.replaceChildren(el("p", { class: "pf-legend" }, el("span", { class: "lg-item" }, el("span", { class: "lg-a" }), " ", nameA), el("span", { class: "lg-item" }, el("span", { class: "lg-b" }), " ", nameB)), ...kids);
  for (const box of kids) dumbbell(box, box._groups, box.dataset.unit);
}

function dumbbell(host, groups, unit) {
  const fmt = fmtOf(unit);
  const width = Math.max(320, host.clientWidth || 700), narrow = width < 560;
  // On a narrow screen each answer goes on its own line above its dots, and
  // the dots get the whole width ("Católico no practicante" is not cut).
  const labW = narrow ? 8 : 230, valW = narrow ? 92 : 130, rowH = 26, headH = 24;
  // A balance or a mean is one row named by its question; answers go under their question.
  const lines = groups.flatMap((g) => (g.rows.length === 1 && ["saldo", "mean"].includes(g.rows[0].it.key) && !narrow ? [{ r: g.rows[0], name: g.title }]
    : [{ head: g.title }, ...g.rows.map((r) => ({ r, name: g.rows.length === 1 && ["saldo", "mean"].includes(r.it.key) ? " " : null }))]));
  const labelOf = (l) => l.name || answerLabel(l.r.it);
  const above = (l) => (narrow && !l.head && labelOf(l).trim() ? 14 : 0);
  const height = lines.reduce((h, l) => h + (l.head ? headH : rowH + above(l)), 0) + 26;
  const vals = groups.flatMap((g) => g.rows.flatMap((r) => [r.ca.v, r.cb.v]));
  let [lo, hi] = widen(d3.min(vals), d3.max(vals), unit);
  if (unit === "pct") lo = 0;
  if (unit === "saldo") { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = Math.min(lo, -m * 0.2); }
  const pad = (hi - lo) * 0.06 || 1;
  const x = d3.scaleLinear().domain([lo - (unit === "pct" ? 0 : pad), hi + pad]).nice().range([labW, width - valW]);
  // Fewer ticks on a narrow screen: an axis that reads, not a row of numbers.
  const nt = narrow ? 3 : unit === "media" ? 4 : 5;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("class", "kc-chart").attr("role", "img")
    .attr("aria-label", groups.map((g) => `${g.title}: ${g.rows.map((r) => `${answerLabel(r.it)} ${fmt(r.ca.v)} frente a ${fmt(r.cb.v)}`).join(", ")}`).join(". "));
  const g0 = svg.append("g");
  g0.selectAll("line.kc-grid").data(x.ticks(nt)).join("line").attr("class", "kc-grid").attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", height - 22);
  if (unit === "saldo" && x.domain()[0] < 0) g0.append("line").attr("class", "kc-zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", height - 22);
  // Means with one decimal ("5,1", never "5,13 5,14 5,14").
  g0.append("g").attr("transform", `translate(0,${height - 22})`).attr("class", "axis x").call(d3.axisBottom(x).ticks(nt).tickSize(0).tickPadding(6).tickFormat((v) => (unit === "saldo" ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}` : unit === "media" ? f1(v) : `${v}`))).call((s0) => s0.select(".domain").remove());
  let y = 0;
  for (const l of lines) {
    if (l.head) { svg.append("text").attr("class", "kc-head").attr("x", 0).attr("y", y + 16).text(l.head); y += headH; continue; }
    const r = l.r, up = above(l), cy = y + up + rowH / 2;
    if (up) svg.append("text").attr("class", l.name ? "kc-lab kc-q" : "kc-lab").attr("x", 0).attr("y", y + 12).text(labelOf(l));
    else if (!narrow) svg.append("text").attr("class", l.name ? "kc-lab kc-q" : "kc-lab").attr("x", labW - 10).attr("y", cy).attr("dy", "0.35em").attr("text-anchor", "end").text(labelOf(l));
    svg.append("line").attr("class", "kc-link").attr("x1", x(r.ca.v)).attr("x2", x(r.cb.v)).attr("y1", cy).attr("y2", cy);
    svg.append("circle").attr("cx", x(r.cb.v)).attr("cy", cy).attr("r", 6).attr("fill", COL_B()).attr("stroke", cssVar("--surface")).attr("stroke-width", 2);
    svg.append("circle").attr("cx", x(r.ca.v)).attr("cy", cy).attr("r", 6).attr("fill", COL_A()).attr("stroke", cssVar("--surface")).attr("stroke-width", 2);
    const t = svg.append("text").attr("class", "kc-val").attr("x", width - valW + 10).attr("y", cy).attr("dy", "0.35em");
    t.append("tspan").attr("fill", COL_A()).attr("font-weight", 700).text(fmt(r.ca.v));
    t.append("tspan").attr("dx", 6).attr("fill", COL_B()).attr("font-weight", 700).text(fmt(r.cb.v));
    y += rowH + up;
  }
  host.replaceChildren(svg.node());
}

// The biggest clear gaps between the two profiles, in points (shares and
// balances), as bars from zero: to the right, more in the first profile.
function gapChart(host, rows, nameA, nameB) {
  const list = rows.filter((r) => r.it.unit !== "media" && r.it.unit !== "nota").slice().sort((p, q) => Math.abs(q.d) - Math.abs(p.d)).slice(0, 14);
  if (!list.length) { host.replaceChildren(el("p", { class: "hint", text: "Ninguna diferencia supera el margen de error con estos dos perfiles." })); return; }
  const width = Math.max(300, host.clientWidth || 700), narrow = width < 560;
  // Narrow screens: each label above its bar, the bars across the whole width
  // and the two sides as two lines of legend.
  const labW = narrow ? 0 : 330, rowH = narrow ? 44 : 30, top = narrow ? 40 : 24, height = list.length * rowH + top + 16;
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const m = d3.max(list, (r) => Math.abs(r.d));
  const x = d3.scaleLinear().domain([-m, m]).nice().range([narrow ? 46 : labW + 30, width - (narrow ? 46 : 40)]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("class", "gap-chart").attr("role", "img")
    .attr("aria-label", list.map((r) => `${itemTitle(r.it)}: ${r.d > 0 ? "+" : ""}${f1(r.d)} puntos`).join(", "));
  if (narrow) {
    const n = Math.floor(width / 6.6);
    svg.append("text").attr("class", "gc-side").attr("x", 0).attr("y", 12).attr("fill", COL_A()).text(cut(`→ más en ${nameA.toLowerCase()}`, n));
    svg.append("text").attr("class", "gc-side").attr("x", 0).attr("y", 29).attr("fill", COL_B()).text(cut(`← más en ${nameB.toLowerCase()}`, n));
  } else {
    svg.append("text").attr("class", "gc-side").attr("x", x(0) - 8).attr("y", 12).attr("text-anchor", "end").attr("fill", COL_B()).text(cut(`← más en ${nameB.toLowerCase()}`, 60));
    svg.append("text").attr("class", "gc-side").attr("x", x(0) + 8).attr("y", 12).attr("fill", COL_A()).text(cut(`más en ${nameA.toLowerCase()} →`, 60));
  }
  // The zero line; on a narrow screen only beside each bar, clear of the labels above them.
  if (!narrow) svg.append("line").attr("class", "kc-zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", top - 4).attr("y2", height - 12);
  list.forEach((r, i) => {
    const y0 = top + i * rowH, cy = narrow ? y0 + 29 : y0 + rowH / 2;
    if (narrow) svg.append("line").attr("class", "kc-zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", cy - 11).attr("y2", cy + 11);
    // The answer with its question in a few words ("Voto: PP"), not the whole question.
    const name = itemTitle(r.it);
    if (narrow) svg.append("text").attr("class", "gc-lab").attr("x", 0).attr("y", y0 + 13).text(cut(name, Math.floor(width / 6.4))).append("title").text(name);
    else svg.append("text").attr("class", "gc-lab").attr("x", labW).attr("y", cy).attr("dy", "0.35em").attr("text-anchor", "end").text(cut(name, 58)).append("title").text(name);
    const x0 = x(0), x1 = x(r.d);
    svg.append("rect").attr("x", Math.min(x0, x1)).attr("y", cy - 8).attr("width", Math.max(2, Math.abs(x1 - x0))).attr("height", 16).attr("rx", 4).attr("fill", r.d > 0 ? COL_A() : COL_B());
    svg.append("text").attr("class", "gc-val").attr("x", r.d > 0 ? x1 + 6 : x1 - 6).attr("y", cy).attr("dy", "0.35em").attr("text-anchor", r.d > 0 ? "start" : "end").text(`${r.d > 0 ? "+" : "−"}${f1(Math.abs(r.d))}`);
  });
  host.replaceChildren(svg.node());
}

const HAB = { pueblo: "En un pueblo", ciudad: "En una ciudad" };
const IDEO = { izquierda: "Izquierda (1 a 4)", centro: "Centro (5 y 6)", derecha: "Derecha (7 a 10)" };
// The name of a profile, with its place and ideology.
function nameOf(sel) {
  const base = sel.age || sel.sex || sel.uni ? profileName(sel) : "Andaluces";
  const extra = [sel.hab === "pueblo" ? "de pueblo" : sel.hab === "ciudad" ? "de ciudad" : null,
    sel.ideo === "izquierda" ? "de izquierdas" : sel.ideo === "centro" ? "de centro" : sel.ideo === "derecha" ? "de derechas" : null].filter(Boolean);
  if (!sel.age && !sel.sex && !sel.uni && !extra.length) return "Todos los andaluces";
  return extra.length ? `${base}, ${extra.join(", ")}` : base;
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
  let sel = { age: pick("edad", Object.keys(AGE)), sex: pick("sexo", Object.keys(SEX)), uni: pick("estudios", Object.keys(EDU)), hab: pick("vive", Object.keys(HAB)), ideo: pick("ideologia", Object.keys(IDEO)) };
  if (!params.toString()) sel = { age: "18_44", sex: null, uni: null, hab: null, ideo: null };
  const wideOk = !!data.perfil.cellsx;
  // A second profile to compare with (edad2, sexo2, estudios2).
  const comparing = params.get("comparar") === "1";
  let sel2 = { age: pick("edad2", Object.keys(AGE)), sex: pick("sexo2", Object.keys(SEX)), uni: pick("estudios2", Object.keys(EDU)), hab: pick("vive2", Object.keys(HAB)), ideo: pick("ideologia2", Object.keys(IDEO)) };
  if (comparing && !DIM_KEYS.some((k) => sel2[k]) && !params.get("todos2")) sel2 = { age: sel.age === "65_mas" ? "18_44" : "65_mas", sex: sel.sex, uni: sel.uni, hab: sel.hab, ideo: sel.ideo };
  const go = (patch, patch2 = null, cmp = comparing) => {
    const next = { ...sel, ...patch }, next2 = { ...sel2, ...(patch2 || {}) };
    const q = new URLSearchParams();
    const P = { age: "edad", sex: "sexo", uni: "estudios", hab: "vive", ideo: "ideologia" };
    for (const k of DIM_KEYS) if (next[k]) q.set(P[k], next[k]);
    if (!DIM_KEYS.some((k) => next[k])) q.set("todos", "1");
    if (cmp) {
      q.set("comparar", "1");
      for (const k of DIM_KEYS) if (next2[k]) q.set(`${P[k]}2`, next2[k]);
      if (!DIM_KEYS.some((k) => next2[k])) q.set("todos2", "1");
    }
    location.hash = `#/perfiles?${q}`;
  };
  const choice = (title, dimKey, options, allLabel, second = false) => {
    const cur = second ? sel2 : sel;
    const set = (v) => (second ? go({}, { [dimKey]: v }) : go({ [dimKey]: v }));
    return el("div", { class: "pf-choice", role: "group", "aria-label": `${title}${second ? " del segundo perfil" : ""}` },
      el("span", { class: "pf-choice-t", text: title }),
      el("div", { class: "pf-opts" },
        ...Object.entries(options).map(([k, label]) => el("button", { type: "button", class: "pf-opt", "aria-pressed": cur[dimKey] === k ? "true" : "false", "data-focus": `pf${second ? "2" : ""}-${dimKey}-${k}`,
          onclick: () => set(cur[dimKey] === k ? null : k) },
          el("span", { text: label }))),
        el("button", { type: "button", class: "pf-opt all", "aria-pressed": cur[dimKey] ? "false" : "true", onclick: () => set(null) }, el("span", { text: allLabel }))));
  };
  const rows = comparing ? versus(data.perfil, sel, sel2) : standOut(data.perfil, sel);
  const anySel = DIM_KEYS.some((k) => sel[k]);
  const nAll = combine(data.perfil.items[0], data.perfil, sel);
  const more = rows.filter((r) => r.d > 0).slice(0, 6), less = rows.filter((r) => r.d < 0).slice(0, 6);
  const nB = comparing ? combine(data.perfil.items[0], data.perfil, sel2) : null;
  const nameA = nameOf(sel), nameB = nameOf(sel2);
  const overlap = comparing && DIM_KEYS.every((k) => !sel[k] || !sel2[k] || sel[k] === sel2[k]);
  const keyHost = el("div"), gapHost = el("div");
  const result = comparing ? el("div", { class: "pf-result pf-vs" },
    el("div", { class: "pf-who two" },
      el("div", { class: "a" }, el("span", { class: "pf-sw a" }), el("p", { class: "pf-name", text: nameA }), nAll ? el("p", { class: "pf-n", text: `${fInt(nAll.n)} entrevistas` }) : null),
      el("span", { class: "pf-vs-t", text: "frente a" }),
      el("div", { class: "b" }, el("span", { class: "pf-sw b" }), el("p", { class: "pf-name", text: nameB }), nB ? el("p", { class: "pf-n", text: `${fInt(nB.n)} entrevistas` }) : null)),
    el("div", { class: "pf-body" },
      overlap ? el("p", { class: "hint", text: "Los dos perfiles comparten entrevistados (uno contiene al otro o se solapan), así que la diferencia entre ellos se queda corta: compara perfiles que no se solapen para verla entera." }) : null,
      el("h3", { class: "pf-h", text: "Las preguntas clave" }), keyHost,
      el("h3", { class: "pf-h", text: "Donde más se separan" }),
      el("p", { class: "hint", text: "Las diferencias más grandes y claras entre los dos perfiles, en puntos, en todas las preguntas." }), gapHost))
  : el("div", { class: "pf-result" },
    el("div", { class: "pf-who" },
      el("p", { class: "pf-name", text: nameOf(sel) }),
      nAll ? el("p", { class: "pf-n", text: `${fInt(nAll.n)} entrevistas en las últimas oleadas` }) : null),
    anySel ? el("div", { class: "pf-body" },
      el("h3", { class: "pf-h", text: "Retrato" }),
      portrait(data.perfil, sel),
      el("h3", { class: "pf-h", text: "Lo que más le distingue" }),
      el("div", { class: "pf-lists" },
      el("div", {}, el("h3", { class: "pf-h up", text: "Más que el conjunto de Andalucía" }), more.length ? el("div", { class: "diff-list" }, more.map((r) => diffRow(r))) : el("p", { class: "hint", text: "Nada destaca por encima." })),
      el("div", {}, el("h3", { class: "pf-h down", text: "Menos que el conjunto de Andalucía" }), less.length ? el("div", { class: "diff-list" }, less.map((r) => diffRow(r))) : el("p", { class: "hint", text: "Nada destaca por debajo." }))))
      : el("p", { class: "hint pf-empty", text: "Elige una edad, un sexo o unos estudios (o los tres) para ver en qué se distingue ese perfil del conjunto de Andalucía." }));
  const legend = comparing ? null : el("p", { class: "pf-legend" }, el("span", { class: "lg-me" }), "este perfil", el("span", { class: "lg-all" }), "Andalucía");
  const dimsHost = el("div");
  host.replaceChildren(
    el("section", { class: "block" },
      el("h2", { text: "Perfiles" }),
      el("p", { class: "sub", text: `Cómo cambia la opinión con la edad, el sexo y los estudios${wideOk ? ", el lugar donde se vive y la ideología" : ""}. Elige un perfil y mira en qué se distingue del conjunto de Andalucía, o compáralo con otro.` }),
      el("div", { class: "pf-picker" },
        choice("Edad", "age", AGE, "Todas"),
        choice("Sexo", "sex", SEX, "Ambos"),
        choice("Estudios", "uni", { uni: "Universitarios", no_uni: "Sin universidad" }, "Todos"),
        wideOk ? choice("Dónde vive", "hab", HAB, "Da igual") : null,
        wideOk ? choice("Ideología", "ideo", IDEO, "Cualquiera") : null),
      comparing ? el("p", { class: "pf-second-t", text: "Frente a" }) : null,
      comparing ? el("div", { class: "pf-picker second" },
        choice("Edad", "age", AGE, "Todas", true),
        choice("Sexo", "sex", SEX, "Ambos", true),
        choice("Estudios", "uni", { uni: "Universitarios", no_uni: "Sin universidad" }, "Todos", true),
        wideOk ? choice("Dónde vive", "hab", HAB, "Da igual", true) : null,
        wideOk ? choice("Ideología", "ideo", IDEO, "Cualquiera", true) : null) : null,
      el("p", { class: "pf-cmp" }, el("button", { type: "button", class: "chip-link", "aria-pressed": comparing ? "true" : "false", onclick: () => go({}, null, !comparing),
        text: comparing ? "Volver a compararlo con Andalucía" : "Comparar con otro perfil" })),
      result,
      anySel || comparing ? legend : null,
      moreInfo("Cómo se calcula", el("p", { text: "Nada sale de una sola encuesta. Se juntan las cuatro últimas oleadas de cada pregunta dentro del último año y medio (o las tres últimas encuestas anuales de Identidad), y una pregunta con menos de tres no entra. Cada perfil combina los doce cruces de edad, sexo y estudios según sus entrevistas. El margen de cada diferencia es el error de muestreo o, si es mayor, lo que esa diferencia se mueve de una oleada a otra, y en las tarjetas de abajo la diferencia tiene que repetirse en al menos dos de cada tres oleadas. Solo salen las diferencias que superan ese margen (con la corrección de Benjamini y Hochberg por todas las respuestas a la vez) y que tienen un tamaño que merece contarse: 3 puntos en porcentajes, 6 en saldos, 0,2 en medias y 0,3 en notas. De cada familia de preguntas sale una sola (el partido más cercano se pregunta en el Barómetro y en la encuesta de Identidad; la economía personal, ahora, hace un año y dentro de un año) y una respuesta (un partido, un problema, un líder) no se repite entre preguntas distintas. Las preguntas del CIS (voto en unas generales, líder preferido, religión...) se leen en sus barómetros mensuales." }))),
    dimsHost);
  if (comparing) {
    keyChart(keyHost, data.perfil, sel, sel2, nameA, nameB);
    gapChart(gapHost, rows, nameA, nameB);
  }
  // The biggest gaps on each dimension, on a line.
  for (const d of data.dims || []) {
    // One card per family of questions and each answer once (Vox once, not four times).
    const items = distinctItems(d.items || []);
    if (!items.length) continue;
    const grid = el("div", { class: "pf-grid" });
    const groups = d.groups.map((g) => ({ ...g, label: g.key === "no_uni" ? "Sin universidad" : g.label }));
    const showN = 6;
    const sec = el("section", { class: "block" },
      el("div", { class: "section-head" }, el("div", {},
        el("h2", { text: d.id === "edad" ? "Lo que más cambia con la edad" : d.id === "sexo" ? "Lo que más separa a mujeres y hombres" : "Lo que más separa a universitarios y no universitarios" }),
        el("p", { class: "sub", text: "De la diferencia más grande y estable a la menor. Pulsa una tarjeta para ver la serie entera por grupos." }))),
      grid);
    items.forEach((it, k) => {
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
    if (items.length > showN) sec.append(el("button", { type: "button", class: "linkish more-btn", onclick: (e) => { grid.classList.add("all"); e.target.remove(); }, text: `Ver ${items.length - showN} más` }));
    dimsHost.append(sec);
  }
}
