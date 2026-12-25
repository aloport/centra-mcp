// The topics: every big theme of the Barómetro with its series drawn small,
// longest first, and what is changing in it.
import { el, $, state, arr, getJSON, setTitle, familiesByContinuity } from "../lib/core.js";
import { bigCard, autoCfg } from "../lib/minicards.js";
import { trendBoard, boardItems } from "../lib/trends.js";
import { THEME_ALIAS, themeIcon } from "../lib/themes-def.js";

let TRENDS = null;
const loadTrends = async () => (TRENDS = TRENDS || (await getJSON("data/tendencias.json").catch(() => null)));

const grid = (items) => {
  // Few series fill the row: the cards stretch instead of leaving empty columns.
  const host = el("div", { class: `big-grid${items.length < 4 ? " fill" : ""}` }, items.map(() => el("article", { class: "big-card loading" })));
  items.forEach((ind, k) => bigCard(host.children[k], autoCfg(ind)).then(() => host.children[k] && host.children[k].classList.remove("loading")).catch((e) => console.error(e)));
  return host;
};

export async function renderThemes(id, token) {
  const host = $("#themes");
  const groups = familiesByContinuity();
  const g = groups.find((x) => x.f.id === (THEME_ALIAS[id] || id));
  if (!g) {
    setTitle("Temas");
    // The themes first, as a bar that stays on top: a click goes down to the theme.
    const jump = (x) => (e) => {
      e.preventDefault();
      const sec = document.getElementById(`tema-${x.f.id}`);
      if (sec) sec.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    };
    host.replaceChildren(
      el("nav", { class: "themes-jump", "aria-label": "Ir a un tema" },
        el("h2", { class: "tj-title", text: "Temas" }),
        el("div", { class: "hero-themes" }, groups.map((x) => el("a", { class: "theme-chip", href: `#/temas/${x.f.id}`, style: `--tc:${x.f.colour || "var(--ink-3)"}`, onclick: jump(x) },
          themeIcon(x.f, 16), el("span", { class: "tc-t", text: x.f.title }))))),
      ...groups.map((x) => el("section", { class: "block theme-block", id: `tema-${x.f.id}`, style: `--tc:${x.f.colour || "var(--ink-3)"}` },
        el("div", { class: "section-head" },
          el("div", {}, el("h2", {}, themeIcon(x.f, 22), el("a", { href: `#/temas/${x.f.id}`, text: x.f.title })),
            el("p", { class: "sub", text: `${x.items.length} ${x.items.length === 1 ? "serie" : "series"} · hasta ${x.max} oleadas` })),
          el("a", { class: "more", href: `#/temas/${x.f.id}`, text: "Todo el tema" })),
        grid(x.items.slice(0, 4)))));
    return;
  }
  setTitle(g.f.title, "Temas");
  const trendsHost = el("div");
  const others = groups.filter((x) => x.f.id !== g.f.id);
  host.replaceChildren(
    el("section", { class: "block theme-block", style: `--tc:${g.f.colour || "var(--ink-3)"}` },
      el("p", { class: "eyebrow" }, el("a", { href: "#/temas", text: "Temas" })),
      el("h2", {}, themeIcon(g.f, 24), g.f.title),
      g.f.description ? el("p", { class: "sub", text: g.f.description }) : null,
      grid(g.items)),
    el("section", { class: "block", id: "theme-trends" }, el("h2", { text: `Qué está cambiando en ${g.f.title.toLowerCase()}` }),
      el("p", { class: "sub", text: "Lo que más sube y baja en el último año frente al anterior." }), trendsHost),
    el("nav", { class: "theme-nav", "aria-label": "Otros temas" }, others.map((x) => el("a", { class: "theme-chip small", href: `#/temas/${x.f.id}`, style: `--tc:${x.f.colour || "var(--ink-3)"}` }, themeIcon(x.f, 16), el("span", { class: "tc-t", text: x.f.title })))));
  const tr = await loadTrends();
  if (token != null && token !== state.routeToken) return;
  const ids = new Set(g.items.map((i) => i.id));
  const h = tr && arr(tr.horizons).find((x) => x.id === "medio");
  const items = h ? arr(h.items).filter((it) => ids.has(it.indicator)) : [];
  // Nothing current that moves: no empty section.
  if (!items.length || !boardItems({ ...h, items }).length) { $("#theme-trends").remove(); return; }
  trendBoard(trendsHost, { ...h, items }, tr.latest, { limit: 3 });
}
