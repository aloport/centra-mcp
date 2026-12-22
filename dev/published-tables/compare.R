# Compare the server's estimates with the frequency tables the CENTRA publishes.
#
# As dev/published-tables in cis-mcp (Jordi Muñoz). For each study, the
# frequency tables are read out of its PDF (the full report of a Barómetro, or
# the "Tablas de frecuencia" of other studies): a question, the word
# "Porcentaje", one line for each answer ending in a percentage, and "Total".
# Each table is matched to the variable whose label is most like its question;
# tables that match no variable, or two equally well, are left out. Then the
# percentages of svy_frequencies() with the automatic weight, keeping don't
# know and no answer, are compared answer by answer, by label. A question
# agrees when every answer is within 0.1 points: the CENTRA rounds to one
# decimal.
#
# Usage: Rscript dev/published-tables/compare.R [study ...]
# Writes dev/published-tables/results.csv, one row for each table.

suppressMessages(library(centramcp))
ns <- asNamespace("centramcp")

args <- commandArgs(trailingOnly = TRUE)
STUDIES <- if (length(args)) args else c(
  "barometro-2026-09", "barometro-2026-06", "barometro-2026-03", "barometro-2025-12", "barometro-2025-09",
  "barometro-2025-06", "barometro-2025-03", "barometro-2024-12", "barometro-2024-06", "barometro-2023-12",
  "estudio-preelectoral-elecciones-autonomicas-2026", "postelectoral-elecciones-autonomicas-2026",
  "identidad-de-andalucia-2025", "identidad-de-andalucia-2026"
)
TOLERANCE <- 0.1

norm <- function(x) {
  x <- ns$normalise_text(x)
  x <- gsub("\\((no leer|respuesta espontanea[^)]*|espontanea|leer[^)]*|multirrespuesta[^)]*)\\)", " ", x)
  x <- gsub("[^a-z0-9]+", " ", x)
  trimws(gsub("\\s+", " ", x))
}

words <- function(x) setdiff(unique(strsplit(norm(x), " ")[[1]]), c(ns$STOPWORDS, ""))

similarity <- function(a, b) {
  wa <- words(a)
  wb <- words(b)
  if (!length(wa) || !length(wb)) {
    return(0)
  }
  length(intersect(wa, wb)) / length(union(wa, wb))
}

# The tables of a document's text.
read_tables <- function(pages) {
  lines <- unlist(strsplit(paste(pages, collapse = "\n"), "\n"))
  lines <- sub("\\s+$", "", lines)
  at <- which(trimws(lines) == "Porcentaje")
  lapply(at, function(i) {
    # The question: the lines above, up to a blank line or the end of the table before.
    j <- i - 1
    while (j > 0 && !nzchar(trimws(lines[j]))) j <- j - 1
    question <- character()
    while (j > 0 && nzchar(trimws(lines[j])) && !grepl("%\\s*$|^\\s*Total\\b", lines[j])) {
      question <- c(trimws(lines[j]), question)
      j <- j - 1
    }
    rows <- list()
    k <- i + 1
    while (k <= length(lines) && !grepl("^\\s*Total\\b", lines[k]) && k < i + 80) {
      m <- regmatches(lines[k], regexec("^\\s*(.+?)\\s{2,}([0-9]{1,3},[0-9])%\\s*$", lines[k]))[[1]]
      if (length(m) == 3) rows[[length(rows) + 1]] <- list(label = m[2], percent = as.numeric(sub(",", ".", m[3])))
      k <- k + 1
    }
    list(question = paste(question, collapse = " "), rows = rows)
  })
}

compare_study <- function(id) {
  record <- ns$resolve_study(id)
  doc <- tryCatch(
    ns$pick_document(record$documents, "frequencies"),
    error = function(e) NULL
  )
  if (is.null(doc)) {
    return(NULL)
  }
  pages <- ns$extract_pages(ns$fetch_document(record$id, doc))
  tables <- Filter(function(t) length(t$rows) >= 2 && nchar(t$question) > 15, read_tables(pages))
  ds <- load_study(id)
  candidates <- Filter(function(v) length(ns$value_labels(ds, v)) >= 2 && !ns$is_design_only(v), ds$variables)
  labels <- vapply(candidates, function(v) { l <- ns$variable_label(ds, v); if (is.na(l)) "" else l }, "")
  out <- list()
  for (t in tables) {
    scores <- vapply(labels, similarity, numeric(1), b = t$question)
    best <- order(-scores)[1:2]
    # Answers must also match the variable's categories.
    answer_fit <- function(v) mean(vapply(t$rows, function(r) any(norm(ns$value_labels(ds, v)) == norm(r$label)), logical(1)))
    if (scores[best[1]] < 0.5 || answer_fit(candidates[best[1]]) < 0.6 ||
      (scores[best[2]] == scores[best[1]] && answer_fit(candidates[best[2]]) >= 0.6)) {
      out[[length(out) + 1]] <- data.frame(study = id, question = substr(t$question, 1, 90), variable = NA, answers = length(t$rows), matched = 0, max_diff = NA, agrees = NA)
      next
    }
    var <- candidates[best[1]]
    est <- tryCatch(svy_frequencies(ds, var), error = function(e) NULL)
    if (is.null(est)) next
    est_pct <- stats::setNames(vapply(est$rows, function(r) if (is.null(r$percent)) NA_real_ else r$percent, numeric(1)), norm(vapply(est$rows, function(r) if (is.null(r$label)) "" else r$label, "")))
    diffs <- vapply(t$rows, function(r) {
      e <- est_pct[norm(r$label)]
      if (length(e) && !is.na(e)) abs(e - r$percent) else NA_real_
    }, numeric(1))
    out[[length(out) + 1]] <- data.frame(
      study = id, question = substr(t$question, 1, 90), variable = var, answers = length(t$rows),
      matched = sum(!is.na(diffs)), max_diff = if (any(!is.na(diffs))) round(max(diffs, na.rm = TRUE), 3) else NA,
      agrees = if (any(!is.na(diffs))) all(diffs[!is.na(diffs)] <= TOLERANCE + 1e-9) else NA
    )
  }
  do.call(rbind, out)
}

results <- do.call(rbind, lapply(STUDIES, function(id) {
  r <- tryCatch(compare_study(id), error = function(e) {
    message(id, ": ", conditionMessage(e))
    NULL
  })
  if (!is.null(r)) message(sprintf("%-50s tables %3d, compared %3d, agree %3d", id, nrow(r), sum(!is.na(r$agrees)), sum(r$agrees %in% TRUE)))
  r
}))
utils::write.csv(results, file.path("dev", "published-tables", "results.csv"), row.names = FALSE)
compared <- results[!is.na(results$agrees), ]
cat(sprintf(
  "\n%d studies, %d tables read, %d matched to a variable and compared; %d agree within %.1f points (%.0f%%).\n",
  length(unique(results$study)), nrow(results), nrow(compared), sum(compared$agrees), TOLERANCE, 100 * mean(compared$agrees)
))
