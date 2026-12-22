# MCP tools for the catalogue and the documents; those that use the microdata
# are in tools-analysis.R. Adapted from cis-mcp (Jordi Muñoz).
#
# mcptools does not let a server send its own instructions to the client, so the
# recommended workflow is in the descriptions of the tools that start it.

WORKFLOW <- paste(
  "Workflow: find studies with centra_search_studies (Bar\u00f3metro Andaluz since 2019, electoral, identity and social trends",
  "studies of the Fundaci\u00f3n Centro de Estudios Andaluces, centrA); find who asked a question with centra_search_questions;",
  "centra_get_study gives a study's technical details, documents and microdata; centra_read_document reads the documents.",
  "For figures use the microdata: centra_list_variables and centra_describe_variables, then centra_frequencies,",
  "centra_multiple_response, centra_crosstab, centra_summarize or centra_compare; centra_trend for several studies.",
  "Everything is in Spanish, and the search is by words, not by meaning: translate the topic, write accents, and give two",
  "or three synonyms in alternative_queries. Always give the study and its fieldwork dates."
)

READ_ONLY <- list(read_only_hint = TRUE, idempotent_hint = TRUE, open_world_hint = TRUE)

# Drop empty fields so that the JSON sent to the client has no nulls or {}.
compact <- function(x) {
  if (!is.list(x) || inherits(x, "data.frame")) {
    return(x)
  }
  keep_class <- inherits(x, "AsIs")
  x <- lapply(x, compact)
  x <- x[!vapply(x, is.null, logical(1))]
  if (keep_class) class(x) <- "AsIs"
  x
}

# Turn errors into tool results flagged as errors, so the model can read the
# BLOCKED message and act on it.
run_tool <- function(expr) {
  tryCatch(compact(expr), error = function(e) ellmer::ContentToolResult(error = conditionMessage(e)))
}

tool_search_studies <- function(query = NULL, alternative_queries = NULL, series = NULL, year_from = NULL, year_to = NULL,
                                has_microdata = NULL, order = NULL, limit = 20, offset = 0) {
  run_tool(search_studies(query, alternative_queries, series, year_from, year_to, has_microdata, order, limit, offset))
}

tool_get_study <- function(study) {
  run_tool({
    record <- get_study(study)
    record$microdata_on_this_computer <- !is.null(read_meta(record$id)$file)
    record
  })
}

tool_search_questions <- function(query = NULL, alternative_queries = NULL, studies = NULL, year_from = NULL, year_to = NULL,
                                  search_answers = FALSE, limit = 20, offset = 0) {
  run_tool(search_questions(query, alternative_queries, studies, year_from, year_to, search_answers, limit, offset))
}

tool_read_document <- function(study, document = "questionnaire", search = NULL, start_page = 1, max_chars = 12000) {
  run_tool({
    max_chars <- suppressWarnings(as.integer(max_chars))
    if (length(max_chars) != 1 || is.na(max_chars)) blocked("max_chars must be a number.")
    read_document(study, document, search, start_page, max(1000, min(max_chars, 40000)))
  })
}

search_arguments <- function(example) {
  list(
    alternative_queries = ellmer::type_array(
      ellmer::type_string(),
      paste0(
        "Up to six other ways of saying the same, as separate searches whose results are merged: synonyms, older or more ",
        "formal terms, singular and plural. ", example
      ),
      required = FALSE
    ),
    year_from = ellmer::type_integer("First year of fieldwork, e.g. 2020.", required = FALSE),
    year_to = ellmer::type_integer("Last year of fieldwork, e.g. 2026.", required = FALSE)
  )
}

centra_tools <- function() c(catalogue_tools(), analysis_tools(), trend_tools())

