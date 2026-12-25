// Choropleth of the eight provinces of Andalusia, one wave at a time, with a
// colour scale fixed across waves so that the slider shows change.
import { d3, el, cssVar, f1, f2, fInt, state } from "./core.js";
import { ramp, divergingRamp } from "./colours.js";
import { showTip, hideTip } from "./tooltip.js";

export const PROVINCES = [
  { key: "almeria", label: "Almería" }, { key: "cadiz", label: "Cádiz" }, { key: "cordoba", label: "Córdoba" },
  { key: "granada", label: "Granada" }, { key: "huelva", label: "Huelva" }, { key: "jaen", label: "Jaén" },
  { key: "malaga", label: "Málaga" }, { key: "sevilla", label: "Sevilla" },
];

// values: {province: {v: [p, lo, hi], n}} for the wave shown; domain: [min, max] over all waves.
// The colours of the three classes (above, not distinguishable, below the rest of Andalusia).
export function classPalette(colour, signed) {
  const scale = signed ? divergingRamp() : ramp(colour);
  return (c) => (signed ? (c > 0 ? cssVar("--ord-pos-strong") : c < 0 ? cssVar("--ord-neg-strong") : scale(0.5)) : c > 0 ? scale(1) : c < 0 ? scale(0.02) : scale(0.38));
}

