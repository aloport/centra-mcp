// The themes of the site: the families of the specs grouped so that every
// theme has several series. Old family ids stay valid as addresses.
export const THEMES = [
  { id: "partidos", title: "Partidos y voto", from: ["partidos_simpatia", "partidos_intencion", "partidos_recuerdo"],
    description: "El partido que sienten más cercano, al que votarían mañana y al que dicen haber votado en las elecciones andaluzas." },
  { id: "gobierno", title: "Gobierno y líderes", pick: ["gestion_moreno", "gestion_junta", "gestion_sanchez"], from: ["lideres"],
    description: "Cómo se valora la gestión de la Junta, de Juanma Moreno y de Pedro Sánchez, y cuánto se conoce y qué nota se pone a los líderes andaluces." },
  { id: "politica", title: "Situación política", from: ["politica"],
    description: "Cómo ven los andaluces la situación política de Andalucía y de España: ahora, frente al pasado y hacia dónde va." },
  { id: "economia", title: "Economía", from: ["economia"] },
  { id: "problemas", title: "Problemas", from: ["problemas"] },
  { id: "ideologia", title: "Ideología y religiosidad", from: ["ideologia"] },
  { id: "identidad", title: "Identidad andaluza", from: ["identidad"] },
  { id: "medios", title: "Medios y redes sociales", from: ["medios"] },
];

export const THEME_ALIAS = { partidos_simpatia: "partidos", partidos_intencion: "partidos", partidos_recuerdo: "partidos", lideres: "gobierno" };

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
    return { id: t.id, title: t.title, description: t.description || (first && first.description) || "", indicators: [...new Set(ids)] };
  }).filter((t) => t.indicators.length);
  for (const f of meta.families) if (!used.has(f.id)) out.push(f);
  for (const t of out) for (const id of t.indicators) { const i = byId.get(id); if (i) { i.family_title = t.title; i.theme = t.id; } }
  meta.families = out;
}
