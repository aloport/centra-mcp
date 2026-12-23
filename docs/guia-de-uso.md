# Guía de uso de centra-mcp

centra-mcp conecta un asistente de inteligencia artificial, como Claude, con las encuestas de la Fundación Centro de Estudios Andaluces (CENTRA). Preguntas en lenguaje corriente y el asistente busca en el catálogo, lee los cuestionarios y las fichas técnicas, y calcula porcentajes, medias y tendencias a partir de los microdatos.

Esta guía es para quien quiere usarlo en su investigación, su docencia o su trabajo. No hace falta saber programar, salvo copiar unas pocas líneas en R para instalarlo.

Es un proyecto independiente: no está afiliado al CENTRA ni cuenta con su respaldo. Está en desarrollo y puede cambiar. Sigue el modelo de [cis-mcp](https://github.com/jordi-munoz/cis-mcp), de Jordi Muñoz, para las encuestas del CIS.

**Contenido**

1. [Instalación](#1-instalación)
2. [Los microdatos](#2-los-microdatos)
3. [Qué puedes preguntar](#3-qué-puedes-preguntar)
4. [Cómo leer los resultados](#4-cómo-leer-los-resultados)
5. [Tendencias](#5-tendencias)
6. [Antes de publicar una cifra](#6-antes-de-publicar-una-cifra)
7. [Qué no puede hacer](#7-qué-no-puede-hacer)
8. [Problemas frecuentes](#8-problemas-frecuentes)
9. [Privacidad](#9-privacidad)
10. [Ajustes](#10-ajustes)

## 1. Instalación

Necesitas [R](https://cran.r-project.org/) 4.1 o posterior y un asistente que pueda usar servidores MCP instalados en tu ordenador, como Claude Desktop o Claude Code. La versión de Claude que se abre en el navegador no sirve, porque no puede poner en marcha programas en tu equipo.

### Paso 1. Instalar el paquete

En R:

```r
install.packages("remotes")
remotes::install_github("aloport/centra-mcp")
centramcp::check()
```

La última línea lee el catálogo, describe el último Barómetro y carga sus microdatos. Si muestra el título del Barómetro y su número de entrevistas, todo funciona.

### Paso 2. Conectarlo con el asistente

Primero averigua dónde está el programa `Rscript`. En R:

```r
file.path(R.home("bin"), "Rscript")
```

**Claude Desktop.** Abre *Configuración → Desarrollador → Editar configuración*. Se abrirá la carpeta del archivo `claude_desktop_config.json`. Escribe en él lo siguiente, con la ruta que te ha dado R en lugar de la del ejemplo:

```json
{
  "mcpServers": {
    "centra": {
      "command": "C:/Program Files/R/R-4.5.2/bin/Rscript.exe",
      "args": ["-e", "centramcp::serve()"]
    }
  }
}
```

Usa barras normales (`/`) también en Windows. Si el archivo ya tenía otros servidores, como el del CIS, añade solo el bloque `"centra"` dentro de `"mcpServers"`. Después cierra Claude Desktop del todo y vuelve a abrirlo.

**Claude Code.** En la terminal:

```bash
claude mcp add --scope user centra -- Rscript -e "centramcp::serve()"
```

`--scope user` hace que esté disponible en todas tus carpetas. Si la terminal no encuentra `Rscript`, escribe la ruta completa entre comillas.

### Paso 3. Probarlo

Pregunta al asistente:

> ¿Qué estudios ha hecho el CENTRA sobre identidad andaluza?

El asistente te pedirá permiso la primera vez que use cada herramienta. Todas son de consulta: ninguna modifica tus archivos ni envía nada en tu nombre.

### Actualizar

Cierra el asistente, repite `remotes::install_github("aloport/centra-mcp")` en R y vuelve a abrirlo. En Windows, la instalación puede fallar si el asistente sigue abierto.

## 2. Los microdatos

No tienes que hacer nada. El CENTRA publica sus microdatos en abierto: los del Barómetro y algunos estudios en Zenodo, y los de los estudios electorales y de identidad en su web. El servidor descarga el fichero de un estudio la primera vez que lo analizas (alrededor de un megabyte) y lo guarda.

Si quieres dejarlo todo preparado, o vas a trabajar sin conexión, descarga de una vez los unos sesenta ficheros, que tardan un par de minutos:

```r
centramcp::update_questions()
```

Algunos estudios no tienen microdatos: los que solo publicaron un informe, como los sondeos sobre la COVID-19 de 2020 y 2021, o los recientes que aún no los han publicado. Con ellos puedes leer los documentos, pero no calcular.

## 3. Qué puedes preguntar

Escribe como le hablarías a un colega. Cuanto más concretes el tema y las fechas, mejor. Si sabes de qué estudio se trata, dilo.

| Para… | Puedes preguntar… |
|---|---|
| Saber si se ha preguntado algo | «¿Ha preguntado el CENTRA por la inmigración? ¿En qué Barómetros y con qué redacción?» |
| Encontrar estudios | «Busca los estudios electorales del CENTRA desde 2022.» |
| Conocer un estudio | «Dame la ficha técnica del preelectoral de 2026: muestra, fechas, método y error.» |
| Leer un cuestionario | «¿Cómo se formula en el Barómetro de septiembre de 2026 la pregunta de intención de voto?» |
| Ver las variables | «¿Qué variables sobre ideología y recuerdo de voto hay en el Barómetro de junio de 2026?» |
| Calcular porcentajes | «¿Con qué partido simpatizan los andaluces según el último Barómetro?» |
| Cruzar variables | «Cruza la simpatía de partido con el sexo.» |
| Calcular medias | «Calcula la media de autoubicación ideológica por provincia.» |
| Comparar grupos | «¿Hay diferencias entre hombres y mujeres en ideología? ¿Son significativas?» |
| Ver una evolución | «¿Cómo ha evolucionado la valoración de Juanma Moreno desde 2023?» |
| Leer la estimación oficial | «¿Qué estimación de voto publicó el CENTRA en el preelectoral de 2026?» |
| Saber qué tienes | «¿Qué microdatos del CENTRA tengo en el ordenador?» |

### Consejos

- **La búsqueda va por palabras, no por significado.** Si no aparece lo que esperas, propón sinónimos: «inmigración», «inmigrantes» y «extranjeros»; «vivienda» y «alquiler».
- **Pide ver la redacción de la pregunta** antes de interpretar una cifra y, sobre todo, antes de comparar dos estudios. Las etiquetas de los ficheros a veces abrevian el cuestionario; `centra_describe_variables` da la pregunta literal del cuestionario, el ítem de la batería y las respuestas tal como se imprimieron, cotejados palabra por palabra.
- **Comprueba qué variable ha usado.** Los nombres cambian de un estudio a otro, incluso entre Barómetros (`P2008b`, `P2008A`).
- **El Barómetro es un solo PDF.** Contiene la ficha técnica, el cuestionario, las tablas de frecuencias, la estimación de voto y los cruces. Pide al asistente que busque en él el número de la pregunta.
- **Pide una tabla o un gráfico**, si tu asistente sabe hacerlos. Pídele que incluya la nota de fuente.

### Un ejemplo completo

> ¿Se sitúan las mujeres andaluzas más a la izquierda que los hombres? Usa el Barómetro de septiembre de 2026.

El asistente busca la variable (`P2003`, la escala de 1 a 10), aparta a quienes no saben o no contestan, aplica el peso y los estratos y compara los dos grupos:

| | Media | Intervalo del 95 % | Entrevistas |
|---|---|---|---|
| Hombres | 5,26 | 5,16 a 5,36 | 1.725 |
| Mujeres | 5,25 | 5,15 a 5,34 | 1.781 |
| Diferencia | −0,01 | −0,16 a 0,13 | |

Las dos medias son casi iguales y el intervalo de la diferencia incluye el cero (p = 0,84): con este estudio **no hay diferencia** entre hombres y mujeres. Es el tipo de conclusión que debería darte el asistente; si te presenta una diferencia como un hecho, pídele que compruebe si es significativa.

## 4. Cómo leer los resultados

Cada resultado incluye los datos necesarios para valorarlo. Si el asistente no los menciona, pídeselos.

**Peso.** El servidor usa el del fichero y dice cuál es (`Peso`, `PESO` o `C_PESOS`). Las muestras del CENTRA dan a cada provincia un mínimo de entrevistas (200 o 300) y reparten el resto según la población, así que sin peso las provincias pequeñas pesarían de más. Algunos ficheros no traen peso, como el Barómetro de junio de 2019 o el Postelectoral de 2026; entonces la cifra va sin ponderar y el resultado lo dice. En el Postelectoral de 2026 las cifras sin ponderar coinciden con las tablas publicadas.

**Diseño.** Las muestras son telefónicas y estratificadas por provincia y tamaño de municipio. El servidor reconstruye esos estratos y los usa al calcular los intervalos.

**Base.** Es el número de entrevistas con el que se ha calculado la cifra. Por debajo de 50 casos, el resultado lleva un aviso (`low_base`). Por debajo de 10, no se muestra.

**Quienes no contestan.** En los porcentajes, «No sabe» y «No contesta» cuentan como categorías, igual que en las tablas del CENTRA. Lo mismo «No procede» (la pregunta no se hizo a esa persona), porque así lo publica el CENTRA. En las medias se excluyen los tres. Si quieres porcentajes solo sobre quienes responden, pídelo, y dilo cuando los uses.

**Intervalos de confianza.** Son aproximados: las muestras del CENTRA usan cuotas de sexo y edad, no una selección aleatoria pura.

**Diferencias entre grupos.** Para saber si dos grupos difieren, pide que los compare. Mirar si sus intervalos se solapan puede llevar a error.

**Voto.** La intención de voto que se calcula es la **respuesta directa**, no la estimación del CENTRA, y no debe presentarse como un pronóstico. La simpatía de partido tampoco es intención de voto. El recuerdo de voto no coincide con el resultado electoral: hay quien olvida, calla o cambia lo que votó. Cuando el estudio tiene «Estimación de voto», el resultado lo indica y puedes pedir al asistente que la lea.

## 5. Tendencias

No hay ficheros acumulados: cada Barómetro es un fichero. Para una evolución, el servidor estima cada oleada con su propio peso y su propio diseño. Puede usar toda la serie del Barómetro o los estudios que le digas.

> ¿Cómo ha evolucionado la autoubicación ideológica de los andaluces? Dame el Barómetro de junio de cada año.

| Barómetro | Media en la escala de 1 a 10 |
|---|---|
| Junio de 2019 | 5,48 (sin ponderar) |
| Junio de 2020 | 5,05 |
| Junio de 2021 | 5,43 |
| Junio de 2022 | 5,56 |
| Junio de 2023 | 4,97 |
| Junio de 2024 | 5,16 |
| Junio de 2025 | 5,30 |
| Junio de 2026 | 5,23 |

Los 28 Barómetros se calculan en un par de segundos cuando los ficheros ya están descargados.

### Qué debes tener en cuenta

- **Los nombres cambian.** La valoración de Juanma Moreno se llama `P2002_VAL_1` en 2023 y 2025 y `P2002A_P2002VAL1` en 2026. Puedes dar el nombre de cada estudio: el asistente sabe hacerlo si se lo pides.
- **Los códigos cambian.** En junio de 2019 la simpatía por Adelante Andalucía tenía el código 3; en 2026, el 3 es Vox. Si un código significa cosas distintas en dos estudios, la tendencia se detiene en vez de mezclarlos. Pide entonces una estimación por estudio y compara por la etiqueta del partido.
- **La redacción cambia.** El resultado enumera, estudio a estudio, las diferencias de redacción y de categorías. Léelas antes de hablar de una tendencia.
- **El primer Barómetro no tiene peso.** El resultado lo avisa.

## 6. Antes de publicar una cifra

Un asistente puede elegir mal la variable, confundir un estudio con otro o redactar una conclusión más fuerte de lo que permiten los datos. Las cifras las calcula R y no el modelo, pero la elección y la interpretación hay que revisarlas.

- [ ] La redacción de la pregunta es la que crees. Compruébala en el cuestionario.
- [ ] La variable, las categorías y los filtros son los correctos.
- [ ] El peso y la base tienen sentido.
- [ ] Si hablas de una diferencia, la has contrastado.
- [ ] Si hablas de una tendencia, has leído las diferencias entre estudios.
- [ ] Si el CENTRA publica la misma cifra en sus tablas, coinciden. Puedes pedir al asistente que lo compruebe en el documento de frecuencias.
- [ ] Citas la fuente.

Para citar, usa la **nota de fuente** que acompaña a cada resultado:

> Fuente: Fundación Centro de Estudios Andaluces (CENTRA), Barómetro Andaluz de septiembre de 2026, trabajo de campo 2026-09-11 a 2026-09-25, https://doi.org/10.5281/zenodo.24553237. Cálculo propio a partir de los microdatos: ponderado con Peso; n = 3.600; intervalos de confianza del 95%. No son cifras oficiales del CENTRA.

### Reproducir el cálculo

Los mismos cálculos están disponibles en R, y así puedes guardar el código con tu trabajo:

```r
library(centramcp)

ds <- load_study("barometro-2026-09")
svy_mean(ds, "P2003", by = "C3", drop_dk_na = TRUE)
svy_compare(ds, "P2003", by = "C3", statistic = "mean")
svy_frequencies(ds, "P2005")

waves <- lapply(c("barometro-2025-06", "barometro-2026-06"), load_study)
svy_trend(waves, "P2003", statistic = "mean", drop_dk_na = TRUE)
```

Puedes pedir al asistente que te escriba el código equivalente a lo que ha hecho.

### Hasta qué punto son fiables las cifras

Los cálculos se han comparado con las tablas de frecuencias que publica el CENTRA en 14 estudios de 2023 a 2026: las 485 preguntas que la lectura automática del PDF pudo emparejar con una variable coinciden con una décima de diferencia como máximo. Otras 94 tablas no se pudieron emparejar, sobre todo cruces y tablas maquetadas de otra forma. `dev/published-tables/compare.R` repite la comprobación.

## 7. Qué no puede hacer

- Calcular la estimación de voto. Puede leer la que publica el CENTRA.
- Analizar estudios cuyos microdatos no ha publicado el CENTRA.
- Leer los documentos que la web enlaza pero no sirve, como el fichero de Identidad 2023.
- Ajustar modelos, como una regresión. Para eso, carga los datos en R con `load_study()`.

## 8. Problemas frecuentes

Los mensajes del servidor están en inglés. El asistente suele explicarlos.

| Qué ocurre | Qué hacer |
|---|---|
| El servidor no aparece en Claude Desktop | Revisa la ruta de `Rscript` y las comas y llaves del archivo de configuración. Cierra el programa del todo y vuelve a abrirlo. |
| `there is no package called 'centramcp'` | El paquete no está instalado en la versión de R que usa el asistente. Instálalo desde esa misma versión. |
| `… is not a study in the catalogue of the CENTRA` | Pide al asistente que busque el estudio: el mensaje propone identificadores parecidos. |
| `The CENTRA publishes no usable microdata for …` | Ese estudio no tiene microdatos. Puedes leer sus documentos. |
| `Could not download … the CENTRA links to it, but its server does not return the file` | El enlace está roto en la web del CENTRA. El mensaje propone otros documentos del estudio. |
| `… seems to have a weight, but none can be used automatically` | Mira en la ficha técnica cómo se pondera el estudio y díselo al asistente. |
| `The mean of … would include codes that are not answers` | Hay códigos que no son puntos de la escala. Indica al asistente cuáles debe excluir. |
| `The codes of … mean different things` | En una tendencia, un código cambia de significado entre estudios. Pide una estimación por estudio. |
| `there were too many requests` | La web ha limitado las peticiones. El servidor espera al menos 15 minutos; lo que ya está en tu ordenador sigue funcionando. |
| No encuentra una pregunta que sabes que existe | Prueba con otras palabras, o da el estudio y pide la lista de sus preguntas. |

Si el problema continúa, ejecuta `centramcp::check()` en R y abre una [incidencia en GitHub](https://github.com/aloport/centra-mcp/issues) con el resultado, el estudio y tu pregunta.

## 9. Privacidad

- **El servidor funciona en tu ordenador**, y los microdatos se quedan en él. Al asistente le llegan los resultados agregados, las descripciones de las variables y el texto de los documentos, no las respuestas de cada entrevista.
- **Lo que escribes y los resultados sí pasan por el asistente**, según las condiciones de su proveedor.
- **A la web del CENTRA, a Zenodo y a GitHub les llegan las descargas**, con el nombre `centra-mcp` y sin ningún dato sobre ti, aparte de la dirección IP, como en cualquier visita a una web.

Los archivos se guardan en la carpeta `.cache/centra-mcp` de tu usuario. Puedes borrarla cuando quieras: se perderán las descargas, que se repiten cuando hagan falta.

## 10. Ajustes

Son opcionales. Se definen en el apartado `env` de la configuración.

| Variable | Para qué sirve | Valor inicial |
|---|---|---|
| `CENTRA_MCP_CACHE_DIR` | Carpeta donde se guardan las descargas | `.cache/centra-mcp` |
| `CENTRA_MCP_CATALOGUE_URL`, `CENTRA_MCP_QUESTIONS_URL` | Catálogo e índice de preguntas publicados; `none` los desactiva | la versión `catalogue` del repositorio |
| `CENTRA_MCP_CATALOGUE_REFRESH` | Segundos entre comprobaciones de estudios nuevos | 86400 |
| `CENTRA_MCP_MIN_BASE` | Base por debajo de la cual se avisa | 50 |
| `CENTRA_MCP_SUPPRESS_BASE` | Base por debajo de la cual no se muestra la cifra | 10 |
| `CENTRA_MCP_MAX_DOWNLOAD_MB` | Tamaño máximo de una descarga, en MB | 200 |
| `CENTRA_MCP_DOWNLOAD_TIMEOUT` | Tiempo máximo de una descarga, en segundos | 300 |

## Créditos

centra-mcp es obra de Alberto López Ortega y se distribuye con licencia GPL-3. Es una adaptación de [cis-mcp](https://github.com/jordi-munoz/cis-mcp) y [ceo-mcp](https://github.com/jordi-munoz/ceo-mcp), de Jordi Muñoz, de los que proceden el núcleo estadístico, la lectura de documentos, el catálogo publicado y el diseño de las herramientas. Los datos los publica la Fundación Centro de Estudios Andaluces.
