// Qué piensa Andalucía: theme by theme and subtheme by subtheme, where the
// Andalusians stand now (their last waves pooled), where they stood when the
// question began to be asked and, where the CIS asks it, how far they are from
// the rest of Spain. The figures and their tests come from the build
// (piensa.json); a difference is shown as such only when it holds wave after
// wave. The readings at the top of each theme are checked in every build and
// drop out when the data stop saying them.
import { d3, el, $, state, getJSON, setTitle, loadQuestions, f1, f2, cssVar, fold } from "../lib/core.js";
import { THEMES_Q, classify } from "../lib/taxonomy.js";
import { showTip, hideTip } from "../lib/tooltip.js";

let PIENSA = null;
const loadPiensa = async () => (PIENSA = PIENSA || (await getJSON("data/piensa.json").catch(() => null)));

const ROWS_PER_SUB = 3;
const CLAIMS_SHOWN = 3;

// A question's title as a reader should see it: no interviewer lead-ins, no
// questionnaire notes, the item before its stem, spaces after punctuation,
// cut at a word.
export function cleanTitle(t) {
  let x = String(t || "").replace(/\s+/g, " ").trim();
  x = x.replace(/\[(recodificada|agrupada)\]/gi, "").replace(/\((NO LEER|LEER)[^)]*\)/gi, "").replace(/\s+no leer\.?$/i, "");
  // "[Item] Stem…" and "Item. [Stem…]": the item first, the stem after a dash.
  let m = /^\[([^\]]{2,80})\]\s*(.*)$/.exec(x);
  if (m) x = `${m[1]} — ${m[2]}`;
  m = /^([^[\]]{2,60})\.\s*\[(.*)\]?$/.exec(x);
  if (m) x = m[1];
  x = x.replace(/^(Para comenzar|Para empezar|Y para terminar con este bloque|Para terminar con este bloque|Para terminar|A continuación|Por último|Ahora)[,:]?\s+/i, "");
  x = x.replace(/\s+\.\s+—/g, " —").replace(/([:;,])(?=[^\s\d])/g, "$1 ").replace(/\.(?=[A-ZÁÉÍÓÚÑ¿])/g, ". ").replace(/^[-\]\s]+/, "").replace(/\s+/g, " ").trim();
  x = x.charAt(0).toUpperCase() + x.slice(1);
  if (x.length > 112) x = `${x.slice(0, 110).replace(/\s+\S*$/, "")}…`;
  return x;
}

// Words of a title, to find questions of one family ("Partido que mejor
// resolvería los problemas de Andalucía / de España / que le afectan").
const STOP = new Set(["para", "como", "sobre", "entre", "desde", "hasta", "usted", "ustedes", "cree", "considera", "diria", "opinion", "general", "actual", "actualmente", "cual", "cuales", "esta", "estos", "estas", "este", "tiene", "hace", "dentro"]);
const words = (t) => new Set(fold(t).replace(/[^a-z0-9ñ ]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)));
const jacc = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return a.size + b.size - n ? n / (a.size + b.size - n) : 0; };
const year = (d) => (d ? d.slice(0, 4) : "");
const span = (a, b) => (year(a) === year(b) ? year(a) : `${year(a)}–${year(b)}`);
const COL_A = () => cssVar("--slot-1"), COL_R = () => cssVar("--slot-2");

// The scale of an item's headline: shares 0-100, balances -100 to 100, means
// on their own scale.
function scaleOf(it) {
  if (it.h === "saldo") return { lo: -100, hi: 100, unit: "saldo" };
  if (it.kind === "mean" || it.kind === "rating") return { lo: (it.scale || [0, 10])[0], hi: (it.scale || [0, 10])[1], unit: "media" };
  return { lo: 0, hi: 100, unit: "pct" };
}
const fmtOf = (unit) => (unit === "pct" ? (v) => `${f1(v)} %` : unit === "saldo" ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : (v) => f2(v));
const diffWord = (unit, d) => {
  const a = unit === "media" ? f2(Math.abs(d)) : f1(Math.abs(d));
  return unit === "media" ? `${a}` : `${a} ${Math.abs(d) === 1 ? "punto" : "puntos"}`;
};

