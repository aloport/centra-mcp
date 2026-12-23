// Charts that explain the comparisons of the last wave: one square per
// comparison, the reasons for leaving some out, the usual wave-to-wave noise,
// every compared figure with its interval, and the series behind each change
// that passes the test.
import { d3, el, cssVar, f1, f2, fInt, fSigned0, fSigned1, fSigned2, waveIndex, waveMonth, loadInd, getJSON } from "./core.js";
import { showTip, hideTip } from "./tooltip.js";

export const isSig = (c) => c.kept && c.q_bh != null && c.q_bh < 0.05;
export const fateOf = (c) => (!c.kept ? "out" : isSig(c) ? "sig" : "kept");
const FATE_LABEL = { sig: "Supera la prueba", kept: "Comparada: dentro de la variación habitual", out: "Excluida de antemano" };
const unitFmt = (c) => (c.mean ? f2 : (v) => `${f1(v)} %`);
const signFmt = (c) => (c.mean ? fSigned2 : fSigned1);
const lo = (c) => c.lo_noise ?? c.lo, hi = (c) => c.hi_noise ?? c.hi;
const prevLabel = (c) => { const w = waveIndex().get(c.prev); return w ? waveMonth(w) : c.prev; };
const cap = (s) => (s ? `${s[0].toUpperCase()}${s.slice(1)}` : s);

function tipFor(ev, c) {
  const f = unitFmt(c), sf = signFmt(c);
  showTip(ev.clientX, ev.clientY, c.label, c.title, [
    { colour: "transparent", value: `${f(c.before)} → ${f(c.now)}`, label: `frente a ${prevLabel(c)}` },
    { colour: "transparent", value: sf(c.diff), label: c.mean ? "puntos de nota" : "puntos",
      ci: c.kept ? `IC 95 % con la variación habitual: ${sf(lo(c))} a ${sf(hi(c))}` : null },
  ], c.kept ? FATE_LABEL[fateOf(c)] : `Excluida: ${c.reason}`);
}

