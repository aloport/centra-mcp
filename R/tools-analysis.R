# MCP tools that use the microdata. From cis-mcp (Jordi Muñoz), adapted from
# ceo-mcp. The CENTRA's microdata are open: files are downloaded the first time
# a study is analysed.

ANALYSIS_NOTE <- paste(
  "The weight is chosen automatically and the result says which. \"No sabe\" and \"No contesta\" are kept as categories unless",
  "drop_dk_na is true; so is \"No procede\", as in the CENTRA's tables. Means leave all three out. The strata (province x size of municipality) are rebuilt from the file. Report the weight, the base (n) and the confidence level given in",
  "method, and print source_note under any table or chart. Use the percentages and intervals as they are returned: do not",
  "recalculate them. Mark or leave out estimates with low_base or suppressed."
)

tool_list_variables <- function(study, search = NULL, include_value_labels = FALSE, limit = 200) {
  run_tool({
    limit <- clean_limit(limit, 1000)
    ds <- load_study(study)
    found <- search_variables(ds, search, include_value_labels)
    weights <- weight_candidates(ds)
    list(
      study = ds$code, title = ds$title, cases = ds$n_rows, variables_in_file = length(ds$variables),
      fieldwork = paste(c(ds$record$fieldwork_start, ds$record$fieldwork_end), collapse = " to "),
      weights = lapply(weights, function(w) w[c("name", "label", "problem")]),
      weights_note = if (!length(weights)) "The file has no weight: estimates are unweighted. Check the technical sheet.",
      design = if (length(ds$strata_from)) paste("strata:", paste(ds$strata_from, collapse = " x ")) else "no province or size of municipality found: weights only",
      matches = length(found), variables = utils::head(found, limit),
      note = if (length(found) > limit) sprintf("Only the first %d are listed. Use search, or a higher limit.", limit),
      file_notes = if (length(ds$notes)) ds$notes,
      file = list(name = ds$file_name, source = ds$source)
    )
  })
}

tool_describe_variables <- function(study, variables) {
  run_tool({
    ds <- load_study(study)
    variables <- as.character(unlist(variables))
    if (!length(variables)) blocked("Give at least one variable.")
    variables <- utils::head(variables, 30)
    resolved <- lapply(variables, function(v) tryCatch(resolve_var(ds, v, "described"), error = function(e) NULL))
    missing <- variables[vapply(resolved, is.null, logical(1))]
    out <- list(study = ds$code, title = ds$title, variables = lapply(unlist(resolved), function(v) describe_variable(ds, v)))
    if (length(missing)) {
      out$not_found <- lapply(missing, function(v) list(name = v, similar = similar_variables(ds, v)))
      out$hint <- "Use centra_list_variables with a search term to find the exact names."
    }
    out
  })
}

# Results about vote intention say where the CENTRA's own estimate is, if the
# study has one.
add_vote_estimate <- function(result, ds) {
  variables <- result$vote_notice$variables
  if (!length(variables) || !any(vapply(variables, function(v) isTRUE(vote_type(ds, v) == "direct"), logical(1)))) {
    return(result)
  }
  docs <- Filter(function(d) d$type %in% c("vote_estimate", "full_report"), ds$record$documents %||% list())
  if (length(docs)) {
    result$vote_notice$centra_estimate <- list(
      documents = lapply(docs, function(d) d[c("name", "type", "url")]),
      note = "The CENTRA published its own vote estimate for this study. Read it with centra_read_document (document=\"vote_estimate\")."
    )
  }
  result
}

# Run one of the estimates on a study.
analyse <- function(study, estimate, ...) {
  run_tool({
    ds <- load_study(study)
    add_vote_estimate(estimate(ds, ...), ds)
  })
}

tool_frequencies <- function(study, variable, weight = "auto", filters = NULL, drop_dk_na = FALSE, exclude_codes = NULL,
                             keep_declared_missing = FALSE, conf_level = 0.95) {
  analyse(study, svy_frequencies, variable,
    weight = weight, filters = filters, drop_dk_na = drop_dk_na, exclude_codes = exclude_codes,
    keep_declared_missing = keep_declared_missing, conf_level = conf_level
  )
}

