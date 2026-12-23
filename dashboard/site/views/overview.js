// The front page: the last Barómetro at a glance, the long-run trends, the big
// series, what sets the provinces apart, and the way into every topic.
import { d3, el, $, state, cssVar, f1, f2, fInt, fSigned1, fSigned2, fMonthYear, waveMonth, arr, loadInd, loadBy, waveIndex, waveName, fieldwork, barometers, setTitle, familiesByContinuity } from "../lib/core.js";
import { paint, colourFor, NEUTRAL, MAIN_PARTIES } from "../lib/colours.js";
import { bars } from "../lib/bars.js";
import { leaderScatter } from "../lib/scatter.js";
import { lineChart } from "../lib/linechart.js";
import { provinceMap, PROVINCES, mapDomain } from "../lib/map.js";
import { eventsToggle } from "../lib/ui.js";
import { moversBlock } from "./changes.js";
import { loadProvincias, contrastMap, itemTitle, itemSentence, itemHref, itemPeriod, chipLabels } from "../lib/provcontrasts.js";
import { bigCard } from "../lib/minicards.js";
import { themeIcon } from "../lib/themes-def.js";
import { saldoParts } from "../lib/saldo.js";

// The big series: the longest and richest questions, one per big topic,
// each drawn small with its latest figure.
const BIG = [
  { ind: "intencion_voto", title: "Intención de voto", top: 4, parties: true },
  { ind: "simpatia_partido", title: "Partido más cercano", top: 4, parties: true },
  { ind: "gestion_moreno", title: "Gestión de Juanma Moreno", key: "saldo", unit: "% buena − % mala, en puntos" },
  { ind: "valoracion_lideres", title: "Valoración de los líderes", rating: true, top: 4 },
  { ind: "problema_andalucia", title: "Principal problema de Andalucía", top: 3, exclude: ["ns", "nc", "otros", "ninguno", "ningun_problema"] },
  { ind: "economia_personal_futuro", title: "Su economía dentro de un año", key: "saldo", unit: "% mejor − % peor, en puntos" },
  { ind: "ingresos_hogar", title: "Cómo llega el hogar a fin de mes", key: "saldo", unit: "% llega bien − % con dificultades, en puntos" },
  { ind: "ideologia_media", title: "Ideología media", key: "mean", unit: "de 1 (izquierda) a 10 (derecha)" },
];

// Three figures of the last wave in the hero card: who leads, how the
// president is rated, and the first problem.
async function heroStats(host, lw) {
  const waves = waveIndex();
  const get = async (id) => { const ind = state.meta.indicators.find((i) => i.id === id); return ind ? { ind, data: await loadInd(id) } : null; };
  const [iv, gm, pr] = await Promise.all([get("intencion_voto"), get("gestion_moreno"), get("problema_andalucia")]);
  const last = (x) => { const s = x && x.data.series.main; if (!s) return null; const ids = Object.keys(s).filter((w) => waves.get(w)).sort((a, b) => waves.get(a).date - waves.get(b).date); const w = ids[ids.length - 1]; return w ? { w, e: s[w] } : null; };
  const rows = [];
  const lab = (ind, k) => ((ind.categories || []).find((c) => c.key === k) || {}).label || k;
  const top = (x, skip) => { const l = last(x); if (!l) return null; const [k, v] = Object.entries(l.e.v).filter(([k0]) => !skip.includes(k0) && !k0.startsWith("b_") && k0 !== "saldo").sort((a, b) => b[1][0] - a[1][0])[0] || []; return k ? { k, v: v[0], w: l.w } : null; };
  const a = top(iv, NEUTRAL);
  if (a) rows.push({ label: "Votaría al partido más citado", value: `${lab(iv.ind, a.k)} ${f1(a.v)}\u00a0%`, href: "#/indicadores/intencion_voto" });
  const g = last(gm);
  const gp = g && saldoParts(gm.ind, g.e);
  if (gp) rows.push({ label: "Gestión de Juanma Moreno", value: `${f1(gp.pos)}\u00a0% buena, ${f1(gp.neg)}\u00a0% mala`, href: "#/indicadores/gestion_moreno" });
  const p = top(pr, [...NEUTRAL, "ningun_problema"]);
  if (p) rows.push({ label: "Primer problema de Andalucía", value: `${lab(pr.ind, p.k)} ${f1(p.v)}\u00a0%`, href: "#/indicadores/problema_andalucia" });
  host.replaceChildren(...rows.map((r) => el("a", { class: "hs-row", href: r.href }, el("span", { class: "hs-l", text: r.label }), el("b", { class: "hs-v", text: r.value }))));
}

// The map of the home page: what sets the provinces apart now, one answer at a time.
async function mapTeaser(host) {
  const pr = await loadProvincias();
  const items = ((pr && pr.items) || []).slice(0, 6);
  if (!items.length || !state.geo) { host.remove(); return; }
  const holder = el("div");
  const sentence = el("p", { class: "prov-sentence" });
  const chips = el("div", { class: "map-chips", role: "group", "aria-label": "Qué mapa ver" });
  const link = el("a", { class: "more" });
  const show = (k) => {
    const it = items[k];
    for (const [j, b] of [...chips.children].entries()) b.setAttribute("aria-pressed", j === k ? "true" : "false");
    contrastMap(holder, it, { onPick: (p) => { location.hash = `#/provincias/${p}`; } });
    sentence.textContent = `${itemSentence(it)} ${itemPeriod(it)}.`;
    link.setAttribute("href", itemHref(it));
    link.textContent = `Ver «${itemTitle(it)}» oleada a oleada`;
  };
  const labels = chipLabels(items);
  items.forEach((it, k) => chips.append(el("button", { type: "button", class: "chip-link", "aria-pressed": "false", onclick: () => show(k), text: labels[k] })));
  host.replaceChildren(
    el("div", { class: "section-head" },
      el("div", {}, el("h2", { text: "Lo que separa a las provincias" }),
        el("p", { class: "sub", text: "Las respuestas en las que más difieren las ocho provincias en el último año y medio. Pulsa una provincia para ver qué la distingue." })),
      el("a", { class: "more", href: "#/provincias", text: "Todos los mapas" })),
    chips, holder, sentence, link);
  show(0);
}

