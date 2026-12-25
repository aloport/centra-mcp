// Andalusia province by province: the answers that set the provinces apart,
// as small maps, and what makes each province stand out.
import { d3, el, $, state, setTitle, getJSON, cssVar, f1, f2, fInt } from "../lib/core.js";
import { loadProvincias, contrastMap, itemTitle, itemSub, itemSentence, itemHref, itemPeriod, provName, chipLabels, distinctItems, provRank, mapSpan } from "../lib/provcontrasts.js";
import { PROVINCES, provinceMap } from "../lib/map.js";
import { colourFor, PARTY_ORDER, ramp } from "../lib/colours.js";
import { place, SIZE, SIZE_LONG } from "../lib/pictos.js";
import { showTip, hideTip } from "../lib/tooltip.js";
import { moreInfo } from "../lib/ui.js";

let ZONAS = null;
const loadZonas = async () => (ZONAS = ZONAS || (await getJSON("data/zonas.json").catch(() => null)));
const fmtOf = (unit) => (unit === "saldo" ? (v) => `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${f1(Math.abs(v))}` : unit === "pct" ? (v) => `${f1(v)}\u00a0%` : f2);
const SIZES = ["pueblo", "media", "grande"];
const GEO = ["huelva", "sevilla", "cordoba", "jaen", "cadiz", "malaga", "granada", "almeria"];
// A line of dots never narrower than 1 point of a mean or 10 of a share or a balance.
const minSpan = (unit) => (unit === "media" || unit === "nota" ? 1 : 10);
function widen(lo, hi, unit) {
  const s = minSpan(unit);
  if (hi - lo >= s) return [lo, hi];
  const c = (lo + hi) / 2;
  return unit === "pct" ? [Math.max(0, c - s / 2), Math.max(0, c - s / 2) + s] : [c - s / 2, c + s / 2];
}

