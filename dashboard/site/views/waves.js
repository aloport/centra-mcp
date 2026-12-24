// The waves: when each survey was in the field, its sample and its weight,
// on one timeline with the elections, and as a table with links.
import { d3, el, $, state, fInt, fDay, waveIndex, setTitle } from "../lib/core.js";
import { showTip, hideTip } from "../lib/tooltip.js";
import { moreInfo } from "../lib/ui.js";

const firmKey = (f) => String(f || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z]+/g, "-");
const WEIGHTING = (w) => {
  if (w.series === "cis") return "Ponderación autonómica del CIS (PESOCCAA)";
  if (w.weighting === "reconstruida") return "Coeficientes por provincia reconstruidos";
  if (w.microdata === false) return "Sin microdatos";
  if (!w.weight) return "Sin ponderar";
  return `Variable ${w.weight}`;
};

export function renderWaves() {
  setTitle("Oleadas");
  const host = $("#waves");
  // Every survey of the panel on one timeline and in one table: the
  // Barómetros, the Identidad surveys and the CIS's monthly barometers.
  const waves = [...waveIndex().values()].sort((a, b) => a.date - b.date);
  const count = (sr) => waves.filter((w) => w.series === sr).length;
  const name = (w) => (w.series === "barometro" ? `Barómetro, ${w.label}` : w.series === "cis" ? `CIS, ${w.label}` : w.label);
  const events = state.allEvents || state.events || [];
  const width = Math.max(320, host.clientWidth || 1000);
  const lanes = [
    { key: "barometro", label: "Barómetro Andaluz" },
    { key: "identidad", label: "Identidad de Andalucía" },
    { key: "cis", label: "Barómetros del CIS" },
    { key: "eventos", label: "Elecciones y otros" },
  ];
  const m = { t: 18, r: 16, b: 28, l: width < 640 ? 8 : 150 };
  const laneH = 46, height = m.t + m.b + lanes.length * laneH;
  const iw = width - m.l - m.r;
  const x0 = d3.timeMonth.offset(d3.min(waves, (w) => w.startDate || w.date), -3);
  const x1 = d3.timeMonth.offset(d3.max([...waves.map((w) => w.endDate || w.date), ...events.map((e) => e.date)]), 3);
  const x = d3.scaleTime().domain([x0, x1]).range([0, iw]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", "Cronología de las oleadas y de las elecciones");
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${lanes.length * laneH})`)
    .call(d3.axisBottom(x).ticks(d3.timeYear.every(1)).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
  g.append("g").attr("class", "grid").selectAll("line").data(x.ticks(d3.timeYear.every(1))).join("line")
    .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", lanes.length * laneH);
  lanes.forEach((ln, k) => {
    const y = k * laneH;
    if (m.l > 20) g.append("text").attr("class", "lane-label").attr("x", -10).attr("y", y + laneH / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(ln.label);
    g.append("line").attr("class", "lane").attr("x1", 0).attr("x2", iw).attr("y1", y + laneH).attr("y2", y + laneH);
  });
  const tipWave = (ev, w) => showTip(ev.clientX, ev.clientY, w.series === "barometro" ? `Barómetro de ${w.label}` : w.series === "cis" ? `Barómetro del CIS de ${w.label}` : w.label,
    w.startDate ? `Trabajo de campo: ${fDay(w.startDate)} – ${fDay(w.endDate || w.startDate)}` : "",
    [{ colour: "transparent", value: w.n ? fInt(w.n) : "—", label: w.n ? (w.series === "cis" ? "entrevistados en Andalucía" : "entrevistas") : "sin microdatos" }, { colour: "transparent", value: "", label: WEIGHTING(w) }, { colour: "transparent", value: "", label: w.firm ? `Empresa de campo: ${w.firm}` : "" }]);
  for (const w of waves) {
    const lane = w.series === "barometro" ? 0 : w.series === "cis" ? 2 : 1;
    const a = x(w.startDate || w.date), b = Math.max(a + 3, x(w.endDate || w.date));
    g.append("rect").attr("class", `wave-mark ${w.series} firm-${firmKey(w.firm)}${w.microdata === false ? " nodata" : ""}`).attr("x", a).attr("width", b - a)
      .attr("y", lane * laneH + 10).attr("height", laneH - 20).attr("rx", 2)
      .on("pointermove", (ev) => tipWave(ev, w)).on("pointerleave", hideTip)
      .on("click", () => { const row = document.getElementById(`ola-${w.id}`); if (row) { row.scrollIntoView({ behavior: "smooth", block: "center" }); row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 1600); } });
  }
  const ey = 3 * laneH;
  for (const e of events) {
    const ex = x(e.date);
    g.append("line").attr("class", `event-mark ${e.type}`).attr("x1", ex).attr("x2", ex).attr("y1", ey + 8).attr("y2", ey + laneH - 8);
    g.append("circle").attr("class", `event-dot ${e.type}`).attr("cx", ex).attr("cy", ey + laneH / 2).attr("r", 4.5)
      .on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, e.label, fDay(e.date), [{ colour: "transparent", value: "", label: e.description || "" }]))
      .on("pointerleave", hideTip);
  }
  const chart = el("div", { class: "chart timeline" });
  chart.append(svg.node());

  const maxN = d3.max(waves, (w) => w.n || 0) || 1;
  const table = el("table", { class: "data waves-table" },
    el("thead", {}, el("tr", {}, ["Oleada", "Trabajo de campo", "Empresa de campo", "Entrevistas", "Ponderación", "Datos y documentos"].map((h) => el("th", { scope: "col", text: h })))),
    el("tbody", {}, waves.slice().reverse().map((w) => el("tr", { id: `ola-${w.id}` },
      el("th", { scope: "row", text: name(w) }),
      el("td", { text: w.startDate ? `${fDay(w.startDate)} – ${fDay(w.endDate || w.startDate)}` : "—" }),
      el("td", {}, w.firm ? [el("span", { class: `firm-sw firm-${firmKey(w.firm)}` }), w.firm] : "—"),
      el("td", { class: "n-cell" }, w.n ? [el("span", { class: "n-bar", style: `width:${(100 * w.n / maxN).toFixed(1)}%` }), el("span", { class: "n-val", text: `${fInt(w.n)}${w.series === "cis" ? " en Andalucía" : ""}` })] : "sin microdatos"),
      el("td", { text: WEIGHTING(w) }),
      el("td", { class: "links" },
        w.doi ? el("a", { href: `https://doi.org/${w.doi}`, text: "Microdatos (Zenodo)" }) : null,
        w.series === "cis" ? el("a", { href: w.url && !/\/es\/estudios$/.test(w.url) ? w.url : "https://www.cis.es/es/estudios", text: `Estudio ${w.id.replace("cis-", "")} del CIS` })
          : w.url ? el("a", { href: w.url, text: "Ficha en el CENTRA" }) : null)))));
  const firms = [...new Set(waves.filter((w) => w.series !== "identidad").map((w) => w.firm).filter(Boolean))];
  host.replaceChildren(
    el("h2", { text: "Las oleadas" }),
    el("p", { class: "sub", text: `${count("barometro")} Barómetros Andaluces, ${count("identidad")} encuestas de Identidad de Andalucía y ${count("cis")} barómetros mensuales del CIS (sus entrevistados de Andalucía), de ${fDay(waves[0].startDate || waves[0].date)} a ${fDay(waves[waves.length - 1].endDate || waves[waves.length - 1].date)}. Pulsa una oleada para ver su ficha.` }),
    chart,
    el("p", { class: "firm-legend" }, "Empresa de campo de cada encuesta: ", firms.map((f) => el("span", { class: "firm-item" }, el("span", { class: `firm-sw firm-${firmKey(f)}` }), f))),
    moreInfo("Por qué importa la empresa de campo", el("p", { text: "Las oleadas de Invest Group (junio de 2020 a marzo de 2021, marzo y junio de 2022, marzo de 2023 y marzo de 2025) y la de Dialoga (marzo de 2024) tienen otra composición de la muestra (por ejemplo, menos entrevistados con estudios universitarios) y sus cifras se apartan de las de las oleadas vecinas en muchas preguntas. «Qué está cambiando» solo compara oleadas de la misma empresa." })),
    el("div", { class: "tablewrap tall" }, table));
}
