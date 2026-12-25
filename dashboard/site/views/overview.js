// The front page: the last Barómetro at a glance, the long-run trends, the big
// series, what sets the provinces apart, and the way into every topic.
import { d3, el, $, state, cssVar, f1, f2, fInt, fSigned1, fSigned2, fMonthYear, waveMonth, arr, loadInd, loadBy, waveIndex, waveName, fieldwork, barometers, setTitle, familiesByContinuity, getJSON as getJSONp } from "../lib/core.js";
import { paint, colourFor, NEUTRAL, MAIN_PARTIES } from "../lib/colours.js";
import { bars } from "../lib/bars.js";
import { leaderScatter } from "../lib/scatter.js";
import { lineChart } from "../lib/linechart.js";
import { provinceMap, PROVINCES, mapDomain } from "../lib/map.js";
import { moversBlock } from "./changes.js";
import { loadProvincias, contrastMap, itemTitle, itemSentence, itemHref, itemPeriod, chipLabels } from "../lib/provcontrasts.js";
import { bigCard } from "../lib/minicards.js";
import { themeIcon } from "../lib/themes-def.js";

// The big series: the longest and richest questions, one per big topic,
// each drawn small with its latest figure.
// The indices: several questions read as one, from 0 to 10.
const INDICES = [
  { ind: "indice_economia_personal", title: "Economía personal", key: "mean", unit: "índice de 0 a 10" },
  { ind: "indice_economia_andaluza", title: "Economía andaluza", key: "mean", unit: "índice de 0 a 10" },
  { ind: "indice_clima_politico", title: "Clima político andaluz", key: "mean", unit: "índice de 0 a 10" },
  { ind: "indice_gobierno_andaluz", title: "Gobierno andaluz", key: "mean", unit: "índice de 0 a 10" },
  { ind: "indice_identidad_andaluza", title: "Identidad andaluza", key: "mean", unit: "índice de 0 a 10" },
];
// (What the stories at the top already tell, ideology, problems, Moreno and
// the PP in the CIS, is not repeated here.)
const BIG = [
  { ind: "intencion_voto", title: "Intención de voto", top: 4, parties: true },
  { ind: "simpatia_partido", title: "Partido más cercano", top: 4, parties: true },
  // The current leader of each main party, named with it.
  { ind: "valoracion_lideres", title: "Valoración de los líderes", rating: true, keys: ["juanma_moreno", "maria_jesus_montero", "manuel_gavira", "jose_ignacio_garcia", "antonio_maillo"],
    labels: { juanma_moreno: "Moreno (PP)", maria_jesus_montero: "Montero (PSOE)", manuel_gavira: "Gavira (Vox)", jose_ignacio_garcia: "García (AA)", antonio_maillo: "Maíllo (PxA)" } },
  { ind: "economia_personal_futuro", title: "Su economía dentro de un año", key: "saldo", unit: "% mejor − % peor, en puntos" },
];

