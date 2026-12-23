// Andalusia province by province: the answers that set the provinces apart,
// as small maps, and what makes each province stand out.
import { el, $, state, setTitle } from "../lib/core.js";
import { loadProvincias, contrastMap, itemTitle, itemSub, itemSentence, itemHref, itemPeriod, provName } from "../lib/provcontrasts.js";
import { PROVINCES } from "../lib/map.js";
import { moreInfo } from "../lib/ui.js";

export async function renderProvinces(id, token) {
  setTitle("Provincias");
  const host = $("#provinces");
  const pr = await loadProvincias();
  if (token != null && token !== state.routeToken) return;
  const items = (pr && pr.items) || [];
  const prov = PROVINCES.some((p) => p.key === id) ? id : null;
  const shown = prov ? items.filter((it) => it.values[prov] && it.values[prov].cls !== 0) : items;
  const picker = el("nav", { class: "prov-picker", "aria-label": "Elegir provincia" },
    el("a", { class: "chip-link", href: "#/provincias", "aria-current": prov ? null : "page", text: "Todas" }),
    PROVINCES.map((p) => el("a", { class: "chip-link", href: `#/provincias/${p.key}`, "aria-current": prov === p.key ? "page" : null, text: p.label })));
  const grid = el("div", { class: "prov-grid" });
  host.replaceChildren(
    el("section", { class: "block" },
      el("h2", { text: prov ? `Qué distingue a ${provName(prov)}` : "Lo que separa a las provincias" }),
      el("p", { class: "sub", text: prov
        ? `Las respuestas en las que ${provName(prov)} se separa con claridad del conjunto de Andalucía en el último año y medio.`
        : "Las respuestas en las que más difieren las ocho provincias en el último año y medio, de la diferencia más grande y estable a la menor. Pulsa un mapa para ver la serie." }),
      picker,
      grid,
      moreInfo("Cómo se calcula", el("p", { text: "Cada mapa junta las cuatro últimas oleadas de la pregunta dentro del último año y medio (unas 1.800 entrevistas por provincia en lugar de 450). Una provincia se separa del conjunto de Andalucía si la diferencia supera el error de muestreo con la corrección de Holm por las ocho provincias. El orden de la lista combina el tamaño de la diferencia entre la provincia más alta y la más baja, cuánto se repite ese orden de una oleada a otra y cuántas provincias se separan. Se dejan fuera las diferencias pequeñas y las que cambian de orden en cada oleada." }),
        el("p", { text: "El Barómetro solo identifica la provincia y el tamaño del municipio de cada entrevistado: no permite bajar a comarcas ni municipios." }))));
  if (!shown.length) {
    grid.replaceWith(el("p", { class: "hint", text: prov ? `${provName(prov)} no se separa con claridad del resto de Andalucía en ninguna de estas respuestas.` : "No hay diferencias claras entre provincias en el último año y medio." }));
    return;
  }
  for (const it of shown) {
    const mapHost = el("div", { class: "prov-card-map" });
    const card = el("a", { class: "prov-card", href: itemHref(it) },
      el("h3", { text: itemTitle(it) }),
      el("p", { class: "sub", text: itemSub(it) }),
      mapHost,
      el("p", { class: "prov-sentence", text: itemSentence(it) }),
      el("p", { class: "prov-period", text: itemPeriod(it) }));
    grid.append(card);
    contrastMap(mapHost, it, { compact: true, selected: prov });
  }
}
