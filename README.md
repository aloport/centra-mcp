# centra-mcp

**English** · [Español](README.es.md)

An MCP server for the surveys of the Fundación Centro de Estudios Andaluces (CENTRA, Junta de Andalucía), in R. It lets an AI assistant search the Barómetro Andaluz since 2019 and the CENTRA's electoral, identity and social trends studies, find which studies asked a question, read questionnaires, technical sheets and frequency tables, and compute weighted estimates and trends from the microdata.

**In development.** The tools and their names can still change.

This is an independent project. It is not affiliated with or endorsed by the CENTRA.

It is adapted from [cis-mcp](https://github.com/jordi-munoz/cis-mcp) by Jordi Muñoz, which gives it its statistical core, its reading of documents and the design of its tools. There is a [user guide in Spanish](docs/guia-de-uso.md), with examples of questions, how to read the results and solutions to common problems.

## Dashboard

[**Pulso Andaluz**](https://aloport.github.io/pulso-andaluz/) is a public dashboard made with this package. It follows 62 indicators across the 28 Barómetros since June 2019, the yearly Identidad de Andalucía surveys and the Andalusian respondents of the CIS monthly barometers since 2023, harmonised wave by wave, with:

- 95% confidence intervals, and the change from the previous wave with its own interval;
- breakdowns by sex, age, province, size of municipality, education and ideology;
- maps of the eight provinces, which can be played wave by wave;
- the verbatim wording of every question in every wave, with the words that changed marked;
- the elections and the COVID-19 state of alarm on every series.

Every indicator is checked against the CENTRA's published frequency tables: some 3,500 figures, nearly all reproduced within a tenth of a point. The dashboard also covers every question asked in three or more Barómetros. A [workflow](.github/workflows/dashboard.yml) rebuilds it every week from [`dashboard/build.R`](dashboard/build.R). It publishes estimates, never the microdata.

## Installation

You need R 4.1 or later. In R:

```r
install.packages("remotes")
remotes::install_github("aloport/centra-mcp")
centramcp::check()
```

`check()` reads the catalogue, describes the latest Barómetro and loads its microdata. Then add the server to your assistant. For Claude Code:

```bash
claude mcp add --scope user centra -- Rscript -e "centramcp::serve()"
```

For Claude Desktop, in `claude_desktop_config.json` (Settings → Developer → Edit Config):

```json
{ "mcpServers": { "centra": { "command": "Rscript", "args": ["-e", "centramcp::serve()"] } } }
```

If `Rscript` is not found, which is usual on Windows, give its full path. In R, `file.path(R.home("bin"), "Rscript")` shows it.

To update, close the assistant, run `remotes::install_github()` again and restart it.

## What you can ask

- Which Barómetros asked about immigration? With which wording?
- Show me the technical sheet of the pre-electoral study of 2026.
- What share of Andalusians feel closest to each party, by province?
- Has the rating of Juanma Moreno changed since 2023? Is the change significant?
- How has self-placement on the left-right scale evolved since 2019?
- What does the Identidad de Andalucía survey say about the Linz-Moreno question?

The assistant chooses the variables and words the conclusions, and it can make mistakes. Check the wording of the question, the variable and the base before you publish a figure.

## Tools

| Tool | What it does |
|---|---|
| `centra_search_studies` | Finds studies by title, summary, blocks of the questionnaire, keywords and the labels of their questions |
| `centra_search_questions` | Finds questions by the labels of the variables, with the studies and dates that asked them, or lists the questions of a study |
| `centra_get_study` | Fieldwork, universe, sample, design, sampling error, fieldwork firm, cost, documents, microdata, DOI, licence and citation of a study |
| `centra_read_document` | Reads or searches a technical sheet, questionnaire, frequency tables, vote estimate, crosstabs, the full report of a Barómetro, the record layout or the README |
| `centra_list_variables`, `centra_describe_variables` | Variables in the microdata of a study: labels, categories, missing values, weight, design |
| `centra_frequencies`, `centra_crosstab` | Weighted percentages, with confidence intervals |
| `centra_multiple_response` | Questions with several answers stored in several variables |
| `centra_summarize`, `centra_compare` | Means of scales and indices, and differences between groups |
| `centra_trend` | Evolution of an answer or a mean over several studies, for example every Barómetro since 2019 |
| `centra_available_datasets` | Microdata already on your computer |

Good to know:

- The search works by words, in Spanish. The assistant is told to try synonyms.
- Study ids look like `barometro-2026-06`, `identidad-de-andalucia-2025` or `estudio-preelectoral-elecciones-autonomicas-2026`. Zenodo record numbers, DOIs and phrases like "barómetro junio 2026" work too.
- Every Barómetro publishes its technical sheet, questionnaire, frequency tables, vote estimate and crosstabs as one PDF. Searching it for a question number, such as `P2007`, goes to the part needed.

## Where the data come from

The CENTRA has no catalogue API. The server joins two sources:

- **Zenodo**, communities [`fcentra`](https://zenodo.org/communities/fcentra) and [`fcentrabar`](https://zenodo.org/communities/fcentrabar): every Barómetro with its microdata, record layout and README, fieldwork dates, licence and DOI, and some other studies.
- **The CENTRA's website**, sections [Barómetro](https://www.centrodeestudiosandaluces.es/barometro) and [Encuestas](https://www.centrodeestudiosandaluces.es/encuestas): the technical details of each study, its summary, the blocks of its questionnaire and its documents. Electoral and identity studies keep their microdata there.

A page and a Zenodo record are the same study when the page cites the record's DOI or, for the Barómetro, when they have the same year and month. The pages link to their files through an address that answers with the page itself; the server uses the address where the website really keeps them (and, if that fails, the website's own download link), and checks that every download starts as its format does, because the website answers some missing files with its home page.

A [GitHub workflow](.github/workflows/catalogue.yml) rebuilds the catalogue of studies and the index of questions every week and publishes them in the [`catalogue` release](https://github.com/aloport/centra-mcp/releases/tag/catalogue). The server downloads them on first use, checks their SHA-256 checksums, and then reads only the pages of newer studies, about five seconds once a day. It needs no registration and sends no information about you. Requests are sent as `centra-mcp`, one per second on average.

The wording of the questions comes from the questionnaires. [`inst/extdata/wording`](inst/extdata/wording) has a file for each study with microdata. For every variable it gives the verbatim question, the item of a battery and the answers as printed. Each text was checked word for word against the CENTRA's documents, and each match of variable to question was checked by a second reader. A note says when the codes of the file differ from the printed ones.

The data on Zenodo are licensed CC BY-NC-ND 4.0: cite the CENTRA, no commercial use, and no distribution of modified versions of the data.

## Estimates

The tools use these R functions, which you can also call yourself:

```r
library(centramcp)

ds <- load_study("barometro-2026-09")
svy_frequencies(ds, "P2005")
svy_mean(ds, "P2003", by = "C1", drop_dk_na = TRUE)
svy_crosstab(ds, "P2005", "C3")
svy_trend(lapply(c("barometro-2025-09", "barometro-2026-09"), load_study), "P2003", statistic = "mean", drop_dk_na = TRUE)
```

Every result has a `method` block with the weight, the cases excluded, the base and the design, and a `source_note` with the citation.

Things to know about the data:

- **Weights** are found by themselves: `Peso`, `PESO` or `C_PESOS`, labelled "Coeficiente de Ponderación". Some files have none (the Barómetro of June 2019, Identidad 2026, the post-electoral study of 2026); estimates are then unweighted and say so. If a file seems to have a weight that cannot be used, the analysis stops instead of running unweighted.
- **Design.** The CENTRA's samples are telephone surveys stratified by province and size of municipality, with quotas of sex and age. The server rebuilds the strata from the province and size variables of each file, which it recognises by their labels because the names change (`C1`, `PC1`, `P.C.1`), and uses them in the variance. There are no clusters.
- **Don't know and no answer** are recognised by their labels and kept as categories unless `drop_dk_na` is set, also when a file declares them missing, so that every wave of a trend is treated alike. "No procede" too, as in the CENTRA's tables (unlike the CIS server, which always leaves it out). Means refuse codes that are not answers on the scale.
- **Vote intention is not the CENTRA's estimate.** Results on intention, party sympathy and recall say so, and point to the study's "Estimación de voto".
- **Trends** use the file of each wave, each with its own weight and design. Names change between waves, so they can be given per study. The trend stops if a code means different things in two studies: in June 2019 code 3 was Adelante Andalucía, in 2026 it is Vox.
- **Only SPSS files are used** when a study has one. A CSV, without labels or missing values, is used only when there is nothing else. A study with one SPSS file for each place (the capitals of 2023) becomes one study for each file.

Compared with the frequency tables the CENTRA publishes for 14 studies from 2023 to 2026, all 485 questions that the automatic reading could match to a variable agree within 0.1 points. Another 94 tables could not be matched, mostly crosstabs and tables laid out in other ways. Among questions worded almost alike, with the same answers, the check takes the variable whose figures are closest, and says so. `dev/published-tables/` repeats it.

## Known problems on the CENTRA's side

- The SPSS file of Identidad de Andalucía 2023 is linked from its page, but the CENTRA's server does not have it at any address. The tools say so and offer the study's documents.
- Older pages do not give the universe or the sampling error: they are in the technical sheet.

## Settings

They are optional environment variables, for the `env` block of the client's configuration.

| Variable | What it sets | Default |
|---|---|---|
| `CENTRA_MCP_CACHE_DIR` | Folder for what the server downloads | `.cache/centra-mcp` in your user folder |
| `CENTRA_MCP_CATALOGUE_URL`, `CENTRA_MCP_QUESTIONS_URL` | Published catalogue and index of questions; `none` turns them off | the `catalogue` release |
| `CENTRA_MCP_CATALOGUE_REFRESH` | Seconds between checks for new studies | 86400 |
| `CENTRA_MCP_MIN_BASE` | Estimates with fewer cases have a warning | 50 |
| `CENTRA_MCP_SUPPRESS_BASE` | Estimates with fewer cases are not shown | 10 |
| `CENTRA_MCP_MAX_DOWNLOAD_MB` | Largest download, in MB | 200 |
| `CENTRA_MCP_DOWNLOAD_TIMEOUT` | Longest download, in seconds | 300 |

## Development

| Path | Contents |
|---|---|
| `R/conventions.R` | Every rule that is specific to the CENTRA: weights, strata, missing values, vote variables, citation |
| `R/tools.R`, `R/tools-analysis.R`, `R/tools-trend.R`, `R/server.R` | The MCP tools and the server |
| `R/catalogue.R`, `R/search.R`, `R/questions.R`, `R/documents.R` | The catalogue from Zenodo and the website, the searches, the index of questions and the documents |
| `R/published.R` | The weekly catalogue published on GitHub |
| `R/http.R` | The only network access |
| `R/access.R` | Finding and downloading microdata |
| `R/microdata.R`, `R/stats.R`, `R/multiple.R`, `R/compare.R`, `R/trend.R` | Reading files and computing estimates, from cis-mcp |
| `tests/` | Offline tests |
| `dev/published-tables/` | Live check of the estimates against the tables published by the CENTRA |
| `.github/` | The weekly workflow that builds and publishes the catalogue |

The tests never contact the CENTRA or Zenodo.

## Credits and licence

GPL-3 (see `LICENSE.md`), as cis-mcp. The statistical core (`stats.R`, `compare.R`, `multiple.R`, `microdata.R`, `trend.R`), the extraction of text from documents, the published catalogue and the design of the tools are adapted from [cis-mcp](https://github.com/jordi-munoz/cis-mcp) and [ceo-mcp](https://github.com/jordi-munoz/ceo-mcp) by Jordi Muñoz. The data are published by the Fundación Centro de Estudios Andaluces.
