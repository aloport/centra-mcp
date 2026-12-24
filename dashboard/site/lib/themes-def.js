// The themes of the site: the families of the specs grouped so that every
// theme has several series. Old family ids stay valid as addresses.
export const THEMES = [
  { id: "indices", colour: "#334155", icon: "M4 19h16M6 16V9M10 16V5M14 16v-6M18 16V7", title: "Los índices", from: ["indices"],
    description: "Varias preguntas leídas como una, de 0 a 10: la economía personal, la economía andaluza, el clima político, el Gobierno andaluz y la identidad andaluza." },
  { id: "partidos", colour: "#2a6fcb", icon: "M5 10h14v10H5zM8 4h8l-1.5 5h-5zM9 14h6", title: "Partidos y voto", from: ["partidos_simpatia", "partidos_intencion", "partidos_recuerdo"],
    description: "El partido que sienten más cercano, al que votarían mañana y al que dicen haber votado en las elecciones andaluzas." },
  { id: "gobierno", colour: "#7b52d6", icon: "M3 9l9-5 9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18", title: "Gobierno y líderes", pick: ["gestion_moreno", "gestion_junta", "gestion_sanchez"], from: ["lideres"],
    description: "Cómo se valora la gestión de la Junta, de Juanma Moreno y de Pedro Sánchez, y cuánto se conoce y qué nota se pone a los líderes andaluces." },
  { id: "politica", colour: "#d23a3a", icon: "M4 5h16v10H9l-5 4zM8 9h8M8 12h5", title: "Situación política", from: ["politica"],
    description: "Cómo ven los andaluces la situación política de Andalucía y de España: ahora, frente al pasado y hacia dónde va." },
  { id: "economia", colour: "#a07800", icon: "M17 6.5A7 7 0 1 0 17 17.5M5 10h9M5 14h9", title: "Economía", from: ["economia"] },
  { id: "problemas", colour: "#c85a12", icon: "M12 4l9 16H3zM12 10v4M12 17v.5", title: "Problemas", from: ["problemas"] },
  { id: "ideologia", colour: "#c03a7a", icon: "M12 4v16M5 8h14M5 8l-2.5 6h5zM19 8l-2.5 6h5zM8 20h8", title: "Ideología y religiosidad", from: ["ideologia"] },
  { id: "identidad", colour: "#007a3d", icon: "M5 21V4M5 4h13v3H5M5 7h13v3H5", title: "Identidad andaluza", from: ["identidad"] },
  { id: "medios", colour: "#178fae", icon: "M7 3h10v18H7zM10 18h4", title: "Medios y redes sociales", from: ["medios"] },
];

export const THEME_ALIAS = { partidos_simpatia: "partidos", partidos_intencion: "partidos", partidos_recuerdo: "partidos", lideres: "gobierno" };

// Indicators with a second source (the CIS): the series are the sources.
export function applySources(meta) {
  for (const i of meta.indicators || []) {
    const ss = i.series || [];
    const cis = ss.filter((s) => s.source === "cis");
    if (i.source === "cis" || (ss.length && cis.length === ss.length)) { i.source = "cis"; i.sources = ["cis"]; continue; }
    if (cis.length && cis.length < ss.length) {
      i.sources = ["centra", "cis"];
      for (const s of ss) s.label = s.source === "cis" ? "CIS" : "Barómetro Andaluz (CENTRA)";
      i.series_label = "Fuente";
    } else i.sources = ["centra"];
  }
}

// Indicators that are views of one question, shown as one: the first is the
// one listed; the others open from its "Ver como" (with the view each opens in).
export const VIEW_GROUPS = [
  { views: [["ideologia_media", "Media"], ["ideologia_grupos", "Izquierda, centro y derecha"], ["ideologia_escala", "Cada punto de la escala"]],
    forma: { ideologia_grupos: "respuestas", ideologia_escala: "reparto" } },
];
export const viewGroupOf = (id) => VIEW_GROUPS.find((g) => g.views.some(([v]) => v === id)) || null;
const VIEW_ONLY = new Set(VIEW_GROUPS.flatMap((g) => g.views.slice(1).map(([v]) => v)));

// Rewrites meta.families as themes and gives each indicator its theme title.
export function applyThemes(meta) {
  const fam = new Map(meta.families.map((f) => [f.id, f]));
  const byId = new Map(meta.indicators.map((i) => [i.id, i]));
  const picked = new Set(THEMES.flatMap((t) => t.pick || []));
  const used = new Set();
  const out = THEMES.map((t) => {
    const ids = [...(t.pick || []), ...(t.from || []).flatMap((f) => (fam.get(f) ? fam.get(f).indicators : []).filter((id) => !picked.has(id)))];
    const first = fam.get((t.from || [])[0]);
    for (const f of t.from || []) used.add(f);
    return { id: t.id, title: t.title, colour: t.colour, icon: t.icon, description: t.description || (first && first.description) || "", indicators: [...new Set(ids)].filter((id) => !VIEW_ONLY.has(id)) };
  }).filter((t) => t.indicators.length);
  for (const f of meta.families) if (!used.has(f.id)) out.push(f);
  for (const t of out) for (const id of t.indicators) { const i = byId.get(id); if (i) { i.family_title = t.title; i.theme = t.id; } }
  // The other views of a question take the theme of the one listed.
  for (const g of VIEW_GROUPS) {
    const m = byId.get(g.views[0][0]);
    for (const [v] of g.views.slice(1)) { const i = byId.get(v); if (i && m) { i.family_title = m.family_title; i.theme = m.theme; } }
  }
  meta.families = out;
}

// A theme's mark: its icon in its colour (navigation only, never data).
export function themeIcon(t, size = 18) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", size); svg.setAttribute("height", size); svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "theme-ic");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", t.icon || "M4 4h16v16H4z"); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor");
  p.setAttribute("stroke-width", "1.9"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
  svg.append(p);
  return svg;
}
