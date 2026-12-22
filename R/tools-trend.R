# The tool for trends: the same question in several studies, from the file of
# each. Adapted from cis-mcp (Jordi Muñoz).

# The Barómetro files are about a megabyte each: all of them can be read.
MAX_TREND_FILES <- 40

# "P2007", or "barometro-2019-06=P2008b; barometro-2022-12=P2008A" if the name
# changes.
variable_by_study <- function(variable) {
  variable <- paste(unlist(variable), collapse = ",")
  if (!grepl("=", variable, fixed = TRUE)) {
    return(variable)
  }
  parts <- trimws(strsplit(variable, ";", fixed = TRUE)[[1]])
  pairs <- strsplit(parts[nzchar(parts)], "=", fixed = TRUE)
  if (any(lengths(pairs) != 2)) blocked("Give the names as \"barometro-2019-06=P2008b; barometro-2022-12=P2008A\".")
  stats::setNames(
    lapply(pairs, function(p) trimws(p[2])),
    vapply(pairs, function(p) normalise_code(trimws(p[1])), character(1))
  )
}

# The studies of a trend: those given, or those of a series in some years.
trend_studies <- function(studies, series, year_from, year_to, variable) {
  ids <- as.character(unlist(studies))
  if (is.list(variable)) ids <- unique(c(ids, names(variable)))
  if (length(ids)) {
    return(unique(vapply(ids, normalise_code, character(1), USE.NAMES = FALSE)))
  }
  if (is.null(series)) blocked("Give the studies, or a series (such as \"barometro\") and optionally years.")
  found <- search_studies(series = series, year_from = year_from, year_to = year_to, has_microdata = TRUE, order = "oldest", limit = 100)
  vapply(found$studies, `[[`, "", "id")
}

tool_trend <- function(variable, studies = NULL, series = NULL, year_from = NULL, year_to = NULL, statistic = "proportion",
                       codes = NULL, weight = "auto", filters = NULL, drop_dk_na = NULL, exclude_codes = NULL,
                       conf_level = 0.95, limit = 40, max_categories = 8) {
  run_tool({
    variable <- variable_by_study(variable)
    ids <- trend_studies(studies, series, year_from, year_to, variable)
    if (length(ids) < 2) blocked("A trend needs two or more studies with microdata; found %d.", length(ids))
    if (length(ids) > MAX_TREND_FILES) blocked("Give at most %d studies; found %d. Narrow the years.", MAX_TREND_FILES, length(ids))
    datasets <- lapply(ids, load_study)
    result <- svy_trend(datasets, variable,
      statistic = statistic, codes = codes, limit = clean_limit(limit, 400), max_categories = clean_limit(max_categories, 60),
      weight = weight, filters = filters, drop_dk_na = drop_dk_na %||% (statistic == "mean"),
      exclude_codes = exclude_codes, conf_level = conf_level
    )
    compact_trend(result)
  })
}

# The design is the same text in every wave: it is said once.
compact_trend <- function(result) {
  designs <- unique(vapply(result$waves, function(w) w$design %||% "", character(1)))
  if (length(designs) == 1) {
    result$method$design <- designs
    result$waves <- lapply(result$waves, function(w) w[names(w) != "design"])
  }
  result
}

trend_tools <- function() {
  shared <- analysis_arguments()
  string <- function(...) ellmer::type_string(...)
  list(
    ellmer::tool(
      tool_trend,
      name = "centra_trend",
      description = paste(
        "Evolution of an answer or a mean over several CENTRA studies, from the file of each, each with its own weight,",
        "design and confidence intervals: for example every Bar\u00f3metro Andaluz since 2019 (series=\"barometro\"). Names and",
        "codes can change between studies: find them with centra_search_questions first, and give the name of each study",
        "when they differ. The tool stops if a code means different things in two studies, and lists in comparability the",
        "changes of wording or categories. Studies without the variable are listed in waves_without_data. To test the",
        "difference between two studies, estimate each and compare intervals with care, or ask the user. Print source_note",
        "under the chart or table."
      ),
      arguments = list(
        variable = string(paste(
          "Name of the variable, e.g. \"P2003\". For questions with several answers, all of them separated by commas.",
          "If the name changes between studies: \"barometro-2019-06=P2008b; barometro-2022-12=P2008A\" (then studies is not needed)."
        )),
        studies = ellmer::type_array(ellmer::type_string(), "Studies, by id. Or use series and years.", required = FALSE),
        series = ellmer::type_enum(c("barometro", "electorales", "identidad", "tendencias"), "Every study of a series with microdata.", required = FALSE),
        year_from = ellmer::type_integer("With series: first year.", required = FALSE),
        year_to = ellmer::type_integer("With series: last year.", required = FALSE),
        statistic = ellmer::type_enum(c("proportion", "mean"), "Percentages of each answer (default), or the mean of a scale.", required = FALSE),
        codes = string("Codes of the answers to show, e.g. \"1,2,3\". By default, the most common.", required = FALSE),
        weight = shared$weight, filters = shared$filters, drop_dk_na = shared$drop_dk_na, exclude_codes = shared$exclude_codes,
        conf_level = shared$conf_level,
        limit = ellmer::type_integer("Most studies to return, the newest (default 40).", required = FALSE),
        max_categories = ellmer::type_integer("Most answers to show, if codes is not given (default 8).", required = FALSE)
      ),
      annotations = do.call(ellmer::tool_annotations, c(list(title = "Trends over CENTRA studies"), READ_ONLY))
    )
  )
}