// What one row says beside its figure: the change and the gap that hold.
function facts(it, k, unit) {
  const out = [];
  // A change over less than a year is not a change over time: not said.
  const spanDays = k.first && k.now ? (new Date(k.now[4]) - new Date(k.first[3])) / 864e5 : 0;
  if (spanDays < 365) { /* nothing */ }
  // A verdict needs two surveys on each side: with fewer, the figures alone.
  else if (k.ch && k.first && k.ch[2] == null) out.push({ cls: "flat", text: `en ${span(k.first[3], k.first[4])}, ${fmtOf(unit)(k.first[0])}` });
  else if (k.ch && k.first) {
    if (k.ch[2] > 0) out.push({ cls: "up", text: `${diffWord(unit, k.ch[0])} más que en ${span(k.first[3], k.first[4])}` });
    else if (k.ch[2] < 0) out.push({ cls: "down", text: `${diffWord(unit, k.ch[0])} menos que en ${span(k.first[3], k.first[4])}` });
    else out.push({ cls: "flat", text: `sin cambio claro desde ${year(k.first[3])}` });
  }
  // The CIS's own long run, beside a CENTRA series: said only when it holds.
  if (k.cis_ch && k.cis_first && k.cis_ch[2] != null && k.cis_ch[2] !== 0) {
    out.push({ cls: k.cis_ch[2] > 0 ? "up" : "down", text: `en el CIS, ${diffWord(unit, k.cis_ch[0])} ${k.cis_ch[2] > 0 ? "más" : "menos"} que en ${span(k.cis_first[3], k.cis_first[4])}` });
  }
  // One survey: the two figures are beside the needle, with no verdict.
  if (k.cis && k.cis[4] == null) { /* nothing to add */ }
  else if (k.cis) {
    const g = k.cis[2];
    // The gap when the series began, if it was another.
    const g0 = k.cis0;
    const was = g0 && g0[4] != null && g0[4] !== k.cis[4]
      ? ` (en ${span(g0[6], g0[7])}, ${g0[4] > 0 ? `${diffWord(unit, g0[2])} por encima` : g0[4] < 0 ? `${diffWord(unit, g0[2])} por debajo` : "igual"})` : "";
    if (k.cis[4] > 0) out.push({ cls: "gap", text: `${diffWord(unit, g)} por encima del resto de España${was}` });
    else if (k.cis[4] < 0) out.push({ cls: "gap", text: `${diffWord(unit, g)} por debajo del resto de España${was}` });
    else out.push({ cls: "same", text: `como en el resto de España${was}` });
  }
  return out;
}