// Both sources on one time line: a tick for every Barómetro Andaluz and every
// CIS barometer, the last of each marked; the newest data first in words.
function sourceStrip() {
  const all = [...waveIndex().values()];
  const rows = [
    { key: "barometro", label: "Barómetro Andaluz", list: all.filter((w) => w.series === "barometro" && w.microdata !== false) },
    { key: "cis", label: "CIS", list: all.filter((w) => w.series === "cis") },
  ].filter((r) => r.list.length).map((r) => ({ ...r, list: r.list.sort((a, b) => a.date - b.date) }));
  const W = 400, lw = 118, rowH = 18, H = rows.length * rowH + 16;
  const dates = rows.flatMap((r) => r.list.map((w) => w.date));
  const x = d3.scaleTime().domain([d3.timeYear.floor(d3.min(dates)), d3.max(dates)]).range([lw, W - 8]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("class", "src-strip").attr("role", "img")
    .attr("aria-label", rows.map((r) => `${r.label}: ${r.list.length} oleadas, la última de ${r.list[r.list.length - 1].label}`).join("; "));
  rows.forEach((r, i) => {
    const y = i * rowH + 9;
    svg.append("text").attr("class", "ss-l").attr("x", 0).attr("y", y).attr("dy", "0.35em").text(r.label);
    svg.append("line").attr("class", "ss-base").attr("x1", lw).attr("x2", W - 8).attr("y1", y).attr("y2", y);
    const a = svg.append("a").attr("href", "#/oleadas");
    a.selectAll("line.ss-t").data(r.list).join("line").attr("class", (w, k) => `ss-t ${r.key}${k === r.list.length - 1 ? " last" : ""}`)
      .attr("x1", (w) => x(w.date)).attr("x2", (w) => x(w.date)).attr("y1", y - 6).attr("y2", y + 6)
      .append("title").text((w) => `${r.key === "cis" ? "Barómetro del CIS" : "Barómetro Andaluz"} de ${w.label}${w.n ? ` · ${fInt(w.n)} entrevistas en Andalucía` : ""}`);
    const last = r.list[r.list.length - 1];
    svg.append("circle").attr("class", `ss-dot ${r.key}`).attr("cx", x(last.date)).attr("cy", y).attr("r", 4.5);
  });
  // A label every 2, 5 or 10 years, by the span.
  const span = (x.domain()[1] - x.domain()[0]) / (365.25 * 864e5);
  const every = span > 30 ? 10 : span > 15 ? 5 : 2;
  const years = d3.timeYear.range(x.domain()[0], x.domain()[1]).filter((d) => d.getFullYear() % every === 0);
  svg.selectAll("text.ss-y").data(years).join("text").attr("class", "ss-y").attr("x", (d) => x(d)).attr("y", H - 2).attr("text-anchor", "middle").text((d) => d.getFullYear());
  const latest = rows.map((r) => r.list[r.list.length - 1]).sort((a, b) => b.date - a.date);
  return { svg: svg.node(), rows, latest };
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
    contrastMap(holder, it, { onPick: (p) => { location.hash = `#/territorio/${p}`; } });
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
      el("a", { class: "more", href: "#/territorio", text: "Todos los mapas" })),
    chips, holder, sentence, link);
  show(0);
}

