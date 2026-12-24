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
import { jointFor } from "../lib/joint.js";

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

// Three figures in the hero card, each with where it stood a year before:
// who leads the vote (the joint index of both sources when there is one), how
// the president's management is rated, and the first problem.
async function heroStats(host) {
  const waves = waveIndex();
  const get = async (id) => { const ind = state.meta.indicators.find((i) => i.id === id); return ind ? { ind, data: await loadInd(id) } : null; };
  const [iv, gm, pr] = await Promise.all([get("intencion_voto"), get("gestion_moreno"), get("problema_andalucia")]);
  // One answer over time: the joint index, or the Barómetro.
  const line = (x, key) => {
    if (!x) return null;
    const j = (x.ind.sources || []).length > 1 ? jointFor(x.ind, x.data, key) : null;
    if (j) return { joint: true, pts: j.points.map((p) => ({ w: p.wave, date: p.date, v: p.v })) };
    const sr = x.data.series[(x.ind.series || [])[0].key] || {};
    const pts = Object.entries(sr).filter(([w, e]) => waves.get(w) && e && e.v && e.v[key]).map(([w, e]) => ({ w, date: waves.get(w).date, v: e.v[key][0], e })).sort((a, b) => a.date - b.date);
    return pts.length ? { joint: false, pts } : null;
  };
  const yearBefore = (pts) => {
    const last = pts[pts.length - 1];
    const target = +last.date - 365 * 864e5;
    const c = pts.filter((p) => +last.date - +p.date >= 240 * 864e5);
    return c.length ? c.reduce((b, p) => (Math.abs(p.date - target) < Math.abs(b.date - target) ? p : b)) : null;
  };
  const lab = (ind, k) => ((ind.categories || []).find((c) => c.key === k) || {}).label || k;
  const when = (l) => `${l.joint ? "Barómetro Andaluz y CIS juntos" : "Barómetro Andaluz"}, ${waves.get(l.pts[l.pts.length - 1].w).label}`;
  const rows = [];
  // The vote: the party with most of it now, among the parties of the last point.
  if (iv) {
    const cand = MAIN_PARTIES.map((k) => ({ k, l: line(iv, k) })).filter((x) => x.l);
    const lastDate = d3.max(cand, (x) => x.l.pts[x.l.pts.length - 1].date);
    const lead = cand.filter((x) => +x.l.pts[x.l.pts.length - 1].date === +lastDate).sort((a, b) => b.l.pts[b.l.pts.length - 1].v - a.l.pts[a.l.pts.length - 1].v)[0];
    if (lead) {
      const now = lead.l.pts[lead.l.pts.length - 1], before = yearBefore(lead.l.pts);
      rows.push({ label: "Intención de voto en Andalucía", value: `${lab(iv.ind, lead.k)} ${f1(now.v)}\u00a0%`, meta: `${when(lead.l)}${before ? ` · un año antes, ${f1(before.v)}\u00a0%` : ""}`, href: "#/indicadores/intencion_voto" });
    }
  }
  const g = line(gm, "saldo");
  if (g) {
    const now = g.pts[g.pts.length - 1], before = yearBefore(g.pts);
    const p = saldoParts(gm.ind, now.e), q = before ? saldoParts(gm.ind, before.e) : null;
    if (p) rows.push({ label: "Gestión de Juanma Moreno", value: `${f1(p.pos)}\u00a0% buena, ${f1(p.neg)}\u00a0% mala`, meta: `${when(g)}${q ? ` · un año antes, ${f1(q.pos)}\u00a0% y ${f1(q.neg)}\u00a0%` : ""}`, href: "#/indicadores/gestion_moreno" });
  }
  if (pr) {
    const skip = [...NEUTRAL, "ningun_problema"];
    const cand = (pr.ind.categories || []).filter((c) => !skip.includes(c.key)).map((c) => ({ k: c.key, l: line(pr, c.key) })).filter((x) => x.l);
    const lastDate = d3.max(cand, (x) => x.l.pts[x.l.pts.length - 1].date);
    const top = cand.filter((x) => +x.l.pts[x.l.pts.length - 1].date === +lastDate).sort((a, b) => b.l.pts[b.l.pts.length - 1].v - a.l.pts[a.l.pts.length - 1].v)[0];
    if (top) {
      const now = top.l.pts[top.l.pts.length - 1], before = yearBefore(top.l.pts);
      rows.push({ label: "Primer problema de Andalucía", value: `${lab(pr.ind, top.k)} ${f1(now.v)}\u00a0%`, meta: `${when(top.l)}${before ? ` · un año antes, ${f1(before.v)}\u00a0%` : ""}`, href: "#/indicadores/problema_andalucia" });
    }
  }
  host.replaceChildren(...rows.map((r) => el("a", { class: "hs-row", href: r.href }, el("span", { class: "hs-l", text: r.label }), el("b", { class: "hs-v", text: r.value }), el("span", { class: "hs-m", text: r.meta }))));
}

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
  const years = d3.timeYear.range(x.domain()[0], x.domain()[1]).filter((d, i) => i % 2 === 0);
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

export async function renderOverview(token) {
  setTitle("");
  const host = $("#overview");
  const meta = state.meta;
  const bars_ = barometers();
  const moversHost = el("section", { class: "block" });
  const bigHost = el("div", { class: "big-grid" }, BIG.map(() => el("article", { class: "big-card loading" })));
  const mapHost = el("section", { class: "block map-teaser" });
  const statsHost = el("div", { class: "hero-stats" });
  const strip = sourceStrip();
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
        el("p", { class: "eyebrow", text: "Datos hasta" }),
        el("p", { class: "big", text: strip.latest[0].label }),
        strip.svg,
        el("ul", { class: "src-latest" }, strip.rows.map((r) => {
          const w = r.list[r.list.length - 1];
          return el("li", {}, el("span", { class: `src-tag${r.key === "cis" ? " cis" : ""}`, text: r.key === "cis" ? "CIS" : "Barómetro Andaluz" }),
            el("span", { text: `${w.label} · ${fInt(w.n)} ${r.key === "cis" ? "entrevistados en Andalucía" : "entrevistas"} · campo ${fieldwork(w)}` }));
        })),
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
    heroStats(statsHost).catch((e) => console.error(e)),
  ]);
}
