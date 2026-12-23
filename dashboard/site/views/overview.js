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

// The big series: the longest and richest questions, one per big topic,
// each drawn small with its latest figure.
const BIG = [
  { ind: "intencion_voto", title: "Intención de voto", top: 4, parties: true },
  { ind: "simpatia_partido", title: "Partido más cercano", top: 4, parties: true },
  { ind: "gestion_moreno", title: "Gestión de Juanma Moreno", key: "saldo", unit: "saldo de buenas menos malas" },
  { ind: "valoracion_lideres", title: "Valoración de los líderes", rating: true, top: 4 },
  { ind: "problema_andalucia", title: "Principal problema de Andalucía", top: 3, exclude: ["ns", "nc", "otros", "ninguno", "ningun_problema"] },
  { ind: "economia_personal_futuro", title: "Su economía dentro de un año", key: "saldo", unit: "saldo de mejor menos peor" },
  { ind: "ingresos_hogar", title: "Cómo llega el hogar a fin de mes", key: "saldo", unit: "saldo de bien menos con dificultades" },
  { ind: "ideologia_media", title: "Ideología media", key: "mean", unit: "de 1 (izquierda) a 10 (derecha)" },
];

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

function topics(host) {
  const meta = state.meta;
  const byId = new Map(meta.indicators.map((i) => [i.id, i]));
  host.replaceChildren(
    el("h2", { text: "Explora por temas" }),
    el("div", { class: "topic-grid" }, familiesByContinuity().map(({ f, items, max }) => {
      return el("a", { class: "topic", href: `#/temas/${f.id}` },
        el("span", { class: "t", text: f.title }),
        el("span", { class: "n", text: `${items.length} ${items.length === 1 ? "indicador" : "indicadores"} · hasta ${max} oleadas` }),
        el("span", { class: "list", text: items.slice(0, 4).map((i) => i.title).join(" · ") + (items.length > 4 ? " …" : "") }));
    }),
    el("a", { class: "topic alt", href: "#/explorador" }, el("span", { class: "t", text: "Todas las preguntas repetidas" }), el("span", { class: "n", text: `${meta.explorer.length} preguntas en tres o más Barómetros` }), el("span", { class: "list", text: "Agrupadas automáticamente, con la redacción de cada oleada." })),
    el("a", { class: "topic alt", href: "#/cobertura" }, el("span", { class: "t", text: "Qué se preguntó y cuándo" }), el("span", { class: "n", text: "La matriz de preguntas y oleadas" }), el("span", { class: "list", text: "Para encontrar series largas y huecos." })),
    el("a", { class: "topic alt", href: "#/oleadas" }, el("span", { class: "t", text: "Las oleadas" }), el("span", { class: "n", text: "Fechas, muestras y ponderación" }), el("span", { class: "list", text: "Con las elecciones en la misma cronología." }))));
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
  const c = meta.checks || {};
  const comparable = (c.reproducida || 0) + (c.documentada || 0) + (c.difiere || 0);
  const moversHost = el("section", { class: "block" });
  const bigHost = el("div", { class: "big-grid" }, BIG.map(() => el("article", { class: "big-card loading" })));
  const mapHost = el("section", { class: "block map-teaser" });
  const topicsHost = el("section", { class: "block" });
  host.replaceChildren(
    el("section", { class: "hero" },
      el("div", { class: "hero-text" },
        el("p", { class: "eyebrow", text: "Panel independiente · Datos del Barómetro Andaluz (Fundación CENTRA)" }),
        el("h2", { class: "hero-title" }, "Lo que piensa Andalucía, ", el("span", { class: "accent", text: "oleada a oleada" })),
        el("p", { class: "lede", text: `La opinión de los andaluces desde 2019, en gráficos: ${bars_.length} Barómetros y ${fInt(d3.sum(meta.waves, (w) => w.n || 0))} entrevistas.` }),
        el("p", { class: "trust" }, el("strong", { text: "Cifras comprobadas" }), " con las tablas del CENTRA. ", el("a", { href: "#/metodo", text: "Cómo" }))),
      el("div", { class: "hero-latest" },
        waveTiles(bars_),
        el("p", { class: "eyebrow", text: "Última oleada" }),
        el("p", { class: "big", text: lw.label }),
        el("p", { class: "sub", text: `Trabajo de campo: ${fieldwork(lw)}` }),
        el("p", { class: "sub", text: `${fInt(lw.n)} entrevistas telefónicas` }),
        el("button", { type: "button", class: "search-cta", onclick: () => import("../lib/palette.js").then((m) => m.openPalette()) }, "Buscar un indicador o una pregunta", el("kbd", { text: "/" })))),
    moversHost,
    el("section", { class: "block" },
      el("h2", { text: "Las grandes series" }),
      el("p", { class: "sub", text: "Las preguntas que más se repiten, una por gran tema. Pulsa para verlas enteras." }),
      bigHost),
    mapHost, topicsHost);
  topics(topicsHost);
  moversBlock(moversHost, { horizon: "largo", limit: 4 });
  await Promise.all([
    ...BIG.map((cfg, k) => bigCard(bigHost.children[k], cfg).then(() => bigHost.children[k] && bigHost.children[k].classList.remove("loading")).catch((e) => console.error(e))),
    mapTeaser(mapHost).catch((e) => console.error(e)),
  ]);
}
