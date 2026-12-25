// The front page's story: the biggest changes in what Andalusians think, one
// at a time, each a chart that draws itself (the trend of the surveys, each
// survey a faint dot), with Andalusia set against the rest of Spain where the
// CIS asks the same. The stories and their headlines come from the build
// (piensa_portada.json); a story whose checks fail is not there.
import { d3, el, cssVar, f1, f2 } from "./core.js";
import { trendAt } from "./joint.js";
import { showTip, hideTip } from "./tooltip.js";

const DAY = 864e5;
const STEP_MS = 12000;
const COL = { a: "--slot-1", r: "--slot-2", s1: "--slot-1", s3: "--slot-3", s4: "--slot-4" };
const colourOf = (c) => cssVar(COL[c] || "--slot-1");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// The trend of a line: a local linear regression of its surveys (nine months
// over decades, three months over a few years); a gap of two years cuts it.
function trendOf(points, long) {
  const P = points.map(([d, v, lo, hi]) => ({ date: new Date(`${d}T12:00:00`), v, se: hi > lo ? (hi - lo) / 3.92 : 1 }));
  const bw = long ? 270 : 75;
  const runs = [];
  let run = [];
  for (const p of P) {
    if (run.length && p.date - run[run.length - 1].date > 730 * DAY) { runs.push(run); run = []; }
    run.push(p);
  }
  if (run.length) runs.push(run);
  return { raw: P, runs: runs.map((r) => (r.length < 4 ? r.map((p) => ({ date: p.date, v: p.v })) : r.map((p) => ({ date: p.date, v: (trendAt(r, p.date, bw) || p).v })))) };
}

