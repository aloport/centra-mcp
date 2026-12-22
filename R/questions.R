# The questions of the studies: the variable labels and value labels of every
# SPSS file, and the verbatim wording of the question in the questionnaire
# (see wording.R), kept in the cache as one small file for each study.
#
# A study is added when its microdata are first loaded. update_questions()
# downloads every file and adds them all, which takes a minute or two and is
# what the installation instructions ask for.

# Raise the version when the way questions are indexed changes: entries built
# before are then ignored and built again, also in the cache of the weekly
# workflow. 2: strata left out, Latin-1 texts restored. 3: questionnaire
# wording. 4: curated verbatim wording instead of the automatic extraction.
QUESTION_INDEX_VERSION <- 4L

questions_dir <- function() file.path(cache_dir(), paste0("questions-v", QUESTION_INDEX_VERSION))

.questions <- new.env(parent = emptyenv())

index_study <- function(ds, record) {
  # The strata rebuilt by the server are not a question.
  names <- setdiff(ds$variables, STRATA_VARIABLE)
  labels <- vapply(names, function(v) variable_label(ds, v) %|NA|% "", "")
  variables <- lapply(seq_along(names), function(i) {
    v <- names[i]
    values <- value_labels(ds, v)
    w <- variable_wording(record$id, v)
    compact_list(list(
      name = v, label = labels[[i]],
      values = if (length(values)) paste(utils::head(unname(values), 40), collapse = " | ") else "",
      wording = w$question, item = w$item, code = w$code, how = if (!is.null(w$question)) "curated",
      source = if (!is.null(w$question)) paste(w$documents, collapse = ", "),
      answers = if (length(w$answers)) paste(w$answers, collapse = " | ")
    ))
  })
  entry <- list(
    id = record$id, title = record$title, date = record$fieldwork_start %||% "", file = basename(ds$url %||% ""),
    variables = variables
  )
  dir.create(questions_dir(), recursive = TRUE, showWarnings = FALSE)
  path <- file.path(questions_dir(), paste0(record$id, ".json"))
  writeLines(enc2utf8(as.character(jsonlite::toJSON(entry, auto_unbox = TRUE))), path, useBytes = TRUE)
  .questions$table <- NULL
  invisible(path)
}

`%|NA|%` <- function(a, b) if (is.null(a) || is.na(a)) b else a

# One study's entry of the index as rows.
question_rows <- function(x) {
  if (is.null(x) || !length(x$variables)) {
    return(NULL)
  }
  data.frame(
    study = x$id, title = x$title %||% "", date = x$date %||% "", file = x$file %||% "",
    variable = vapply(x$variables, function(v) v$name %||% "", ""),
    label = vapply(x$variables, function(v) v$label %||% "", ""),
    values = vapply(x$variables, function(v) v$values %||% "", ""),
    wording = vapply(x$variables, function(v) paste(c(v$wording, v$item), collapse = " \u2014 "), ""),
    answers = vapply(x$variables, function(v) v$answers %||% "", ""),
    source = vapply(x$variables, function(v) v$source %||% "", ""),
    stringsAsFactors = FALSE
  )
}

# Every indexed question as a data frame: the studies loaded on this computer,
# and the published index for the others (see published.R).
question_table <- function() {
  files <- list.files(questions_dir(), pattern = "[.]json$", full.names = TRUE)
  published <- published_question_rows()
  stamp <- paste(c(files, file.mtime(files), .published$questions_built %||% ""), collapse = ";")
  if (!is.null(.questions$table) && identical(.questions$stamp, stamp)) {
    return(.questions$table)
  }
  rows <- lapply(files, function(f) question_rows(tryCatch(jsonlite::fromJSON(f, simplifyVector = FALSE), error = function(e) NULL)))
  local <- do.call(rbind, Filter(Negate(is.null), rows))
  if (!is.null(published) && nrow(published)) {
    published <- published[!published$study %in% local$study, , drop = FALSE]
  }
  table <- rbind(local, published)
  if (is.null(table)) {
    table <- data.frame(
      study = character(), title = character(), date = character(), file = character(), variable = character(),
      label = character(), values = character(), wording = character(), answers = character(), source = character()
    )
  }
  # paste() of nothing gives one empty string, so an empty index stays empty.
  table$label_words <- if (nrow(table)) word_text(paste(table$variable, table$label, table$wording)) else character()
  table$value_words <- if (nrow(table)) word_text(table$values) else character()
  .questions$table <- table
  .questions$stamp <- stamp
  table
}

# The words of each study's questions, for the search of studies.
question_texts <- function(ids) {
  table <- question_table()
  lapply(ids, function(id) table$label_words[table$study == id])
}

# Up to three questions of a study that match any of the queries.
matched_questions <- function(id, queries) {
  table <- question_table()
  rows <- which(table$study == id)
  if (!length(rows)) {
    return(NULL)
  }
  hit <- rep(FALSE, length(rows))
  for (q in queries[nzchar(trim(queries %||% ""))]) {
    terms <- query_terms(q)
    if (length(terms)) hit <- hit | term_shares(terms, table$label_words[rows]) == 1
  }
  rows <- utils::head(rows[hit], 3)
  if (length(rows)) lapply(rows, function(i) list(variable = table$variable[i], label = shorten(table$label[i], 160)))
}