export async function renderOverview(token) {
  setTitle("");
  const host = $("#overview");
  const meta = state.meta;
  const bars_ = barometers();
  const moversHost = el("section", { class: "block" });
  const bigHost = el("div", { class: "big-grid" }, BIG.map(() => el("article", { class: "big-card loading" })));
  // Indices asked in the last year only: an index last measured in 2022 is not "now".
  const wIdx = waveIndex();
  const newest = d3.max([...wIdx.values()].filter((w) => w.series === "barometro"), (w) => w.date);
  const idxCfg = INDICES.filter((c) => {
    const ind = meta.indicators.find((i) => i.id === c.ind);
    const last = ind && d3.max((ind.waves || []).map((w) => wIdx.get(w)).filter(Boolean), (w) => w.date);
    return last && newest && (newest - last) / 864e5 <= 366;
  });
  const idxHost = el("div", { class: "big-grid" }, idxCfg.map(() => el("article", { class: "big-card loading" })));
  const mapHost = el("section", { class: "block map-teaser" });
  const piensaHost = el("section", { class: "block pz-portada" });
  const storyHost = el("section", { class: "block story-block", "aria-label": "Lo que más ha cambiado" });
  const brechasHost = el("section", { class: "block pz-brechas" });
  const strip = sourceStrip();
  // From the first survey with microdata: the CIS's go back decades.
  const firstYear = d3.min(meta.waves.filter((w) => w.microdata !== false && (w.start || w.end)), (w) => +(w.start || w.end).slice(0, 4)) || 2019;
  const themesNav = el("section", { class: "block home-themes" },
    el("div", { class: "section-head" }, el("div", {}, el("h2", { text: "Explora por temas" }),
      el("p", { class: "sub", text: "Cada gran tema, con todas sus series." }))),
    el("nav", { class: "hero-themes", "aria-label": "Temas" }, meta.families.map((f) => {
      const n = f.indicators.filter((id) => (meta.indicators.find((i) => i.id === id) || {}).waves).length;
      return el("a", { class: "theme-chip", href: `#/temas/${f.id}`, style: `--tc:${f.colour || "var(--ink-3)"}` },
        themeIcon(f, 20), el("span", { class: "tc-t", text: f.title }), el("span", { class: "tc-n", text: `${n} ${n === 1 ? "serie" : "series"}` }));
    })),
    el("p", { class: "hero-more" }, el("a", { href: "#/piensa", text: "Qué piensa Andalucía, tema a tema" }), " · ", el("a", { href: "#/territorio", text: "Territorio" }), " · ", el("a", { href: "#/territorio?ver=zonas", text: "Pueblos y ciudades" }), " · ", el("a", { href: "#/perfiles", text: "Perfiles por edad, sexo y estudios" })));
  host.replaceChildren(
    el("section", { class: "hero compact-hero" },
      el("div", { class: "hero-text" },
        el("p", { class: "eyebrow", text: "Con los datos del Barómetro Andaluz (Fundación CENTRA) y del CIS" }),
        el("h2", { class: "hero-title" }, "Lo que piensa Andalucía, ", el("span", { class: "accent", text: `desde ${firstYear}` })),
        el("p", { class: "lede", text: (() => {
          const ncis = meta.waves.filter((w) => w.series === "cis").length;
          return `En gráficos: ${bars_.length} Barómetros Andaluces${ncis ? `, ${ncis} encuestas del CIS` : ""} y ${fInt(d3.sum(meta.waves, (w) => w.n || 0))} entrevistas en Andalucía.`;
        })() }),
        el("button", { type: "button", class: "search-cta", onclick: () => import("../lib/palette.js").then((m) => m.openPalette()) }, "Buscar un indicador o una pregunta", el("kbd", { text: "/" }))),
      el("div", { class: "hero-latest" },
        el("p", { class: "eyebrow", text: "Datos hasta" }),
        el("p", { class: "big", text: strip.latest[0].label }),
        strip.svg,
        el("ul", { class: "src-latest" }, strip.rows.map((r) => {
          const w = r.list[r.list.length - 1];
          return el("li", {}, el("span", { class: `src-tag${r.key === "cis" ? " cis" : ""}`, text: r.key === "cis" ? "CIS" : "Barómetro Andaluz" }),
            el("span", { text: `${w.label} · ${fInt(w.n)} ${r.key === "cis" ? "entrevistados en Andalucía" : "entrevistas"} · campo ${fieldwork(w)}` }));
        })))),
    storyHost,
    brechasHost,
    moversHost,
    themesNav,
    ...(idxCfg.length ? [el("section", { class: "block" },
      el("div", { class: "section-head" }, el("div", {}, el("h2", { text: "Los índices" }),
        el("p", { class: "sub", text: "Varias preguntas leídas como una, de 0 (el extremo peor) a 10 (el mejor), con el 5 en el medio." })),
        el("a", { class: "more", href: "#/temas/indices", text: "Cómo se hacen" })),
      idxHost)] : []),
    el("section", { class: "block" },
      el("h2", { text: "Las grandes series" }),
      el("p", { class: "sub", text: "Las preguntas que más se repiten, una por gran tema. Pulsa para verlas enteras." }),
      bigHost),
    mapHost);
  import("./piensa.js").then((m) => m.brechasPortada(brechasHost)).catch((e) => console.error(e));
  getJSONp("data/piensa_portada.json").then((d) => import("../lib/story.js").then((m) => m.storyBlock(storyHost, d && d.historias))).catch((e) => { console.error(e); storyHost.remove(); });
  // The long run, without what the stories already tell.
  moversBlock(moversHost, { horizon: "largo", limit: 4, skip: ["vivienda", "paro", "sanidad", "autoubicacion ideologica media", "valoracion de la gestion de juanma moreno como presidente de la junta",
    "problema_andalucia", "cis_intencion_generales", "ideologia_media", "cis_religion", "sentimiento_pertenencia", "gestion_moreno"] });
  await Promise.all([
    ...BIG.map((cfg, k) => bigCard(bigHost.children[k], cfg).then(() => bigHost.children[k] && bigHost.children[k].classList.remove("loading")).catch((e) => console.error(e))),
    ...idxCfg.map((cfg, k) => bigCard(idxHost.children[k], cfg).then(() => idxHost.children[k] && idxHost.children[k].classList.remove("loading")).catch((e) => console.error(e))),
    mapTeaser(mapHost).catch((e) => console.error(e)),
  ]);
}
