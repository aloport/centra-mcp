# centra-mcp

Servidor MCP (Model Context Protocol), escrito en R, para las encuestas de la Fundación Pública Andaluza Centro de Estudios Andaluces (centrA, Junta de Andalucía): el Barómetro Andaluz desde junio de 2019, los estudios preelectorales y postelectorales, la encuesta anual de Identidad de Andalucía, los estudios de tendencias sociales y los demás datos de investigación que el centrA publica en Zenodo. Permite a un asistente de IA buscar estudios y preguntas, leer sus documentos y calcular estimaciones ponderadas, con errores típicos basados en el diseño muestral, a partir de los microdatos.

Es una adaptación de [cis-mcp](https://github.com/jordi-munoz/cis-mcp), de Jordi Muñoz, del que toma el núcleo estadístico, la lectura de documentos y el diseño de las herramientas. El paquete se llama `centramcp`.

## Fuentes de datos

El centrA no tiene una API de catálogo. El servidor une dos fuentes:

* **Zenodo**, comunidades [`fcentra`](https://zenodo.org/communities/fcentra) y [`fcentrabar`](https://zenodo.org/communities/fcentrabar): todos los Barómetros con sus microdatos (`.sav`, `.csv`, `.xlsx`), el diseño de registro, un README, las fechas de campo, la licencia y el DOI. También algunos estudios propios (Seguimiento de Tendencias y Actitudes 2022-2023, encuestas sobre populismo, videojuegos).
* **La web del centrA**, secciones [Barómetro](https://www.centrodeestudiosandaluces.es/barometro) y [Encuestas](https://www.centrodeestudiosandaluces.es/encuestas): la ficha técnica de cada estudio (periodo, muestra, universo, diseño, error muestral, empresa de campo, importe), el resumen, los bloques del cuestionario y los documentos en PDF. Los estudios electorales y de identidad tienen aquí sus microdatos.

Una página y un registro de Zenodo son el mismo estudio cuando la página cita el DOI del registro o, en el Barómetro, cuando coinciden año y mes. El catálogo se guarda en la caché y se actualiza una vez al día leyendo solo las páginas nuevas (unos 5 segundos); el paquete trae una copia para que la primera búsqueda no espere.

No hace falta registrarse. Los datos de Zenodo tienen licencia CC BY-NC-ND 4.0: hay que citar al centrA, no se pueden usar con fines comerciales ni distribuir versiones modificadas de los datos.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `centra_search_studies` | Busca estudios por título, resumen, bloques del cuestionario, palabras clave y etiquetas de sus preguntas. Filtra por serie, años y disponibilidad de microdatos. |
| `centra_search_questions` | Busca preguntas en las etiquetas de las variables de todos los ficheros SPSS: qué estudios preguntaron algo, cuándo y con qué nombre de variable. |
| `centra_get_study` | Ficha completa de un estudio: fechas, universo, muestra, diseño, error, empresa, importe, documentos, microdatos, DOI, licencia y cita. |
| `centra_read_document` | Lee o busca en un documento: ficha técnica, cuestionario, tablas de frecuencias, estimación de voto, cruces, informe completo del Barómetro, diseño de registro, README. PDF, Word, Excel y texto. |
| `centra_list_variables` | Variables de un estudio, con su peso y su diseño. |
| `centra_describe_variables` | Etiquetas, códigos, valores perdidos y rango. Avisa de variables de voto y de preguntas con varias respuestas. |
| `centra_frequencies` | Porcentajes ponderados con intervalos de confianza, efecto de diseño y n efectiva. |
| `centra_multiple_response` | Preguntas con varias respuestas guardadas en varias variables. |
| `centra_crosstab` | Tabla cruzada con intervalos por celda y prueba de Rao-Scott. |
| `centra_summarize` | Medias (o índices de varios ítems), por grupos y con prueba de igualdad. |
| `centra_compare` | Diferencias entre grupos en un porcentaje o una media, con error típico y valor p. |
| `centra_trend` | Evolución de una pregunta en varios estudios, cada uno con su peso y su diseño; por ejemplo, toda la serie del Barómetro. |
| `centra_available_datasets` | Microdatos ya descargados y en memoria. |

Los identificadores de estudio tienen esta forma: `barometro-2026-06`, `identidad-de-andalucia-2025`, `estudio-preelectoral-elecciones-autonomicas-2026`, `zenodo-8207465`. También se aceptan el número de registro de Zenodo, el DOI o expresiones como `"barómetro junio 2026"`.

## Notas metodológicas

* **Peso.** Se detecta solo: `Peso`, `PESO` o `C_PESOS`, con la etiqueta "Coeficiente de Ponderación". Algunos ficheros no tienen peso (el Barómetro de junio de 2019, Identidad 2026, Jóvenes 2021, el Postelectoral de 2026, las capitales de 2023) y entonces la estimación va sin ponderar y lo dice. En el Postelectoral de 2026 las estimaciones sin ponderar reproducen las tablas publicadas a ±0,1 puntos.
* **Diseño.** Las muestras del centrA son telefónicas (CATI), estratificadas por provincia y tamaño de municipio, con cuotas de sexo y edad. El servidor reconstruye los estratos a partir de las variables de provincia y tamaño de hábitat de cada fichero (las reconoce por sus etiquetas, porque los nombres cambian: `C1`, `PC1`, `P.C.1`) y los usa en la estimación de la varianza. No hay conglomerados.
* **No sabe y no contesta** se reconocen por su etiqueta ("No sabe", "No contesta", "NS/NC", "No la recuerda"...). Se mantienen como categorías salvo con `drop_dk_na`; las medias se niegan a promediar códigos que no son respuestas de la escala. "No procede" se excluye siempre.
* **Voto.** La intención directa, la simpatía y el recuerdo se identifican por la etiqueta de la pregunta, y el resultado avisa de que no son la estimación de voto del centrA, que se publica en el documento "Estimación de voto".
* **Tendencias.** No hay ficheros acumulados: cada oleada es su propio fichero y se estima con su propio peso y diseño. Si un código significa cosas distintas en dos oleadas (en junio de 2019 el 3 era Adelante Andalucía; en 2026 es Vox), la herramienta se detiene. Los nombres de variable cambian (`P2008b`, `P2008A`): se pueden dar por estudio.
* **Ficheros.** Se usa siempre el `.sav`. El `.csv` solo cuando el estudio no publica `.sav`, porque no tiene etiquetas ni valores perdidos. Si un estudio publica un `.sav` por cada lugar (capitales de 2023), cada fichero es un estudio propio: `estudio-opinion-publica-capitales-andaluzas-2023-sevilla`.
* **Fuente.** Cada resultado trae un bloque `method` (peso, filtros, exclusiones, bases, diseño) y una `source_note` para poner bajo tablas y gráficos.

## Problemas conocidos del lado del centrA

* El `.sav` de **Identidad de Andalucía 2023** está roto en la web: el servidor del centrA devuelve una página HTML en lugar del fichero. La herramienta lo explica y remite a `investigacion@fundacioncentra.es`.
* Las páginas antiguas no publican el universo ni el error muestral: están en la ficha técnica en PDF.
* El **Preelectoral de las Generales 2026** aún no tiene microdatos (solo documentos).

## Instalación

Requisitos: R 4.1 o posterior.

```r
install.packages("remotes")
remotes::install_local("ruta/a/centra-mcp")
```

Para comprobar la instalación y descargar de antemano todos los microdatos (unos 60 ficheros, un par de minutos), lo que además indexa las preguntas para `centra_search_questions`:

```bash
Rscript -e "centramcp::check()"
Rscript -e "centramcp::update_questions()"
```

## Conectar un cliente

### Claude Code

```bash
claude mcp add -s user centra -- Rscript -e "centramcp::serve()"
```

### Claude Desktop, Cursor y otros

```json
{
  "mcpServers": {
    "centra": {
      "command": "Rscript",
      "args": ["-e", "centramcp::serve()"]
    }
  }
}
```

Si el cliente no encuentra `Rscript`, hay que dar la ruta completa. La caché está en `~/.cache/centra-mcp` (se cambia con `CENTRA_MCP_CACHE_DIR`).

## Desde R

```r
library(centramcp)
search_studies("identidad andaluza")
ds <- load_study("barometro-2026-09")
svy_frequencies(ds, "P2005")
svy_mean(ds, "P2003", by = "C1", drop_dk_na = TRUE)
svy_trend(lapply(c("barometro-2025-09", "barometro-2026-09"), load_study), "P2003", statistic = "mean", drop_dk_na = TRUE)
```

## Licencia y créditos

GPL-3, como cis-mcp. El núcleo estadístico (`stats.R`, `compare.R`, `multiple.R`, `microdata.R`, `trend.R`), la extracción de texto de los documentos y el diseño de las herramientas son de Jordi Muñoz (cis-mcp, adaptado a su vez de ceo-mcp). Lo propio de este paquete es el catálogo del centrA (Zenodo y web), el acceso a los ficheros, las convenciones de sus datos (pesos, estratos, etiquetas, voto) y las herramientas de búsqueda local.