export function provinceMap(host, { values, colour, mean = false, signed = false, domain, title = "", unit = "", waveLabel = "", exportName = "mapa", classes = false, selected = null, onPick = null, compact = false }) {
  const geo = state.geo;
  if (!geo) {
    host.replaceChildren(el("p", { class: "hint", text: "No se ha podido cargar el mapa de provincias." }));
    return null;
  }
  const provinces = { type: "FeatureCollection", features: geo.features.filter((f) => f.properties.key !== "andalucia") };
  // Compact maps (small multiples): the figures only, and a short scale.
  const width = compact ? Math.max(200, Math.min(host.clientWidth || 300, 420)) : Math.max(300, Math.min(host.clientWidth || 720, 760));
  const height = Math.round(width * 0.56) + (compact ? 34 : width < 520 ? 84 : 54);
  const projection = d3.geoConicConformal().parallels([36.5, 38.5]).rotate([4.6, 0]).fitExtent([[6, 8], [width - 6, height - 62]], provinces);
  const path = d3.geoPath(projection);
  const scale = signed ? divergingRamp() : ramp(colour);
  // Classes: above the rest of Andalusia, not distinguishable, below (Holm).
  const classFill = (c) => (signed ? (c > 0 ? cssVar("--ord-pos-strong") : c < 0 ? cssVar("--ord-neg-strong") : scale(0.5)) : c > 0 ? scale(1) : c < 0 ? scale(0.02) : scale(0.38));
  const useClasses = classes && Object.values(values).some((x) => x && x.cls != null);
  const t = (v) => (domain[1] > domain[0] ? Math.max(0, Math.min(1, (v - domain[0]) / (domain[1] - domain[0]))) : 0.5);
  const clampedLo = Object.values(values).some((x) => x && x.v && x.v[0] < domain[0]) || domain.clampedLo;
  const clampedHi = Object.values(values).some((x) => x && x.v && x.v[0] > domain[1]) || domain.clampedHi;
  const fmt = signed ? (v) => `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${f1(Math.abs(v))}` : mean ? f2 : (v) => `${f1(v)}\u00a0%`;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `${title}${waveLabel ? `, ${waveLabel}` : ""}`);
  svg.append("title").text(`${title}${waveLabel ? `, ${waveLabel}` : ""}`);
  const defs = svg.append("defs");
  defs.append("pattern").attr("id", "nodata").attr("width", 6).attr("height", 6).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)")
    .append("line").attr("x1", 0).attr("x2", 0).attr("y1", 0).attr("y2", 6).attr("stroke", cssVar("--axis")).attr("stroke-width", 2);

  const g = svg.append("g").attr("class", "provinces");
  for (const f of provinces.features) {
    const key = f.properties.key;
    const val = values[key];
    const v = val && val.v ? val.v[0] : null;
    const fill = v == null ? "url(#nodata)" : useClasses ? classFill(val.cls ?? 0) : scale(t(v));
    const name = f.properties.name || key;
    const p = g.append("path").attr("d", path(f)).attr("fill", fill).attr("class", "prov").attr("tabindex", compact ? -1 : 0)
      .attr("aria-label", v == null ? `${name}: sin datos` : `${name}: ${fmt(v)}`);
    const tipFor = (cx, cy) => {
      if (v == null) { showTip(cx, cy, name, waveLabel, [{ colour: "transparent", value: "—", label: "Sin datos" }]); return; }
      const cls = val.cls == null ? null : val.cls > 0 ? "Por encima del resto de Andalucía" : val.cls < 0 ? "Por debajo del resto de Andalucía" : "Sin diferencia clara con el resto de Andalucía";
      showTip(cx, cy, name, waveLabel, [{ colour: useClasses ? classFill(val.cls ?? 0) : scale(t(v)), value: fmt(v), label: title,
        ci: `IC 95\u00a0%: ${mean ? f2(val.v[1]) : f1(val.v[1])}–${mean ? f2(val.v[2]) : f1(val.v[2])} · n = ${fInt(val.n)}`, note: cls }]);
    };
    p.on("pointermove", (ev) => tipFor(ev.clientX, ev.clientY)).on("pointerleave", hideTip)
      .on("focus", function () { const r = this.getBoundingClientRect(); tipFor(r.right, r.top); }).on("blur", hideTip);
    if (onPick) {
      p.on("click", () => onPick(key)).on("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onPick(key); } });
      p.attr("aria-label", `${v == null ? `${name}: sin datos` : `${name}: ${fmt(v)}`}. Pulsa para ver su serie`);
    }
  }
  // Borders drawn once over the fills.
  g.append("path").attr("class", "borders").attr("d", provinces.features.map((f) => path(f)).join(" "));
  const sel = provinces.features.find((f) => f.properties.key === selected);
  if (sel) g.append("path").attr("class", "sel-outline").attr("d", path(sel));

  // Labels: the province and its figure, with a halo in the surface colour.
  const lab = svg.append("g").attr("class", "map-labels");
  const labels = [];
  for (const f of provinces.features) {
    const key = f.properties.key;
    const val = values[key];
    let [cx, cy] = path.centroid(f);
    if (key === "cadiz") cx += 6;
    if (key === "granada") { cx -= 8; cy += 6; }
    if (key === "almeria") { cx += 8; cy += 12; }
    const name = f.properties.name || key;
    const value = val && val.v ? (compact && !mean && !signed ? f1(val.v[0]) : fmt(val.v[0])) : "—";
    const tx = lab.append("text").attr("x", cx).attr("y", cy).attr("text-anchor", "middle");
    tx.append("tspan").attr("class", `pname${compact ? " small" : ""}`).attr("x", cx).attr("dy", "-0.2em").text(name);
    tx.append("tspan").attr("class", "pval").attr("x", cx).attr("dy", "1.15em").text(value);
    labels.push({ key, f, tx, name, value });
  }

  // Legend: the classes, or the scale fixed across waves.
  const lw = Math.min(compact ? 160 : 260, width - 40), lx = (width - lw) / 2, ly = height - (compact ? 30 : width < 520 && classes ? 74 : 40);
  const lg = svg.append("g").attr("class", "map-legend").attr("transform", `translate(${useClasses ? 8 : lx},${ly})`);
  // Once on the page: labels that run into each other are moved (see declutter).
  const tidy = () => declutter(lab, labels, path, { width, height, legend: () => {
    const b = lg.node().getBBox();
    return { x: b.x + (useClasses ? 8 : lx), y: b.y + ly, w: b.width, h: b.height };
  } });
  if (useClasses) {
    const items = [[1, "Por encima del resto"], [0, "Sin diferencia clara"], [-1, "Por debajo del resto"]];
    const stacked = width < 520;
    let xo = 0, yo = 0;
    for (const [c, label] of items) {
      lg.append("rect").attr("x", xo).attr("y", yo).attr("width", 14).attr("height", 12).attr("rx", 2).attr("fill", classFill(c)).attr("stroke", cssVar("--axis"));
      lg.append("text").attr("x", xo + 19).attr("y", yo + 10).text(label);
      if (stacked) yo += 16; else xo += 19 + label.length * 6.2 + 18;
    }
    lg.append("text").attr("x", 0).attr("y", stacked ? yo + 12 : 30).attr("class", "legend-title").text(stacked ? "Diferencia al 5\u00a0%, con corrección de Holm" : "Diferencia con el resto de Andalucía al 5\u00a0%, con la corrección de Holm por las 8 provincias");
    const box0 = el("div", { class: "chart map" });
    box0.append(svg.node());
    box0.exportInfo = { svg: svg.node(), title: `${title}${waveLabel ? `, ${waveLabel}` : ""}`, unit, name: exportName, width, height };
    host.replaceChildren(box0);
    tidy();
    return box0;
  }
  const gradId = `grad-${Math.random().toString(36).slice(2, 8)}`;
  const grad = defs.append("linearGradient").attr("id", gradId);
  d3.range(0, 1.0001, 0.1).forEach((s) => grad.append("stop").attr("offset", `${s * 100}%`).attr("stop-color", scale(s)));
  lg.append("rect").attr("width", lw).attr("height", 10).attr("rx", 2).attr("fill", `url(#${gradId})`);
  lg.append("text").attr("x", 0).attr("y", 24).attr("text-anchor", "start").text(`${clampedLo ? "≤ " : ""}${fmt(domain[0])}`);
  lg.append("text").attr("x", lw).attr("y", 24).attr("text-anchor", "end").text(`${clampedHi ? "≥ " : ""}${fmt(domain[1])}`);
  if (!compact) lg.append("text").attr("x", lw / 2).attr("y", 24).attr("text-anchor", "middle").attr("class", "legend-title").text(unit || "");

  const box = el("div", { class: "chart map" });
  box.append(svg.node());
  box.exportInfo = { svg: svg.node(), title: `${title}${waveLabel ? `, ${waveLabel}` : ""}`, unit, name: exportName, width, height };
  host.replaceChildren(box);
  tidy();
  return box;
}