// One square per possible comparison, grouped by what happened to it.
export function waffle(host, comps, { link }) {
  const reasonRank = new Map([...d3.rollup(comps.filter((c) => !c.kept), (v) => v.length, (c) => c.reason)].sort((a, b) => b[1] - a[1]).map(([r], i) => [r, i]));
  const rank = { sig: 0, kept: 1, out: 2 };
  const list = comps.slice().sort((a, b) => rank[fateOf(a)] - rank[fateOf(b)]
    || (reasonRank.get(a.reason) ?? -1) - (reasonRank.get(b.reason) ?? -1) || a.title.localeCompare(b.title));
  const width = Math.max(280, host.clientWidth || 900);
  const s = width < 640 ? 12 : 15, gap = 3;
  const cols = Math.floor((width + gap) / (s + gap));
  const rows = Math.ceil(list.length / cols);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${rows * (s + gap)}`).attr("width", width).attr("height", rows * (s + gap))
    .attr("role", "img").attr("aria-label", `${list.length} comparaciones: ${list.filter((c) => fateOf(c) === "sig").length} superan la prueba, ${list.filter((c) => fateOf(c) === "kept").length} quedan dentro de la variación habitual y ${list.filter((c) => !c.kept).length} se excluyeron de antemano`);
  svg.selectAll("rect").data(list).join("rect")
    .attr("class", (c) => `w-cell w-${fateOf(c)}`)
    .attr("x", (_, i) => (i % cols) * (s + gap)).attr("y", (_, i) => Math.floor(i / cols) * (s + gap))
    .attr("width", s).attr("height", s).attr("rx", 2.5)
    .on("pointermove", (ev, c) => tipFor(ev, c)).on("pointerleave", hideTip)
    .on("click", (_, c) => { if (c.kept) location.hash = link(c); });
  const counts = d3.rollup(list, (v) => v.length, fateOf);
  const chart = el("div", { class: "chart waffle" });
  chart.append(svg.node());
  host.replaceChildren(chart,
    el("ul", { class: "w-legend" }, ["sig", "kept", "out"].map((k) => el("li", {},
      el("span", { class: `w-sw w-${k}` }), el("strong", { text: fInt(counts.get(k) || 0) }), ` ${FATE_LABEL[k].toLowerCase()}`))));
}

// Why comparisons were left out, as bars; each bar names its questions on hover.
export function reasonBars(host, excluded) {
  const groups = [...d3.group(excluded, (c) => c.reason)].sort((a, b) => b[1].length - a[1].length);
  const max = d3.max(groups, (g) => g[1].length) || 1;
  host.replaceChildren(el("div", { class: "reason-bars", role: "list" }, groups.map(([reason, items]) => {
    const titles = [...new Set(items.map((c) => c.title))];
    const row = el("div", { class: "rb-row", role: "listitem", tabindex: "0", "aria-label": `${cap(reason)}: ${items.length}. ${titles.join("; ")}` },
      el("span", { class: "rb-label", text: cap(reason) }),
      el("span", { class: "rb-track" }, el("span", { class: "rb-bar", style: `width:${(100 * items.length / max).toFixed(1)}%` })),
      el("span", { class: "rb-n", text: fInt(items.length) }));
    const show = (ev) => {
      const r = row.getBoundingClientRect();
      showTip(ev.clientX ?? r.right, ev.clientY ?? r.top, cap(reason), `${fInt(items.length)} comparaciones de ${fInt(titles.length)} ${titles.length === 1 ? "pregunta" : "preguntas"}`,
        titles.slice(0, 8).map((t) => ({ colour: "transparent", value: "", label: t })), titles.length > 8 ? `y ${titles.length - 8} más` : "");
    };
    row.addEventListener("pointermove", show); row.addEventListener("pointerleave", hideTip);
    row.addEventListener("focus", show); row.addEventListener("blur", hideTip);
    return row;
  })));
}

// The distribution of z = change / sampling error in consecutive waves of the
// same firm, against what sampling alone would give (N(0,1)) and against the
// usual variation (N(0, factor²)).
export function noiseHistogram(host, noise, { height = 300 } = {}) {
  const h = noise && noise.hist;
  if (!h || !h.counts) { host.remove(); return; }
  const width = Math.max(300, host.clientWidth || 800);
  const narrow = width < 640;
  const m = { t: 18, r: narrow ? 10 : 24, b: 36, l: narrow ? 34 : 46 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const bins = h.counts.map((n, i) => ({ x0: h.from + i * h.width, x1: h.from + (i + 1) * h.width, n }));
  const x = d3.scaleLinear().domain([h.from, h.from + h.counts.length * h.width]).range([0, iw]);
  const dens = (z, sd) => (noise.n * h.width * Math.exp(-0.5 * (z / sd) ** 2)) / (sd * Math.sqrt(2 * Math.PI));
  const peak = Math.max(dens(0, 1), d3.max(bins, (b) => b.n));
  const y = d3.scaleLinear().domain([0, peak * 1.05]).nice().range([ih, 0]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `Distribución de ${fInt(noise.n)} cambios entre oleadas consecutivas, medidos en errores de muestreo: su dispersión es ${f1(noise.factor)} veces la del muestreo`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  g.append("rect").attr("class", "nh-band").attr("x", x(-1.96)).attr("width", x(1.96) - x(-1.96)).attr("y", 0).attr("height", ih);
  g.append("g").selectAll("rect").data(bins).join("rect").attr("class", "nh-bar")
    .attr("x", (b) => x(b.x0) + 0.5).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 1)).attr("y", (b) => y(b.n)).attr("height", (b) => ih - y(b.n))
    .on("pointermove", (ev, b) => showTip(ev.clientX, ev.clientY, `${fInt(b.n)} cambios`, `entre ${f1(b.x0)} y ${f1(b.x1)} errores de muestreo`, [], ""))
    .on("pointerleave", hideTip);
  const zs = d3.range(h.from, h.from + h.counts.length * h.width + 0.001, 0.05);
  const line = (sd) => d3.line().x((z) => x(z)).y((z) => y(dens(z, sd))).curve(d3.curveBasis)(zs);
  g.append("path").attr("class", "nh-curve sampling").attr("d", line(1));
  g.append("path").attr("class", "nh-curve noise").attr("d", line(noise.factor));
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(narrow ? 5 : 10).tickFormat((d) => (d > 0 ? `+${d}` : `${d}`.replace("-", "−"))).tickSizeOuter(0));
  g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5).tickFormat(fInt).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
  g.append("text").attr("class", "unit").attr("x", iw / 2).attr("y", ih + 30).attr("text-anchor", "middle").text("Cambio entre oleadas, en errores de muestreo");
  const lab = (zx, sd, text, cls, anchor) => g.append("text").attr("class", `nh-label ${cls}`).attr("x", x(zx)).attr("y", y(dens(zx, sd)) - 6).attr("text-anchor", anchor).text(text);
  lab(0.55, 1, narrow ? "Solo muestreo" : "Si solo hubiera error de muestreo", "sampling", "start");
  lab(narrow ? 2.6 : 4.2, noise.factor, narrow ? `Observado: ×${f1(noise.factor)}` : `Lo que se observa: ${f1(noise.factor)} veces más ancho`, "noise", "start");
  g.append("text").attr("class", "nh-label band").attr("x", x(1.96) + 5).attr("y", 12).attr("text-anchor", "start").text(narrow ? "±1,96" : "±1,96: margen del muestreo");
  const chart = el("div", { class: "chart noise-hist" });
  chart.append(svg.node());
  const out = (h.below || 0) + (h.above || 0);
  host.replaceChildren(chart, el("p", { class: "hint", text: `Cada barra cuenta cambios entre dos Barómetros seguidos de la misma empresa, con la misma pregunta, divididos por su error de muestreo (${fInt(noise.n)} cambios). La banda marca ±1,96: si solo hubiera error de muestreo, el 95 % caería dentro; cae fuera el ${f1(100 * noise.beyond)} %.${out ? ` Otros ${fInt(out)} cambios quedan más allá de ±10.` : ""}` }));
}

// Every compared figure: its change, the interval with the usual noise (thin)
// and with sampling error alone (thick); the ones that pass the test in colour.
export function forest(host, items, { link, mean = false }) {
  if (!items.length) { host.remove(); return; }
  const list = items.slice().sort((a, b) => b.diff - a.diff);
  const width = Math.max(300, host.clientWidth || 900);
  const narrow = width < 640;
  const labelW = narrow ? Math.round(width * 0.46) : Math.min(380, Math.round(width * 0.38));
  const m = { t: 44, r: narrow ? 46 : 64, b: 30, l: labelW };
  const rowH = 21, ih = list.length * rowH, height = ih + m.t + (list.length > 12 ? m.b : 8), iw = width - m.l - m.r;
  const span = Math.max(mean ? 0.5 : 5, d3.max(list, (c) => Math.max(Math.abs(lo(c)), Math.abs(hi(c)))));
  const x = d3.scaleLinear().domain([-span, span]).nice().range([0, iw]);
  const sf = mean ? fSigned2 : fSigned1;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height)
    .attr("role", "img").attr("aria-label", `${list.length} cambios ${mean ? "en notas medias" : "en porcentajes"}, ordenados de mayor subida a mayor bajada`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  const ticks = x.ticks(narrow ? 3 : 8);
  const tf = mean ? fSigned2 : fSigned0;
  g.append("g").attr("class", "grid").selectAll("line").data(ticks).join("line").attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", -4).attr("y2", ih);
  for (const [yy, cls] of (list.length > 12 ? [[-6, "axis x top"], [ih, "axis x"]] : [[-6, "axis x top"]])) {
    const a = g.append("g").attr("class", cls).attr("transform", `translate(0,${yy})`)
      .call((cls.includes("top") ? d3.axisTop(x) : d3.axisBottom(x)).tickValues(ticks).tickFormat((d) => (d === 0 ? "0" : tf(d))).tickSizeOuter(0));
    a.select(".domain").remove();
  }
  g.append("line").attr("class", "zero").attr("x1", x(0)).attr("x2", x(0)).attr("y1", -4).attr("y2", ih);
  const chars = Math.floor((labelW - 12) / (narrow ? 6.1 : 6.5));
  const short = (t) => (t.length > chars ? `${t.slice(0, chars - 1)}…` : t);
  const row = g.selectAll("g.fr").data(list).join("g").attr("class", (c) => `fr${isSig(c) ? " sig" : ""}`)
    .attr("transform", (_, i) => `translate(0,${i * rowH + rowH / 2})`).attr("tabindex", 0)
    .attr("aria-label", (c) => `${c.label}, ${c.title}: ${sf(c.diff)}${isSig(c) ? ", supera la prueba" : ""}`)
    .on("pointermove", (ev, c) => tipFor(ev, c)).on("pointerleave", hideTip)
    .on("focus", function (ev, c) { const r = this.getBoundingClientRect(); tipFor({ clientX: r.left + m.l, clientY: r.top }, c); }).on("blur", hideTip)
    .on("click", (_, c) => { location.hash = link(c); })
    .on("keydown", (ev, c) => { if (ev.key === "Enter") location.hash = link(c); });
  row.append("rect").attr("class", "hit").attr("x", -m.l).attr("y", -rowH / 2).attr("width", width).attr("height", rowH);
  row.append("text").attr("class", "fr-label").attr("x", -10).attr("dy", "0.35em").attr("text-anchor", "end")
    .text((c) => short(narrow ? c.label : `${c.label} · ${c.title}`));
  row.append("line").attr("class", "fr-ci noise").attr("x1", (c) => x(lo(c))).attr("x2", (c) => x(hi(c)));
  row.append("line").attr("class", "fr-ci sampling").attr("x1", (c) => x(c.lo)).attr("x2", (c) => x(c.hi));
  row.append("circle").attr("class", "fr-dot").attr("cx", (c) => x(c.diff)).attr("r", 4.2);
  row.append("text").attr("class", "fr-val").attr("x", iw + 8).attr("dy", "0.35em").text((c) => sf(c.diff));
  g.append("text").attr("class", "unit").attr("x", x(0)).attr("y", -32).attr("text-anchor", "middle").text(mean ? "Cambio en la nota media (escala de 1 a 10)" : "Cambio en puntos porcentuales");
  const chart = el("div", { class: "chart forest" });
  chart.append(svg.node());
  host.replaceChildren(chart);
}

// One card per change that passes the test, with the whole series behind it.
export async function changeCards(host, items, { link, latest = "la última oleada" }) {
  const waves = waveIndex();
  host.replaceChildren(...items.map((c) => el("article", { class: "chg-card loading" })));
  await Promise.all(items.map(async (c, k) => {
    const card = host.children[k];
    const d = await loadInd(c.indicator).catch(() => null);
    const s = d && d.series && d.series[c.series];
    const pts = s ? Object.entries(s).map(([id, e]) => ({ w: waves.get(id), id, e: e && e.v && e.v[c.key] })).filter((p) => p.w && p.e && p.w.series === "barometro")
      .map((p) => ({ id: p.id, date: p.w.date, label: p.w.label, v: p.e[0], lo: p.e[1], hi: p.e[2] })).sort((a, b) => a.date - b.date) : [];
    const f = unitFmt(c), sf = signFmt(c);
    card.classList.remove("loading");
    card.replaceChildren(
      el("div", { class: "chg-head" },
        el("div", {}, el("p", { class: "eyebrow", text: c.title }), el("h3", {}, el("a", { href: link(c), text: c.label }))),
        el("div", { class: "chg-big" }, el("strong", { text: sf(c.diff) }), el("span", { text: c.mean ? "puntos de nota" : "puntos" }))),
      el("p", { class: "chg-vals" }, `${f(c.before)} en ${prevLabel(c)} → `, el("strong", { text: f(c.now) }), ` en ${latest}`),
      spark(pts, c, Math.max(280, Math.min(900, host.clientWidth - 44))),
      el("p", { class: "hint", text: `Intervalo del 95 % del cambio con la variación habitual entre oleadas: ${sf(lo(c))} a ${sf(hi(c))}; solo con el error de muestreo: ${sf(c.lo)} a ${sf(c.hi)}.${c.checked ? " Las dos cifras coinciden con las tablas publicadas por el CENTRA." : ""}` }));
  }));
}

function spark(pts, c, width = 640) {
  const box = el("div", { class: "chart spark" });
  if (pts.length < 2) return box;
  const height = width < 500 ? 150 : 180, m = { t: 14, r: 58, b: 24, l: 34 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const x = d3.scaleTime().domain(d3.extent(pts, (p) => p.date)).range([0, iw]);
  const y = d3.scaleLinear().domain([Math.min(0, d3.min(pts, (p) => p.lo)), d3.max(pts, (p) => p.hi) * 1.08]).nice().range([ih, 0]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `${c.label}: serie de ${pts.length} oleadas, de ${unitFmt(c)(pts[0].v)} a ${unitFmt(c)(pts[pts.length - 1].v)}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(4)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(width < 500 ? 2 : 1)).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
  g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(4).tickFormat((v) => (c.mean ? f1(v) : `${v}`)).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
  g.append("path").attr("class", "sp-band").attr("d", d3.area().x((p) => x(p.date)).y0((p) => y(p.lo)).y1((p) => y(p.hi))(pts));
  g.append("path").attr("class", "sp-line").attr("d", d3.line().x((p) => x(p.date)).y((p) => y(p.v))(pts));
  const key = new Set([c.prev, pts[pts.length - 1].id]);
  g.selectAll("circle").data(pts).join("circle").attr("class", (p) => `sp-pt${key.has(p.id) ? " key" : ""}`).attr("cx", (p) => x(p.date)).attr("cy", (p) => y(p.v)).attr("r", (p) => (key.has(p.id) ? 5 : 2.6))
    .on("pointermove", (ev, p) => showTip(ev.clientX, ev.clientY, c.label, `Barómetro de ${p.label}`, [{ colour: "transparent", value: unitFmt(c)(p.v), label: "", ci: `IC 95 %: ${unitFmt(c)(p.lo)} a ${unitFmt(c)(p.hi)}` }]))
    .on("pointerleave", hideTip);
  const last = pts[pts.length - 1];
  g.append("text").attr("class", "sp-end").attr("x", x(last.date) + 9).attr("y", y(last.v)).attr("dy", "0.35em").text(unitFmt(c)(last.v));
  box.append(svg.node());
  return box;
}

