// How the figures are made, how they were checked, and how to cite them.
import { d3, el, $, state, fInt, fDay, fDayLong, waveIndex, setTitle } from "../lib/core.js";
import { noiseHistogram, firmEducation, provinceCharts } from "../lib/explain.js";

function checksBar(c) {
  const parts = [
    { key: "reproducida", label: "Coinciden (con una décima de margen)", cls: "ok" },
    { key: "documentada", label: "Diferencias documentadas", cls: "doc" },
    { key: "difiere", label: "Difieren", cls: "bad" },
  ].map((p) => ({ ...p, n: c[p.key] || 0 })).filter((p) => p.n > 0);
  const total = d3.sum(parts, (p) => p.n);
  return el("div", { class: "checks-bar" },
    el("div", { class: "bar", role: "img", "aria-label": parts.map((p) => `${p.label}: ${fInt(p.n)}`).join("; ") },
      parts.map((p) => el("span", { class: p.cls, style: `flex:${p.n}`, title: `${p.label}: ${fInt(p.n)}` }))),
    el("ul", { class: "bar-legend" }, parts.map((p) => el("li", {}, el("span", { class: `sw ${p.cls}` }), `${p.label}: `, el("strong", { text: fInt(p.n) }), ` (${(100 * p.n / total).toFixed(1).replace(".", ",")} %)`))));
}