// A needle: the scale as a track, the start as a ring, now as a dot, and the
// rest of Spain (CIS) as a dot of its own colour.
function needle(it, k, opts = {}) {
  const sc = scaleOf(it);
  // Drawn at the width it will have: full width on a phone, beside the figure elsewhere.
  const narrow = typeof window !== "undefined" && window.innerWidth < 600;
  const width = opts.width || (narrow ? Math.max(240, window.innerWidth - 90) : 420), height = opts.big ? 40 : 30, pad = 8;
  const x = d3.scaleLinear().domain([sc.lo, sc.hi]).range([pad, width - pad]).clamp(true);
  const cy = height / 2 + (opts.big ? 2 : 0);
  const fmt = fmtOf(sc.unit);
  const both = k.cis && (it.two || (it.sp && it.sp.c)); // the CENTRA's level beside a CIS pair: two tracks
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${both ? height + 22 : height}`).attr("width", "100%").attr("class", `needle${opts.big ? " big" : ""}`).attr("role", "img")
    .attr("aria-label", [`Ahora ${fmt(k.now[0])}`, k.first ? `en ${span(k.first[3], k.first[4])} ${fmt(k.first[0])}` : null, k.cis ? `resto de España ${fmt(k.cis[1])}` : null].filter(Boolean).join(", "));
  const track = (y, cls = "nd-track") => {
    svg.append("line").attr("class", cls).attr("x1", x(sc.lo)).attr("x2", x(sc.hi)).attr("y1", y).attr("y2", y);
    if (sc.lo < 0) svg.append("line").attr("class", "nd-mid").attr("x1", x(0)).attr("x2", x(0)).attr("y1", y - 6).attr("y2", y + 6);
    else if (sc.unit === "pct") svg.append("line").attr("class", "nd-mid").attr("x1", x(50)).attr("x2", x(50)).attr("y1", y - 4).attr("y2", y + 4);
  };
  track(cy);
  // The interval of now, as a soft band.
  const lo = k.now[0] - 1.96 * k.now[1], hi = k.now[0] + 1.96 * k.now[1];
  svg.append("rect").attr("class", "nd-ci").attr("x", x(lo)).attr("width", Math.max(2, x(hi) - x(lo))).attr("y", cy - 7).attr("height", 14).attr("rx", 7).attr("fill", COL_A());
  const longEnough = k.first && k.now && (new Date(k.now[4]) - new Date(k.first[3])) / 864e5 >= 365;
  if (k.first && k.ch && longEnough) {
    svg.append("line").attr("class", "nd-path").attr("x1", x(k.first[0])).attr("x2", x(k.now[0])).attr("y1", cy).attr("y2", cy).attr("stroke", COL_A());
    svg.append("circle").attr("class", "nd-then").attr("cx", x(k.first[0])).attr("cy", cy).attr("r", opts.big ? 6 : 5).attr("stroke", COL_A());
    // The year the ring stands for, on the big needles.
    if (opts.big) svg.append("text").attr("class", "nd-year").attr("x", x(k.first[0])).attr("y", cy - 11).attr("text-anchor", "middle").text(year(k.first[3]));
  }
  const r = opts.big ? 8 : 6.5;
  if (k.cis && !both) svg.append("circle").attr("cx", x(k.cis[1])).attr("cy", cy).attr("r", r).attr("fill", COL_R()).attr("stroke", cssVar("--surface")).attr("stroke-width", 2);
  svg.append("circle").attr("cx", x(k.now[0])).attr("cy", cy).attr("r", r).attr("fill", COL_A()).attr("stroke", cssVar("--surface")).attr("stroke-width", 2);
  if (both) {
    const y2 = cy + 22;
    track(y2, "nd-track thin");
    svg.append("text").attr("class", "nd-tag").attr("x", x(sc.lo)).attr("y", y2 - 6).text("En el CIS");
    if (k.cis_first && k.cis_ch) {
      svg.append("line").attr("class", "nd-path").attr("x1", x(k.cis_first[0])).attr("x2", x(k.cis[0])).attr("y1", y2).attr("y2", y2).attr("stroke", COL_A());
      svg.append("circle").attr("class", "nd-then").attr("cx", x(k.cis_first[0])).attr("cy", y2).attr("r", 4).attr("stroke", COL_A());
    }
    svg.append("circle").attr("cx", x(k.cis[1])).attr("cy", y2).attr("r", 5).attr("fill", COL_R()).attr("stroke", cssVar("--surface")).attr("stroke-width", 2);
    svg.append("circle").attr("cx", x(k.cis[0])).attr("cy", y2).attr("r", 5).attr("fill", COL_A()).attr("stroke", cssVar("--surface")).attr("stroke-width", 2);
  }
  return svg.node();
}

// The figures beside a needle: Andalusia now and, where the CIS has it, the
// rest of Spain; with two sources, the CIS pair on a line of its own, never
// the rest of Spain beside the other source's level.
function valBlock(it, k, fmt, cls) {
  const two = k.cis && (it.two || (it.sp && it.sp.c));
  return el("div", { class: cls },
    el("strong", { style: `color:${COL_A()}`, text: fmt(k.now[0]) }),
    k.cis && !two ? el("span", { class: "pz-resto", style: `color:${COL_R()}`, text: `${fmt(k.cis[1])} resto` }) : null,
    two ? el("span", { class: "pz-cispair" }, "En el CIS: Andalucía ", el("b", { style: `color:${COL_A()}`, text: fmt(k.cis[0]) }), " · resto ", el("b", { style: `color:${COL_R()}`, text: fmt(k.cis[1]) })) : null);
}

// The label of an answer: a balance names its two sides.
const lower = (x) => (x ? x.charAt(0).toLowerCase() + x.slice(1) : x);
const joinY = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : xs[0] || "");
// The shared word of each side ("muy buena, buena" / "mala, muy mala"):
// "% buena − % mala"; the answers themselves when they share none.
function sideWord(labels) {
  const ws = labels.map((l) => fold(l).replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["muy", "algo", "mas", "que", "del", "las", "los", "solo", "bastante", "poco"].includes(w)));
  const count = new Map();
  for (const w of ws) for (const x of new Set(w)) count.set(x, (count.get(x) || 0) + 1);
  const best = [...count].filter(([, n]) => n === ws.length).sort((a, b) => b[0].length - a[0].length)[0];
  if (!best) return null;
  // The word as written in the first label that has it.
  const src = labels.find((l) => fold(l).includes(best[0]));
  const at = src ? fold(src).indexOf(best[0]) : -1;
  return at >= 0 ? src.slice(at, at + best[0].length).toLowerCase() : best[0];
}
function answerLabel(it, key = it.h) {
  if (key === "saldo") {
    const sl = it.sl;
    if (!(sl && sl.pos && sl.pos.length && sl.neg && sl.neg.length)) return "saldo (a favor menos en contra)";
    const a = sideWord(sl.pos), b = sideWord(sl.neg);
    if (a && b && a !== b) return `saldo: % ${a} − % ${b}`;
    return sl.pos.length + sl.neg.length <= 4 ? `saldo: % ${sl.pos.map(lower).join(" o ")} − % ${sl.neg.map(lower).join(" o ")}` : `saldo: % ${lower(sl.pos[0])}… − % ${lower(sl.neg[sl.neg.length - 1])}…`;
  }
  if (key === "mean") return it.scale ? `media de ${it.scale[0]} a ${it.scale[1]}` : "media";
  const l = (it.labels || {})[key];
  // Notes for the interviewer are not part of the answer.
  return (l || key.replace(/^b_/, "").replace(/_/g, " ")).replace(/\s*\((NO LEER|LEER|ESPONT[AÁ]NEA|NO SUGERIR)[^)]*\)/gi, "").trim();
}

function rowOf(r) {
  const { it } = r;
  const sc = scaleOf(it);
  const fmt = fmtOf(sc.unit);
  const href = it.t === "i" ? `#/indicadores/${r.id}` : `#/explorador/${r.id}`;
  // A question of many answers shows its three most chosen; any other, its headline.
  const keys = (it.top && it.top.length ? it.top : [it.h]).filter((key) => it.k[key] && it.k[key].now);
  const k0 = it.k[keys[0]];
  const when = k0.now[2] > 1 ? `media de ${k0.now[2]} encuestas, ${span(k0.now[3], k0.now[4])}` : `una encuesta, ${span(k0.now[3], k0.now[4])}: cifras sin veredicto`;
  const many = keys.length > 1;
  return el("li", { class: `pz-row${many ? " many" : ""}` },
    el("a", { class: "pz-q", href }, el("span", { class: "pz-title", text: r.title }), many ? null : el("span", { class: "pz-ans", text: answerLabel(it) })),
    ...keys.map((key) => {
      const k = it.k[key];
      const fs = facts(it, k, sc.unit);
      return el("div", { class: "pz-ansrow" },
        many ? el("span", { class: "pz-ans", text: answerLabel(it, key) }) : null,
        el("div", { class: "pz-line" },
          el("div", { class: "pz-needle" }, needle(it, k)),
          valBlock(it, k, fmt, "pz-val")),
        fs.length ? el("p", { class: "pz-facts" }, ...fs.map((f) => el("span", { class: `pz-f ${f.cls}`, text: f.text }))) : null);
    }),
    el("p", { class: "pz-facts pz-whenrow" }, el("span", { class: "pz-when", text: when })));
}

