// Pulso Andaluz: the dashboard.
// Reads data/meta.json and, on demand, data/ind/<id>.json and data/explorer/<id>.json,
// all built by dashboard/build.R from the CENTRA's microdata with centramcp, and
// the static assets in assets/ (provinces, election dates).
import { applyThemes, applySources } from "./lib/themes-def.js";
import { $, $$, el, state, arr, getJSON, loadAssets, fInt } from "./lib/core.js";
import { hideTip } from "./lib/tooltip.js";
import { setupPalette, openPalette } from "./lib/palette.js";
import { renderOverview } from "./views/overview.js";
import { renderIndicator } from "./views/indicator.js";
import { renderExplorer, explorerList, renderCoverage } from "./views/explorer.js";
import { renderWaves } from "./views/waves.js";
import { renderMethod } from "./views/method.js";
import { renderChanges } from "./views/changes.js";
import { renderThemes } from "./views/themes.js";
import { renderPiensa } from "./views/piensa.js";
import { renderProvinces } from "./views/provinces.js";
import { renderProfiles } from "./views/profiles.js";

const VIEWS = ["portada", "piensa", "temas", "territorio", "perfiles", "indicadores", "cambios", "explorador", "cobertura", "oleadas", "metodo"];

let lastPath = null;
async function route() {
  hideTip();
  // The control that had focus, to give it back after the page is redrawn.
  const focusKey = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.focus : null;
  const fromList = document.activeElement && document.activeElement.closest && document.activeElement.closest("#ind-list, #exp-list");
  // A token per route: a render that finishes after the user has moved on
  // does not write into the page.
  const token = ++state.routeToken;
  document.body.removeAttribute("data-rendered");
  const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
  let [view = "portada", id] = path.split("/");
  // Old addresses: #/provincias is now #/territorio.
  if (view === "provincias") {
    view = "territorio";
    history.replaceState(null, "", `#/territorio${id ? `/${id}` : ""}${query ? `?${query}` : ""}`);
  }
  if (!view || !VIEWS.includes(view)) view = "portada";
  const params = new URLSearchParams(query || "");
  // The page at another address may name a section as it was (view-provincias).
  const OLD_IDS = { territorio: "view-provincias" };
  // A section the page does not have yet (an older copy of the page): made here.
  if (!document.getElementById(`view-${view}`) && !(OLD_IDS[view] && document.getElementById(OLD_IDS[view])) && $("#main")) {
    $("#main").append(el("section", { id: `view-${view}`, class: "view view-wide", hidden: true }, el("div", { id: view })));
  }
  const sectionId = document.getElementById(`view-${view}`) ? `view-${view}` : OLD_IDS[view] || `view-${view}`;
  for (const s of $$(".view")) s.hidden = s.id !== sectionId;
  // An indicator lives inside a topic: the "Temas" tab stays lit.
  const tab = view === "indicadores" ? "temas" : view;
  for (const a of $$(".tabs a")) {
    if (a.dataset.view === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  const err = $("#load-error");
  if (err) err.remove();
  try {
    if (view === "portada") await renderOverview(token);
    else if (view === "piensa") await renderPiensa(token);
    else if (view === "temas") await renderThemes(id, token);
    else if (view === "territorio") await renderProvinces(id, params, token);
    else if (view === "perfiles") await renderProfiles(params, token);
    else if (view === "indicadores") await renderIndicator(id, params, token);
    else if (view === "cambios") await renderChanges(token);
    else if (view === "explorador") await renderExplorer(id, token);
    else if (view === "cobertura") renderCoverage();
    else if (view === "oleadas") renderWaves();
    else if (view === "metodo") renderMethod();
  } catch (e) {
    if (token !== state.routeToken) return;
    console.error(e);
    const retry = el("button", { type: "button", class: "linkish", onclick: () => route(), text: "Volver a intentarlo" });
    $("#main").prepend(el("p", { class: "error", id: "load-error", role: "alert" }, `No se pudieron cargar los datos: ${e.message}. `, retry));
  }
  if (token === state.routeToken) {
    document.body.dataset.rendered = location.hash || "#/";
    const again = focusKey ? document.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`) : null;
    if (again) again.focus();
    else if (fromList) { const h = document.querySelector(".view:not([hidden]) h2"); if (h) { h.setAttribute("tabindex", "-1"); h.focus(); } }
  }
}

function setupTheme() {
  const btn = $("#theme");
  const saved = localStorage.getItem("theme");
  if (saved) document.documentElement.dataset.theme = saved;
  const dark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
  const label = () => { btn.textContent = dark() ? "Modo claro" : "Modo oscuro"; };
  label();
  btn.addEventListener("click", () => {
    document.documentElement.dataset.theme = dark() ? "light" : "dark";
    localStorage.setItem("theme", document.documentElement.dataset.theme);
    label();
    route();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (!localStorage.getItem("theme")) { label(); route(); } });
}

// jsonlite writes a list of one as a plain value: every list field is made an array.
function normaliseMeta(m) {
  m.families = arr(m.families);
  for (const f of m.families) f.indicators = arr(f.indicators);
  applySources(m);
  applyThemes(m);
  m.indicators = arr(m.indicators);
  const order = new Map(arr(m.waves).map((w, k) => [w.id, k]));
  for (const i of m.indicators) {
    for (const k of ["waves", "not_asked", "caveats", "breaks", "categories", "series", "related", "changes_suppress"]) i[k] = arr(i[k]);
    // Breaks numbered in time order, whatever their order in the spec.
    i.breaks.sort((a, b) => (order.get(a.study) ?? 0) - (order.get(b.study) ?? 0));
  }
  m.explorer = arr(m.explorer);
  for (const e of m.explorer) { e.waves = arr(e.waves); e.variables = arr(e.variables); }
  m.coverage = arr(m.coverage);
  for (const c of m.coverage) c.waves = arr(c.waves);
  m.breakdowns = arr(m.breakdowns);
  for (const b of m.breakdowns) b.groups = arr(b.groups);
  if (m.changes) m.changes.items = arr(m.changes.items);
  return m;
}

async function main() {
  const [meta] = await Promise.all([getJSON("data/meta.json"), loadAssets()]);
  state.meta = normaliseMeta(meta);
  setupTheme();
  setupPalette();
  $("#open-search").addEventListener("click", openPalette);
  $("#exp-search").addEventListener("input", (e) => explorerList(location.hash.split("/")[2], e.target.value));
  $("#exp-select").addEventListener("change", (e) => { location.hash = `#/explorador/${e.target.value}`; });
  $("#cov-search").addEventListener("input", renderCoverage);
  const m = state.meta;
  $("#source-line").textContent = m.source;
  // The CENTRA's interviews, and the CIS's Andalusian respondents apart.
  const centra = m.waves.filter((w) => w.series !== "cis" && w.microdata !== false), cis = m.waves.filter((w) => w.series === "cis");
  const people = (ws) => fInt(ws.reduce((s, w) => s + (w.n || 0), 0));
  $("#foot-stats").replaceChildren(`Versión de los datos: ${new Date(`${m.built_at.slice(0, 10)}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}`,
    ...(m.commit ? [" · código ", el("a", { href: `https://github.com/aloport/centra-mcp/tree/${m.commit}/dashboard`, text: m.commit })] : []),
    ` · ${fInt(centra.filter((w) => w.series === "barometro").length)} Barómetros y ${fInt(centra.filter((w) => w.series === "identidad").length)} encuestas de Identidad con microdatos (${people(centra)} entrevistas)`,
    cis.length ? ` y ${fInt(cis.length)} encuestas del CIS, con ${people(cis)} entrevistados en Andalucía` : "");
  let resize;
  let lastW = window.innerWidth;
  window.addEventListener("resize", () => {
    if (Math.abs(window.innerWidth - lastW) < 40) return;
    lastW = window.innerWidth;
    clearTimeout(resize);
    resize = setTimeout(route, 250);
  });
  // Back to the top only when the page changes, not when a control does.
  window.addEventListener("hashchange", () => {
    // In-page anchors (#comprobacion, #main) are not routes.
    if (location.hash && !location.hash.startsWith("#/")) return;
    const path = location.hash.replace(/^#\/?/, "").split("?")[0];
    if (path !== lastPath) window.scrollTo({ top: 0 });
    lastPath = path;
    route();
  });
  lastPath = location.hash.replace(/^#\/?/, "").split("?")[0];
  $(".skip").addEventListener("click", (e) => { e.preventDefault(); $("#main").focus(); });
  route();
}

main().catch((e) => {
  console.error(e);
  document.getElementById("main").prepend(el("p", { class: "error", role: "alert", text: `No se pudo cargar el panel: ${e.message}` }));
});