// The share of university graduates in each Barómetro sample, coloured by the
// fieldwork firm: the firms recruit samples of different composition.
export const firmKey = (f) => String(f || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z]+/g, "-");
export async function firmEducation(host, { key = "superiores", label = "estudios universitarios" } = {}) {
  const d = await loadInd("desg_estudios").catch(() => null);
  const s = d && d.series && d.series.main;
  if (!s) { host.remove(); return; }
  const waves = waveIndex();
  const pts = Object.entries(s).map(([id, e]) => ({ w: waves.get(id), e: e && e.v && e.v[key] }))
    .filter((p) => p.w && p.e && p.w.series === "barometro").map((p) => ({ w: p.w, v: p.e[0], lo: p.e[1], hi: p.e[2] })).sort((a, b) => a.w.date - b.w.date);
  if (pts.length < 3) { host.remove(); return; }
  const width = Math.max(300, host.clientWidth || 800), height = 260;
  const m = { t: 14, r: 14, b: 28, l: 40 };
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const x = d3.scaleTime().domain(d3.extent(pts, (p) => p.w.date)).range([8, iw - 8]);
  const y = d3.scaleLinear().domain([Math.min(15, d3.min(pts, (p) => p.lo) - 3), d3.max(pts, (p) => p.hi) + 3]).nice().range([ih, 0]);
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img")
    .attr("aria-label", `Porcentaje de entrevistados con ${label} en cada Barómetro, por empresa de campo`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (v) => y(v)).attr("y2", (v) => y(v));
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(1)).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
  g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5).tickFormat((v) => `${v} %`).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
  const row = g.selectAll("g.fe").data(pts).join("g").attr("class", (p) => `fe firm-${firmKey(p.w.firm)}`).attr("transform", (p) => `translate(${x(p.w.date)},0)`)
    .on("pointermove", (ev, p) => showTip(ev.clientX, ev.clientY, `Barómetro de ${p.w.label}`, `Empresa de campo: ${p.w.firm || "sin dato"}`,
      [{ colour: "transparent", value: `${f1(p.v)} %`, label: `con ${label}`, ci: `IC 95 %: ${f1(p.lo)} a ${f1(p.hi)}` }]))
    .on("pointerleave", hideTip);
  row.append("line").attr("class", "fe-ci").attr("y1", (p) => y(p.lo)).attr("y2", (p) => y(p.hi));
  row.append("circle").attr("class", "fe-dot").attr("cy", (p) => y(p.v)).attr("r", 5.5);
  const chart = el("div", { class: "chart firm-edu" });
  chart.append(svg.node());
  const firms = [...new Set(pts.map((p) => p.w.firm).filter(Boolean))];
  host.replaceChildren(el("p", { class: "fig-title", text: `Entrevistados con ${label} en cada Barómetro, por empresa de campo` }), chart,
    el("p", { class: "firm-legend" }, firms.map((f) => el("span", { class: "firm-item" }, el("span", { class: `firm-sw firm-${firmKey(f)}` }), f))));
}