tool_multiple_response <- function(study, variables, weight = "auto", filters = NULL, drop_dk_na = FALSE, exclude_codes = NULL,
                                   keep_declared_missing = FALSE, conf_level = 0.95) {
  analyse(study, svy_multiple, variables,
    weight = weight, filters = filters, drop_dk_na = drop_dk_na, exclude_codes = exclude_codes,
    keep_declared_missing = keep_declared_missing, conf_level = conf_level
  )
}

tool_crosstab <- function(study, row, column, percent = "column", weight = "auto", filters = NULL, drop_dk_na = FALSE,
                          exclude_codes = NULL, keep_declared_missing = FALSE, conf_level = 0.95) {
  analyse(study, svy_crosstab, row, column,
    percent = percent, weight = weight, filters = filters, drop_dk_na = drop_dk_na, exclude_codes = exclude_codes,
    keep_declared_missing = keep_declared_missing, conf_level = conf_level
  )
}

tool_summarize <- function(study, variable = NULL, by = NULL, index_variables = NULL, index_reverse = NULL, index_min_valid = NULL,
                           weight = "auto", filters = NULL, drop_dk_na = TRUE, exclude_codes = NULL,
                           keep_declared_missing = FALSE, conf_level = 0.95) {
  index <- if (length(index_variables)) {
    list(variables = index_variables, reverse = index_reverse, min_valid = index_min_valid, name = variable)
  }
  analyse(study, svy_mean, if (is.null(index)) variable,
    by = by, index = index, weight = weight, filters = filters, drop_dk_na = drop_dk_na, exclude_codes = exclude_codes,
    keep_declared_missing = keep_declared_missing, conf_level = conf_level
  )
}

tool_compare <- function(study, variable, by, statistic = "proportion", codes = NULL, groups = NULL, reference = NULL,
                         weight = "auto", filters = NULL, drop_dk_na = NULL, exclude_codes = NULL,
                         keep_declared_missing = FALSE, conf_level = 0.95) {
  analyse(study, svy_compare, variable, by,
    statistic = statistic, codes = codes, groups = groups, reference = reference, weight = weight, filters = filters,
    drop_dk_na = drop_dk_na, exclude_codes = exclude_codes, keep_declared_missing = keep_declared_missing, conf_level = conf_level
  )
}

tool_available_datasets <- function() {
  run_tool({
    downloaded <- downloaded_studies()
    list(
      downloaded = downloaded,
      in_memory = unname(lapply(.datasets$items, function(ds) list(study = ds$code, cases = ds$n_rows))),
      cache_dir = cache_dir(),
      note = "Other studies are downloaded from Zenodo or the CENTRA website the first time they are analysed."
    )
  })
}

# Arguments shared by the estimates.
analysis_arguments <- function() {
  list(
    study = ellmer::type_string("Study id, e.g. \"barometro-2026-06\" or \"identidad-de-andalucia-2025\"."),
    weight = ellmer::type_string(
      "\"auto\" (default) finds the weight (Peso, PESO, C_PESOS). \"none\", or a variable.",
      required = FALSE
    ),
    filters = ellmer::type_string(
      "Keep only cases with these codes: \"VAR=code,code; VAR2=code\", e.g. \"C1=4; C4=2\" (check the codes with centra_describe_variables).",
      required = FALSE
    ),
    drop_dk_na = ellmer::type_boolean("Leave out \"No sabe\" and \"No contesta\" (by default only means do).", required = FALSE),
    exclude_codes = ellmer::type_string("Other codes to leave out, e.g. \"P2007=97,98\".", required = FALSE),
    keep_declared_missing = ellmer::type_boolean("Keep the values that the SPSS file declares missing.", required = FALSE),
    conf_level = ellmer::type_number("Confidence level (default 0.95).", required = FALSE)
  )
}