// Facts about the people interviewed (what they do, earn or own), and how they
// voted, are not what they think: left out of this page.
const NOT_OPINION = /a que partido o coalicion voto|alergia|intolerancia alimentaria|su coche es de|alojara la noche|utilizacion del servicio de banca|cajeros automaticos|item por el que se comenzo|orden de (las preguntas|presentacion)|recuerdo de voto|recuerdo_|participacion electoral en las elecciones|poblacion activa|condicion socioeconomica|\bocupacion\b|sector de actividad|tipo de contrato|estudios de mas alto nivel|nivel de estudios|cod_\d|en que se basa para opinar|en cual de las siguientes situaciones se encuentra|situacion (laboral|profesional|respecto a su vivienda)|regimen de tenencia|nivel de ingresos|ingresos (netos|mensuales|del hogar)|cuantas personas|numero de (hijos|personas|miembros)|tiene (usted )?hijos|estado civil|nacionalidad|lugar de nacimiento|anos lleva|cuanto tiempo lleva|ha votado|participacion en las elecciones|voto en las (ultimas|pasadas)/;

// The questions of a subtheme worth a row: curated series first, then the
// longest and newest, those with the rest of Spain beside them; the same
// question asked in two series once.
function pickRows(cands, latest) {
  const scored = cands.map((c) => {
    const k = c.k;
    const pts = (c.it.sp && c.it.sp.a ? c.it.sp.a.length : 1);
    const recent = latest && k.now[4] && (latest - new Date(k.now[4])) / 864e5 < 900;
    const single = k.now[2] === 1 && !(k.cis && k.cis[5] > 1);
    const s = (c.it.t === "i" ? 60 : 0) + Math.min(pts, 30) * 2 + (k.cis ? 25 : 0) + (recent ? 30 : -60) + (k.first ? 10 : -20)
      + (k.ch && k.ch[2] ? 15 : 0) + (k.cis && k.cis[4] ? 10 : 0) - (single ? 40 : 0);
    return { ...c, s };
  }).sort((a, b) => b.s - a.s);
  const seen = new Set(), out = [], fams = [];
  for (const c of scored) {
    const key = fold(c.title).replace(/[^a-z0-9 ]/g, "").slice(0, 60);
    // The same figures under another name: the same question, from two lists.
    const keys = c.it.top && c.it.top.length ? c.it.top : [c.it.h];
    const sig = `${keys.join(",")}:${keys.map((k) => (c.it.k[k] && c.it.k[k].now ? c.it.k[k].now[0] : "")).join(",")}`;
    if (seen.has(key) || seen.has(sig)) continue;
    // One row per family of near-identical questions.
    const w = words(c.title);
    if (fams.some((f) => jacc(f, w) >= 0.5)) continue;
    seen.add(key);
    seen.add(sig);
    fams.push(w);
    out.push(c);
  }
  return out;
}