export function renderMethod() {
  setTitle("Método y fuentes");
  const m = state.meta;
  const waves = [...waveIndex().values()].sort((a, b) => a.i - b.i);
  const bars = waves.filter((w) => w.series === "barometro");
  const ids = waves.filter((w) => w.series === "identidad" && w.microdata !== false);
  const c = m.checks || {};
  const comparable = (c.reproducida || 0) + (c.documentada || 0) + (c.difiere || 0);
  const cite = `López Ortega, Alberto (${new Date(m.built_at).getFullYear()}). Pulso Andaluz [panel de datos], versión del ${fDayLong(new Date(`${m.built_at.slice(0, 10)}T12:00:00`))}. Datos: Fundación Centro de Estudios Andaluces (CENTRA), Barómetro Andaluz e Identidad de Andalucía, microdatos en Zenodo. https://aloport.github.io/pulso-andaluz/`;
  const year = new Date(m.built_at).getFullYear();
  const bib = `@misc{lopezortega_barometro_series_${year},
  author = {López Ortega, Alberto},
  title = {Pulso Andaluz},
  year = {${year}},
  howpublished = {Panel de datos, \\url{https://aloport.github.io/pulso-andaluz/}},
  note = {Datos: Fundación Centro de Estudios Andaluces (CENTRA), Barómetro Andaluz e Identidad de Andalucía. Versión de los datos: ${m.built_at.slice(0, 10)}}
}`;
  const copyBib = el("button", { type: "button", text: "Copiar BibTeX" });
  copyBib.addEventListener("click", async () => { try { await navigator.clipboard.writeText(bib); copyBib.textContent = "BibTeX copiado"; } catch { copyBib.textContent = "No se pudo copiar"; } setTimeout(() => { copyBib.textContent = "Copiar BibTeX"; }, 1600); });
  const copy = el("button", { type: "button", text: "Copiar la cita" });
  copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(cite); copy.textContent = "Cita copiada"; } catch { copy.textContent = "No se pudo copiar"; } setTimeout(() => { copy.textContent = "Copiar la cita"; }, 1600); });
  $("#method").replaceChildren(
    el("h2", { text: "Método y fuentes" }),
    el("h3", { text: "Los datos" }),
    el("p", { text: `${bars.length} oleadas del Barómetro Andaluz de la Fundación Centro de Estudios Andaluces (CENTRA), de ${bars[0].label} a ${bars[bars.length - 1].label}, y ${ids.length} encuestas anuales de Identidad de Andalucía: ${fInt(d3.sum(waves, (w) => w.n || 0))} entrevistas a la población andaluza de 18 años o más, telefónicas desde junio de 2020 (las dos oleadas de 2019 combinaron teléfono, internet y, en junio, entrevistas presenciales). Los microdatos están publicados en Zenodo con licencia CC BY-NC-ND 4.0; las fichas técnicas, los cuestionarios y las tablas, en la web del CENTRA. La encuesta de Identidad de 2023 no tiene microdatos disponibles: sus cifras, donde aparecen, son las de la tabla publicada y se marcan con un punto hueco.` }),
    el("h3", { text: "Los barómetros del CIS" }),
    el("p", { text: "Algunos indicadores añaden una segunda fuente: los barómetros mensuales del Centro de Investigaciones Sociológicas (CIS), de los que se toman solo los entrevistados que viven en Andalucía (unos 700 por barómetro) con la ponderación autonómica del propio CIS (PESOCCAA). Se calculan con las mismas fórmulas que las oleadas del CENTRA, a partir de los microdatos que publica el CIS, y en el panel solo figuran las estimaciones. Las respuestas espontáneas del CIS (los problemas, por ejemplo) se agrupan en las mismas categorías que las del CENTRA a partir del texto de cada código. Origen de los datos: Centro de Investigaciones Sociológicas; el CIS no participa en este panel ni lo respalda." }),
    el("h3", { text: "El índice conjunto de las dos fuentes" }),
    el("p", { text: "Cuando el Barómetro Andaluz y el CIS hacen la misma pregunta (la situación económica personal, la autoubicación ideológica, la intención de voto en las elecciones andaluzas, el principal problema de España y el que más afecta a cada uno), la línea principal del gráfico es un índice conjunto de las dos, y cada encuesta se dibuja debajo, más fina y más clara. Las dos fuentes no dan el mismo nivel aunque pregunten lo mismo: cambian la empresa, la muestra y el modo de entrevista. Por eso primero se mide esa diferencia (el «efecto casa» del CIS): la diferencia media, pesada por la precisión, entre cada barómetro del CIS y los Barómetros Andaluces de hasta 46 días antes o después. Esa diferencia se resta a todas las estimaciones del CIS, que quedan en la escala del Barómetro Andaluz. Después se traza la tendencia de todas las estimaciones con una regresión lineal local: cada punto de la línea pesa las estimaciones de alrededor según su precisión (la inversa de su varianza) y su distancia en el tiempo (una curva normal de 60 días de desviación típica). El CIS, que pregunta cada mes, rellena así los meses entre dos Barómetros, y el Barómetro, con unas 3.600 entrevistas en Andalucía frente a unas 800 del CIS, fija el nivel. Antes de julio de 2023 solo hay Barómetro Andaluz y la línea es su tendencia. Las respuestas por debajo del 1,5\u00a0% en alguna de las dos fuentes no se juntan. El intervalo del índice recoge el error de muestreo de las estimaciones, no la incertidumbre del efecto casa. En el selector «Fuente» se puede ver cada encuesta por separado." }),
    el("h3", { text: "Las estimaciones" }),
    el("ul", {},
      el("li", { text: "Cada oleada se pondera con el coeficiente de su fichero. Junio de 2019 no lo trae y va sin ponderar, como sus tablas publicadas, de modo que sobrerrepresenta las provincias pequeñas; junio de 2025 tampoco, porque su muestra es proporcional; tampoco las encuestas de Identidad de 2021, 2024 y 2026. Diciembre de 2019 no trae el coeficiente con el que el CENTRA publicó sus tablas: se reconstruye por provincia (peso de la provincia en la población, según el coeficiente de junio de 2020, dividido por su peso en la muestra), y con él se reproducen las tablas publicadas. La página de las oleadas da la ponderación de cada una." }),
      el("li", { text: "Los errores típicos se calculan por linealización de Taylor con los estratos del muestreo (provincia por tamaño de municipio), reconstruidos a partir de cada fichero. Los intervalos de confianza son del 95\u00a0%: logit para porcentajes y normales para medias." }),
      el("li", { text: "Los porcentajes se calculan, como en las tablas del CENTRA, sobre quienes respondieron a la pregunta, con «No sabe», «No contesta» y «No procede» como categorías. Las medias los excluyen." }),
      el("li", { text: "En las preguntas de respuesta múltiple se ofrecen dos bases: el porcentaje de personas que citan cada respuesta (suma más de 100) y el porcentaje sobre el total de menciones, que es el que publica el CENTRA." }),
      el("li", { text: "La intención de voto es la respuesta directa a la pregunta, no la estimación de voto que publica el CENTRA." })),
    el("h3", { text: "Cambios entre oleadas" }),
    el("p", { text: "Cada oleada es una muestra independiente. El cambio de una cifra entre dos oleadas se acompaña de su intervalo de confianza del 95\u00a0%, que suma las varianzas de las dos estimaciones." }),
    el("p", { text: "La página «Qué está cambiando» y la portada comparan cada cifra del último Barómetro con la última oleada que hizo la pregunta. Antes de mirar los resultados se dejan fuera las respuestas no sustantivas («No sabe», «No contesta»), las residuales («Otros»), las cifras por debajo del 2\u00a0% en las dos oleadas, las preguntas cuyo enunciado o cuyas respuestas cambian entre las dos oleadas, las de opción intermedia inestable, el recuerdo de voto y las escalas que repiten la autoubicación ideológica. Las demás se corrigen por el número de comparaciones (Benjamini y Hochberg, con una tasa de falsos descubrimientos del 5\u00a0%; también se da la corrección de Holm, más estricta). En los gráficos y en la última oleada de cada indicador, un cambio cuyo intervalo no incluye el cero no está corregido por comparaciones múltiples: con decenas de cifras por oleada, alguno lo será por azar." }),
    el("p", { text: "Las preguntas de respuestas graduadas (de muy buena a muy mala, de mejor a peor, de positiva a negativa, de mucho a nada, o de solo andaluz a solo español) se muestran por defecto en una sola línea: su saldo, el porcentaje de respuestas de un lado menos el del otro (las que no tienen dos lados, como la religiosidad, en el porcentaje de su respuesta principal; la autoubicación ideológica, en su media). Es la media de una variable que vale +100, −100 o 0 para cada persona, así que va de −100 a +100 y tiene su error típico calculado igual que el de las demás medias. Las respuestas intermedias, «No sabe» y «No contesta» cuentan como 0. En «Ver como», «Reparto» muestra todas las respuestas apiladas en cada oleada y «Cada respuesta», una línea por respuesta." }),
    el("h3", { text: "Empresas de campo y variación entre oleadas" }),
    el("p", { text: "El CENTRA ha encargado el trabajo de campo a varias empresas: Asé-Psiké (junio de 2019), Nexo (diciembre de 2019), Invest Group (de junio de 2020 a marzo de 2021, marzo y junio de 2022, marzo de 2023 y marzo de 2025), Dialoga (marzo de 2024) y COTESA (las demás). La página de las oleadas da la empresa de cada una." }),
    el("div", { id: "firm-edu", class: "fig" }),
    el("p", { text: "Las oleadas de Invest Group tienen otra composición por estudios. En marzo de 2022, junio de 2022, marzo de 2023 y marzo de 2025 los universitarios son entre el 25,5 % y el 27,1 % de la muestra, y quienes tienen estudios básicos entre el 30,4 % y el 33,6 %; en las demás oleadas desde septiembre de 2022, entre el 35,5 % y el 50,4 % y entre el 14,3 % y el 25,5 %. De junio de 2020 a marzo de 2021 los universitarios son entre el 26,3 % y el 28,6 %. Las tablas del CENTRA dan las mismas cifras, las fichas técnicas describen el mismo diseño y la ponderación, solo por provincia, no corrige los estudios. En esas oleadas varios indicadores se apartan a la vez de las oleadas de alrededor (la escala ideológica, los medios por los que se informa, el conocimiento de los líderes, el paro como principal problema) y las provincias se separan mucho más. Los cambios entre esas oleadas y las de alrededor comparan muestras de distinta composición." }),
    m.noise ? el("p", { text: `Incluso entre oleadas consecutivas de la misma empresa y con la misma pregunta, las cifras cambian mucho más de lo que explica el error de muestreo: en ${fInt(m.noise.n)} cambios, su dispersión es ${String(m.noise.factor).replace(".", ",")} veces la del muestreo, y el ${String(Math.round(1000 * m.noise.beyond) / 10).replace(".", ",")}\u00a0% supera su margen de error del 95\u00a0%. Parte será cambio real de opinión, pero la mayoría parece venir de cómo se hace cada oleada. Los intervalos de los gráficos solo recogen el error de muestreo, así que subestiman la incertidumbre de una comparación entre oleadas. «Qué está cambiando» contrasta cada cambio con esa variación habitual y solo compara oleadas de la misma empresa.` }) : null,
    m.noise ? el("div", { id: "noise-hist", class: "fig" }) : null,
    el("h3", { text: "Provincias" }),
    el("p", { text: "Cada provincia tiene unos cientos de entrevistas por oleada (entre unas 200 y 900, según la provincia y la oleada). En los mapas, cada provincia se compara con el resto de Andalucía en la misma oleada (son estratos distintos de la muestra, así que las dos estimaciones son independientes) y el color solo marca las diferencias que superan el error de muestreo con la corrección de Holm por las ocho comparaciones. La escala continua está disponible como opción. En marzo de 2022, junio de 2022, marzo de 2023 y marzo de 2025 la submuestra de Almería se aleja mucho de sus demás oleadas; se señala en cada desglose por provincia." }),
    el("div", { id: "prov-n", class: "fig" }),
    el("div", { id: "prov-alm", class: "fig" }),
    el("h3", { text: "Comprobación con las tablas publicadas" }),
    el("p", { text: `Los indicadores se han comparado con las tablas de frecuencias que publica el CENTRA, en cada oleada en que las publica: ${fInt(c.n || 0)} cifras en total. De las ${fInt(comparable)} que el panel muestra en la misma base, ${fInt(c.reproducida || 0)} coinciden con una décima de margen (cuatro décimas en una cifra que suma ocho filas redondeadas de la tabla). Las diferencias documentadas tienen una causa anotada en cada indicador (por ejemplo, una tabla publicada que suma dos categorías o que desplaza una fila). Otras ${fInt((c.no_mostrada || 0) + (c.otra_base || 0))} cifras publicadas miden algo que el panel no muestra, como la distribución de las puntuaciones de los líderes.` }),
    checksBar(c),
    el("p", {}, el("a", { href: "data/checks.csv", download: "comprobacion-tablas-publicadas.csv", text: "Descargar todas las comprobaciones (CSV)" })),
    el("h3", { text: "La redacción de las preguntas" }),
    el("p", { text: "La redacción de cada pregunta en cada oleada se ha copiado de los cuestionarios publicados por el CENTRA y se ha cotejado palabra por palabra con ellos; una segunda lectura independiente revisó cada asignación de variable a pregunta. Cuando la redacción cambia entre oleadas, el panel marca las palabras añadidas y suprimidas." }),
    el("h3", { text: "Indicadores y armonización" }),
    el("p", { text: "Los nombres y códigos de las variables cambian entre oleadas. Cada indicador se ha armonizado oleada a oleada, con las respuestas en categorías estables, y los cambios que afectan a la comparación se marcan con un número en el gráfico; los tramos de línea que cruzan uno de esos cambios se dibujan punteados. «Adelante Andalucía» designa dos formaciones: la coalición de izquierdas de 2018, que se dibuja con línea discontinua, y el partido andalucista de Teresa Rodríguez desde marzo de 2021. En junio, septiembre y diciembre de 2020 la etiqueta es ambigua; las notas de cada indicador lo explican." }),
    el("p", { text: "El apartado de preguntas repetidas agrupa automáticamente, por su etiqueta y sus respuestas, todas las preguntas que aparecen en tres o más Barómetros. Sirve para descubrir series: compara la redacción de cada oleada antes de citarlas. Cada tipo de variable se trata de una forma: las menciones (sí o no, o una opción de una lista de medios, deportes o mascotas) son una sola línea, el porcentaje que la menciona, aunque cada fichero la codifique de otra manera; las escalas de 0 a 10 con sus puntos etiquetados, su media; las respuestas graduadas, su saldo; y las respuestas que solo cambian de nombre entre oleadas (positivo y positiva, X y Twitter, «Partido Popular» y PP, «Otros, ¿cuál?» y Otros) se unen en una." }),
    el("h3", { text: "Elecciones y otros acontecimientos" }),
    el("p", { text: "Las líneas verticales de los gráficos marcan las elecciones celebradas en Andalucía y la declaración del estado de alarma por la COVID-19, con fechas tomadas de fuentes oficiales. Sirven de referencia temporal: no implican que esos acontecimientos causen los cambios." }),
    el("h3", { text: "Cómo citar" }),
    el("p", { class: "cite", text: cite }), el("pre", { class: "bib", text: bib }), el("div", { class: "actions" }, copy, copyBib),
    el("p", { class: "hint", text: "Cita también los estudios del CENTRA que uses: los Barómetros tienen su DOI en Zenodo, en la página de las oleadas; las encuestas de identidad, su ficha en la web del CENTRA." }),
    el("h3", { text: "Código" }),
    el("p", {}, "Todo el cálculo es reproducible con ", el("a", { href: "https://github.com/aloport/centra-mcp", text: "centra-mcp" }), " (", el("code", { text: "dashboard/build.R" }), "), un paquete de R que también funciona como servidor MCP para consultar estas encuestas desde un asistente de IA. El panel se reconstruye cada semana, de modo que recoge cada Barómetro (trimestral) poco después de que el CENTRA lo publique. El mapa usa los límites provinciales de ", el("span", { id: "geo-credit", text: "la fuente indicada en el repositorio" }), "."),
    el("p", { class: "hint", text: `Datos generados el ${fDayLong(new Date(m.built_at))}.` }));
  if (state.geo && state.geo.attribution) $("#geo-credit").textContent = state.geo.attribution;
  if (m.noise && $("#noise-hist")) noiseHistogram($("#noise-hist"), m.noise, { height: 260 });
  firmEducation($("#firm-edu")).catch((e) => console.error(e));
  provinceCharts($("#prov-n"), $("#prov-alm")).catch((e) => console.error(e));
}