function drawChart(host, story, animate) {
  const width = Math.max(300, host.clientWidth || 700);
  const narrow = width < 560;
  const height = narrow ? 260 : 340;
  const lines = story.lines.map((l) => ({ ...l, colour: colourOf(l.colour) }));
  // Room at the right for the longest name.
  const m = { t: 14, r: narrow ? 12 : Math.min(230, 22 + 7.4 * d3.max(lines, (l) => l.label.length)), b: 30, l: 44 };
  const allRaw = lines.flatMap((l) => l.points);
  const dates = allRaw.map((p) => new Date(`${p[0]}T12:00:00`));
  const span = d3.extent(dates);
  const years = (span[1] - span[0]) / (365.25 * DAY);
  const long = years > 12;
  for (const l of lines) l.t = trendOf(l.points, long);
  const vals = lines.flatMap((l) => [...l.t.raw.map((p) => p.v), ...l.t.runs.flat().map((p) => p.v)]);
  const isMean = /media/i.test(story.unit || "");
  const signed = /saldo/i.test(story.unit || "");
  let lo = d3.min(vals), hi = d3.max(vals);
  if (!isMean && !signed) lo = 0;
  const pad = (hi - lo) * 0.08 || 1;
  const x = d3.scaleTime().domain(span).range([0, width - m.l - m.r]);
  const y = d3.scaleLinear().domain([signed ? Math.min(lo, 0) - pad : isMean ? lo - pad : 0, hi + pad]).nice().range([height - m.t - m.b, 0]);
  const iw = width - m.l - m.r, ih = height - m.t - m.b;
  const fmt = isMean ? f2 : signed ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : (v) => `${f1(v)} %`;
  const svg = d3.create("svg").attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height).attr("class", "story-chart")
    .attr("role", "img").attr("aria-label", `${story.title}. ${lines.map((l) => `${l.label}: ${fmt(l.t.runs.flat().slice(-1)[0].v)}`).join("; ")}`);
  const g = svg.append("g").attr("transform", `translate(${m.l},${m.t})`);
  g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(5)).join("line").attr("x1", 0).attr("x2", iw).attr("y1", (d) => y(d)).attr("y2", (d) => y(d));
  if (signed && y.domain()[0] < 0) g.append("line").attr("class", "zero").attr("x1", 0).attr("x2", iw).attr("y1", y(0)).attr("y2", y(0));
  const step = (narrow ? 2 : 1) * (years > 30 ? 10 : years > 15 ? 5 : years > 7 ? 2 : 1);
  const ticks = d3.timeYear.range(d3.timeYear.ceil(span[0]), span[1]).filter((d) => d.getFullYear() % step === 0);
  g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.timeFormat("%Y")).tickSizeOuter(0));
  g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5).tickSize(0).tickPadding(6).tickFormat(isMean ? f1 : signed ? (v) => `${v > 0 ? "+" : ""}${v}` : (v) => `${v} %`)).call((a) => a.select(".domain").remove());
  // Years without the question: said, not left blank.
  const allDates = [...new Set(lines.flatMap((l) => l.t.raw.map((p) => +p.date)))].sort((a, b) => a - b);
  for (let i = 1; i < allDates.length; i++) {
    if (allDates[i] - allDates[i - 1] < 3 * 365.25 * DAY) continue;
    const x0 = x(new Date(allDates[i - 1])) + 6, x1 = x(new Date(allDates[i])) - 6;
    if (x1 - x0 < 30) continue;
    g.append("rect").attr("class", "story-gap").attr("x", x0).attr("width", x1 - x0).attr("y", 0).attr("height", ih);
    g.append("text").attr("class", "story-gap-t").attr("x", (x0 + x1) / 2).attr("y", ih / 2).attr("text-anchor", "middle").text("sin datos comparables");
  }
  const dur = animate && !reduced() ? 1600 : 0;
  for (const l of lines) {
    const sg = g.append("g").attr("class", "story-line");
    sg.selectAll("circle").data(l.t.raw).join("circle").attr("cx", (p) => x(p.date)).attr("cy", (p) => y(p.v)).attr("r", long ? 1.8 : 3).attr("fill", l.colour)
      .attr("opacity", 0).transition().delay(dur * 0.6).duration(dur ? 600 : 0).attr("opacity", long ? 0.28 : 0.45);
    for (const r of l.t.runs) {
      if (r.length < 2) continue;
      const path = sg.append("path").attr("class", "story-trend").attr("d", d3.line().curve(d3.curveMonotoneX).x((p) => x(p.date)).y((p) => y(p.v))(r))
        .attr("stroke", l.colour).attr("stroke-dasharray", l.resto ? "7 5" : null);
      if (dur) {
        const len = path.node().getTotalLength ? path.node().getTotalLength() : 0;
        if (len && !l.resto) path.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len).transition().duration(dur).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0);
        else if (len) path.attr("opacity", 0).transition().duration(dur).attr("opacity", 1);
      }
    }
  }
  // The end of each line, named at the right edge.
  if (!narrow) {
    const ends = lines.map((l) => { const p = l.t.runs.flat().slice(-1)[0]; return { l, p, y0: y(p.v), y: y(p.v) }; }).sort((a, b) => a.y0 - b.y0);
    for (let i = 1; i < ends.length; i++) if (ends[i].y < ends[i - 1].y + 18) ends[i].y = ends[i - 1].y + 18;
    // Names only: the figures beside the chart are the ones to read.
    for (const e of ends) {
      const t = g.append("text").attr("class", "story-end").attr("x", iw + 10).attr("y", e.y).attr("dy", "0.35em").attr("opacity", 0).attr("fill", e.l.colour);
      t.append("tspan").attr("class", "val").text(e.l.label);
      t.transition().delay(dur).duration(dur ? 400 : 0).attr("opacity", 1);
    }
  }
  // Hover: each line's trend and the survey nearest in time.
  const cross = g.append("line").attr("class", "cross").attr("y1", 0).attr("y2", ih).attr("visibility", "hidden");
  g.append("rect").attr("width", iw).attr("height", ih).attr("fill", "transparent")
    .on("pointermove", (ev) => {
      const [px] = d3.pointer(ev);
      const t = x.invert(px);
      cross.attr("x1", px).attr("x2", px).attr("visibility", "visible");
      const rows = lines.map((l) => {
        const tr = l.t.runs.flat();
        if (!tr.length || t < tr[0].date - 200 * DAY || t > tr[tr.length - 1].date + 200 * DAY) return null;
        const p = tr[d3.minIndex(tr, (q) => Math.abs(q.date - t))];
        return { colour: l.colour, dashed: l.resto, value: fmt(p.v), label: l.label };
      }).filter(Boolean);
      showTip(ev.clientX, ev.clientY, d3.timeFormat("%B de %Y")(t), "Tendencia de las encuestas", rows.length ? rows : [{ colour: "transparent", value: "—", label: "Sin encuestas en esas fechas" }], null, px > iw * 0.55);
    })
    .on("pointerleave", () => { cross.attr("visibility", "hidden"); hideTip(); });
  host.replaceChildren(svg.node());
  return lines;
}

