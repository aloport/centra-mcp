// Small pieces shared by the views.
import { el, state, f1, f2, fInt, waveIndex, download } from "./core.js";

export const EXPORT_SOURCE = "Fuente: Barómetro Andaluz, Fundación Centro de Estudios Andaluces (CENTRA). Cálculo propio a partir de los microdatos, con intervalos de confianza del 95\u00a0%. Pulso Andaluz, aloport.github.io/pulso-andaluz";

let legendOpen = false;
export function legend(items, visible, onToggle) {
  const chip = (c) => el("button", {
    type: "button", class: "chip", "data-key": c.key, "aria-pressed": visible.has(c.key) ? "true" : "false",
    onclick: () => onToggle(c.key),
  }, el("span", { class: c.dashed ? "key dashed" : "key", style: c.dashed ? `background:repeating-linear-gradient(90deg, ${c.colour} 0 4px, transparent 4px 6px)` : `background:${c.colour}` }), c.label);
  // On a phone only the series shown are listed, so that the chart comes first.
  const narrow = window.innerWidth < 640;
  const hidden = items.filter((c) => !visible.has(c.key));
  const box = el("div", { class: "legend", role: "group", "aria-label": "Mostrar u ocultar series" });
  const fill = () => {
    const list = narrow && !legendOpen ? items.filter((c) => visible.has(c.key)) : items;
    box.replaceChildren(...list.map(chip));
    if (narrow && hidden.length) {
      const more = el("button", { type: "button", class: "chip more-chips", "aria-expanded": legendOpen ? "true" : "false", text: legendOpen ? "Mostrar menos" : `Añadir series (${hidden.length})` });
      more.addEventListener("click", () => { legendOpen = !legendOpen; fill(); });
      box.append(more);
    }
  };
  fill();
  return box;
}

// "Ver tabla" and "Descargar CSV" for the series shown; the table goes in tableHost.
export function tableAndCsv(actions, tableHost, series, { mean, name, valueName = null }) {
  const waves = [...waveIndex().values()].sort((a, b) => a.i - b.i);
  const fmt = (p) => {
    if (!p) return "—";
    const f = mean ? f2 : f1;
    if (p.lo == null) return `${f(p.v)} (tabla publicada)`;
    if (p.lo === p.hi) return `${f(p.v)} (${p.v === 0 ? "0 casos" : "todos los casos"} de ${fInt(p.n)})`;
    return `${f(p.v)} (${f(p.lo)}–${f(p.hi)})`;
  };
  const rows = waves.map((w) => [w.label, ...series.map((s) => s.points.find((p) => p.wave === w.id))]).filter((r) => r.slice(1).some(Boolean));
  const table = el("table", { class: "data" },
    el("caption", { class: "sr-only", text: "Estimación por oleada, con su intervalo de confianza del 95\u00a0% entre paréntesis" }),
    el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "Oleada" }), series.map((s) => el("th", { scope: "col", text: s.label })))),
    el("tbody", {}, rows.map((r) => el("tr", {}, el("th", { scope: "row", text: r[0] }), r.slice(1).map((p) => el("td", { text: fmt(p) }))))));
  const wrap = el("div", { class: "tablewrap", hidden: true }, table);
  tableHost.replaceChildren(wrap);
  const csv = () => {
    const head = ["oleada", "estudio", "serie", valueName || (mean ? "media" : "porcentaje"), "ic95_inf", "ic95_sup", "n", "fuente"];
    const lines = [head.join(",")];
    for (const s of series) for (const p of s.points.slice().sort((a, b) => a.date - b.date)) {
      const w = waveIndex().get(p.wave);
      lines.push([w.label, p.wave, `"${String(s.label).replace(/"/g, '""')}"`, p.v, p.lo ?? "", p.hi ?? "", p.n ?? "", p.published ? "tabla publicada" : "microdatos"].join(","));
    }
    // With a byte-order mark, so that spreadsheets read the accents.
    download(`${name}.csv`, `\ufeff${lines.join("\n")}`, "text/csv;charset=utf-8");
  };
  const toggle = el("button", { type: "button", "aria-expanded": "false", text: "Ver tabla" });
  toggle.addEventListener("click", () => {
    wrap.hidden = !wrap.hidden;
    toggle.textContent = wrap.hidden ? "Ver tabla" : "Ocultar tabla";
    toggle.setAttribute("aria-expanded", wrap.hidden ? "false" : "true");
  });
  actions.append(toggle, el("button", { type: "button", onclick: csv, text: "CSV de lo que se ve" }));
}

export function eventsToggle(redraw) {
  const box = el("input", { type: "checkbox", checked: state.showEvents });
  box.addEventListener("change", () => {
    state.showEvents = box.checked;
    localStorage.setItem("events", box.checked ? "on" : "off");
    redraw();
  });
  return el("label", { class: "control check" }, box, "Elecciones y estado de alarma");
}

export function copyLinkButton() {
  const b = el("button", { type: "button", text: "Copiar enlace" });
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      b.textContent = "Enlace copiado";
    } catch {
      b.textContent = "No se pudo copiar";
    }
    setTimeout(() => { b.textContent = "Copiar enlace"; }, 1600);
  });
  return b;
}

// The source of a page: the Barómetro, or the Identidad de Andalucía survey.
// The CIS asks to be cited this way when its data are reused.
export const CIS_ORIGIN = "Origen de los datos: Centro de Investigaciones Sociológicas (CIS), barómetros mensuales, entrevistados de Andalucía; el CIS no participa en este panel.";
export function sourceText(identity = false, published = false) {
  const survey = identity ? "encuesta Identidad de Andalucía" : "Barómetro Andaluz";
  return `Fuente: Fundación Centro de Estudios Andaluces (CENTRA), ${survey}. Cálculo propio a partir de los microdatos, ponderado como las tablas del CENTRA y con los estratos del muestreo; intervalos de confianza del 95\u00a0%.${published ? " Los puntos huecos de 2023 son cifras de la tabla publicada por el CENTRA, sin microdatos." : ""} No son cifras oficiales del CENTRA.`;
}
export function sourceNote(extra = "", identity = false, published = false) {
  return el("p", { class: "source", text: `${sourceText(identity, published)}${extra}` });
}

// Explanations stay one click away: a closed box with a short summary line.
export function moreInfo(summary, ...kids) {
  const flat = kids.flat(Infinity).filter((k) => k != null && k !== false);
  if (!flat.length) return null;
  return el("details", { class: "more-info" }, el("summary", { text: summary }), el("div", { class: "more-body" }, ...flat));
}