#' Search the questions of the CENTRA's studies
#'
#' @param query Words to search for in the variable names and labels.
#' @param alternatives Other phrasings, searched and merged.
#' @param studies Only these studies.
#' @param year_from,year_to Years of fieldwork.
#' @param search_values Also search the labels of the answers.
#' @param limit,offset Paging.
#' @return The matching questions, newest first among equals.
#' @noRd
search_questions <- function(query = NULL, alternatives = NULL, studies = NULL, year_from = NULL, year_to = NULL,
                             search_values = FALSE, limit = 20, offset = 0) {
  limit <- clean_limit(limit, 200)
  offset <- max(0L, suppressWarnings(as.integer(offset %||% 0)), na.rm = TRUE)
  table <- question_table()
  keep <- rep(TRUE, nrow(table))
  if (length(unlist(studies))) {
    ids <- vapply(as.character(unlist(studies)), normalise_code, character(1))
    keep <- keep & table$study %in% ids
  }
  if (!is.null(year_from) || !is.null(year_to)) keep <- keep & in_years(table$date, year_bounds(year_from, year_to))
  pool <- table[keep, , drop = FALSE]
  with_data <- Filter(function(s) isTRUE(s$has_microdata), studies_or_empty())
  not_indexed <- setdiff(vapply(with_data, `[[`, "", "id"), unique(table$study))
  out <- list()
  if (!is.null(query) && nzchar(trim(query))) {
    fused <- fused_scores(query, alternatives, nrow(pool), function(terms) {
      in_label <- term_shares(terms, pool$label_words) == 1
      in_values <- if (isTRUE(search_values)) term_shares(terms, paste(pool$label_words, pool$value_words)) == 1 else FALSE
      ifelse(in_label, 1, ifelse(in_values, 0.5, 0))
    })
    hits <- which(fused$score > 0)
    hits <- hits[order(-fused$score[hits], -rank(pool$date[hits], ties.method = "first"))]
    out$searches <- fused$searches
  } else {
    if (!length(unlist(studies))) blocked("Give words to search for, or the studies whose questions to list.")
    hits <- seq_len(nrow(pool))
  }
  shown <- utils::head(utils::tail(hits, max(0, length(hits) - offset)), limit)
  out$total_matches <- length(hits)
  out$studies_matched <- length(unique(pool$study[hits]))
  out$questions <- lapply(shown, function(i) {
    compact_list(list(
      study = pool$study[i], date = if (nzchar(pool$date[i])) pool$date[i], variable = pool$variable[i],
      label = pool$label[i],
      wording = if (nzchar(pool$wording[i]) && !identical(normalise_text(pool$wording[i]), normalise_text(pool$label[i]))) shorten(pool$wording[i], 400),
      answers = if (nzchar(pool$values[i])) shorten(pool$values[i], 300)
    ))
  })
  out$returned <- length(out$questions)
  if (offset + out$returned < out$total_matches) out$next_offset <- offset + out$returned
  out$note <- paste(
    "The search covers the SPSS labels and the verbatim wording of the questionnaire, given when it differs from the",
    "label. The wording was copied from the CENTRA's questionnaires and checked word for word; the codes of the file",
    "can differ from the printed numbering (centra_describe_variables says so). Names and codes change between studies."
  )
  failed <- .published$error[[questions_url()]]
  out$index <- compact_list(list(
    studies_indexed = length(unique(table$study)), studies_not_indexed = length(not_indexed),
    published_index = .published$questions_built,
    published_index_error = if (is.null(.published$questions_built) && !is.null(failed)) {
      paste("Could not use the published index of questions:", failed)
    }
  ))
  if (length(not_indexed)) {
    out$index$not_indexed <- I(utils::head(not_indexed, 40))
    out$index$note <- "These studies have microdata but are not in the index yet, so their questions were not searched. Loading one with centra_list_variables adds it; centramcp::update_questions() in R adds them all."
  }
  out
}

studies_or_empty <- function() tryCatch(studies(), error = function(e) list())

#' Download the microdata of every study and index their questions
#'
#' @param studies Ids of the studies; all those with microdata by default.
#' @return The ids indexed, invisibly.
#' @export
update_questions <- function(studies = NULL) {
  all <- Filter(function(s) isTRUE(s$has_microdata), studies_or_empty())
  ids <- if (length(studies)) vapply(studies, normalise_code, "") else vapply(all, `[[`, "", "id")
  done <- character()
  for (id in ids) {
    res <- tryCatch(load_study(id), error = function(e) e)
    if (inherits(res, "error")) {
      message(sprintf("%-55s %s", id, conditionMessage(res)))
    } else {
      message(sprintf("%-55s %d cases, %d variables", id, res$n_rows, length(res$variables)))
      done <- c(done, id)
    }
  }
  invisible(done)
}

# The wording of a variable in its study's questionnaire, verbatim.
questionnaire_wording <- function(ds, var) {
  w <- variable_wording(ds$code, var)
  if (is.null(w)) {
    return(NULL)
  }
  if (!is.null(w$not_in_questionnaire)) {
    return(list(not_in_questionnaire = w$not_in_questionnaire))
  }
  compact_list(list(
    number = w$code, question = w$question, item = w$item,
    answers = if (length(w$answers)) I(w$answers),
    note = w$note, documents = if (length(w$documents)) I(w$documents),
    how = paste(
      "Verbatim from the study's questionnaire, checked word for word. The answers are as printed: when the file's",
      "codes differ, the note and value_labels give the codes of the file."
    )
  ))
}
