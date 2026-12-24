// One curated indicator: its series over the waves, by group, on the map of
// provinces, the last wave against the one before, how it was asked, and how
// it was checked against the CENTRA's published tables.
import { d3, el, $, state, f1, f2, fInt, fSigned1, arr, loadInd, loadBy, waveIndex, waveName, fieldwork, download, setTitle, stale, familiesByContinuity } from "../lib/core.js";
import { paint, paintForm, formSpec, ramp, colourFor, MAIN_PARTIES, NEUTRAL } from "../lib/colours.js";
import { columnsChart, stackBars } from "../lib/composition.js";
import { saldoWords, saldoExplainer } from "../lib/saldo.js";
import { loadResumen, takeawayBlock } from "../lib/takeaway.js";
import { cssVar } from "../lib/core.js";
import { jointFor, sourcesOf, offsetWords, JOINT_WINDOW, JOINT_BANDWIDTH } from "../lib/joint.js";
import { viewGroupOf } from "../lib/themes-def.js";
import { lineChart, panels } from "../lib/linechart.js";
import { provinceMap, PROVINCES, mapDomain } from "../lib/map.js";
import { provinceDots, provinceGrid, provinceSeries, groupDots } from "../lib/provinces.js";
import { latestDots } from "../lib/dots.js";
import { leaderScatter } from "../lib/scatter.js";
import { wordingBlock } from "../lib/wording.js";
import { exportButtons } from "../lib/export.js";
import { legend, tableAndCsv, sourceNote, sourceText, copyLinkButton, moreInfo, CIS_ORIGIN } from "../lib/ui.js";

const STATUS = {
  reproducida: "coincide", documentada: "diferencia documentada", otra_base: "otra base", no_mostrada: "no se muestra", difiere: "difiere",
};

export function indicatorList(current) {
  const host = $("#ind-list");
  const groups = familiesByContinuity();
  // On small screens the list becomes a select, so that the chart comes first.
  const select = el("select", { class: "ind-select", "aria-label": "Indicador", onchange: (e) => { location.hash = `#/indicadores/${e.target.value}`; } },
    groups.map((g) => el("optgroup", { label: g.f.title }, g.items.map((i) => el("option", { value: i.id, selected: i.id === current, text: i.title })))));
  host.replaceChildren(el("label", { class: "ind-select-wrap" }, el("span", { text: "Indicador" }), select), ...groups.flatMap((g) => [el("h3", { text: g.f.title }),
    el("ul", {}, g.items.map((i) => el("li", {}, el("a", { href: `#/indicadores/${i.id}`, "aria-current": i.id === current ? "true" : null, title: `${i.title}: ${i.waves.length} oleadas` },
      el("span", { class: "it", text: i.title }), el("span", { class: "nw", "aria-label": `${i.waves.length} oleadas`, text: i.waves.length })))))]));
  const cur = host.querySelector('[aria-current="true"]');
  if (cur && cur.scrollIntoViewIfNeeded) cur.scrollIntoViewIfNeeded(false);
}

// The figure of one estimate for the measure shown.
function pick(e, key, measure) {
  if (!e) return null;
  if (measure === "menciones") return e.m && e.m[key] ? { v: e.m[key], n: e.n } : null;
  const v = e.v && e.v[key];
  return v ? { v, n: key === "know" ? e.nk ?? e.n : e.n, d: e.d && e.d[key], prev: e.prev } : null;
}

function pointsFrom(byWave, key, measure, published) {
  const waves = waveIndex();
  const out = [];
  for (const [wave, est] of Object.entries(byWave || {})) {
    const w = waves.get(wave);
    if (!w) continue;
    const t = pick(est, key, measure);
    if (t) out.push({ wave, date: w.date, v: t.v[0], lo: t.v[1], hi: t.v[2], n: t.n, d: measure === "menciones" ? null : t.d, prev: t.prev });
  }
  for (const [wave, po] of Object.entries(published || {})) {
    const w = waves.get(wave);
    const v = po && po.v ? po.v[key] : null;
    if (w && v != null && measure !== "know" && measure !== "menciones") out.push({ wave, date: w.date, v: +v, lo: null, hi: null, n: null, published: true });
  }
  return out;
}

// The balance in words: the favourable answers minus the unfavourable ones.
function saldoFormula(ind, cats) {
  const label = (k) => { const c = (cats || []).find((x) => x.key === k) || (ind.categories || []).find((x) => x.key === k); return c ? c.label.toLowerCase() : k; };
  const side = (keys) => keys.map(label).join(" + ");
  const pos = arr(ind.saldo.pos), neg = arr(ind.saldo.neg);
  return `% ${side(pos)} \u2212 % ${side(neg)}`;
}