catalogue_tools <- function() {
  list(
    ellmer::tool(
      tool_search_studies,
      name = "centra_search_studies",
      description = paste(
        "Search the surveys of the Fundaci\u00f3n Centro de Estudios Andaluces (centrA, Junta de Andaluc\u00eda): the quarterly",
        "Bar\u00f3metro Andaluz since June 2019, pre- and post-electoral studies, the yearly Identidad de Andaluc\u00eda survey, social",
        "trends studies and other research data on Zenodo. The search covers titles, summaries, the blocks of the questionnaire,",
        "keywords and, for studies already indexed, the labels of their questions (matched_questions). Without query, lists",
        "studies by date. Study ids look like \"barometro-2026-06\" or \"identidad-de-andalucia-2025\".", WORKFLOW
      ),
      arguments = c(
        list(query = ellmer::type_string(
          "Words in Spanish, all of them required, e.g. \"identidad andaluza\", \"preelectoral 2026\", \"inmigraci\u00f3n\".",
          required = FALSE
        )),
        search_arguments("E.g. for housing: [\"vivienda\", \"alquiler\", \"acceso a la vivienda\"]."),
        list(
          series = ellmer::type_enum(
            c("barometro", "electorales", "identidad", "tendencias", "otros"),
            "Only one series of studies.",
            required = FALSE
          ),
          has_microdata = ellmer::type_boolean("true for only studies with microdata.", required = FALSE),
          order = ellmer::type_enum(
            c("relevance", "newest", "oldest"),
            "Order of the results (default relevance with a query, newest without).",
            required = FALSE
          ),
          limit = ellmer::type_integer("Studies to return (default 20, maximum 100).", required = FALSE),
          offset = ellmer::type_integer("Offset for paging.", required = FALSE)
        )
      ),
      annotations = do.call(ellmer::tool_annotations, c(list(title = "Search centrA studies"), READ_ONLY))
    ),
    ellmer::tool(
      tool_get_study,
      name = "centra_get_study",
      description = paste(
        "Details of one centrA study: fieldwork dates, universe, sample size and design, sampling error, fieldwork firm and cost,",
        "summary, the blocks of the questionnaire, the documents by type (technical_sheet, questionnaire, frequencies,",
        "vote_estimate, crosstabs, full_report, codebook, readme), the microdata files, the DOI, the licence and how to cite it."
      ),
      arguments = list(study = ellmer::type_string("Study id, e.g. \"barometro-2026-06\", or its Zenodo record number or DOI.")),
      annotations = do.call(ellmer::tool_annotations, c(list(title = "centrA study details"), READ_ONLY))
    ),
    ellmer::tool(
      tool_search_questions,
      name = "centra_search_questions",
      description = paste(
        "Search the questions of the centrA's studies, by the labels of the variables in their SPSS files: which studies asked",
        "something, when, and under which variable name. With studies and no query, lists their questions. Labels can be",
        "shorter than the questionnaire: read it before quoting. Names and codes change between studies, also within the",
        "Bar\u00f3metro (P2008b, P2008A): check each study before a trend."
      ),
      arguments = c(
        list(query = ellmer::type_string(
          "Words in Spanish, all of them required, e.g. \"sentimiento andaluz\" or \"Juanma Moreno\". Required unless studies are given.",
          required = FALSE
        )),
        search_arguments("E.g. for nationalism: [\"sentimiento de pertenencia\", \"identidad\", \"Linz-Moreno\"]."),
        list(
          studies = ellmer::type_array(ellmer::type_string(), "Only these studies, by id.", required = FALSE),
          search_answers = ellmer::type_boolean("Also search the labels of the answers, e.g. party names.", required = FALSE),
          limit = ellmer::type_integer("Questions to return (default 20, maximum 200).", required = FALSE),
          offset = ellmer::type_integer("Offset for paging.", required = FALSE)
        )
      ),
      annotations = do.call(ellmer::tool_annotations, c(list(title = "Search centrA questions"), READ_ONLY))
    ),
    ellmer::tool(
      tool_read_document,
      name = "centra_read_document",
      description = paste(
        "Read a document of a centrA study, by pages or searching for words in it. Types: technical_sheet, questionnaire,",
        "frequencies, vote_estimate (the centrA's estimate of the vote), crosstabs, full_report (each Bar\u00f3metro is one PDF with",
        "all of these), codebook (the record layout on Zenodo, with the text of every variable), readme, report. Use search",
        "with large documents, and call again with next_start_page to go on reading."
      ),
      arguments = list(
        study = ellmer::type_string("Study id, e.g. \"barometro-2026-06\"."),
        document = ellmer::type_string(
          "Type of document (default questionnaire) or the file name of one, as given by centra_get_study.",
          required = FALSE
        ),
        search = ellmer::type_string("Return only the passages with this text, ignoring accents and case, e.g. \"P2007\".", required = FALSE),
        start_page = ellmer::type_integer("Page to start from (default 1).", required = FALSE),
        max_chars = ellmer::type_integer("Characters to return (default 12000, maximum 40000).", required = FALSE)
      ),
      annotations = do.call(ellmer::tool_annotations, c(list(title = "Read a centrA document"), READ_ONLY))
    )
  )
}