analysis_tools <- function() {
  shared <- analysis_arguments()
  options <- shared[-1]
  string <- function(...) ellmer::type_string(...)
  strings <- function(description, ...) ellmer::type_array(ellmer::type_string(), description, ...)
  tool <- function(fun, name, title, description, arguments = list()) {
    ellmer::tool(fun,
      name = name, description = description, arguments = arguments,
      annotations = do.call(ellmer::tool_annotations, c(list(title = title), READ_ONLY))
    )
  }
  list(
    tool(
      tool_list_variables, "centra_list_variables", "List the variables of a CENTRA study",
      paste(
        "List or search the variables in the microdata of a CENTRA study, with its weight and design. The file is downloaded",
        "the first time. Names change between studies, also between waves of the Bar\u00f3metro: never assume them.",
        "To know which studies asked something, use centra_search_questions."
      ),
      list(
        study = shared$study,
        search = string("Words that must all be in the name or label, e.g. \"ideologia\" or \"recuerdo voto\".", required = FALSE),
        include_value_labels = ellmer::type_boolean("Search in the labels of the categories too.", required = FALSE),
        limit = ellmer::type_integer("Variables to return (default 200).", required = FALSE)
      )
    ),
    tool(
      tool_describe_variables, "centra_describe_variables", "Describe CENTRA variables",
      paste(
        "Label, verbatim question wording (with the item of a battery and the answers as printed), categories with their",
        "codes, missing values and range of variables in a CENTRA study. Use it before any analysis that needs codes, and",
        "quote the wording from it. It says when a variable is one of several answers to the same question, when it has a",
        "recoded version, and when the file's codes differ from the printed numbering."
      ),
      list(study = shared$study, variables = strings("Names of variables, up to 30."))
    ),
    tool(
      tool_frequencies, "centra_frequencies", "Frequencies of a CENTRA question",
      paste(
        "Weighted percentages of a variable of a CENTRA study, with confidence intervals. For questions with several answers,",
        "such as the main problems of Andalusia, use centra_multiple_response.", ANALYSIS_NOTE
      ),
      c(shared["study"], list(variable = string("Name of the variable.")), options)
    ),
    tool(
      tool_multiple_response, "centra_multiple_response", "Questions with several answers",
      paste(
        "Percentage of people who gave each answer in a question that allows several, such as the main problems of Andalusia,",
        "stored as one variable for each answer (P1001_1, P1001_2). These are the figures the CENTRA publishes; they add up to",
        "more than 100.", ANALYSIS_NOTE
      ),
      c(shared["study"], list(variables = strings("All the variables of the question, the first answer first.")), options)
    ),
    tool(
      tool_crosstab, "centra_crosstab", "Crosstab of two CENTRA questions",
      paste(
        "Weighted crosstab of two variables of a CENTRA study, with confidence intervals and a test of association. Put the",
        "explanatory variable (sex, age, province, past vote) in column. Prefer recoded versions, with fewer categories.", ANALYSIS_NOTE
      ),
      c(
        shared["study"],
        list(
          row = string("Variable in the rows, usually the opinion."), column = string("Variable in the columns, usually the groups."),
          percent = ellmer::type_enum(c("column", "row", "total"), "What adds up to 100 (default column).", required = FALSE)
        ), options
      )
    ),
    tool(
      tool_summarize, "centra_summarize", "Means of a CENTRA scale",
      paste(
        "Weighted mean of a scale of a CENTRA study, such as ideology or the rating of a leader, for everyone or by groups, or of",
        "an index of several items. It stops if codes that are not points of the scale would enter the mean.", ANALYSIS_NOTE
      ),
      c(
        shared["study"],
        list(
          variable = string("Variable to average, or the name for the index if index_variables is given.", required = FALSE),
          by = string("Grouping variables, up to three, separated by commas.", required = FALSE),
          index_variables = strings("Items to average for each person.", required = FALSE),
          index_reverse = strings("Items whose scale is reversed first.", required = FALSE),
          index_min_valid = ellmer::type_integer("Valid items a person needs (default all).", required = FALSE)
        ), options
      )
    ),
    tool(
      tool_compare, "centra_compare", "Compare groups in a CENTRA study",
      paste(
        "Differences between groups of a CENTRA study in a percentage or a mean, with intervals and tests. Use it, and not",
        "overlapping intervals, to say whether two groups differ.", ANALYSIS_NOTE
      ),
      c(
        shared["study"],
        list(
          variable = string("Variable to compare."), by = string("Variable that defines the groups."),
          statistic = ellmer::type_enum(c("proportion", "mean"), "What to compare (default proportion).", required = FALSE),
          codes = string("For a proportion, the categories that count, e.g. \"1\" or \"1,2\".", required = FALSE),
          groups = string("Codes of by to compare, e.g. \"1,2\" (default all).", required = FALSE),
          reference = string("Code of by the others are compared with (default the first).", required = FALSE)
        ), options
      )
    ),
    tool(
      tool_available_datasets, "centra_available_datasets", "CENTRA microdata on this computer",
      "The CENTRA microdata files already downloaded to this computer, and those loaded in memory."
    )
  )
}
