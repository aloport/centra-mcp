// The waves: when each survey was in the field, its sample and its weight,
// on one timeline with the elections, and as tables with links: the
// CENTRA's surveys first, the CIS's studies by decade below.
import { d3, el, $, state, fInt, fDay, dateEs, fMonthYear, fieldwork, waveIndex, waveName, setTitle } from "../lib/core.js";
import { showTip, hideTip } from "../lib/tooltip.js";
import { moreInfo } from "../lib/ui.js";

const DAY = 864e5;
const firmKey = (f) => String(f || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z]+/g, "-");
const fMonth = dateEs.format("%b %Y");
const cisCode = (w) => w.id.replace(/^cis-/, "");
const plural = (n, one, many) => `${fInt(n)} ${n === 1 ? one : many}`;

// How each wave is weighted, in words; the variable of its file on hover.
function weighting(w) {
  if (w.microdata === false) return { text: "Sin microdatos" };
  if (w.series === "cis") {
    if (w.weight === "PESOCCAA") return { text: "Ponderación autonómica del CIS", title: "Variable PESOCCAA del fichero" };
    if (w.weight) return { text: "Ponderación del fichero", title: `Variable ${w.weight} del fichero` };
    return { text: "Sin ponderar: el fichero no trae peso" };
  }
  if (w.weighting === "reconstruida") return { text: "Coeficientes por provincia reconstruidos" };
  if (!w.weight) return { text: "Sin ponderar" };
  return { text: "Ponderación del fichero", title: `Variable ${w.weight} del fichero` };
}

// When a wave was in the field. The CIS's older studies have only the date of
// the CIS's catalogue: a day, or the month alone when the catalogue gives no day.
function whenOf(w, long = false) {
  const s = w.startDate, e = w.endDate || s;
  if (!s) return "";
  if (+s !== +e) return long ? `Trabajo de campo: ${fieldwork(w)}` : fieldwork(w);
  const d = s.getDate() === 1 ? (long ? fMonthYear(s) : fMonth(s)) : fDay(s);
  return long ? `Fecha del estudio: ${d}` : d;
}