// Preguntas opens the list at the subtheme of the question it shows: the
// first question not shown here.
const moreHref = (rows) => {
  const q = rows.slice(ROWS_PER_SUB).find((r) => r.it.t === "q");
  return q ? `#/explorador/${q.id}` : "#/explorador";
};

const LEGEND = () => el("p", { class: "pz-legend" },
  el("span", { class: "lg-pair" }, el("span", { class: "lg-dot", style: `background:${COL_A()}` }), "Andalucía ahora"),
  el("span", { class: "lg-pair" }, el("span", { class: "lg-ring", style: `border-color:${COL_A()}` }), "Andalucía al empezar la serie"),
  el("span", { class: "lg-pair" }, el("span", { class: "lg-dot", style: `background:${COL_R()}` }), "Resto de España (CIS)"));

export async function renderPiensa(token) {
  setTitle("Qué piensa Andalucía");
  const host = $("#piensa");
  host.replaceChildren(el("section", { class: "block loading-block" }, el("p", { class: "hint", text: "Cargando…" })));
  const [pz, qs] = await Promise.all([loadPiensa(), loadQuestions()]);
  if (token != null && token !== state.routeToken) return;
  if (!pz || !pz.items) {
    host.replaceChildren(el("section", { class: "block" }, el("h2", { text: "Qué piensa Andalucía" }), el("p", { class: "hint", text: "Esta página todavía no está disponible." })));
    return;
  }
  const model = piensaModel(pz, qs, state.meta);
  const { agujas } = model;
  const sections = [];
  const jump = [];
  for (const { t, subs, claims } of model.themes) {
    jump.push(el("a", { class: "theme-chip", style: "--tc:var(--ink-3)", href: `#pz-${t.id}`, onclick: (ev) => { ev.preventDefault(); const s = document.getElementById(`pz-${t.id}`); if (s) s.scrollIntoView({ behavior: "smooth", block: "start" }); } }, el("span", { class: "tc-t", text: t.title })));
    sections.push(el("section", { class: "block pz-theme", id: `pz-${t.id}` },
      el("h2", { text: t.title }),
      claims.length ? el("div", { class: "pz-lectura" }, ...claims.slice(0, CLAIMS_SHOWN).map((c) => el("p", { text: c.text })),
        claims.length > CLAIMS_SHOWN ? el("details", { class: "pz-more-claims" }, el("summary", { text: `${claims.length - CLAIMS_SHOWN} lecturas más` }), ...claims.slice(CLAIMS_SHOWN).map((c) => el("p", { text: c.text }))) : null) : null,
      el("div", { class: `pz-subs${subs.length === 1 ? " one" : ""}` }, ...subs.map((s) => el("article", { class: "pz-sub" },
        el("h3", { text: s.stitle }),
        el("ol", { class: "pz-rows" }, ...s.rows.slice(0, ROWS_PER_SUB).map(rowOf)),
        s.rows.length > ROWS_PER_SUB ? el("p", { class: "pz-more" }, el("a", { href: moreHref(s.rows), text: `${s.rows.length - ROWS_PER_SUB} ${s.rows.length - ROWS_PER_SUB === 1 ? "pregunta más" : "preguntas más"} en Preguntas` })) : null)))));
  }
  renderPage(host, agujas, jump, sections);
}

// A headline needle: its name, Andalusia now (and the rest of Spain), the
// needle and what holds of it.
function agujaCard(id, label, it, k) {
  const sc = scaleOf(it);
  const fmt = fmtOf(sc.unit);
  return el("a", { class: "pz-aguja", href: it.t === "i" ? `#/indicadores/${id}` : `#/explorador/${id}` },
    el("span", { class: "pa-label", text: label }),
    ["saldo", "mean"].includes(it.h) ? el("span", { class: "pa-sub", text: answerLabel(it) }) : null,
    valBlock(it, k, fmt, "pa-num"),
    needle(it, k, { big: true, width: 300 }),
    el("span", { class: "pa-facts", text: facts(it, k, sc.unit).filter((f) => f.cls !== "same" || !k.ch).slice(0, 2).map((f) => f.text.replace(/ \(en [^)]*\)$/, "")).join(" · ") }));
}