// Every answer at once: towns, middle-sized towns and big cities of all
// Andalusia, each with its little drawing, on one line per answer.
function zoneOverview(host, items) {
  const grid = el("div", { class: "pf-grid zone-grid" });
  host.replaceChildren(
    el("p", { class: "sub", text: "Las preguntas en las que más se separan los pueblos de las grandes ciudades, una por tema, de la diferencia más grande y estable a la menor. Pulsa una para verla provincia a provincia." }),
    el("ul", { class: "zone-key" }, SIZES.map((sz) => el("li", {}, place(sz, { size: 20 }), SIZE_LONG[sz]))),
    grid);
  items.forEach((it, k) => {
    const fmt = fmtOf(it.unit);
    const rows = el("div", { class: "pf-card-rows" });
    const provs = PROVINCES.map((p) => p.key).filter((p) => it.cells[`${p}.grande`] && it.cells[`${p}.pueblo`]);
    const same = provs.filter((p) => Math.sign(it.cells[`${p}.grande`][0] - it.cells[`${p}.pueblo`][0]) === Math.sign(it.gap)).length;
    const card = el("a", { class: "pf-card", href: `#/territorio?ver=zonas&z=${k}` },
      el("h3", { text: itemTitle(it) }), el("p", { class: "sub", text: itemSub(it) }), rows,
      el("p", { class: "prov-sentence", text: `${it.gap > 0 ? "Más alto en las grandes ciudades" : "Más alto en los pueblos"}, en ${same} de ${provs.length} provincias.` }),
      el("p", { class: "prov-period", text: `Ver provincia a provincia \u2192` }));
    grid.append(card);
    // Three rows with the place drawings, a dot at each value, Andalusia dashed.
    const vals = it.sizes.flatMap((x) => [x.lo, x.hi]).concat([it.total]);
    let [lo, hi] = widen(d3.min(vals), d3.max(vals), it.unit);
    if (it.unit === "pct") lo = Math.max(0, lo - (hi - lo) * 0.25);
    const pad = (hi - lo) * 0.08 || 1;
    const width = Math.max(220, rows.clientWidth || 300), rowH = 38, labW = 138, valW = 58;
    const x = d3.scaleLinear().domain([lo - pad, hi + pad]).range([labW, width - valW]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${3 * rowH + 16}`).attr("width", width).attr("height", 3 * rowH + 16).attr("class", "group-rows")
      .attr("role", "img").attr("aria-label", it.sizes.map((x0) => `${SIZE[x0.key]}: ${fmt(x0.v)}`).join(", ") + `. Andalucía: ${fmt(it.total)}`);
    svg.append("line").attr("class", "gr-total").attr("x1", x(it.total)).attr("x2", x(it.total)).attr("y1", 2).attr("y2", 3 * rowH + 2);
    svg.append("text").attr("class", "gr-total-l").attr("x", x(it.total)).attr("y", 3 * rowH + 13).attr("text-anchor", "middle").text(`Andalucía ${fmt(it.total)}`);
    SIZES.forEach((sz, i) => {
      const g = it.sizes.find((x0) => x0.key === sz);
      if (!g) return;
      const y = i * rowH + rowH / 2;
      const ic = place(sz, { size: 26 });
      ic.setAttribute("x", 0); ic.setAttribute("y", y - 13);
      svg.node().append(ic);
      svg.append("text").attr("class", "gr-lab").attr("x", 32).attr("y", y).attr("dy", "0.35em").text(SIZE[sz]);
      svg.append("line").attr("class", "gr-track").attr("x1", x.range()[0]).attr("x2", x.range()[1]).attr("y1", y).attr("y2", y);
      svg.append("line").attr("class", "gr-ci").attr("x1", x(g.lo)).attr("x2", x(g.hi)).attr("y1", y).attr("y2", y);
      svg.append("circle").attr("class", "gr-dot").attr("cx", x(g.v)).attr("cy", y).attr("r", 6.5);
      svg.append("text").attr("class", "gr-val").attr("x", width - 2).attr("y", y).attr("dy", "0.35em").attr("text-anchor", "end").text(fmt(g.v));
    });
    rows.replaceChildren(svg.node());
  });
}

async function renderZones(host, params, token) {
  const z = await loadZonas();
  if (token != null && token !== state.routeToken) return;
  // One question per family (the political climate once, not three times; the media once).
  const items = distinctItems((z && z.items) || []).slice(0, 12);
  if (!items.length) { host.replaceChildren(el("p", { class: "hint", text: "Las zonas todavía no están disponibles." })); return; }
  if (params.get("z") == null) { zoneOverview(host, items); return; }
  const k = Math.min(items.length - 1, Math.max(0, parseInt(params.get("z") || "0", 10) || 0));
  const it = items[k];
  const fmt = fmtOf(it.unit);
  const labels = chipLabels(items);
  const chips = el("div", { class: "map-chips", role: "group", "aria-label": "Qué pregunta ver" },
    items.map((x, j) => el("a", { class: "chip-link", href: `#/territorio?ver=zonas&z=${j}`, "aria-pressed": j === k ? "true" : "false", title: itemTitle(x), text: labels[j] })));
  const cell = (p, sz) => it.cells[`${p}.${sz}`];
  const all = Object.values(it.cells).map((c) => c[0]);
  const signed = it.unit === "saldo", mean = it.unit === "media" || it.unit === "nota";
  // One colour scale for the three maps, never narrower than 1 point of a mean or 10 of a share or a balance.
  const [lo, hi] = mapSpan(all, it.unit);
  const colour = PARTY_ORDER.includes(it.key) ? colourFor(it.key, 0, "party") : cssVar("--ord-pos-strong");
  const sizeOf = (sz) => it.sizes.find((x) => x.key === sz);
  const provs = PROVINCES.map((p) => p.key).filter((p) => cell(p, "grande") && cell(p, "pueblo"));
  const same = provs.filter((p) => Math.sign(cell(p, "grande")[0] - cell(p, "pueblo")[0]) === Math.sign(it.gap)).length;
  const maps = el("div", { class: "zone-maps" });
  host.replaceChildren(
    el("p", { class: "back" }, el("a", { href: "#/territorio?ver=zonas", text: "\u2190 Todas las preguntas" })),
    chips,
    el("h3", { class: "zone-title", text: `${itemTitle(it)}` }),
    el("p", { class: "sub zone-sub", text: itemSub(it) }),
    el("div", { class: "zone-sizes" }, SIZES.map((sz) => {
      const x = sizeOf(sz);
      return el("div", { class: "zone-size" }, place(sz, { size: 34 }), el("span", { class: "zs-l", text: SIZE[sz] }), el("b", { text: x ? fmt(x.v) : "—" }));
    })),
    el("p", { class: "prov-sentence", text: `${it.gap > 0 ? "Más alto en las grandes ciudades que en los pueblos" : "Más alto en los pueblos que en las grandes ciudades"} en ${same} de las ${provs.length} provincias. Andalucía: ${fmt(it.total)}.` }),
    maps);
  for (const sz of SIZES) {
    const mh = el("div", { class: "zone-map-host" });
    maps.append(el("figure", { class: "zone-map" }, el("figcaption", {}, place(sz, { size: 22 }), SIZE_LONG[sz]), mh));
    const values = {};
    for (const p of PROVINCES) { const c = cell(p.key, sz); if (c) values[p.key] = { v: [c[0], c[0] - 1.96 * c[1], c[0] + 1.96 * c[1]], n: c[2] }; }
    provinceMap(mh, { values, colour, mean, signed, domain: [lo, hi], title: `${itemTitle(it)} · ${SIZE[sz]}`, unit: signed ? "puntos" : mean ? "media" : "%", waveLabel: itemPeriod(it), compact: true,
      onPick: (p) => { location.hash = `#/territorio/${p}`; } });
  }
  // One row per province: its three zones on one line.
  const steps = ramp(cssVar("--ord-pos-strong"));
  const tone = { pueblo: steps(1), media: steps(0.5), grande: steps(1) };
  const width = Math.max(300, Math.min(760, host.clientWidth || 700)), rowH = 30, lw = 84, rw = 16;
  // The strip uses the range of the figures (with zero when they cross it); the maps keep the shared colour scale.
  let slo = d3.min(all), shi = d3.max(all);
  if (slo < 0 && shi > 0) { slo = Math.min(slo, 0); shi = Math.max(shi, 0); }
  [slo, shi] = widen(slo, shi, it.unit);
  const spad = (shi - slo) * 0.08 || 1;
  if (!signed && !mean) slo = Math.max(0, slo - spad); else slo -= spad;
  const x = d3.scaleLinear().domain([slo, shi + spad]).nice().range([lw + 8, width - rw]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${GEO.length * rowH + 22}`).attr("width", width).attr("height", GEO.length * rowH + 22).attr("class", "zone-strip")
    .attr("role", "img").attr("aria-label", `${itemTitle(it)}: pueblos, ciudades medias y grandes ciudades en cada provincia`);
  svg.append("g").attr("class", "axis x").attr("transform", `translate(0,${GEO.length * rowH + 2})`).call(d3.axisBottom(x).ticks(width < 420 ? 4 : 5).tickFormat((v) => (signed ? `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v)}` : mean ? f1(v) : `${v}\u00a0%`)).tickSizeOuter(0));
  GEO.forEach((p, i) => {
    const y = i * rowH + rowH / 2;
    svg.append("text").attr("class", "zs-prov").attr("x", lw).attr("y", y).attr("dy", "0.35em").attr("text-anchor", "end").text(provName(p));
    const vs = SIZES.map((sz) => ({ sz, c: cell(p, sz) })).filter((d) => d.c);
    if (vs.length > 1) svg.append("line").attr("class", "zs-span").attr("x1", x(d3.min(vs, (d) => d.c[0]))).attr("x2", x(d3.max(vs, (d) => d.c[0]))).attr("y1", y).attr("y2", y);
    for (const d of vs) svg.append("circle").attr("class", `zs-dot ${d.sz}`).attr("cx", x(d.c[0])).attr("cy", y).attr("r", d.sz === "grande" ? 7 : 6).attr("fill", d.sz === "pueblo" ? cssVar("--surface") : tone[d.sz])
      .on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, `${provName(p)} · ${SIZE[d.sz]}`, itemTitle(it), [{ colour: tone[d.sz], value: fmt(d.c[0]), label: "", ci: `IC 95\u00a0%: ${fmt(d.c[0] - 1.96 * d.c[1])} a ${fmt(d.c[0] + 1.96 * d.c[1])} · ${fInt(d.c[2])} entrevistas` }]))
      .on("pointerleave", hideTip);
  });
  host.append(el("h3", { class: "prov-head", text: "Provincia a provincia" }),
    el("ul", { class: "zone-key" }, SIZES.map((sz) => el("li", {}, el("span", { class: `sw ${sz}`, style: sz === "pueblo" ? `border:2px solid ${tone[sz]}` : `background:${tone[sz]}` }), place(sz, { size: 18 }), SIZE[sz]))),
    svg.node(),
    el("a", { class: "more", href: itemHref(it), text: `Ver «${itemTitle(it)}» oleada a oleada` }));
}


export async function renderProvinces(id, params, token) {
  setTitle("Territorio");
  const host = $("#provinces");
  const zonas = params && params.get("ver") === "zonas";
  const tabs = el("div", { class: "seg prov-tabs", role: "group", "aria-label": "Qué comparar" },
    el("button", { type: "button", "aria-pressed": zonas ? "false" : "true", onclick: () => { location.hash = "#/territorio"; }, text: "Entre provincias" }),
    el("button", { type: "button", "aria-pressed": zonas ? "true" : "false", onclick: () => { location.hash = "#/territorio?ver=zonas"; }, text: "Pueblos y ciudades" }));
  if (zonas) {
    const zh = el("div");
    host.replaceChildren(el("section", { class: "block" }, el("h2", { text: "Pueblos y ciudades" }), tabs, zh,
      moreInfo("Cómo se calcula", el("p", { text: "Cada provincia se parte en tres zonas por el tamaño del municipio del entrevistado: pueblos de menos de 20.000 habitantes, ciudades de 20.000 a 100.000 y ciudades de más de 100.000. Se juntan las cuatro últimas oleadas de cada pregunta dentro del último año y medio (al menos tres), se omiten las zonas con menos de 150 entrevistas y solo entra una pregunta si la diferencia entre pueblos y grandes ciudades de Andalucía va en el mismo sentido en al menos dos de cada tres oleadas. El orden de la lista combina el tamaño de la diferencia entre pueblos y grandes ciudades y en cuántas provincias va en la misma dirección. De cada familia de preguntas (la situación política y el índice que la resume, los medios y las redes) sale solo la que más separa." }),
        el("p", { text: "El Barómetro no identifica el municipio: dentro de cada zona no se puede bajar más." }))));
    await renderZones(zh, params, token);
    return;
  }
  const pr = await loadProvincias();
  if (token != null && token !== state.routeToken) return;
  const prov = PROVINCES.some((p) => p.key === id) ? id : null;
  // A province: the answers that set it apart, from its widest gap to the
  // narrowest (in smallest changes worth telling, media weighing less, as in
  // every list), one per family of questions: it may be another answer of the
  // family than the one on the list of all the provinces.
  const shown = prov
    ? distinctItems(((pr && pr.all) || []).filter((it) => it.values[prov] && it.values[prov].cls !== 0).sort((a, b) => provRank(b, prov) - provRank(a, prov)))
    : (pr && pr.items) || [];
  const picker = el("nav", { class: "prov-picker", "aria-label": "Elegir provincia" },
    el("a", { class: "chip-link", href: "#/territorio", "aria-current": prov ? null : "page", text: "Todas" }),
    PROVINCES.map((p) => el("a", { class: "chip-link", href: `#/territorio/${p.key}`, "aria-current": prov === p.key ? "page" : null, text: p.label })));
  const grid = el("div", { class: "prov-grid" });
  host.replaceChildren(
    el("section", { class: "block" },
      el("h2", { text: prov ? `Qué distingue a ${provName(prov)}` : "Lo que separa a las provincias" }),
      tabs,
      el("p", { class: "sub", text: prov
        ? `Las respuestas en las que ${provName(prov)} se separa con claridad del conjunto de Andalucía en el último año y medio, de la diferencia más grande a la menor.`
        : "Las respuestas en las que más difieren las ocho provincias en el último año y medio, una por tema, de la diferencia más grande y estable a la menor. Pulsa un mapa para ver la serie." }),
      picker,
      grid,
      moreInfo("Cómo se calcula", el("p", { text: "Nada sale de una sola encuesta. Cada mapa junta las cuatro últimas oleadas de la pregunta dentro del último año y medio (unas 1.800 entrevistas por provincia en lugar de 450), o las tres últimas encuestas anuales de Identidad; una pregunta con menos de tres no entra. Una provincia se separa del conjunto de Andalucía si su diferencia supera un margen que es el error de muestreo o, si es mayor, lo que esa diferencia se mueve de una oleada a otra, con la corrección de Holm por las ocho provincias, y si además se repite en al menos dos de cada tres oleadas. Las preguntas del CIS se leen en sus barómetros mensuales. El orden de la lista combina el tamaño de la diferencia entre la provincia más alta y la más baja, cuánto se repite ese orden de una oleada a otra y cuántas provincias se separan." }),
        el("p", { text: "De cada familia de preguntas sale una sola respuesta: la ideología se pregunta de cuatro maneras (la escala de 1 a 10, su media, sus tres grupos y el término con el que uno se define), el mejor partido para resolver los problemas se pregunta para los de uno, los de Andalucía y los de España, y un índice repite las preguntas que junta. Tampoco se repite una respuesta (Vox, la vivienda) entre preguntas distintas. La escala de color de cada mapa abarca al menos 10 puntos (1 en las medias), para que una diferencia pequeña no se pinte del color más claro al más oscuro." }),
        el("p", { text: "El Barómetro solo identifica la provincia y el tamaño del municipio de cada entrevistado: no permite bajar a comarcas ni municipios." }))));
  if (!shown.length) {
    grid.replaceWith(el("p", { class: "hint", text: prov ? `${provName(prov)} no se separa con claridad del resto de Andalucía en ninguna de estas respuestas.` : "No hay diferencias claras entre provincias en el último año y medio." }));
    return;
  }
  for (const it of shown) {
    const mapHost = el("div", { class: "prov-card-map" });
    const card = el("a", { class: "prov-card", href: itemHref(it) },
      el("h3", { text: itemTitle(it) }),
      el("p", { class: "sub", text: itemSub(it) }),
      mapHost,
      el("p", { class: "prov-sentence", text: itemSentence(it, prov) }),
      el("p", { class: "prov-period", text: itemPeriod(it) }));
    grid.append(card);
    contrastMap(mapHost, it, { compact: true, selected: prov });
  }
}
