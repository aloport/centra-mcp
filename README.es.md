# centra-mcp

[English](README.md) · **Español**

Servidor MCP para las encuestas de la Fundación Centro de Estudios Andaluces (CENTRA, Junta de Andalucía), escrito en R. Permite a un asistente de inteligencia artificial buscar en el Barómetro Andaluz desde 2019 y en los estudios electorales, de identidad y de tendencias sociales del CENTRA, saber qué estudios hicieron una pregunta, leer cuestionarios, fichas técnicas y tablas de frecuencias, y calcular estimaciones ponderadas y tendencias a partir de los microdatos.

**En desarrollo.** Las herramientas y sus nombres todavía pueden cambiar.

Es un proyecto independiente: no está afiliado al CENTRA ni cuenta con su respaldo.

Es una adaptación de [cis-mcp](https://github.com/jordi-munoz/cis-mcp), de Jordi Muñoz, del que toma el núcleo estadístico, la lectura de documentos y el diseño de las herramientas. Hay una [guía de uso](docs/guia-de-uso.md) con ejemplos de preguntas, cómo leer los resultados y soluciones a los problemas frecuentes.

## Panel de datos

[**Pulso Andaluz**](https://aloport.github.io/pulso-andaluz/) es un panel público hecho con este paquete. Sigue 62 indicadores a lo largo de los 28 Barómetros desde junio de 2019, de las encuestas anuales de Identidad de Andalucía y de los entrevistados andaluces de los barómetros mensuales del CIS desde 2023, armonizados oleada a oleada, con:

- intervalos de confianza del 95 %, y el cambio respecto a la oleada anterior con su propio intervalo;
- desgloses por sexo, edad, provincia, tamaño de municipio, estudios e ideología;
- mapas de las ocho provincias, que se pueden recorrer oleada a oleada;
- la redacción literal de cada pregunta en cada oleada, con las palabras que cambian marcadas;
- las elecciones y el estado de alarma por la COVID-19 en todas las series.

Cada indicador se ha comprobado con las tablas de frecuencias que publica el CENTRA: unas 3.500 cifras, casi todas reproducidas con una décima de margen como máximo. El panel recoge además todas las preguntas que aparecen en tres o más Barómetros. Un [flujo de GitHub](.github/workflows/dashboard.yml) lo reconstruye cada semana con [`dashboard/build.R`](dashboard/build.R). Publica estimaciones, nunca los microdatos.

## Instalación

Necesitas R 4.1 o posterior. En R:

```r
install.packages("remotes")
remotes::install_github("aloport/centra-mcp")
centramcp::check()
```

`check()` lee el catálogo, describe el último Barómetro y carga sus microdatos. Después añade el servidor al asistente. En Claude Code:

```bash
claude mcp add --scope user centra -- Rscript -e "centramcp::serve()"
```

En Claude Desktop, en `claude_desktop_config.json` (Configuración → Desarrollador → Editar configuración):

```json
{ "mcpServers": { "centra": { "command": "Rscript", "args": ["-e", "centramcp::serve()"] } } }
```

Si no encuentra `Rscript`, lo habitual en Windows, escribe la ruta completa. En R, `file.path(R.home("bin"), "Rscript")` la muestra.

Para actualizar, cierra el asistente, repite `remotes::install_github()` y vuelve a abrirlo.

## Qué puedes preguntar

- ¿Qué Barómetros han preguntado por la inmigración? ¿Con qué redacción?
- Dame la ficha técnica del estudio preelectoral de 2026.
- ¿Con qué partido simpatizan los andaluces, por provincia?
- ¿Ha cambiado la valoración de Juanma Moreno desde 2023? ¿Es significativo?
- ¿Cómo ha evolucionado la autoubicación ideológica desde 2019?
- ¿Qué dice la encuesta de Identidad de Andalucía sobre la pregunta de Linz-Moreno?

El asistente elige las variables y redacta las conclusiones, y puede equivocarse. Comprueba la redacción de la pregunta, la variable y la base antes de publicar una cifra.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `centra_search_studies` | Busca estudios por título, resumen, bloques del cuestionario, palabras clave y etiquetas de sus preguntas |
| `centra_search_questions` | Busca preguntas en las etiquetas de las variables, con los estudios y fechas que las hicieron, o lista las preguntas de un estudio |
| `centra_get_study` | Trabajo de campo, universo, muestra, diseño, error muestral, empresa, importe, documentos, microdatos, DOI, licencia y cita de un estudio |
| `centra_read_document` | Lee o busca en la ficha técnica, el cuestionario, las tablas de frecuencias, la estimación de voto, los cruces, el informe completo de un Barómetro, el diseño de registro o el README |
| `centra_list_variables`, `centra_describe_variables` | Variables de los microdatos: etiquetas, categorías, valores perdidos, peso, diseño |
| `centra_frequencies`, `centra_crosstab` | Porcentajes ponderados, con intervalos de confianza |
| `centra_multiple_response` | Preguntas con varias respuestas guardadas en varias variables |
| `centra_summarize`, `centra_compare` | Medias de escalas e índices, y diferencias entre grupos |
| `centra_trend` | Evolución de una respuesta o una media en varios estudios, por ejemplo todos los Barómetros desde 2019 |
| `centra_available_datasets` | Microdatos que ya están en tu ordenador |

Conviene saber:

- La búsqueda va por palabras, en castellano. Al asistente se le indica que pruebe sinónimos.
- Los identificadores de estudio tienen esta forma: `barometro-2026-06`, `identidad-de-andalucia-2025`, `estudio-preelectoral-elecciones-autonomicas-2026`. También sirven el número de registro de Zenodo, el DOI o expresiones como «barómetro junio 2026».
- Cada Barómetro publica su ficha técnica, cuestionario, tablas de frecuencias, estimación de voto y cruces en un solo PDF. Si se busca en él el número de una pregunta, como `P2007`, se llega a la parte que interesa.

## De dónde salen los datos

El CENTRA no tiene una API de catálogo. El servidor une dos fuentes:

- **Zenodo**, comunidades [`fcentra`](https://zenodo.org/communities/fcentra) y [`fcentrabar`](https://zenodo.org/communities/fcentrabar): todos los Barómetros con sus microdatos, diseño de registro y README, fechas de campo, licencia y DOI, y algunos otros estudios.
- **La web del CENTRA**, secciones [Barómetro](https://www.centrodeestudiosandaluces.es/barometro) y [Encuestas](https://www.centrodeestudiosandaluces.es/encuestas): la ficha técnica de cada estudio, su resumen, los bloques del cuestionario y sus documentos. Los estudios electorales y de identidad tienen aquí sus microdatos.

Una página y un registro de Zenodo son el mismo estudio cuando la página cita el DOI del registro o, en el Barómetro, cuando coinciden año y mes. Los enlaces de las páginas pasan por una dirección que devuelve la propia página; el servidor usa la dirección donde la web guarda de verdad los ficheros (y, si falla, el enlace de descarga de la propia web), y comprueba que cada descarga empiece como corresponde a su formato, porque la web responde a algunos ficheros que no tiene con su página de inicio.

Un [flujo de GitHub](.github/workflows/catalogue.yml) reconstruye cada semana el catálogo de estudios y el índice de preguntas y los publica en la [versión `catalogue`](https://github.com/aloport/centra-mcp/releases/tag/catalogue). El servidor los descarga la primera vez, comprueba su suma SHA-256 y después lee solo las páginas de los estudios nuevos, unos cinco segundos una vez al día. No hace falta registrarse y no se envía ningún dato sobre ti. Las peticiones van con el nombre `centra-mcp`, una por segundo de media.

La redacción de las preguntas sale de los cuestionarios. [`inst/extdata/wording`](inst/extdata/wording) tiene un fichero por cada estudio con microdatos. Para cada variable da la pregunta literal, el ítem si es de una batería y las respuestas tal como se imprimieron. Cada texto se ha cotejado palabra por palabra con los documentos del CENTRA, y una segunda lectura ha revisado cada asignación de variable a pregunta. Una nota avisa cuando los códigos del fichero no coinciden con los impresos.

Los datos de Zenodo tienen licencia CC BY-NC-ND 4.0: hay que citar al CENTRA, no se pueden usar con fines comerciales ni distribuir versiones modificadas de los datos.

## Estimaciones

Las herramientas usan estas funciones de R, que puedes llamar tú:

```r
library(centramcp)

ds <- load_study("barometro-2026-09")
svy_frequencies(ds, "P2005")
svy_mean(ds, "P2003", by = "C1", drop_dk_na = TRUE)
svy_crosstab(ds, "P2005", "C3")
svy_trend(lapply(c("barometro-2025-09", "barometro-2026-09"), load_study), "P2003", statistic = "mean", drop_dk_na = TRUE)
```

Cada resultado trae un bloque `method` con el peso, los casos excluidos, la base y el diseño, y una `source_note` con la cita.

Sobre los datos:

- **El peso** se detecta solo: `Peso`, `PESO` o `C_PESOS`, con la etiqueta «Coeficiente de Ponderación». Algunos ficheros no tienen (el Barómetro de junio de 2019, Identidad 2026, el Postelectoral de 2026); entonces la estimación va sin ponderar y lo dice. Si un fichero parece tener un peso que no se puede usar, el análisis se detiene en vez de dar una cifra sin ponderar.
- **Diseño.** Las muestras del CENTRA son telefónicas, estratificadas por provincia y tamaño de municipio, con cuotas de sexo y edad. El servidor reconstruye los estratos con las variables de provincia y tamaño de cada fichero, que reconoce por sus etiquetas porque los nombres cambian (`C1`, `PC1`, `P.C.1`), y los usa en la varianza. No hay conglomerados.
- **No sabe y no contesta** se reconocen por la etiqueta y se mantienen como categorías salvo con `drop_dk_na`, también cuando un fichero los declara perdidos, para que todas las oleadas de una tendencia se traten igual. También «No procede», como en las tablas del CENTRA (el servidor del CIS lo excluye siempre). Las medias no promedian códigos que no son respuestas de la escala.
- **La intención de voto no es la estimación del CENTRA.** Los resultados de intención, simpatía y recuerdo lo dicen y remiten a la «Estimación de voto» del estudio.
- **Las tendencias** usan el fichero de cada oleada, cada una con su peso y su diseño. Los nombres cambian entre oleadas y se pueden dar por estudio. La tendencia se detiene si un código significa cosas distintas en dos estudios: en junio de 2019 el 3 era Adelante Andalucía; en 2026 es Vox.
- **Se usan los ficheros SPSS** cuando el estudio los tiene. Un CSV, sin etiquetas ni valores perdidos, solo cuando no hay otra cosa. Un estudio con un fichero SPSS por lugar (las capitales de 2023) se convierte en un estudio por fichero.

Comparadas con las tablas de frecuencias que publica el CENTRA en 14 estudios de 2023 a 2026, las 485 preguntas que la lectura automática pudo emparejar con una variable coinciden con una décima de diferencia como máximo. Otras 94 tablas no se pudieron emparejar, sobre todo cruces y tablas maquetadas de otra forma. Entre preguntas casi idénticas, con las mismas respuestas, la comprobación toma la variable de cifras más próximas, y lo indica. `dev/published-tables/` la repite.

## Problemas conocidos del lado del CENTRA

- El fichero SPSS de Identidad de Andalucía 2023 está enlazado en su página, pero el servidor del CENTRA no lo tiene en ninguna dirección. Las herramientas lo dicen y ofrecen los documentos del estudio.
- Las páginas antiguas no dan el universo ni el error muestral: están en la ficha técnica.

## Ajustes

Son variables de entorno opcionales, para el apartado `env` de la configuración del cliente.

| Variable | Para qué sirve | Valor inicial |
|---|---|---|
| `CENTRA_MCP_CACHE_DIR` | Carpeta donde se guardan las descargas | `.cache/centra-mcp` en tu usuario |
| `CENTRA_MCP_CATALOGUE_URL`, `CENTRA_MCP_QUESTIONS_URL` | Catálogo e índice de preguntas publicados; `none` los desactiva | la versión `catalogue` |
| `CENTRA_MCP_CATALOGUE_REFRESH` | Segundos entre comprobaciones de estudios nuevos | 86400 |
| `CENTRA_MCP_MIN_BASE` | Base por debajo de la cual se avisa | 50 |
| `CENTRA_MCP_SUPPRESS_BASE` | Base por debajo de la cual no se muestra la cifra | 10 |
| `CENTRA_MCP_MAX_DOWNLOAD_MB` | Tamaño máximo de una descarga, en MB | 200 |
| `CENTRA_MCP_DOWNLOAD_TIMEOUT` | Tiempo máximo de una descarga, en segundos | 300 |

## Desarrollo

| Ruta | Contenido |
|---|---|
| `R/conventions.R` | Todas las reglas propias del CENTRA: pesos, estratos, valores perdidos, voto, cita |
| `R/tools.R`, `R/tools-analysis.R`, `R/tools-trend.R`, `R/server.R` | Las herramientas MCP y el servidor |
| `R/catalogue.R`, `R/search.R`, `R/questions.R`, `R/documents.R` | El catálogo de Zenodo y la web, las búsquedas, el índice de preguntas y los documentos |
| `R/published.R` | El catálogo semanal publicado en GitHub |
| `R/http.R` | El único acceso a la red |
| `R/access.R` | Localizar y descargar microdatos |
| `R/microdata.R`, `R/stats.R`, `R/multiple.R`, `R/compare.R`, `R/trend.R` | Lectura de ficheros y estimaciones, de cis-mcp |
| `tests/` | Pruebas sin conexión |
| `dev/published-tables/` | Comprobación de las estimaciones frente a las tablas que publica el CENTRA |
| `.github/` | El flujo semanal que construye y publica el catálogo |

Las pruebas nunca se conectan con el CENTRA ni con Zenodo.

## Créditos y licencia

GPL-3 (véase `LICENSE.md`), como cis-mcp. El núcleo estadístico (`stats.R`, `compare.R`, `multiple.R`, `microdata.R`, `trend.R`), la extracción de texto de los documentos, el catálogo publicado y el diseño de las herramientas proceden de [cis-mcp](https://github.com/jordi-munoz/cis-mcp) y [ceo-mcp](https://github.com/jordi-munoz/ceo-mcp), de Jordi Muñoz. Los datos los publica la Fundación Centro de Estudios Andaluces.