export async function renderIndicator(id, params, token) {
  params = new URLSearchParams(params);
  const meta = state.meta;
  // Without an id, the indicator with the longest series.
  const fallback = (familiesByContinuity()[0] || { items: [] }).items[0] || meta.indicators.find((i) => i.waves && i.waves.length);
  const ind = meta.indicators.find((i) => i.id === id) || fallback;
  if (!ind) { $("#ind-panel").replaceChildren(el("p", { text: "No hay indicadores." })); return; }
  const unknown = id && ind.id !== id;
  indicatorList(ind.id);
  setTitle(ind.title);
  const breakdownWanted = (params.get("desglose") && params.get("desglose") !== "total") || params.get("vista") === "mapa";
  const [data] = await Promise.all([breakdownWanted ? loadBy(ind.id) : loadInd(ind.id), loadResumen()]);
  if (stale(token)) return;
  const panel = $("#ind-panel");
  const waves = waveIndex();
  const rating = ind.kind === "rating", multiple = ind.kind === "multiple";
  const isMean = ind.kind === "mean" || rating;
  const bks = meta.breakdowns || [];
  const groupsOk = ind.breakdown !== false && ind.groups !== false;
  const breakdown = bks.some((b) => b.id === params.get("desglose")) && groupsOk ? params.get("desglose") : "total";
  const layout = breakdown !== "total" ? "lineas" : params.get("vista") || (ind.kind === "rating" ? "conocer" : "lineas");
  // An ordered question opens as one computed line: its balance (muy buena ...
  // muy mala) or its headline share (religiosity); its composition (Reparto)
  // and each answer (Cada respuesta) are the other views. A link to one
  // answer (?ver= or ?cat=) opens the answers.
  // Indicators that are views of one question (the ideology scale: its mean,
  // its three groups, its ten points) are shown as one, with "Ver como".
  const fs = formSpec(ind);
  const vg = viewGroupOf(ind.id);
  const mapView = layout === "mapa" && groupsOk;
  const lineFirst = ind.saldo ? "saldo" : fs && fs.line ? "linea" : null;
  // Problems in big themes, parties in blocs: the aggregated view first.
  const groupBands = !fs && ind.form && ind.form.band_kind ? arr(ind.form.bands) : null;
  const formas = vg ? [] : fs ? [...(lineFirst ? [lineFirst] : []), "reparto", "respuestas"] : groupBands ? ["bloques", "respuestas"] : [];
  let forma = params.get("forma") || (params.get("medida") === "saldo" ? "saldo" : params.get("medida") === "respuestas" ? "respuestas" : null);
  if (!forma && (params.get("ver") || params.get("cat"))) forma = "respuestas";
  if (!formas.includes(forma)) forma = formas[0] || null;
  if (vg) forma = vg.forma[ind.id] || null;
  // With groups or on the map, the composition is read through its balance or its headline band.
  const grouped = breakdown !== "total" || mapView;
  const reparto = forma === "reparto" && !grouped && layout !== "paneles";
  const headlineMode = !!(fs && fs.line && !ind.saldo && (forma === "linea" || (forma === "reparto" && grouped)));
  const balance = formas.length ? !!ind.saldo && (forma === "saldo" || (forma === "reparto" && grouped))
    : !!ind.saldo && params.get("medida") !== "respuestas" && (params.get("medida") === "saldo" || !(params.get("ver") || params.get("cat")));
  const measure = rating ? (params.get("medida") === "know" ? "know" : "mean") : multiple && params.get("medida") === "menciones" ? "menciones" : "valor";
  const showMean = isMean && measure !== "know";
  const cats = isMean ? [] : paintForm(ind);
  const seriesKeys = (ind.series || []).map((s) => s.key);
  // Several series: one line each (ratings, and means such as the two
  // identity scales), or one at a time with a selector (the eight symbols).
  const perSeries = rating || (ind.kind === "mean" && seriesKeys.length > 1);
  const seriesPick = !perSeries && seriesKeys.length > 1;
  const twoSources = (ind.sources || []).length > 1;
  // Two sources of the same question: the joint index leads, each source drawn faint.
  const src = twoSources ? sourcesOf(ind) : null;
  const jointPick = seriesPick && !!src;
  const serieParam = params.get("serie");
  const serieSel = seriesPick && (seriesKeys.includes(serieParam) || (jointPick && serieParam === "juntas")) ? serieParam : jointPick ? "juntas" : seriesKeys[0];
  // The views that need one source (groups, map, the last wave) read the Barómetro.
  const sMain = serieSel === "juntas" ? src.ref.key : serieSel;
  const jointView = !!src && breakdown === "total" && !mapView && layout === "lineas";
  const pub = (k) => (data.published || {})[k] || null;
  const identity = ind.series_type === "identidad";
  const hasPublished = Object.keys(data.published || {}).length > 0;
  // Its source: the CIS alone, or the Barómetro (with the CIS when it is the second source).
  const srcText = ind.source === "cis" ? `${CIS_ORIGIN} Cálculo propio a partir de los microdatos, con la ponderación autonómica del CIS; intervalos de confianza del 95\u00a0%.`
    : `${sourceText(identity, hasPublished)}${(ind.sources || []).length > 1 ? ` ${CIS_ORIGIN}` : ""}`;

  // The joint index of one measure, bold, and each source faint under it.
  function jointOptions(key, colour, measureKey) {
    const j = jointFor(ind, data, key);
    return [
      { key: "conjunto", label: "Índice conjunto", colour, role: "joint", points: j.points, offset: j.offset },
      { key: src.ref.key, label: "Barómetro Andaluz", colour, role: "faint", points: pointsFrom(data.series[src.ref.key], key, measureKey, pub(src.ref.key)) },
      { key: src.other.key, label: "CIS", colour: cssVar("--slot-2"), role: "faint", dashed: true, points: pointsFrom(data.series[src.other.key], key, measureKey) },
    ].filter((o) => o.points.length);
  }
  // What can be shown: one line per category, or per leader for ratings.
  let options;
  if (rating) {
    const seen = new Map();
    options = (ind.series || []).map((s, i) => {
      const n = (seen.get(s.party) || 0) + 1;
      seen.set(s.party, n);
      return { key: s.key, label: s.label, colour: colourFor(s.party || s.key, i, "party"), dashed: n > 1, points: pointsFrom(data.series[s.key], measure, measure) };
    }).filter((o) => o.points.length);
  } else if (perSeries && jointView && jointFor(ind, data, "mean")) {
    options = jointOptions("mean", colourFor("x", 0), "mean");
  } else if (perSeries) {
    options = (ind.series || []).map((s, i) => ({ key: s.key, label: s.label, colour: colourFor(`serie-${s.key}`, i), points: pointsFrom(data.series[s.key], "mean", "mean", pub(s.key)) }))
      .filter((o) => o.points.length);
  } else if (isMean) {
    options = [{ key: "mean", label: ind.title, colour: colourFor("x", 0), points: pointsFrom(data.series[sMain], "mean", "mean", pub(sMain)) }];
  } else if (headlineMode) {
    options = [{ key: fs.line.key, label: fs.line.label, colour: cssVar("--ord-pos-strong"), points: pointsFrom(data.series[sMain], fs.line.key, "valor") }];
  } else if (balance && jointView && jointFor(ind, data, "saldo")) {
    options = jointOptions("saldo", cssVar("--ord-pos-strong"), "valor");
  } else if (balance && twoSources && !grouped) {
    // One balance line per source, never joined.
    options = ind.series.map((s, i) => ({ key: s.key, label: `${saldoWords(ind).short} · ${s.label}`, colour: i ? cssVar("--slot-2") : cssVar("--ord-pos-strong"), dashed: s.source === "cis",
      points: pointsFrom(data.series[s.key], "saldo", "valor") })).filter((o) => o.points.length);
  } else if (balance) {
    options = [{ key: "saldo", label: saldoWords(ind).short, colour: cssVar("--ord-pos-strong"), points: pointsFrom(data.series[sMain], "saldo", "valor") }];
  } else if (forma === "bloques" && groupBands) {
    // The blocs take the colour of their largest party; the themes, the slots in order.
    const BLOC = { derecha: "pp", izquierda: "psoe", andalucistas: "aa" };
    options = groupBands.map((b, i) => {
      const key = `b_${b.key}`;
      const colour = BLOC[b.key] ? colourFor(BLOC[b.key], 0, "party") : colourFor(`band-${b.key}`, i);
      const j = serieSel === "juntas" && jointView ? jointFor(ind, data, key) : null;
      return j ? { key, label: b.label, colour, role: "joint", points: j.points, offset: j.offset,
        faint: [src.ref, src.other].map((sr) => ({ key: `${key}__${sr.key}`, label: `${b.label} · ${sr.label}`, colour, role: "faint", dotsOnly: true, noTip: true, noLabel: true, points: pointsFrom(data.series[sr.key], key, "valor") })) }
        : { key, label: b.label, colour, points: pointsFrom(data.series[sMain], key, "valor") };
    }).filter((o) => o.points.length);
  } else if (serieSel === "juntas" && jointView && measure !== "menciones") {
    // One joint line per answer; the estimates of each source as faint dots under it.
    options = cats.map((c) => ({ c, j: jointFor(ind, data, c.key) })).filter((x) => x.j).map(({ c, j }) => ({ ...c, role: "joint", points: j.points, offset: j.offset,
      faint: [src.ref, src.other].map((sr) => ({ key: `${c.key}__${sr.key}`, label: `${c.label} · ${sr.label}`, colour: c.colour, role: "faint", dotsOnly: true, noTip: true, noLabel: true,
        points: pointsFrom(data.series[sr.key], c.key, "valor") })) }));
  } else {
    options = cats.map((c) => ({ ...c, points: pointsFrom(data.series[sMain], c.key, measure === "menciones" ? "menciones" : "valor", pub(sMain)) }))
      .filter((o) => o.points.length);
  }
  const jointShown = options.some((o) => o.role === "joint");

  const fromUrl = params.get("ver");
  const wanted = fromUrl ? fromUrl.split(",").filter((k) => options.some((o) => o.key === k)) : [];
  const visKey = jointShown ? `${ind.id}:juntas` : ind.id;
  if (wanted.length) state.visible.set(visKey, new Set(wanted));
  if (!state.visible.has(visKey)) {
    const visible = new Set();
    const keys = options.map((o) => o.key);
    const parties = keys.filter((k) => MAIN_PARTIES.includes(k));
    if (rating) {
      const recent = new Set(arr(ind.waves).slice(-3));
      options.filter((o) => o.points.some((p) => recent.has(p.wave))).forEach((o) => visible.add(o.key));
      if (visible.size < 3) options.slice().sort((a, b) => d3.max(b.points, (p) => p.date) - d3.max(a.points, (p) => p.date)).slice(0, 5).forEach((o) => visible.add(o.key));
    } else if (parties.length >= 3) parties.forEach((k) => visible.add(k));
    else options.filter((o) => !NEUTRAL.includes(o.key)).sort((a, b) => d3.max(b.points, (p) => p.v) - d3.max(a.points, (p) => p.v)).slice(0, 6).forEach((o) => visible.add(o.key));
    state.visible.set(visKey, visible);
  }
  const visible = state.visible.get(visKey);

  // What the two-source line is, in one sentence, and how it is made, on a click.
  function jointNote() {
    const lead = el("span", { class: "src-tag", text: "2 fuentes" });
    if (!jointShown) {
      return el("p", { class: "source-line" }, lead, "Barómetro Andaluz (CENTRA) y barómetros mensuales del CIS (sus entrevistados de Andalucía), cada uno en su línea.",
        src && seriesPick && serieSel !== "juntas" ? el("a", { href: "#", onclick: (e) => { e.preventDefault(); go({ serie: null, ver: null }); }, text: " Ver las dos juntas" }) : null);
    }
    const one = options.find((o) => o.key === "conjunto");
    const fmtD = isMean ? f2 : f1;
    const how = [
      el("p", { text: `Las dos encuestas hacen la misma pregunta, pero con empresas, muestras y modos de entrevista distintos, y eso mueve su nivel: ${one ? offsetWords({ offset: one.offset, unit: isMean ? "media" : "saldo" }, fmtD) : "cada respuesta tiene su propia diferencia entre las dos fuentes"}, en los meses en que coinciden.` }),
      el("p", { text: `El índice conjunto resta esa diferencia media a cada estimación del CIS, para ponerla en la escala del Barómetro Andaluz (la diferencia se mide con los Barómetros de hasta ${JOINT_WINDOW} días antes o después de cada barómetro del CIS). Después traza la tendencia de todas las estimaciones: cada punto de la línea pesa las de los dos o tres meses de alrededor, más cuanto más cerca están en el tiempo y más precisas son. Así el CIS, que pregunta cada mes, rellena los meses entre dos Barómetros, y el Barómetro, con cinco veces más entrevistas en Andalucía, fija el nivel. Antes de 2023 solo hay Barómetro Andaluz y la línea es su tendencia.` }),
    ];
    return el("div", { class: "source-line joint" }, lead,
      el("span", {}, el("strong", { text: "La línea gruesa junta el Barómetro Andaluz y el CIS." }), jointShown && options.some((o) => o.faint) ? " Los puntos claros son las estimaciones de cada encuesta." : " Las finas son cada encuesta por separado.",
        " ", moreInfo("Cómo se juntan", ...how)));
  }
  const microWaves = ind.waves.map((w) => waves.get(w)).filter(Boolean);
  const first = microWaves[0], last = microWaves[microWaves.length - 1];
  const head = el("header", { class: "ind-head" },
    unknown ? el("p", { class: "error", role: "alert", text: `No hay ningún indicador «${id}». Se muestra ${ind.title}.` }) : null,
    el("p", { class: "eyebrow", text: ind.family_title }),
    el("h2", { text: ind.title }),
    takeawayBlock(ind, sMain),
    ind.source === "cis" ? el("p", { class: "source-line" }, el("span", { class: "src-tag cis", text: "CIS" }), "Barómetros mensuales del CIS: solo los entrevistados que viven en Andalucía (unos 700 por barómetro), con la ponderación autonómica del CIS.")
      : twoSources ? jointNote() : null,
    el("p", { class: "sub" },
      `${microWaves.length} oleadas${first && last ? `, de ${first.label} a ${last.label}` : ""}`),
    // The question: one line, the whole text on a click.
    ind.question ? el("details", { class: "question-line" }, el("summary", {}, el("span", { class: "tag", text: "Pregunta: " }), ind.question.length > 120 ? `${ind.question.slice(0, 117).replace(/\s+\S*$/, "")}…` : ind.question),
      ind.question.length > 120 ? el("p", { text: ind.question }) : null) : null,
    // An unstable middle option, flagged by the audit: said before the chart, in one line.
    ind.middle && ind.middle.note ? el("details", { class: "warn-box" }, el("summary", { text: "Ojo: la respuesta intermedia cambia mucho de una oleada a otra." }), el("p", { text: ind.middle.note }),
      ind.saldo ? el("p", {}, el("a", { href: `#/indicadores/${ind.id}?medida=respuestas`, text: "Ver las respuestas una a una" })) : null) : null);

  const controls = el("div", { class: "controls" });
  if (seriesPick) {
    const joinable = jointPick && breakdown === "total" && !mapView;
    controls.append(el("label", { class: "control" }, ind.series_label || "Serie",
      el("select", { "data-focus": "serie", onchange: (e) => go({ serie: e.target.value === "juntas" ? null : e.target.value, ver: null }) },
        joinable ? el("option", { value: "juntas", selected: serieSel === "juntas", text: "Las dos juntas (índice conjunto)" }) : null,
        (ind.series || []).map((x) => el("option", { value: x.key, selected: joinable ? x.key === serieSel : x.key === sMain, text: x.label })))));
  }
  if (vg) {
    // One question, several ways of looking at it: each view is its own indicator.
    const bk = params.get("desglose");
    controls.append(el("div", { class: "control" }, "Ver como", el("div", { class: "seg", role: "group", "aria-label": "Ver como" },
      vg.views.map(([vid, label]) => el("button", { type: "button", "data-focus": `vista-${vid}`, "aria-pressed": vid === ind.id ? "true" : "false",
        onclick: () => { if (vid !== ind.id) location.hash = `#/indicadores/${vid}${bk ? `?desglose=${bk}` : ""}`; }, text: label })))));
  }
  const go = (patch) => {
    // From the address as it is now: the map keeps its wave and province there.
    const p = new URLSearchParams((location.hash.split("?")[1]) || params.toString());
    for (const [k, v] of Object.entries(patch)) (v == null ? p.delete(k) : p.set(k, v));
    location.hash = `#/indicadores/${ind.id}${p.toString() ? `?${p}` : ""}`;
  };
  const isMap = layout === "mapa" && groupsOk;
  if (groupsOk && bks.length && !isMap) {
    // Compare by party, sex, age, education...: one button each.
    const SHORT = { desg_partido: "Partido", desg_sexo: "Sexo", desg_edad: "Edad", desg_estudios: "Estudios", desg_ideologia: "Ideología", desg_provincia: "Provincia", desg_habitat: "Municipio" };
    const ORDER = ["desg_partido", "desg_sexo", "desg_edad", "desg_estudios", "desg_ideologia", "desg_provincia", "desg_habitat"];
    // The CIS asks other party questions and cuts the size of town elsewhere: no such groups for its questions.
    const missing = ind.source === "cis" ? new Set(["desg_partido", "desg_habitat"]) : new Set();
    const bksOrdered = bks.filter((b) => !missing.has(b.id)).sort((x, y) => (ORDER.indexOf(x.id) + 99) % 99 - (ORDER.indexOf(y.id) + 99) % 99);
    controls.append(el("div", { class: "control compare" }, "Comparar por", el("div", { class: "seg wrap", role: "group", "aria-label": "Comparar por" },
      el("button", { type: "button", "data-focus": "desglose-total", "aria-pressed": breakdown === "total" ? "true" : "false", onclick: () => go({ desglose: null, vista: null }), text: "Total" }),
      bksOrdered.map((bk) => el("button", { type: "button", "data-focus": `desglose-${bk.id}`, "aria-pressed": breakdown === bk.id ? "true" : "false",
        onclick: () => go({ desglose: bk.id, vista: null }), text: SHORT[bk.id] || bk.title })))));
  }
  let focus = params.get("cat");
  const needsFocus = (breakdown !== "total" || isMap) && options.length > 1;
  if (needsFocus) {
    if (!focus || !options.find((o) => o.key === focus)) focus = (options.find((o) => visible.has(o.key)) || options[0]).key;
    controls.append(el("label", { class: "control" }, rating ? "Líder" : perSeries ? "Serie" : "Respuesta",
      el("select", { "data-focus": "cat", onchange: (e) => go({ cat: e.target.value }) }, options.map((o) => el("option", { value: o.key, selected: o.key === focus, text: o.label })))));
  } else if (options.length === 1) focus = options[0].key;
  if (rating) {
    controls.append(el("div", { class: "control" }, "Medida", el("div", { class: "seg", role: "group", "aria-label": "Medida" },
      el("button", { type: "button", "data-focus": "medida-mean", "aria-pressed": measure === "mean" ? "true" : "false", onclick: () => go({ medida: null }), text: "Valoración media" }),
      el("button", { type: "button", "data-focus": "medida-know", "aria-pressed": measure === "know" ? "true" : "false", onclick: () => go({ medida: "know" }), text: "% que lo conoce" }))));
  }
  if (formas.length) {
    const LABEL = { reparto: "Reparto", saldo: saldoWords(ind).short, linea: fs && fs.line ? fs.line.label : "Línea",
      bloques: groupBands && ind.form.band_kind === "bloques" ? "Por bloques" : "Por grandes temas",
      respuestas: groupBands && ind.form.band_kind === "bloques" ? "Cada partido" : "Cada respuesta" };
    controls.prepend(el("div", { class: "control" }, "Ver como", el("div", { class: "seg", role: "group", "aria-label": "Ver como" },
      formas.map((f) => el("button", { type: "button", "data-focus": `forma-${f}`, "aria-pressed": forma === f ? "true" : "false",
        onclick: () => go({ forma: f === formas[0] ? null : f, medida: null, cat: null, ver: f === "respuestas" ? params.get("ver") : null }), text: LABEL[f] })))));
  } else if (ind.saldo) {
    controls.append(el("div", { class: "control" }, "Medida", el("div", { class: "seg", role: "group", "aria-label": "Medida" },
      el("button", { type: "button", "data-focus": "medida-saldo", "aria-pressed": balance ? "true" : "false", onclick: () => go({ medida: null, cat: null, ver: null }), text: saldoWords(ind).short }),
      el("button", { type: "button", "data-focus": "medida-respuestas", "aria-pressed": balance ? "false" : "true", onclick: () => go({ medida: "respuestas", cat: null }), text: "Respuestas" }))));
  }
  if (multiple) {
    controls.append(el("div", { class: "control" }, "Base", el("div", { class: "seg", role: "group", "aria-label": "Base" },
      el("button", { type: "button", "data-focus": "base-personas", "aria-pressed": measure !== "menciones" ? "true" : "false", onclick: () => go({ medida: null }), text: "% de personas" }),
      el("button", { type: "button", "data-focus": "base-menciones", "aria-pressed": measure === "menciones" ? "true" : "false", onclick: () => go({ medida: "menciones" }), text: "% de menciones" }))));
  }
  const hasProv = bks.some((b) => b.id === "desg_provincia") && groupsOk && state.geo;
  if (breakdown === "total") {
    controls.append(el("div", { class: "control" }, "Vista", el("div", { class: "seg", role: "group", "aria-label": "Vista" },
      el("button", { type: "button", "data-focus": "vista-lineas", "aria-pressed": layout === "lineas" ? "true" : "false", onclick: () => go({ vista: rating ? "lineas" : null, ola: null }), text: "Líneas" }),
      options.length > 1 ? el("button", { type: "button", "data-focus": "vista-paneles", "aria-pressed": layout === "paneles" ? "true" : "false", onclick: () => go({ vista: "paneles", ola: null }), text: "Paneles" }) : null,
      hasProv ? el("button", { type: "button", "data-focus": "vista-mapa", "aria-pressed": isMap ? "true" : "false", onclick: () => go({ vista: "mapa" }), text: "Mapa" }) : null,
      rating ? el("button", { type: "button", "data-focus": "vista-conocer", "aria-pressed": layout === "conocer" ? "true" : "false", onclick: () => go({ vista: null, ola: null }), text: "Conocer y valorar" }) : null)));
  }
  const lineView = !isMap && !(rating && layout === "conocer") && layout !== "paneles";
  // A series of decades (the CIS since 1979): the whole run, or its recent years.
  const allDates = Object.values(data.series || {}).flatMap((byW) => Object.keys(byW || {}).map((w) => waves.get(w)).filter(Boolean).map((w) => w.date));
  const firstYear = allDates.length ? d3.min(allDates).getFullYear() : null;
  const RANGES = [["todo", "Todo"], ["2008", "Desde 2008"], ["2019", "Desde 2019"]].filter(([k]) => k === "todo" || (firstYear && firstYear < +k - 3));
  const desde = RANGES.some(([k]) => k === params.get("desde")) ? params.get("desde") : "todo";
  const xDomain = desde !== "todo" && allDates.length ? [new Date(`${desde}-01-01T00:00:00`), d3.max(allDates)] : null;
  if (lineView && breakdown === "total" && RANGES.length > 1) {
    controls.append(el("div", { class: "control" }, "Periodo", el("div", { class: "seg", role: "group", "aria-label": "Periodo" },
      RANGES.map(([k, label]) => el("button", { type: "button", "data-focus": `desde-${k}`, "aria-pressed": desde === k ? "true" : "false", onclick: () => go({ desde: k === "todo" ? null : k }), text: label })))));
  }

  const chartHost = el("div", { class: "chart-host" });
  const actions = el("div", { class: "actions" });
  const tableHost = el("div");
  let refreshActions = () => {};
  const latestHost = el("section", { class: "latest" });
  const notes = el("div", { class: "notes" });
  // The balance explained with the last wave's figures: two shares, a subtraction, a result.
  let saldoDef = null;
  if (balance || (reparto && fs && fs.type === "valorada")) {
    const byW = data.series[sMain] || {};
    const ids = Object.keys(byW).filter((w) => waves.get(w) && byW[w] && byW[w].v && byW[w].v.saldo).sort((a, b) => waves.get(a).date - waves.get(b).date);
    const lastW = ids[ids.length - 1];
    saldoDef = saldoExplainer(ind, lastW ? byW[lastW] : null, lastW ? waves.get(lastW).label : "");
  }
  panel.replaceChildren(head, controls, saldoDef, chartHost, actions, latestHost, notes);
  const unit = rating ? (showMean ? "Valoración media (1 a 10)" : "% que lo conoce") : multiple && measure === "menciones" ? "% de las menciones" : balance ? `${saldoWords(ind).short}, en puntos (de \u2212100 a +100)` : ind.unit;
  let box = null;
  let shown = [];
  const focusLabel = (options.find((o) => o.key === focus) || {}).label;

  if (rating && layout === "conocer") {
    shown = drawKnow(chartHost, { ind, data, options, params, go, setBox: (b) => { box = b; } });
  } else if (isMap) {
    shown = drawMap(chartHost, { ind, data, options, focus, measure, showMean, balance, unit, params, go, setBox: (b) => { box = b; } });
  } else if (breakdown === "total" && reparto) {
    // The composition: every answer of every wave, in the order of the scale.
    const byWave = data.series[sMain] || {};
    const at = (key) => new Map(Object.entries(byWave).filter(([w, e]) => waves.get(w) && e && e.v && e.v[key])
      .map(([w, e]) => [w, { v: e.v[key][0], lo: e.v[key][1], hi: e.v[key][2], n: e.n }]));
    const segs = fs.segs.map((sg) => ({ ...sg, at: at(sg.key) }));
    let rest = null;
    if (fs.rest) {
      const mm = new Map();
      for (const k of fs.rest.keys) for (const [w, x] of at(k)) mm.set(w, { v: ((mm.get(w) || {}).v || 0) + x.v });
      rest = { key: "_rest", label: fs.rest.label, colour: fs.rest.colour, at: mm };
    }
    const line = fs.line ? { key: fs.line.key, label: fs.line.label, at: at(fs.line.key) } : null;
    const flags = new Set(arr(state.meta.waves).filter((w) => w.muestra_distinta).map((w) => w.id));
    const ids = [...new Set(segs.flatMap((sg) => [...sg.at.keys()]))].sort((a1, a2) => waves.get(a1).date - waves.get(a2).date);
    const holder = el("div");
    chartHost.replaceChildren(holder);
    if (ids.length <= 6) {
      stackBars(holder, { segs, diverging: fs.diverging, rest, rows: ids.slice().reverse().map((w) => ({ label: waves.get(w).label, at: new Map(segs.map((sg) => [sg.key, sg.at.get(w)]).filter(([, x]) => x)), rest: rest && rest.at.get(w) ? rest.at.get(w).v : 0 })) });
      box = null;
    } else {
      box = columnsChart(holder, { segs, rest, diverging: fs.diverging, line, flags, breaks: arr(ind.breaks), title: ind.title, exportName: `${ind.id}_reparto` });
      if (ids.some((w) => flags.has(w))) chartHost.append(el("p", { class: "comp-note" }, el("span", { class: "flag-sq", "aria-hidden": "true" }),
        "Columnas más claras, con un cuadrado debajo: oleadas de otra empresa de campo cuya muestra tiene otra composición (más universitarios, por ejemplo). Compáralas con cuidado."));
    }
    shown = [...(line ? [{ key: fs.line.key, label: line.label, colour: cssVar("--ink"), points: [...line.at].map(([w, x]) => ({ wave: w, date: waves.get(w).date, v: x.v, lo: x.lo, hi: x.hi, n: x.n })) }] : []),
      ...segs.map((sg) => ({ key: sg.key, label: sg.label, colour: sg.colour, points: [...sg.at].map(([w, x]) => ({ wave: w, date: waves.get(w).date, v: x.v, lo: x.lo, hi: x.hi, n: x.n })) }))];
  } else if (breakdown === "total") {
    const draw = () => {
      shown = layout === "paneles" ? options : options.filter((o) => visible.has(o.key) || options.length === 1);
      // The faint estimates of each source go under their joint line.
      if (layout !== "paneles") shown = shown.flatMap((o) => (o.faint ? [...o.faint, o] : [o]));
      const lg = options.length > 1 && layout !== "paneles" ? legend(options, visible, (k) => {
        visible.has(k) ? visible.delete(k) : visible.add(k);
        // The series shown go in the address, so that a shared link shows them.
        const p = new URLSearchParams(params);
        p.set("ver", [...visible].join(","));
        params = p;
        history.replaceState(null, "", `#/indicadores/${ind.id}?${p}`);
        draw();
        refreshActions();
        const chip = chartHost.querySelector(`.chip[data-key="${CSS.escape(k)}"]`);
        if (chip) chip.focus();
      }) : null;
      const holder = el("div");
      chartHost.replaceChildren(...[lg, holder].filter(Boolean));
      if (!shown.length) { holder.append(el("p", { class: "hint", text: "Ninguna serie seleccionada: elige una o más en la leyenda." })); box = null; return; }
      if (layout === "paneles") { panels(holder, shown, { unit, mean: showMean, breaks: arr(ind.breaks), seriesKey: seriesPick ? sMain : null }); box = null; }
      else box = lineChart(holder, { series: xDomain ? shown.map((s0) => ({ ...s0, points: s0.points.filter((p) => p.date >= xDomain[0]) })) : shown, xDomain, unit, mean: showMean, signed: balance, breaks: arr(ind.breaks), breakKey: balance ? "*" : null, seriesKey: seriesPick ? sMain : null, title: balance ? `${ind.title}: saldo` : ind.title, subtitle: `${unit}. Intervalos de confianza del 95\u00a0%.`, exportName: balance ? `${ind.id}_saldo` : ind.id });
    };
    draw();
  } else {
    const b = bks.find((x) => x.id === breakdown);
    const groups = b ? b.groups : [];
    const sKey = perSeries ? focus : sMain;
    const key = rating ? measure : isMean ? "mean" : balance ? "saldo" : focus;
    const answerColour = (options.find((o) => o.key === focus) || options[0] || {}).colour || colourFor("x", 0);
    // Age, size of town, education and ideology have an order: their groups keep it, in one hue from light to dark.
    const orderedBk = ["desg_edad", "desg_habitat", "desg_estudios", "desg_ideologia"].includes(breakdown);
    // Provinces in a 4 x 2 grid that follows the map: west to east, north then south.
    const GEO = ["huelva", "sevilla", "cordoba", "jaen", "cadiz", "malaga", "granada", "almeria"];
    const ordered = breakdown === "desg_provincia" ? groups.slice().sort((a, c) => GEO.indexOf(a.key) - GEO.indexOf(c.key)) : groups;
    const partyGroups = breakdown === "desg_partido";
    // Aggregate groups (18-44, only one wave) stay out of the lines; colours are given after the filter.
    const items = ordered.filter((gr) => !gr.aggregate && (!NEUTRAL.includes(gr.key) || (partyGroups && gr.key === "ninguno"))).map((gr) => ({ key: gr.key, label: gr.label,
      points: pointsFrom(Object.fromEntries(Object.entries(data.series[sKey] || {}).map(([w, e]) => [w, e.by && e.by[breakdown] && e.by[breakdown][gr.key]]).filter(([, e]) => e && e.n >= 50)), key, measure) }))
      .filter((it) => it.points.length >= 3);
    const many = items.length > 4 && !partyGroups && !orderedBk;
    const steps = ramp(cssVar("--ord-pos-strong"));
    let slot = 0;
    items.forEach((it, i) => {
      it.colour = partyGroups ? (it.key === "ninguno" ? cssVar("--neutral-2") : colourFor(it.key, slot++, "party"))
        : orderedBk ? steps(items.length === 1 ? 1 : 0.3 + (0.7 * i) / (items.length - 1))
        : many ? answerColour : colourFor(`group-${it.key}`, slot++);
    });
    for (const it of items) for (const pt of it.points) if (pt.n != null && pt.n < 100) pt.small = true;
    // The whole of Andalusia, as a reference line in every panel.
    const total = { key: "andalucia", label: "Andalucía", colour: "var(--ink-3)", ref: true, points: pointsFrom(data.series[sKey], key, measure) };
    shown = items;
    const label = balance ? saldoWords(ind).short : isMean && !perSeries ? ind.title : focusLabel;
    if (!items.length) chartHost.append(el("p", { class: "hint", text: `No hay datos de esta pregunta por ${b ? b.title.toLowerCase() : "este grupo"} con entrevistas suficientes (al menos 50 por grupo en tres oleadas).` }));
    // The latest wave, group by group: the comparison at a glance; then every wave.
    const lastW = [...new Set(items.flatMap((it) => it.points.map((pt) => pt.wave)))].map((w) => waves.get(w)).filter(Boolean).sort((x1, x2) => x2.date - x1.date)[0];
    if (lastW) {
      const fmtV = balance ? fSigned1 : showMean ? f2 : (v) => `${f1(v)}\u00a0%`;
      const rows = items.map((it) => { const pt = it.points.find((q) => q.wave === lastW.id); return pt ? { key: it.key, label: it.label, colour: it.colour, v: [pt.v, pt.lo ?? pt.v, pt.hi ?? pt.v], n: pt.n } : null; })
        .filter(Boolean).sort((r1, r2) => (orderedBk ? 0 : r2.v[0] - r1.v[0]));
      const tp = total.points.find((q) => q.wave === lastW.id);
      const dotsHost = el("div", { class: "group-dots-host" });
      chartHost.append(el("h3", { class: "prov-head", text: `${label} en ${waveName(lastW).replace(/^Barómetro de /, "")}, por ${b ? b.title.toLowerCase() : ""}` }), dotsHost,
        el("h3", { class: "prov-head", text: "Oleada a oleada" }));
      groupDots(dotsHost, { rows, total: tp ? { v: [tp.v, tp.lo, tp.hi] } : null, fmt: fmtV, unit, wave: waveName(lastW) });
    }
    const holder = el("div");
    chartHost.append(holder);
    if (breakdown === "desg_provincia") chartHost.append(breakdownCaveats("desg_provincia"));
    const bk = perSeries ? focus : isMean ? "mean" : balance ? "*" : focus;
    if (items.length > 4) panels(holder, items, { unit, mean: showMean, signed: balance, breaks: arr(ind.breaks), breakKey: bk, reference: total, columns: breakdown === "desg_provincia" ? 4 : null });
    else if (items.length) box = lineChart(holder, { series: [total, ...items], unit, mean: showMean, signed: balance, breaks: arr(ind.breaks), breakKey: bk, title: `${ind.title}: ${label}`, subtitle: `${unit}, por ${b ? b.title.toLowerCase() : ""}. Intervalos de confianza del 95\u00a0%.`, exportName: `${ind.id}_${breakdown}` });
    chartHost.append(moreInfo("Cómo leer este gráfico", el("p", { text: "La línea gris discontinua es el total de Andalucía. Puntos huecos: grupos con entre 50 y 99 entrevistas en esa oleada, de margen amplio. Se omiten los grupos con menos de 50 entrevistas y las respuestas «No sabe» y «No contesta» de la variable del desglose." })));
  }

  refreshActions = () => {
    actions.replaceChildren();
    tableAndCsv(actions, tableHost, shown, { mean: showMean, name: balance ? `${ind.id}_saldo` : ind.id, valueName: balance ? "saldo" : null });
    actions.append(el("button", { type: "button", onclick: () => fullCsv(ind, data), text: "CSV completo" }),
      ...(box ? exportButtons(() => box, () => `${srcText} Pulso Andaluz, aloport.github.io/pulso-andaluz`) : []), copyLinkButton());
  };
  refreshActions();
  actions.after(tableHost);

  // The last wave shows the answers even when the chart shows the balance.
  const latestOptions = balance || headlineMode ? cats.map((c) => ({ ...c, points: [] })) : options;
  if (fs && forma === "reparto" && breakdown === "total" && !mapView) drawLatestShare(latestHost, { ind, data, fs, sMain });
  else drawLatest(latestHost, { ind, data, options: latestOptions, measure, showMean, rating, ordinal: cats.some((c) => c.ordinal), perSeries, sMain });

  const noteBox = el("div");
  if (arr(ind.breaks).length) {
    noteBox.append(el("h3", { text: lineView ? "Cambios que afectan a la comparación (marcas numeradas del gráfico)" : "Cambios que afectan a la comparación" }),
      el("ol", { class: "breaks" }, arr(ind.breaks).map((b) => el("li", {}, el("strong", { text: waves.get(b.study) ? `${waves.get(b.study).label}: ` : "" }), b.note))));
  }
  if (arr(ind.caveats).length) noteBox.append(el("h3", { text: "Para leerlo bien" }), el("ul", {}, arr(ind.caveats).map((c) => el("li", { text: c }))));
  if (arr(ind.not_asked).length) {
    noteBox.append(el("p", { class: "hint", text: `No se preguntó en: ${arr(ind.not_asked).map((s) => (waves.get(s) || { label: s }).label).join(", ")}.` }));
  }
  const multi = seriesKeys.length > 1;
  const wkey = (k) => (k === "conjunto" && src ? src.ref.key : k);
  const wording = multi ? (data.wording || {})[perSeries ? wkey(focus || (options.find((o) => visible.has(o.key)) || options[0] || {}).key) : sMain] || {} : data.wording || {};
  const wb = wordingBlock(wording, waves);
  if (wb) noteBox.append(wb);
  if (data.checks && data.checks.length) noteBox.append(checksBlock(ind, data, options));
  const nNotes = arr(ind.breaks).length + arr(ind.caveats).length;
  notes.append(moreInfo(`Notas, cambios de la pregunta y comprobaciones${nNotes ? ` (${nNotes})` : ""}`, ...noteBox.childNodes));
  const related = arr(ind.related).map((r) => meta.indicators.find((i) => i.id === r)).filter(Boolean);
  if (related.length) notes.append(el("h3", { text: "Indicadores relacionados" }), el("p", { class: "related" }, related.map((r) => el("a", { href: `#/indicadores/${r.id}`, class: "chip-link", text: r.title }))));
  notes.append(el("p", { class: "source", text: srcText }));
}