const PROVINCES = [["almeria", "Almería"], ["cadiz", "Cádiz"], ["cordoba", "Córdoba"], ["granada", "Granada"], ["huelva", "Huelva"], ["jaen", "Jaén"], ["malaga", "Málaga"], ["sevilla", "Sevilla"]];

// Interviews per province and wave, and the mean ideology of each province:
// Almería against the rest, coloured by fieldwork firm.
export async function provinceCharts(nHost, almHost) {
  const d = await getJSON("data/ind/ideologia_media.by.json").catch(() => null);
  const s = d && d.series && d.series.main;
  if (!s) { nHost.remove(); almHost.remove(); return; }
  const waves = waveIndex();
  const ws = Object.keys(s).map((id) => waves.get(id)).filter((w) => w && w.series === "barometro" && s[w.id].desg_provincia).sort((a, b) => a.date - b.date);
  const cell = (w, p) => (s[w.id].desg_provincia || {})[p];
  // Heatmap of interviews.
  {
    const width = Math.max(300, nHost.clientWidth || 800);
    const m = { t: 30, r: 6, b: 6, l: 74 };
    const cw = (width - m.l - m.r) / ws.length, ch = 22, height = m.t + m.b + PROVINCES.length * ch;
    const ns = ws.flatMap((w) => PROVINCES.map(([p]) => (cell(w, p) || {}).n).filter(Boolean));
    const col = d3.scaleSequential(d3.interpolateRgb(cssVar("--chip") || "#f4eee2", cssVar("--azulejo") || "#1f4e8c")).domain([0, d3.max(ns)]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img")
      .attr("aria-label", `Entrevistas por provincia y oleada: entre ${fInt(d3.min(ns))} y ${fInt(d3.max(ns))}`);
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    const years = ws.filter((w, i) => i === 0 || w.date.getFullYear() !== ws[i - 1].date.getFullYear());
    g.selectAll("text.yr").data(years).join("text").attr("class", "hm-yr").attr("x", (w) => ws.indexOf(w) * cw + 2).attr("y", -10).text((w) => w.date.getFullYear());
    PROVINCES.forEach(([p, name], r) => {
      g.append("text").attr("class", "hm-row").attr("x", -8).attr("y", r * ch + ch / 2).attr("dy", "0.35em").attr("text-anchor", "end").text(name);
      ws.forEach((w, i) => {
        const c = cell(w, p);
        if (!c || !c.n) return;
        const rect = g.append("rect").attr("class", "hm-cell").attr("x", i * cw + 1).attr("y", r * ch + 1).attr("width", Math.max(1, cw - 2)).attr("height", ch - 2).attr("rx", 2).attr("fill", col(c.n));
        rect.on("pointermove", (ev) => showTip(ev.clientX, ev.clientY, name, `Barómetro de ${w.label}`, [{ colour: "transparent", value: fInt(c.n), label: "entrevistas" }])).on("pointerleave", hideTip);
        if (cw >= 27) g.append("text").attr("class", `hm-val${c.n > d3.max(ns) * 0.55 ? " dark" : ""}`).attr("x", i * cw + cw / 2).attr("y", r * ch + ch / 2).attr("dy", "0.35em").attr("text-anchor", "middle").text(c.n);
      });
    });
    const chart = el("div", { class: "chart heatmap" });
    chart.append(svg.node());
    nHost.replaceChildren(el("p", { class: "fig-title", text: "Entrevistas por provincia en cada Barómetro" }), chart);
  }
  // Almería against the other provinces.
  {
    const width = Math.max(300, almHost.clientWidth || 800), height = 250;
    const m = { t: 14, r: 14, b: 28, l: 40 };
    const iw = width - m.l - m.r, ih = height - m.t - m.b;
    const all = ws.flatMap((w) => PROVINCES.map(([p]) => ({ w, p, c: cell(w, p) })).filter((o) => o.c && o.c.v && o.c.v.mean));
    const x = d3.scaleTime().domain(d3.extent(ws, (w) => w.date)).range([8, iw - 8]);
    const y = d3.scaleLinear().domain([d3.min(all, (o) => o.c.v.mean[1]) - 0.1, d3.max(all, (o) => o.c.v.mean[2]) + 0.1]).nice().range([ih, 0]);
    const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("role", "img")
      .attr("aria-label", "Autoubicación ideológica media de Almería en cada Barómetro, frente a las demás provincias");
    const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
    g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (v) => y(v)).attr("y2", (v) => y(v));
    g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(1)).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
    g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5).tickFormat(f1).tickSizeOuter(0)).call((a) => a.select(".domain").remove());
    g.selectAll("circle.other").data(all.filter((o) => o.p !== "almeria")).join("circle").attr("class", "pv-other").attr("cx", (o) => x(o.w.date)).attr("cy", (o) => y(o.c.v.mean[0])).attr("r", 2.6);
    const alm = all.filter((o) => o.p === "almeria");
    const row = g.selectAll("g.fe").data(alm).join("g").attr("class", (o) => `fe firm-${firmKey(o.w.firm)}`).attr("transform", (o) => `translate(${x(o.w.date)},0)`)
      .on("pointermove", (ev, o) => showTip(ev.clientX, ev.clientY, `Almería, Barómetro de ${o.w.label}`, `Empresa de campo: ${o.w.firm || "sin dato"} · ${fInt(o.c.n)} entrevistas`,
        [{ colour: "transparent", value: f2(o.c.v.mean[0]), label: "autoubicación media (1-10)", ci: `IC 95 %: ${f2(o.c.v.mean[1])} a ${f2(o.c.v.mean[2])}` }]))
      .on("pointerleave", hideTip);
    row.append("line").attr("class", "fe-ci").attr("y1", (o) => y(o.c.v.mean[1])).attr("y2", (o) => y(o.c.v.mean[2]));
    row.append("circle").attr("class", "fe-dot").attr("cy", (o) => y(o.c.v.mean[0])).attr("r", 5.5);
    const chart = el("div", { class: "chart firm-edu" });
    chart.append(svg.node());
    const firms = [...new Set(alm.map((o) => o.w.firm).filter(Boolean))];
    almHost.replaceChildren(el("p", { class: "fig-title", text: "Autoubicación ideológica media de Almería (1 izquierda, 10 derecha), por empresa de campo; en gris, las otras siete provincias" }), chart,
      el("p", { class: "firm-legend" }, firms.map((f) => el("span", { class: "firm-item" }, el("span", { class: `firm-sw firm-${firmKey(f)}` }), f)), el("span", { class: "firm-item" }, el("span", { class: "pv-sw" }), "Otras provincias")));
  }
}