// On a small map the labels of Cádiz and Málaga run into each other and into
// those of Sevilla and Granada. A label that overlaps another goes out to sea,
// with a line to its province: Cádiz west of its coast (on one line or two) or
// below it, Málaga below its coast. A place is taken only if the label fits
// there clear of the other labels and of the legend; what still overlaps is
// pulled apart a little. Measured on the page: a map not yet on it is left as
// it is.
const boxOf = (l) => {
  const b = l.tx.node().getBBox();
  return b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
};
const meets = (a, b, pad = 0) => !!(a && b) && a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

function declutter(lab, labels, path, { width, height, legend }) {
  if (!labels.length || !boxOf(labels[0])) return;
  const leg = legend();
  const clashes = (l) => labels.some((o) => o !== l && meets(boxOf(l), boxOf(o)));
  const fits = (l) => {
    const b = boxOf(l);
    return !!b && b.x >= 2 && b.x + b.w <= width - 2 && b.y >= 2 && b.y + b.h <= height - 2 && !meets(b, leg, 2) && !labels.some((o) => o !== l && meets(b, boxOf(o), 2));
  };
  for (const key of ["cadiz", "malaga"]) {
    const l = labels.find((x) => x.key === key);
    if (l && clashes(l)) offshore(lab, l, path, fits);
  }
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const A = boxOf(labels[i]), B = boxOf(labels[j]);
        if (!meets(A, B)) continue;
        const [up, down] = A.y + A.h / 2 <= B.y + B.h / 2 ? [labels[i], labels[j]] : [labels[j], labels[i]];
        const over = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
        nudge(up, -(over / 2 + 1));
        nudge(down, over / 2 + 1);
        moved = true;
      }
    }
    if (!moved) break;
  }
}

function nudge(l, dy) {
  l.tx.attr("y", +l.tx.attr("y") + dy);
  if (l.leader) l.leader.attr("y1", +l.leader.attr("y1") + dy);
}

// The label out at sea ("Málaga −41,5"), with a line to the province; back
// where it was if no place fits.
function offshore(lab, l, path, fits) {
  const [[x0], [, y1]] = path.bounds(l.f);
  const [cx, cy] = path.centroid(l.f);
  const t = l.tx;
  const was = { x: t.attr("x"), y: t.attr("y"), anchor: t.attr("text-anchor"), kids: [...t.node().childNodes].map((n) => n.cloneNode(true)) };
  const nameClass = t.select("tspan").attr("class");
  const line = () => {
    t.selectAll("tspan").remove();
    t.append("tspan").attr("class", nameClass).text(l.name);
    t.append("tspan").attr("class", "pval").attr("dx", "0.3em").text(l.value);
  };
  const lines = (x) => {
    t.selectAll("tspan").remove();
    t.append("tspan").attr("class", nameClass).attr("x", x).attr("dy", "-0.2em").text(l.name);
    t.append("tspan").attr("class", "pval").attr("x", x).attr("dy", "1.15em").text(l.value);
  };
  const low = cy + (y1 - cy) * 0.35;
  const tries = l.key === "cadiz"
    ? [() => { line(); return [x0 - 5, low, "end"]; }, () => { lines(x0 - 5); return [x0 - 5, low, "end"]; }, () => { line(); return [cx, y1 + 13, "middle"]; }]
    : [() => { line(); return [cx - 8, y1 + 13, "start"]; }, () => { line(); return [cx + 8, y1 + 13, "end"]; }];
  for (const make of tries) {
    const [x, y, anchor] = make();
    t.attr("x", x).attr("y", y).attr("text-anchor", anchor);
    if (!fits(l)) continue;
    const b = t.node().getBBox();
    const ax = anchor === "end" ? b.x + b.width + 1 : anchor === "start" ? b.x + 8 : b.x + b.width / 2;
    const ay = anchor === "end" ? b.y + b.height / 2 : b.y;
    l.leader = lab.insert("line", "text").attr("class", "leader").attr("x1", ax).attr("y1", ay).attr("x2", cx).attr("y2", cy);
    return true;
  }
  t.attr("x", was.x).attr("y", was.y).attr("text-anchor", was.anchor);
  t.node().replaceChildren(...was.kids);
  return false;
}

// The colour domain of a series of maps: the 2nd to the 98th percentile of all
// the figures, so that one odd province in one wave does not wash out the rest;
// figures beyond it take the end colours and the legend says so.
export function mapDomain(all, mean) {
  const v = all.filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return [0, 1];
  const q = (p) => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
  let lo = q(0.02), hi = q(0.98);
  if (mean) { lo = Math.floor(lo * 10) / 10; hi = Math.ceil(hi * 10) / 10; } else { lo = Math.max(0, Math.floor(lo)); hi = Math.ceil(hi); }
  if (hi <= lo) hi = lo + (mean ? 0.1 : 1);
  const d = [lo, hi];
  d.clampedLo = v[0] < lo;
  d.clampedHi = v[v.length - 1] > hi;
  return d;
}