function normCdf(z) {
  // Abramowitz and Stegun 7.1.26.
  const t = 1 / (1 + 0.3275911 * z / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return 0.5 * (1 + y);
}

// The map of provinces for one answer (or leader): the last waves pooled, or a wave at a time.
function drawMap(host, { ind, data, options, focus, measure, showMean, balance, unit, params, go, setBox }) {
  const waves = waveIndex();
  const rating = ind.kind === "rating";
  const perSeries = rating || (ind.kind === "mean" && (ind.series || []).length > 1);
  const sMain = (ind.series || []).some((x) => x.key === params.get("serie")) ? params.get("serie") : (ind.series || [])[0].key;
  const sKey = perSeries ? focus : sMain;
  const key = rating ? measure : ind.kind === "mean" ? "mean" : balance ? "saldo" : focus;
  const byWave = data.series[sKey] || {};
  const avail = Object.keys(byWave).filter((w) => byWave[w].by && byWave[w].by.desg_provincia && waves.get(w)).sort((a, b) => waves.get(a).i - waves.get(b).i);
  if (!avail.length) { host.replaceChildren(el("p", { class: "hint", text: "No hay datos por provincia para este indicador." })); return []; }
  let wi = Math.max(0, avail.indexOf(params.get("ola")));
  if (!params.get("ola") || params.get("ola") === "juntas") wi = avail.length - 1;
  // By default the map pools the last waves (never one survey alone): the last
  // four within a year and a half, or the last three within three years.
  let pooledMode = !params.get("ola") || params.get("ola") === "juntas";
  const valuesAt = (w) => {
    const by = byWave[w].by.desg_provincia;
    const out = {};
    for (const p of PROVINCES) {
      const t = pick(by[p.key], key, measure);
      // Fewer than 50 interviews (or raters): no figure on the map.
      if (t && t.n >= 50) out[p.key] = { v: t.v, n: t.n, cls: measure === "menciones" || !by[p.key].cls ? null : by[p.key].cls[key] };
    }
    return out;
  };
  const totalAt = (w) => { const t = pick(byWave[w], key, measure); return t ? { v: t.v, n: t.n } : null; };
  const MINC = rating ? 0.3 : showMean ? 0.2 : balance ? 6 : 3;
  const poolWaves = (() => {
    const last = waves.get(avail[avail.length - 1]).date;
    let use = avail.filter((w) => last - waves.get(w).date <= 548 * 864e5).slice(-4);
    if (use.length < 3) use = avail.filter((w) => last - waves.get(w).date <= 1126 * 864e5).slice(-3);
    return use.length >= 3 ? use : null;
  })();
  if (!poolWaves) pooledMode = false;
  // Each province over the pooled waves against Andalusia: the mean, an error
  // that is the larger of sampling error and the wave-to-wave spread of its gap,
  // Holm over the eight, and a gap that keeps its sign in two of every three waves.
  const pooled = (() => {
    if (!poolWaves) return null;
    const se = (x) => (x.v[2] - x.v[1]) / 3.92;
    const tots = poolWaves.map((w) => totalAt(w)).filter(Boolean);
    if (tots.length < poolWaves.length) return null;
    const tv = d3.mean(tots, (t) => t.v[0]);
    const tse = Math.sqrt(d3.sum(tots, (t) => se(t) ** 2)) / tots.length;
    const out = {};
    const rows = [];
    for (const p of PROVINCES) {
      const xs = poolWaves.map((w) => valuesAt(w)[p.key]);
      if (xs.some((x) => !x)) continue;
      const v = d3.mean(xs, (x) => x.v[0]);
      const gaps = xs.map((x, i) => x.v[0] - tots[i].v[0]);
      const sePool = Math.sqrt(d3.sum(xs, (x) => se(x) ** 2)) / xs.length;
      const s0 = Math.max(sePool, d3.deviation(gaps) / Math.sqrt(gaps.length) || 0);
      const d = v - tv;
      const z = d / Math.max(s0 * Math.sqrt(1 - 1 / 8), 1e-9);
      const steady = gaps.filter((g) => Math.sign(g) === Math.sign(d)).length / gaps.length >= 2 / 3;
      out[p.key] = { v: [v, v - 1.96 * s0, v + 1.96 * s0], n: d3.sum(xs, (x) => x.n), cls: null };
      rows.push({ key: p.key, p: 2 * (1 - normCdf(Math.abs(z))), d, steady });
    }
    // Holm over the provinces.
    rows.sort((a, b) => a.p - b.p);
    let stop = false;
    rows.forEach((r, i) => {
      const adj = Math.min(1, r.p * (rows.length - i));
      if (adj >= 0.05) stop = true;
      out[r.key].cls = !stop && r.steady && Math.abs(r.d) >= MINC / 2 ? Math.sign(r.d) : 0;
    });
    return { values: out, total: { v: [tv, tv - 1.96 * tse, tv + 1.96 * tse] } };
  })();
  if (!pooled) pooledMode = false;
  const all = avail.flatMap((w) => Object.values(valuesAt(w)).map((x) => x.v[0]));
  let domain = mapDomain(all, showMean);
  if (balance) { const mx = Math.ceil(Math.max(Math.abs(domain[0]), Math.abs(domain[1]))); domain = Object.assign([-mx, mx], { clampedLo: domain.clampedLo, clampedHi: domain.clampedHi }); }
  const opt = options.find((o) => o.key === focus) || options[0];
  const colour = perSeries ? opt.colour : ind.kind === "mean" ? colourFor("x", 0) : opt.colour;
  const label = perSeries ? opt.label : ind.kind === "mean" ? ind.title : opt.label;
  const wrap = el("div", { class: "map-wrap" });
  const mapHost = el("div", { class: "map-host" });
  const side = el("div", { class: "map-side" });
  const slider = el("input", { type: "range", min: 0, max: avail.length - 1, step: 1, value: wi, "aria-label": "Oleada" });
  const waveOut = el("output", { class: "wave-out" });
  const continuous = params.get("color") === "escala";
  const poolMode = pooled ? el("div", { class: "control" }, "Oleadas", el("div", { class: "seg", role: "group", "aria-label": "Oleadas del mapa" },
    el("button", { type: "button", "data-focus": "ola-juntas", "aria-pressed": pooledMode ? "true" : "false", onclick: () => { pooledMode = true; draw(); remember(); syncPool(); }, text: `Últimas ${poolWaves.length} juntas` }),
    el("button", { type: "button", "data-focus": "ola-una", "aria-pressed": pooledMode ? "false" : "true", onclick: () => { pooledMode = false; draw(); remember(); syncPool(); }, text: "Una a una" }))) : null;
  const colourMode = el("div", { class: "control" }, "Color", el("div", { class: "seg", role: "group", "aria-label": "Color del mapa" },
    el("button", { type: "button", "data-focus": "color-diferencias", "aria-pressed": continuous ? "false" : "true", onclick: () => go({ color: null }), text: "Diferencias" }),
    el("button", { type: "button", "data-focus": "color-escala", "aria-pressed": continuous ? "true" : "false", onclick: () => go({ color: "escala" }), text: "Escala continua" })));
  // A province picked on the map, the dots or the grid: its series below.
  let sel = PROVINCES.some((p) => p.key === params.get("prov")) ? params.get("prov") : null;
  const fmt = balance ? fSigned1 : showMean ? f2 : (v) => `${f1(v)}\u00a0%`;
  const dotsHost = el("div"), gridHost = el("div"), seriesHost = el("div", { class: "prov-series" });
  const seriesHead = el("h3", { class: "prov-head" });
  const pickProv = (k) => {
    sel = sel === k ? null : k;
    draw();
    drawSeries();
    remember();
    if (sel) seriesHost.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const drawSeries = () => {
    const p = PROVINCES.find((x) => x.key === sel);
    seriesHead.textContent = p ? `${p.label} frente a Andalucía, oleada a oleada` : "Una provincia, oleada a oleada";
    provinceSeries(seriesHost, { prov: sel, avail, valuesAt, totalAt, unit, mean: showMean, signed: balance, colour, breaks: arr(ind.breaks), title: `${ind.title}: ${balance ? saldoWords(ind).short.toLowerCase() : label}` });
  };
  const draw = () => {
    const w = avail[wi];
    const wv = waves.get(w);
    const poolLabel = pooled ? `${poolWaves.length} oleadas juntas, de ${waves.get(poolWaves[0]).label} a ${waves.get(poolWaves[poolWaves.length - 1]).label}` : "";
    waveOut.textContent = pooledMode ? poolLabel : wv.label;
    slider.value = wi;
    slider.setAttribute("aria-valuetext", wv.label);
    const vals = pooledMode ? pooled.values : valuesAt(w);
    const box = provinceMap(mapHost, { values: vals, colour, mean: showMean, signed: balance, domain, classes: !continuous, title: `${ind.title}: ${balance ? saldoWords(ind).short.toLowerCase() : label}`, unit, waveLabel: pooledMode ? poolLabel : waveName(wv), exportName: `${ind.id}_mapa_${pooledMode ? "juntas" : w}`, selected: sel, onPick: pickProv });
    setBox(box);
    const total = pooledMode ? pooled.total : pick(byWave[w], key, measure);
    const rows = PROVINCES.map((p) => ({ ...p, x: vals[p.key] })).filter((r) => r.x).sort((a, b) => b.x.v[0] - a.x.v[0]);
    provinceGrid(gridHost, { avail, valuesAt, totalAt, fmt, colour, signed: balance, wave: pooledMode ? null : w, selected: sel, onWave: (ww) => { wi = avail.indexOf(ww); pooledMode = false; draw(); remember(); syncPool(); }, onPick: pickProv });
    side.replaceChildren(
      el("p", { class: "map-total" }, el("span", { text: "Toda Andalucía" }), el("strong", { text: total ? fmt(total.v[0]) : "—" })),
      dotsHost,
      el("details", { class: "prov-table" }, el("summary", { text: "Ver las cifras en tabla" }), el("table", { class: "data compact" },
        el("thead", {}, el("tr", {}, el("th", { text: "Provincia" }), el("th", { text: balance ? saldoWords(ind).short : showMean ? "Media" : "%" }), el("th", { text: "IC 95\u00a0%" }), el("th", { text: "n" }))),
        el("tbody", {}, rows.map((r) => el("tr", {}, el("td", { text: r.label }), el("td", { text: fmt(r.x.v[0]) }),
          el("td", { text: r.x.v[1] === r.x.v[2] ? "—" : `${showMean ? f2(r.x.v[1]) : f1(r.x.v[1])}–${showMean ? f2(r.x.v[2]) : f1(r.x.v[2])}` }), el("td", { text: fInt(r.x.n) })))))),
      pooledMode ? el("p", { class: "hint", text: `Las ${poolWaves.length} últimas oleadas juntas, para no leer una encuesta sola. El color marca una provincia solo si se separa del resto de Andalucía más allá del error de muestreo y de lo que su diferencia se mueve de una oleada a otra (con la corrección de Holm por las ocho provincias), y si esa diferencia se repite en al menos dos de cada tres oleadas.` }) : null,
      pooledMode && !continuous ? null : el("p", { class: "hint", text: continuous
        ? `Cada provincia tiene unos cientos de entrevistas por oleada (su número está en la tabla): los intervalos son anchos y las diferencias pequeñas entre provincias no son significativas. La escala de color es la misma en todas las oleadas${domain.clampedLo || domain.clampedHi ? "; las cifras fuera de ella toman el color del extremo" : ""}.`
        : "Cada provincia se compara con el resto de Andalucía en la misma oleada. El color solo marca las diferencias que superan el error de muestreo con la corrección de Holm por las ocho comparaciones; las cifras de cada provincia, con su intervalo y su número de entrevistas, están en la tabla. Las provincias con menos de 50 entrevistas en la oleada quedan sin dato." }),
      breakdownCaveats("desg_provincia", false));
    provinceDots(dotsHost, { values: vals, total, fmt, colour, signed: balance, selected: sel, onPick: pickProv, unit });
  };
  // The wave goes in the address without re-rendering the page.
  const remember = () => { const p = new URLSearchParams(params); p.set("ola", pooledMode ? "juntas" : avail[wi]); sel ? p.set("prov", sel) : p.delete("prov"); history.replaceState(null, "", `#/indicadores/${ind.id}?${p}`); };
  const sliderBox = el("div", { class: "slider" });
  const syncPool = () => {
    sliderBox.hidden = pooledMode;
    if (poolMode) for (const b of poolMode.querySelectorAll("button")) b.setAttribute("aria-pressed", (b.dataset.focus === "ola-juntas") === pooledMode ? "true" : "false");
  };
  slider.addEventListener("input", () => { wi = +slider.value; pooledMode = false; draw(); remember(); syncPool(); });
  const step = (k) => el("button", { type: "button", class: "step", "aria-label": k < 0 ? "Oleada anterior" : "Oleada siguiente", text: k < 0 ? "‹" : "›",
    onclick: () => { wi = Math.max(0, Math.min(avail.length - 1, wi + k)); pooledMode = false; draw(); remember(); syncPool(); } });
  sliderBox.append(step(-1), slider, step(1));
  wrap.append(el("div", { class: "map-main" }, el("div", { class: "map-modes" }, poolMode, colourMode), mapHost, sliderBox, waveOut), side);
  host.replaceChildren(wrap,
    el("section", { class: "prov-sec" }, el("h3", { class: "prov-head", text: "Todas las oleadas, provincia a provincia" }),
      el("p", { class: "hint", text: "Cada casilla es una provincia en una oleada, con el mismo color que el mapa: por encima, por debajo o sin diferencia clara con el resto de Andalucía. Pulsa una casilla para ver ese mapa y la serie de esa provincia." }),
      gridHost),
    el("section", { class: "prov-sec" }, seriesHead, seriesHost));
  draw();
  syncPool();
  drawSeries();
  // The table view lists the provinces over the waves for the answer shown.
  return PROVINCES.map((p, i) => ({ key: p.key, label: p.label, colour: colourFor(p.key, i),
    points: avail.map((w) => { const x = valuesAt(w)[p.key]; const wv = waves.get(w); return x ? { wave: w, date: wv.date, v: x.v[0], lo: x.v[1], hi: x.v[2], n: x.n } : null; }).filter(Boolean) }));
}

// The last wave of the indicator against the wave before.
// For an ordered question: the last wave and the wave about a year before, as
// two bars split in the same segments, so the shift between them reads at a glance.
function drawLatestShare(host, { ind, data, fs, sMain }) {
  const waves = waveIndex();
  const byWave = data.series[sMain] || {};
  const ids = Object.keys(byWave).filter((w) => waves.get(w) && byWave[w] && byWave[w].v).sort((a, b) => waves.get(a).date - waves.get(b).date);
  if (!ids.length) { host.replaceChildren(); return; }
  const lastId = ids[ids.length - 1];
  const target = waves.get(lastId).date - 365 * 864e5;
  const earlier = ids.slice(0, -1).filter((w) => waves.get(lastId).date - waves.get(w).date >= 240 * 864e5);
  const prevId = earlier.length ? earlier.reduce((b, w) => (Math.abs(waves.get(w).date - target) < Math.abs(waves.get(b).date - target) ? w : b)) : null;
  const row = (w) => {
    const e = byWave[w];
    const at = new Map(fs.segs.filter((sg) => e.v[sg.key]).map((sg) => [sg.key, { v: e.v[sg.key][0], lo: e.v[sg.key][1], hi: e.v[sg.key][2] }]));
    const rest = fs.rest ? d3.sum(fs.rest.keys, (k) => (e.v[k] ? e.v[k][0] : 0)) : 0;
    return { label: waves.get(w).label, at, rest, n: e.n };
  };
  const rows = [row(lastId), ...(prevId ? [row(prevId)] : [])];
  const holder = el("div");
  const lw = waves.get(lastId);
  const isLast = lastId === [...waves.values()].filter((w) => w.series === lw.series && w.microdata !== false).pop().id;
  host.replaceChildren(
    el("h3", { text: isLast ? `La última oleada: ${waveName(lw)}` : `La última vez que se preguntó: ${waveName(lw)}` }),
    el("p", { class: "hint", text: prevId ? `Arriba ${lw.label}; abajo ${waves.get(prevId).label}, para comparar con un año antes.` : `${lw.label}.` }),
    holder,
    el("ul", { class: "comp-key" }, [...fs.segs, ...(fs.rest ? [fs.rest] : [])].map((sg) => el("li", {}, el("span", { class: "sw", style: `background:${sg.colour}` }), sg.label))));
  stackBars(holder, { rows, segs: fs.segs, diverging: fs.diverging, rest: fs.rest ? { key: "_rest", label: fs.rest.label, colour: fs.rest.colour } : null });
}

function drawLatest(host, { ind, data, options, measure, showMean, rating, ordinal, perSeries = rating, sMain = null }) {
  const waves = waveIndex();
  // The last wave of the series shown (a second source has waves of its own).
  const inSeries = (k) => Object.keys((data.series || {})[k] || {});
  const pool = perSeries ? arr(ind.waves) : inSeries(sMain || (ind.series || [])[0].key);
  const lastId = [...pool].filter((w) => waves.get(w)).sort((a, b) => waves.get(a).date - waves.get(b).date).pop();
  if (!lastId) return;
  let rows = [];
  let prevId = null;
  if (perSeries) {
    const k = rating ? measure : "mean";
    for (const o of options) {
      const e = (data.series[o.key] || {})[lastId];
      const t = pick(e, k, k);
      if (!t) continue;
      prevId = prevId || t.prev;
      const pe = t.prev ? (data.series[o.key] || {})[t.prev] : null;
      const pt = pick(pe, k, k);
      rows.push({ key: o.key, label: o.label, colour: o.colour, v: t.v, prev: pt ? pt.v[0] : null, d: t.d, n: t.n });
    }
  } else {
    const sKey = sMain || (ind.series || [])[0].key;
    const e = (data.series[sKey] || {})[lastId];
    if (!e) return;
    prevId = e.prev;
    const pe = e.prev ? data.series[sKey][e.prev] : null;
    const list = ind.kind === "mean" ? [{ key: "mean", label: ind.title, colour: options[0].colour }] : options;
    for (const o of list) {
      const t = pick(e, o.key, measure === "menciones" ? "menciones" : "valor");
      if (!t) continue;
      const pt = pick(pe, o.key, measure === "menciones" ? "menciones" : "valor");
      rows.push({ key: o.key, label: o.label, colour: o.colour, v: t.v, prev: pt ? pt.v[0] : null, d: measure === "menciones" ? null : t.d, n: t.n });
    }
  }
  if (!rows.length) return;
  // Ordered scales keep their order; other answers go from the largest down.
  rows = rows.sort((a, b) => (NEUTRAL.includes(a.key) - NEUTRAL.includes(b.key)) || (ordinal ? 0 : b.v[0] - a.v[0]));
  const lw = waves.get(lastId), pw = prevId ? waves.get(prevId) : null;
  const holder = el("div");
  host.replaceChildren(
    el("h3", { text: lastId === [...waves.values()].filter((w) => w.series === lw.series && w.microdata !== false).pop().id ? `La última oleada: ${waveName(lw)}` : `La última vez que se preguntó: ${waveName(lw)}` }),
    el("p", { class: "hint", text: pw
      ? `Punto relleno: ${lw.label}; punto hueco: ${pw.label}${lw.firm && pw.firm && pw.firm !== lw.firm ? ` (otra empresa de campo: ${pw.firm})` : ""}. En negrita, los cambios claros.`
      : `${lw.label}, con su margen de error.` }),
    holder);
  const suppressed = new Set(arr(ind.changes_suppress).filter((x) => x.study === lastId).map((x) => x.key || "*"));
  const quiet = !!ind.middle || suppressed.has("*") || (pw && lw && pw.firm && lw.firm && pw.firm !== lw.firm);
  for (const r of rows) if (quiet || suppressed.has(r.key)) r.quiet = true;
  latestDots(holder, rows, { mean: showMean, wave: lastId, prevWave: prevId, title: `${ind.title}: ${waveName(lw)}`, noise: (state.meta.noise && state.meta.noise.factor) || 1 });
}

function checksBlock(ind, data, options) {
  const waves = waveIndex();
  const ck = ind.checks || {};
  const label = (c) => {
    const o = options.find((x) => x.key === c.category) || options.find((x) => x.key === c.series);
    if (c.category === "mean" || c.category === "media") return ind.kind === "rating" ? `${(options.find((x) => x.key === c.series) || {}).label || c.series}: media` : "Media";
    if (c.category === "conoce" || c.category === "know") return `${(options.find((x) => x.key === c.series) || {}).label || c.series}: lo conoce`;
    return o ? o.label : c.category;
  };
  const rows = data.checks.slice().sort((a, b) => ((waves.get(a.study) || {}).i ?? 0) - ((waves.get(b.study) || {}).i ?? 0));
  const comparable = (ck.reproducida || 0) + (ck.documentada || 0) + (ck.difiere || 0);
  const csv = () => {
    const lines = [["oleada", "estudio", "categoria", "publicada", "panel", "estado", "nota"].join(",")];
    const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    for (const c of rows) lines.push([(waves.get(c.study) || { label: c.study }).label, c.study, q(label(c)), c.published, c.dashboard ?? "", STATUS[c.status] || c.status, q(c.note)].join(","));
    download(`${ind.id}_comprobacion.csv`, `\ufeff${lines.join("\n")}`, "text/csv;charset=utf-8");
  };
  return el("details", { class: "checks", id: "comprobacion" },
    el("summary", {}, "Comprobación con las tablas publicadas por el CENTRA",
      el("span", { class: "count", text: ` · ${fInt(ck.reproducida || 0)} de ${fInt(comparable)} coinciden` })),
    el("p", { class: "hint", text: "Cada cifra publicada por el CENTRA en sus tablas de frecuencias se ha comparado con la que calcula este panel a partir de los microdatos. «Coincide»: a una décima como máximo. «Diferencia documentada»: el verificador obtuvo la misma cifra que el panel y anotó el motivo. «Otra base»: la tabla publicada mide otra cosa." }),
    el("div", { class: "tablewrap" }, el("table", { class: "data" },
      el("thead", {}, el("tr", {}, ["Oleada", "Categoría", "Publicada", "Panel", "Estado"].map((h) => el("th", { text: h })))),
      el("tbody", {}, rows.map((c) => el("tr", { class: `st-${c.status}`, title: c.note || "" },
        el("td", { text: (waves.get(c.study) || { label: c.study }).label }), el("td", { text: label(c) }),
        el("td", { text: c.published == null ? "—" : (Math.abs(c.published) < 11 && ind.kind !== "categorical" && ind.kind !== "multiple" ? f2(c.published) : f1(c.published)) }),
        el("td", { text: c.dashboard == null ? "—" : (Math.abs(c.dashboard) < 11 && ind.kind !== "categorical" && ind.kind !== "multiple" ? f2(c.dashboard) : f1(c.dashboard)) }),
        el("td", { class: "status", text: STATUS[c.status] || c.status })))))),
    el("div", { class: "actions" }, el("button", { type: "button", onclick: csv, text: "Descargar la comprobación (CSV)" })));
}

// What to know about a breakdown (the province subsamples), shown with it.
function breakdownCaveats(id, open = true) {
  const b = (state.meta.breakdowns || []).find((x) => x.id === id);
  const cv = b ? arr(b.caveats) : [];
  if (!cv.length) return null;
  return el("details", { class: "bk-caveats", open }, el("summary", { text: `Sobre el desglose por ${b.title.toLowerCase()}` }), el("ul", {}, cv.map((c) => el("li", { text: c }))));
}

// Leaders in one wave: known by how many, rated how, and where they came from.
function drawKnow(host, { ind, data, options, params, go, setBox }) {
  const waves = waveIndex();
  const all = new Set();
  for (const o of options) for (const [w, e] of Object.entries(data.series[o.key] || {})) if (e.v && e.v.know && e.v.mean && waves.get(w)) all.add(w);
  const avail = [...all].sort((a, b) => waves.get(a).i - waves.get(b).i);
  if (!avail.length) { host.replaceChildren(el("p", { class: "hint", text: "No hay oleadas con la pregunta de conocimiento." })); return []; }
  let wi = avail.indexOf(params.get("ola"));
  if (wi < 0) wi = avail.length - 1;
  const means = [], knows = [];
  for (const o of options) for (const w of avail) { const e = (data.series[o.key] || {})[w]; if (e && e.v.know && e.v.mean) { means.push(e.v.mean[1], e.v.mean[2]); knows.push(e.v.know[1]); } }
  const yDomain = [Math.floor(d3.min(means) * 2) / 2, Math.ceil(d3.max(means) * 2) / 2];
  const xDomain = [Math.max(0, Math.floor(d3.min(knows) / 10) * 10), 100];
  const chart = el("div");
  const slider = el("input", { type: "range", min: 0, max: avail.length - 1, step: 1, value: wi, "aria-label": "Oleada" });
  const out = el("output", { class: "wave-out" });
  let timer = null;
  const play = el("button", { type: "button", class: "play", "aria-pressed": "false", text: "Reproducir" });
  const draw = () => {
    const w = avail[wi];
    out.textContent = waves.get(w).label;
    slider.value = wi;
    slider.setAttribute("aria-valuetext", waves.get(w).label);
    const pts = [];
    for (const o of options) {
      const series = data.series[o.key] || {};
      const e = series[w];
      if (!e || !e.v.know || !e.v.mean) continue;
      const earlier = avail.slice(0, wi).reverse().find((pw) => series[pw] && series[pw].v.know && series[pw].v.mean);
      pts.push({ key: o.key, label: o.label, colour: o.colour, know: e.v.know, mean: e.v.mean, n: e.n, nk: e.nk,
        prev: earlier ? { know: series[earlier].v.know[0], mean: series[earlier].v.mean[0], wave: earlier } : null });
    }
    setBox(leaderScatter(chart, pts, { wave: w, title: `${ind.title}: conocimiento y valoración, ${waveName(waves.get(w))}`, xDomain, yDomain }));
  };
  const remember = () => { const p = new URLSearchParams(params); p.set("ola", avail[wi]); history.replaceState(null, "", `#/indicadores/${ind.id}?${p}`); };
  slider.addEventListener("input", () => { wi = +slider.value; draw(); remember(); });
  play.addEventListener("click", () => {
    if (timer) { clearInterval(timer); timer = null; play.setAttribute("aria-pressed", "false"); play.textContent = "Reproducir"; return; }
    if (wi >= avail.length - 1) wi = 0;
    play.setAttribute("aria-pressed", "true"); play.textContent = "Pausa";
    draw();
    timer = setInterval(() => {
      if (!document.body.contains(slider) || wi >= avail.length - 1) { clearInterval(timer); timer = null; play.setAttribute("aria-pressed", "false"); play.textContent = "Reproducir"; return; }
      wi += 1; draw();
    }, 1300);
  });
  host.replaceChildren(chart, el("div", { class: "slider" }, play, slider, out),
    el("p", { class: "hint", text: "Cada punto es un líder en la oleada elegida: a la derecha, más gente lo conoce; arriba, mejor lo valoran quienes lo conocen. Las líneas finas son los intervalos de confianza del 95\u00a0%; el punto hueco y el trazo marcan dónde estaba la última vez que se preguntó por él. Diciembre de 2019 es la primera oleada con la pregunta de conocimiento." }));
  draw();
  return options.map((o) => ({ ...o, points: o.points }));
}

// Every figure of the indicator for Andalusia as a whole: each series, answer
// and measure, wave by wave, with its interval, base and change.
function fullCsv(ind, data) {
  const waves = waveIndex();
  const cat = new Map((ind.categories || []).map((c) => [c.key, c.label]));
  const ser = new Map((ind.series || []).map((x) => [x.key, x.label]));
  const head = ["indicador", "serie", "oleada", "estudio", "inicio_campo", "fin_campo", "categoria", "etiqueta", "medida", "estimacion", "ic95_inf", "ic95_sup", "n", "cambio", "cambio_ic95_inf", "cambio_ic95_sup", "oleada_comparada"];
  const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
  const lines = [head.join(",")];
  for (const [sk, byWave] of Object.entries(data.series || {})) {
    for (const [w, e] of Object.entries(byWave || {}).sort((a, b) => ((waves.get(a[0]) || {}).i ?? 0) - ((waves.get(b[0]) || {}).i ?? 0))) {
      const wv = waves.get(w) || { label: w };
      const emit = (key, v, measure, n) => {
        const d = measure === "menciones" ? null : e.d && e.d[key];
        lines.push([ind.id, q(ser.get(sk) || sk), q(wv.label), w, wv.start || "", wv.end || "", key, q(key === "mean" ? "media" : key === "know" ? "lo conoce" : key === "saldo" ? "saldo" : cat.get(key) || key), measure,
          v[0], v[1], v[2], n ?? "", d ? d[0] : "", d ? d[1] : "", d ? d[2] : "", d ? e.prev : ""].join(","));
      };
      for (const [k, v] of Object.entries(e.v || {})) emit(k, v, k === "mean" ? "media" : k === "saldo" ? "saldo" : "porcentaje", k === "know" ? e.nk ?? e.n : e.n);
      for (const [k, v] of Object.entries(e.m || {})) emit(k, v, "menciones", e.n);
    }
  }
  for (const [w, po] of Object.entries(data.published || {})) {
    const wv = waves.get(w) || { label: w };
    for (const [k, v] of Object.entries((po && po.v) || {})) lines.push([ind.id, "", q(wv.label), w, wv.start || "", wv.end || "", k, q(cat.get(k) || k), "tabla publicada", v, "", "", "", "", "", "", ""].join(","));
  }
  download(`${ind.id}_completo.csv`, `\ufeff${lines.join("\n")}`, "text/csv;charset=utf-8");
}