// One tile per Barómetro, the latest in albero: the series at a glance.
function waveTiles(list) {
  const per = Math.ceil(list.length / 2), s = 17, gap = 5;
  const w = per * (s + gap) - gap, h = 2 * (s + gap) - gap;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", w).attr("height", h).attr("class", "wave-tiles")
    .attr("role", "img").attr("aria-label", `${list.length} Barómetros, de ${list[0].label} a ${list[list.length - 1].label}`);
  list.forEach((wv, i) => {
    const last = i === list.length - 1;
    const g = svg.append("a").attr("href", "#/oleadas").append("g").attr("transform", `translate(${(i % per) * (s + gap)},${Math.floor(i / per) * (s + gap)})`).attr("class", `wt${last ? " last" : ""}`);
    g.append("title").text(`Barómetro de ${wv.label}${wv.n ? ` · ${fInt(wv.n)} entrevistas` : ""}`);
    g.append("rect").attr("width", s).attr("height", s).attr("rx", 3);
    // A small horseshoe arch in each tile.
    g.append("path").attr("class", "st-arch").attr("d", `M${s * 0.32} ${s * 0.84}V${s * 0.52}A${s * 0.2} ${s * 0.2} 0 1 1 ${s * 0.68} ${s * 0.52}V${s * 0.84}`);
  });
  return el("div", { class: "tiles-wrap" }, svg.node(), el("p", { class: "tiles-cap", text: `${list.length} Barómetros desde ${list[0].label}` }));
}

export async function renderOverview(token) {
  setTitle("");
  const host = $("#overview");
  const meta = state.meta;
  const bars_ = barometers();
  const lw = bars_[bars_.length - 1];
  const moversHost = el("section", { class: "block" });
  const bigHost = el("div", { class: "big-grid" }, BIG.map(() => el("article", { class: "big-card loading" })));
  const mapHost = el("section", { class: "block map-teaser" });
  const statsHost = el("div", { class: "hero-stats" });
  host.replaceChildren(
    el("section", { class: "hero" },
      el("div", { class: "hero-text" },
        el("p", { class: "eyebrow", text: "Con los datos del Barómetro Andaluz (Fundación CENTRA) y del CIS" }),
        el("h2", { class: "hero-title" }, "Lo que piensa Andalucía, ", el("span", { class: "accent", text: "oleada a oleada" })),
        el("p", { class: "lede", text: `La opinión de los andaluces desde 2019, en gráficos: ${bars_.length} Barómetros Andaluces${meta.waves.some((w) => w.series === "cis") ? `, ${meta.waves.filter((w) => w.series === "cis").length} barómetros del CIS` : ""} y ${fInt(d3.sum(meta.waves, (w) => w.n || 0))} entrevistas.` }),
        // The themes, each with its colour and icon: the way in from the first screen.
        el("nav", { class: "hero-themes", "aria-label": "Temas" }, meta.families.map((f) => {
          const n = f.indicators.filter((id) => (meta.indicators.find((i) => i.id === id) || {}).waves).length;
          return el("a", { class: "theme-chip", href: `#/temas/${f.id}`, style: `--tc:${f.colour || "var(--ink-3)"}` },
            themeIcon(f, 20), el("span", { class: "tc-t", text: f.title }), el("span", { class: "tc-n", text: `${n} ${n === 1 ? "serie" : "series"}` }));
        })),
        el("p", { class: "hero-more" }, el("a", { href: "#/provincias", text: "Territorio" }), " · ", el("a", { href: "#/provincias?ver=zonas", text: "Pueblos y ciudades" }), " · ", el("a", { href: "#/perfiles", text: "Perfiles por edad, sexo y estudios" }))),
      el("div", { class: "hero-latest" },
        waveTiles(bars_),
        el("p", { class: "eyebrow", text: "Última oleada" }),
        el("p", { class: "big", text: lw.label }),
        el("p", { class: "sub", text: `Trabajo de campo: ${fieldwork(lw)}` }),
        el("p", { class: "sub", text: `${fInt(lw.n)} entrevistas telefónicas` }),
        statsHost,
        el("button", { type: "button", class: "search-cta", onclick: () => import("../lib/palette.js").then((m) => m.openPalette()) }, "Buscar un indicador o una pregunta", el("kbd", { text: "/" })))),
    moversHost,
    el("section", { class: "block" },
      el("h2", { text: "Las grandes series" }),
      el("p", { class: "sub", text: "Las preguntas que más se repiten, una por gran tema. Pulsa para verlas enteras." }),
      bigHost),
    mapHost);
  moversBlock(moversHost, { horizon: "largo", limit: 4 });
  await Promise.all([
    ...BIG.map((cfg, k) => bigCard(bigHost.children[k], cfg).then(() => bigHost.children[k] && bigHost.children[k].classList.remove("loading")).catch((e) => console.error(e))),
    mapTeaser(mapHost).catch((e) => console.error(e)),
    heroStats(statsHost, lw).catch((e) => console.error(e)),
  ]);
}