// The figures beside the chart: where each line is now and where it started.
function figures(story, lines) {
  const isMean = /media/i.test(story.unit || ""), signed = /saldo/i.test(story.unit || "");
  const fmt = isMean ? f2 : signed ? (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${f1(Math.abs(v))}` : (v) => `${f1(v)} %`;
  return el("div", { class: "story-figs" }, lines.map((l) => {
    // The build's figures (the last surveys pooled, and the first ones); the
    // trend's ends only if the build has none.
    const tr = l.t.runs.flat();
    const f = l.fig || { now: tr[tr.length - 1].v, now_when: String(tr[tr.length - 1].date.getFullYear()), then: tr[0].v, then_when: String(tr[0].date.getFullYear()) };
    return el("div", { class: "story-fig" },
      el("span", { class: "sf-label" }, el("span", { class: l.resto ? "sf-sw dashed" : "sf-sw", style: `--c:${l.colour}` }), l.label),
      el("strong", { class: "sf-now", style: `color:${l.colour}`, text: fmt(f.now) }),
      f.then != null ? el("span", { class: "sf-then", text: `${fmt(f.then)} en ${f.then_when}` }) : null);
  }));
}

export function storyBlock(host, stories) {
  if (!stories || !stories.length) { host.remove(); return; }
  let i = 0, timer = null, playing = !reduced();
  const text = el("div", { class: "story-text" });
  const chart = el("div", { class: "story-chart-host" });
  const bar = el("div", { class: "story-progress" }, el("span"));
  const pills = el("div", { class: "story-steps", role: "tablist", "aria-label": "Historias" }, stories.map((s, k) =>
    el("button", { type: "button", role: "tab", class: "story-step", "aria-selected": k === 0 ? "true" : "false", onclick: () => { go(k); stop(); }, text: s.kicker.replace(/,.*$/, "") })));
  const playBtn = el("button", { type: "button", class: "story-play", "aria-label": "Pausar", onclick: () => (playing ? stop() : start()) });
  const prev = el("button", { type: "button", class: "story-nav", "aria-label": "Anterior", text: "‹", onclick: () => { go((i - 1 + stories.length) % stories.length); stop(); } });
  const next = el("button", { type: "button", class: "story-nav", "aria-label": "Siguiente", text: "›", onclick: () => { go((i + 1) % stories.length); stop(); } });
  host.replaceChildren(el("div", { class: "story" }, el("div", { class: "story-grid" }, text, chart), el("div", { class: "story-controls" }, prev, pills, next, playBtn), bar));
  const show = (animate) => {
    const s = stories[i];
    const lines = drawChart(chart, s, animate);
    text.replaceChildren(
      el("p", { class: "eyebrow story-kicker", text: s.kicker }),
      el("h2", { class: "story-title", text: s.title }),
      el("p", { class: "story-lede", text: s.text }),
      figures(s, lines),
      el("p", { class: "story-unit", text: `${s.unit}. En grande, la media de las últimas encuestas; la línea, su tendencia.` }),
      el("a", { class: "story-more", href: `#/indicadores/${s.item}`, text: "Ver la serie completa" }));
    [...pills.children].forEach((b, k) => b.setAttribute("aria-selected", k === i ? "true" : "false"));
    const span = bar.firstChild;
    span.style.transition = "none";
    span.style.width = "0";
    if (playing) requestAnimationFrame(() => { span.style.transition = `width ${STEP_MS}ms linear`; span.style.width = "100%"; });
  };
  const go = (k) => { i = k; show(true); if (playing) { clearTimeout(timer); timer = setTimeout(tick, STEP_MS); } };
  const tick = () => go((i + 1) % stories.length);
  const start = () => { playing = true; playBtn.textContent = "❚❚"; playBtn.setAttribute("aria-label", "Pausar"); clearTimeout(timer); timer = setTimeout(tick, STEP_MS); show(false); };
  const stop = () => { playing = false; playBtn.textContent = "▶"; playBtn.setAttribute("aria-label", "Seguir"); clearTimeout(timer); const span = bar.firstChild; span.style.transition = "none"; span.style.width = "0"; };
  host.addEventListener("pointerenter", () => { if (playing) { clearTimeout(timer); bar.firstChild.style.transition = "none"; } });
  host.addEventListener("pointerleave", () => { if (playing) { timer = setTimeout(tick, STEP_MS / 2); } });
  // Leaving the page stops the timer.
  const watch = setInterval(() => { if (!document.body.contains(host)) { clearTimeout(timer); clearInterval(watch); } }, 2000);
  playBtn.textContent = playing ? "❚❚" : "▶";
  show(true);
  if (playing) timer = setTimeout(tick, STEP_MS);
}