// The front page: the headline needles alone, from their own small file.
export async function agujasPortada(host) {
  const d = await getJSON("data/piensa_portada.json").catch(() => null);
  if (!d || !(d.agujas || []).length) { host.remove(); return; }
  host.replaceChildren(
    el("div", { class: "section-head" },
      el("div", {}, el("h2", { text: "Qué piensa Andalucía hoy" }),
        el("p", { class: "sub", text: "La media de las últimas encuestas; el círculo, dónde estaba cuando se empezó a preguntar." })),
      el("a", { class: "more", href: "#/piensa", text: "Tema a tema" })),
    LEGEND(),
    el("div", { class: "pz-agujas" }, ...d.agujas.map((a) => agujaCard(a.item, a.label, { t: a.t, kind: a.kind, scale: a.scale, sl: a.sl, h: a.key, two: a.two, labels: {}, k: { [a.key]: a.k } }, a.k))));
}

// The front page: Andalusia against the rest of Spain, every question the CIS
// repeats (three surveys or more) as one dot at its gap; the clear gaps in
// colour and named, the rest grey. Each question once.
export async function brechasPortada(host) {
  const d = await getJSON("data/piensa_portada.json").catch(() => null);
  const all = d ? (d.todas || []).filter((b) => !NOT_OPINION.test(fold(`${b.id} ${b.title || ""}`))) : [];
  if (all.length < 5) { host.remove(); return; }
  const indById = new Map((state.meta.indicators || []).map((i) => [i.id, i]));
  const nameOf = (b) => {
    const t = b.title || (indById.get(b.id) || {}).title || b.id;
    return cleanTitle(t).replace(/\s*\(CIS\)$/, "");
  };
  const sig = all.filter((b) => b.sig);
  const chart = el("div", { class: "strip-host" });
  host.replaceChildren(
    el("div", { class: "section-head" },
      el("div", {}, el("h2", { text: "Andalucía frente al resto de España" }),
        el("p", { class: "sub", text: `Cada punto es una pregunta que el CIS repite en tres encuestas o más: lo lejos que quedan los andaluces del resto de los españoles. En ${all.length - sig.length} de las ${all.length}, nada que distinga a Andalucía (en gris).` })),
      el("a", { class: "more", href: "#/piensa", text: "Pregunta a pregunta" })),
    chart);
  const draw = () => {
    const width = Math.max(320, chart.clientWidth || 900), narrow = width < 640;
    const r = narrow ? 5 : 6.5;
    const M = Math.max(10, Math.ceil((d3.max(all, (b) => Math.abs(b.pts)) + 2) / 5) * 5);
    const m = { l: 16, r: 16 };
    const x = d3.scaleLinear().domain([-M, M]).range([m.l, width - m.r]);
    // Dots stacked where they would touch, around a centre line.
    const placed = [];
    const order = all.slice().sort((a, b) => Math.abs(a.pts) - Math.abs(b.pts));
    for (const b of order) {
      const cx = x(b.pts);
      let k = 0, cy = 0;
      for (;;) {
        cy = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (2 * r + 1.5);
        if (!placed.some((p) => Math.abs(p.cx - cx) < 2 * r + 1 && Math.abs(p.cy - cy) < 2 * r + 1)) break;
        k++;
      }
      placed.push({ b, cx, cy });
    }
    const spread = d3.max(placed, (p) => Math.abs(p.cy)) + r + 4;
    const lab = narrow ? 0 : 76;
    const height = 2 * spread + 2 * lab + 34;
    const cy0 = lab + spread;
    const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("class", "strip-chart").attr("role", "img")
      .attr("aria-label", `Diferencias con el resto de España: ${sig.map((b) => `${b.label} (${nameOf(b)}): ${b.gap > 0 ? "+" : ""}${f1(b.gap)}`).join("; ")}`);
    svg.append("line").attr("class", "strip-zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 6).attr("y2", height - 24);
    svg.append("text").attr("class", "strip-side").attr("x", x(0) - 8).attr("y", height - 8).attr("text-anchor", "end").text("← más en el resto de España");
    svg.append("text").attr("class", "strip-side").attr("x", x(0) + 8).attr("y", height - 8).text("más en Andalucía →");
    for (const t of d3.range(-M, M + 1, M > 20 ? 10 : 5)) {
      if (!t) continue;
      svg.append("text").attr("class", "strip-tick").attr("x", x(t)).attr("y", height - 24).attr("text-anchor", "middle").text(`${t > 0 ? "+" : "−"}${Math.abs(t)}`);
    }
    // The clear gaps named, one per family of questions, alternating above and below.
    // What a dot is: its answer, or for a balance or a mean what comes after
    // the colon in its title ("…: Pedro Sánchez"), and the question.
    const what = (b) => {
      const t = nameOf(b);
      if (b.key !== "saldo" && b.key !== "mean") return { a: b.label, q: t };
      const i = t.lastIndexOf(": ");
      return i > 0 ? { a: t.slice(i + 2), q: t.slice(0, i) } : { a: t, q: b.key === "saldo" ? "saldo" : "media" };
    };
    const fam = new Set(), ans = new Set();
    const named = placed.filter((p) => p.b.sig).sort((a, b) => Math.abs(b.b.pts) - Math.abs(a.b.pts)).filter((p) => {
      const w = what(p.b);
      const f = fold(w.q).split(/[\s:]+/).slice(0, 3).join(" "), a = fold(w.a);
      if (fam.has(f) || ans.has(a)) return false; fam.add(f); ans.add(a); return true; }).slice(0, narrow ? 0 : 6);
    // Each label in the first free slot: above or below, on one of two levels.
    const taken = [];
    named.sort((a, b) => a.cx - b.cx).forEach((p) => {
      const w0 = what(p.b);
      const tw = Math.max(Math.min(w0.a.length, 32) * 6.6, Math.min(w0.q.length, 44) * 5.8) + 12;
      const anchor = p.cx > width * 0.75 ? "end" : p.cx < width * 0.25 ? "start" : "middle";
      const x0 = anchor === "end" ? p.cx - tw : anchor === "middle" ? p.cx - tw / 2 : p.cx, x1 = x0 + tw;
      const slots = [[true, 0], [false, 0], [true, 1], [false, 1]];
      const slot = slots.find(([u, l]) => !taken.some((t) => t.u === u && t.l === l && !(x1 < t.x0 || x0 > t.x1))) || slots[0];
      taken.push({ u: slot[0], l: slot[1], x0, x1 });
      const up = slot[0];
      const ly = up ? cy0 - spread - 10 - slot[1] * 28 : cy0 + spread + 18 + slot[1] * 28;
      svg.append("line").attr("class", "strip-leader").attr("x1", p.cx).attr("x2", p.cx).attr("y1", cy0 + p.cy + (up ? -r : r)).attr("y2", up ? ly + 4 : ly - 12);
      const t = svg.append("text").attr("class", "strip-label").attr("x", p.cx).attr("y", ly).attr("text-anchor", anchor);
      const w = what(p.b);
      t.append("tspan").attr("class", "sl-a").text(w.a.length > 32 ? `${w.a.slice(0, 31)}…` : w.a);
      t.append("tspan").attr("x", p.cx).attr("dy", "1.15em").attr("class", "sl-q").text(w.q.length > 44 ? `${w.q.slice(0, 43)}…` : w.q);
    });
    const COLS = { pos: cssVar("--slot-1"), neg: cssVar("--slot-2") };
    svg.append("g").selectAll("circle").data(placed).join("circle").attr("class", (p) => `strip-dot${p.b.sig ? " sig" : ""}`)
      .attr("cx", (p) => p.cx).attr("cy", (p) => cy0 + p.cy).attr("r", r)
      .attr("fill", (p) => (p.b.sig ? (p.b.gap > 0 ? COLS.pos : COLS.neg) : "var(--surface)"))
      .attr("stroke", (p) => (p.b.sig ? "var(--surface)" : cssVar("--ink-3")))
      .style("cursor", "pointer")
      .on("pointerenter pointermove", (ev, p) => {
        const it = { kind: p.b.kind, scale: null, h: p.b.key };
        const unit = p.b.key === "saldo" ? "saldo" : p.b.kind === "mean" || p.b.kind === "rating" ? "media" : "pct";
        const fmt = fmtOf(unit);
        void it;
        showTip(ev.clientX, ev.clientY, nameOf(p.b), p.b.key === "mean" ? "Media" : p.b.label, [
          { colour: COLS.pos, value: fmt(p.b.and), label: "Andalucía" }, { colour: COLS.neg, value: fmt(p.b.resto), label: "Resto de España" }],
          p.b.sig ? `Diferencia clara, en ${p.b.k} encuestas del CIS` : `Sin diferencia clara (${p.b.k} encuestas del CIS)`, ev.clientX > window.innerWidth * 0.6);
      })
      .on("pointerleave", () => hideTip())
      .on("click", (ev, p) => { location.hash = p.b.t === "i" ? `#/indicadores/${p.b.id}` : `#/explorador/${p.b.id}`; });
    chart.replaceChildren(svg.node());
  };
  draw();
}

// The items by theme and subtheme, the rows each subtheme shows, and the
// readings that still hold.
export function piensaModel(pz, qs, meta) {
  const qById = new Map(qs.map((e) => [e.id, e]));
  const indById = new Map((meta.indicators || []).map((i) => [i.id, i]));
  // Every item, with its theme and subtheme.
  const bySub = new Map();
  let latest = null;
  for (const [id, it] of Object.entries(pz.items)) {
    const k = it.k && it.k[it.h];
    if (!k || !k.now) continue;
    let e, title;
    if (it.t === "i") {
      const ind = indById.get(id);
      if (!ind) continue;
      e = { id, title: ind.title, wording: ind.question || "", answers: "" };
      title = it.title || ind.title;
    } else {
      e = qById.get(id);
      if (!e) continue;
      title = cleanTitle(e.title);
      // A battery's item without its question ("Tener una buena asistencia sanitaria — Sí").
      if (!e.wording && !/[¿?]/.test(e.title)) continue;
      // A fragment of a battery without its question ("¿Y del aire?").
      if ((/^¿?y\b/i.test(title.trim()) && title.length < 40) || title.replace(/[¿?]/g, "").trim().split(/\s+/).length < 3) continue;
      // A sliver: the most chosen answer under 5 % says little.
      const hk = it.k[it.h];
      const pct = !["saldo", "mean"].includes(it.h) && it.kind !== "mean" && it.kind !== "rating";
      if (pct && hk && hk.now && hk.now[0] < 5 && !(it.top && it.top.some((x) => it.k[x] && it.k[x].now && it.k[x].now[0] >= 5))) continue;
    }
    const tax = classify(e);
    if (!tax || tax.theme === "datos" || tax.theme === "otros") continue;
    if (NOT_OPINION.test(fold(`${id} ${title}`))) continue;
    // A follow-up without its subject ("¿Y podría indicarme el motivo principal?").
    if (/^¿?\s*y\s*(por que|podria (indicarme|decirme)|cual|cuales|donde|en donde|a cual|que motivo|por cual)/.test(fold(title.trim()))) continue;
    // A sample of one city or province is not Andalusia.
    if (/\b(almeria|cadiz|cordoba|granada|huelva|jaen|malaga|sevilla)\b/.test(fold(title))) continue;
    const d = new Date(k.now[4]);
    if (!latest || d > latest) latest = d;
    const key = `${tax.theme}/${tax.sub}`;
    if (!bySub.has(key)) bySub.set(key, []);
    bySub.get(key).push({ id, it, k, title: title.length > 120 ? `${title.slice(0, 118)}…` : title });
  }
  const lecturas = new Map(((pz.lecturas || {}).temas || []).map((t) => [t.id, t]));
  const agujas = ((pz.lecturas || {}).agujas || []).map((a) => ({ a, it: pz.items[a.item] })).filter((x) => x.it && x.it.k[x.a.key || x.it.h]);
  // "Now" is the last four years: older questions stay in Preguntas.
  const cutoff = latest ? new Date(latest.getTime() - 4 * 365.25 * 864e5) : null;
  for (const [key, list] of bySub) bySub.set(key, list.filter((c) => !cutoff || new Date(c.k.now[4]) >= cutoff));
  const themes = [];
  for (const t of THEMES_Q) {
    if (t.id === "datos") continue;
    const subs = t.subs.map(([sid, stitle]) => ({ sid, stitle, rows: pickRows(bySub.get(`${t.id}/${sid}`) || [], latest) })).filter((s) => s.rows.length);
    if (!subs.length) continue;
    const lec = lecturas.get(t.id);
    themes.push({ t, subs, claims: lec ? (lec.claims || []).filter((c) => c.ok) : [] });
  }
  return { themes, lecturas, agujas, latest };
}

function renderPage(host, agujas, jump, sections) {
  const intro = el("section", { class: "block pz-head" },
    el("h2", { text: "Qué piensa Andalucía" }),
    el("p", { class: "lede", text: "Tema a tema, lo que dicen los andaluces hoy, cómo ha cambiado desde que se empezó a preguntar y, cuando el CIS hace la misma pregunta, en qué se separan del resto de España. Cada cifra es la media de las últimas encuestas; un cambio o una diferencia se da por buena solo si se mantiene encuesta tras encuesta." }),
    LEGEND(),
    agujas.length ? el("div", { class: "pz-agujas" }, ...agujas.map(({ a, it }) => agujaCard(a.item, a.label, { ...it, h: a.key || it.h }, it.k[a.key || it.h]))) : null,
    el("nav", { class: "pz-jump hero-themes", "aria-label": "Ir a un tema" }, ...jump));
  host.replaceChildren(intro, ...sections,
    el("p", { class: "src-note", text: "Fuentes: Barómetro Andaluz y otros estudios de la Fundación Centro de Estudios Andaluces (CENTRA); barómetros del CIS (Origen de los datos: Centro de Investigaciones Sociológicas). Cálculo propio a partir de los microdatos. El resto de España son los entrevistados del CIS de fuera de Andalucía, con el peso nacional del CIS." }));
}