// The timeline of every survey and every election: since 1979 ("todo"), or
// since 2019, where the CENTRA's surveys are.
function timeline(box, waves, events, view, goTo) {
  const cs = getComputedStyle(box);
  const width = Math.max(300, (box.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0)) || 1000);
  const narrow = width < 640;
  const all = view === "todo";
  const lanes = [
    { label: "Barómetro Andaluz", has: (w) => w.series === "barometro" },
    { label: "Identidad de Andalucía", has: (w) => w.series === "identidad" },
    { label: "Estudios andaluces del CIS", has: (w) => w.series === "cis" && !!w.title },
    { label: all ? "Barómetros del CIS, por año" : "Barómetros del CIS", has: (w) => w.series === "cis" && !w.title },
    { label: "Elecciones y otros" },
  ];
  // On a phone each lane's name goes above its marks.
  const laneH = narrow ? 46 : 40, top = narrow ? 18 : 8, bottom = narrow ? 5 : 8;
  const bandH = laneH - top - bottom;
  const m = { t: 4, r: narrow ? 6 : 14, b: 26, l: narrow ? 2 : 176 };
  const height = m.t + m.b + lanes.length * laneH;
  const iw = width - m.l - m.r;
  const x0 = all ? d3.timeYear.floor(d3.min(waves, (w) => w.startDate || w.date)) : new Date(2019, 0, 1);
  const x1 = d3.timeMonth.offset(d3.max([...waves.map((w) => w.endDate || w.date), ...events.map((e) => e.date)]), 2);
  const x = d3.scaleTime().domain([x0, x1]).range([0, iw]);
  const pxYear = iw / ((x1 - x0) / (365.25 * DAY));
  const ticks = d3.timeYear.every(all ? (narrow ? 10 : 5) : pxYear >= 44 ? 1 : 2).range(x0, x1);
  const shown = waves.filter((w) => (w.endDate || w.date) >= x0);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `Cronología de las encuestas y de las elecciones, de ${x0.getFullYear()} a ${x1.getFullYear()}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(ticks).join("line")
    .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", 0).attr("y2", lanes.length * laneH);
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${lanes.length * laneH})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
  lanes.forEach((ln, k) => {
    const y = k * laneH;
    g.append("line").attr("class", "lane").attr("x1", 0).attr("x2", iw).attr("y1", y + laneH).attr("y2", y + laneH);
    g.append("text").attr("class", "lane-label").attr("x", narrow ? 0 : -10).attr("y", narrow ? y + 12 : y + laneH / 2)
      .attr("dy", narrow ? null : "0.35em").attr("text-anchor", narrow ? "start" : "end").text(ln.label)
      .style("paint-order", "stroke").style("stroke", "var(--surface)").style("stroke-width", "3px").style("stroke-linejoin", "round");
  });
  const tipWave = (ev, w) => {
    const wt = weighting(w);
    const n = w.n ? { colour: "transparent", value: fInt(w.n), label: w.series === "cis" ? (w.title ? "entrevistas, todas en Andalucía" : "entrevistados en Andalucía") : "entrevistas" }
      : { colour: "transparent", value: "—", label: "sin microdatos" };
    showTip(ev.clientX, ev.clientY, waveName(w), whenOf(w, true),
      [n, { colour: "transparent", value: "", label: wt.text }, w.series !== "cis" && w.firm ? { colour: "transparent", value: "", label: `Empresa de campo: ${w.firm}` } : null].filter(Boolean));
  };
  const laneOf = (w) => lanes.findIndex((ln) => ln.has && ln.has(w));
  for (const w of shown) {
    const k = laneOf(w);
    // Since 1979 the CIS's barometers, about one a month, are counted by year.
    if (k < 0 || (all && k === 3)) continue;
    const a = Math.max(0, x(w.startDate || w.date)), b = Math.max(a + (all ? 2 : 3), x(w.endDate || w.date));
    g.append("rect").attr("class", `wave-mark ${w.series} firm-${firmKey(w.firm)}${w.microdata === false ? " nodata" : ""}`)
      .attr("x", a).attr("width", b - a).attr("y", k * laneH + top).attr("height", bandH).attr("rx", 1.5)
      .on("pointermove", (ev) => tipWave(ev, w)).on("pointerleave", hideTip).on("click", () => goTo(w.id));
  }
  if (all) {
    const years = d3.rollups(shown.filter((w) => laneOf(w) === 3), (v) => v, (w) => w.startDate.getFullYear());
    const most = d3.max(years, ([, v]) => v.length) || 1;
    for (const [yr, v] of years) {
      const a = x(new Date(yr, 0, 1, 12)), b = x(new Date(yr + 1, 0, 1, 12));
      const h = Math.max(2, (bandH * v.length) / most);
      g.append("rect").attr("class", "wave-mark cis year-bar").attr("x", a + 0.5).attr("width", Math.max(1, b - a - 1))
        .attr("y", 3 * laneH + top + bandH - h).attr("height", h).attr("fill-opacity", 0.7)
        .on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, `Barómetros del CIS de ${yr}`, "", [
          { colour: "transparent", value: fInt(v.length), label: v.length === 1 ? "barómetro" : "barómetros" },
          { colour: "transparent", value: fInt(d3.sum(v, (w) => w.n || 0)), label: "entrevistados en Andalucía" }]))
        .on("pointerleave", hideTip).on("click", () => goTo(v[v.length - 1].id));
    }
  }
  const ey = 4 * laneH;
  for (const e of events.filter((ev) => ev.date >= x0)) {
    const ex = x(e.date);
    g.append("line").attr("class", `event-mark ${e.type}`).attr("x1", ex).attr("x2", ex).attr("y1", ey + top).attr("y2", ey + laneH - bottom);
    g.append("circle").attr("class", `event-dot ${e.type}`).attr("cx", ex).attr("cy", ey + top + bandH / 2).attr("r", all || narrow ? 3.5 : 4.5)
      .on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, e.label, fDay(e.date), [{ colour: "transparent", value: "", label: e.description || "" }]))
      .on("pointerleave", hideTip);
  }
  box.replaceChildren(svg.node());
}

export function renderWaves() {
  setTitle("Oleadas");
  const host = $("#waves");
  const waves = [...waveIndex().values()].sort((a, b) => a.date - b.date);
  const centra = waves.filter((w) => w.series !== "cis");
  const cis = waves.filter((w) => w.series === "cis");
  const cisBar = cis.filter((w) => !w.title), cisAnd = cis.filter((w) => w.title);
  const count = (sr) => waves.filter((w) => w.series === sr).length;
  // Two CIS barometers can be named after one month (one began the last days of
  // the month before): their study number tells them apart.
  const byLabel = d3.rollup(cisBar, (v) => v.length, (w) => w.label);
  const name = (w) => (w.series === "barometro" ? `Barómetro, ${w.label}` : w.series === "cis"
    ? w.title || `Barómetro del CIS, ${w.label}${byLabel.get(w.label) > 1 ? ` (estudio ${cisCode(w)})` : ""}` : w.label);
  // Every event, also those the series charts leave out (referendums, investitures).
  const events = state.allEvents || state.events || [];
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  let view = params.get("vista") === "2019" ? "2019" : "todo";

  const goTo = (id) => {
    const row = document.getElementById(`ola-${id}`);
    if (!row) return;
    const box = row.closest("details");
    if (box && !box.open) box.open = true;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.add("flash");
    setTimeout(() => row.classList.remove("flash"), 1600);
  };
  const chart = el("div", { class: "chart timeline" });
  const note = el("p", { class: "hint" });
  const since = (cis.length ? cis : centra)[0].startDate.getFullYear();
  const views = [["todo", `Todo, desde ${since}`], ["2019", "Desde 2019"]];
  const buttons = views.map(([k, label]) => el("button", { type: "button", "aria-pressed": k === view ? "true" : "false", "data-focus": `vista-${k}`, text: label }));
  const draw = () => {
    hideTip();
    views.forEach(([k], i) => buttons[i].setAttribute("aria-pressed", k === view ? "true" : "false"));
    timeline(chart, waves, events, view, goTo);
    note.textContent = view === "todo"
      ? "Los barómetros del CIS, casi uno al mes, se cuentan por año: pulsa una barra para ver los de ese año en la tabla, o una oleada para ver su ficha."
      : "Pulsa una oleada para ver su ficha en la tabla.";
  };
  views.forEach(([k], i) => buttons[i].addEventListener("click", () => {
    view = k;
    history.replaceState(null, "", `#/oleadas${k === "2019" ? "?vista=2019" : ""}`);
    draw();
  }));

  const maxN = d3.max(waves, (w) => w.n || 0) || 1;
  const row = (w, isCis) => {
    const wt = weighting(w);
    return el("tr", { id: `ola-${w.id}` },
      el("th", { scope: "row", text: name(w) }),
      el("td", { text: whenOf(w) || "—" }),
      isCis ? null : el("td", {}, w.firm ? [el("span", { class: `firm-sw firm-${firmKey(w.firm)}` }), w.firm] : "—"),
      el("td", { class: "n-cell" }, w.n ? [el("span", { class: "n-bar", style: `width:${(100 * w.n / maxN).toFixed(1)}%` }), el("span", { class: "n-val", text: fInt(w.n) })] : "sin microdatos"),
      el("td", { text: wt.text, title: wt.title || null }),
      el("td", { class: "links" },
        w.doi ? el("a", { href: `https://doi.org/${w.doi}`, text: "Microdatos (Zenodo)" }) : null,
        isCis ? el("a", { href: w.url && !/\/es\/estudios$/.test(w.url) ? w.url : "https://www.cis.es/es/estudios", text: `Estudio ${cisCode(w)} del CIS` })
          : w.url ? el("a", { href: w.url, text: "Ficha en el CENTRA" }) : null));
  };
  const table = (list, isCis) => el("table", { class: "data waves-table" },
    el("thead", {}, el("tr", {}, (isCis ? ["Estudio", "Trabajo de campo", "Entrevistados en Andalucía", "Ponderación", "Datos y documentos"]
      : ["Oleada", "Trabajo de campo", "Empresa de campo", "Entrevistas", "Ponderación", "Datos y documentos"]).map((h) => el("th", { scope: "col", text: h })))),
    el("tbody", {}, list.slice().reverse().map((w) => row(w, isCis))));
  // The CIS's studies by decade, folded: hundreds of rows, read when wanted.
  const lastYear = cis.length ? cis[cis.length - 1].startDate.getFullYear() : 0;
  const decades = d3.groups(cis, (w) => Math.max(1980, Math.floor(w.startDate.getFullYear() / 10) * 10)).sort((a, b) => b[0] - a[0]).map(([dec, list]) => {
    const from = d3.min(list, (w) => w.startDate.getFullYear()), to = Math.min(dec + 9, lastYear);
    const nb = list.filter((w) => !w.title).length, na = list.length - nb;
    const what = [nb ? plural(nb, "barómetro", "barómetros") : null, na ? plural(na, "estudio andaluz", "estudios andaluces") : null].filter(Boolean).join(" y ");
    return el("details", { class: "more-info waves-decade" }, el("summary", { text: `De ${from} a ${to}: ${what}` }),
      el("div", { class: "more-body" }, el("div", { class: "tablewrap" }, table(list, true))));
  });
  const oneDate = cis.filter((w) => w.startDate && (!w.endDate || +w.startDate === +w.endDate)).length;
  const firms = [...new Set(centra.filter((w) => w.series === "barometro").map((w) => w.firm).filter(Boolean)), ...(cis.length ? ["CIS"] : [])];
  const first = (list) => (list.length ? fMonthYear(list[0].startDate || list[0].date) : "");
  host.replaceChildren(
    el("h2", { text: "Las oleadas" }),
    el("p", { class: "sub", text: `${plural(count("barometro"), "Barómetro Andaluz", "Barómetros Andaluces")} y ${plural(count("identidad"), "encuesta", "encuestas")} de Identidad de Andalucía del CENTRA, desde ${first(centra)}${cis.length ? `, y ${plural(cisBar.length, "barómetro", "barómetros")} y ${plural(cisAnd.length, "estudio andaluz", "estudios andaluces")} del CIS, desde ${first(cis)}. De los barómetros del CIS solo se usan los entrevistados que viven en Andalucía` : ""}.` }),
    el("div", { class: "controls" }, el("div", { class: "control" }, "Periodo", el("div", { class: "seg", role: "group", "aria-label": "Periodo de la cronología" }, buttons))),
    chart, note,
    el("p", { class: "firm-legend" }, "Empresa de campo de cada encuesta: ", firms.map((f) => el("span", { class: "firm-item" }, el("span", { class: `firm-sw firm-${firmKey(f)}` }), f))),
    moreInfo("Por qué importa la empresa de campo", el("p", { text: "Las oleadas de Invest Group (junio de 2020 a marzo de 2021, marzo y junio de 2022, marzo de 2023 y marzo de 2025) y la de Dialoga (marzo de 2024) tienen otra composición de la muestra (por ejemplo, menos entrevistados con estudios universitarios) y sus cifras se apartan de las de las oleadas vecinas en muchas preguntas. «Qué está cambiando» solo compara oleadas de la misma empresa." })),
    el("h3", { class: "waves-h", text: "Barómetro Andaluz e Identidad de Andalucía (CENTRA)" }),
    el("div", { class: "tablewrap tall" }, table(centra, false)),
    cis.length ? el("h3", { class: "waves-h", text: "Estudios del CIS" }) : null,
    cis.length ? el("p", { class: "hint", text: `${plural(cisAnd.length, "estudio andaluz", "estudios andaluces")}, con toda la muestra en Andalucía, y ${plural(cisBar.length, "barómetro mensual", "barómetros mensuales")} con al menos 100 entrevistados en Andalucía, de los que solo se usan esos entrevistados.${oneDate ? ` De ${fInt(oneDate)} de los ${fInt(cis.length)} estudios solo se sabe la fecha que da el catálogo del CIS (el mes, cuando no da el día), no cuándo terminó el trabajo de campo.` : ""}` }) : null,
    decades);
  draw();
}
