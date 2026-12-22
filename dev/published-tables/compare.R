# Compare the server's estimates with the frequency tables the CENTRA publishes.
#
# As dev/published-tables in cis-mcp (Jordi Muñoz). For each study, the
# frequency tables are read out of its PDF (the full report of a Barómetro, or
# the "Tablas de frecuencia" of other studies): a question, the word
# "Porcentaje", one line for each answer ending in a percentage, and "Total".
# Each table is matched to the variable whose label is most like its question,
# and whose categories are the table's; tables that match none are left out.
# Among questions worded almost alike, with the same answers, the variable
# whose estimates are closest is taken, and the row says so in `note`. Then the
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

# Answers compared with don't-know labels written one way ("NS" is "No sabe").
key <- function(x) norm(ns$canonical_answer_label(x))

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
  # The published percentages against the estimates of one variable. Answers
  # are matched by label; when a label repeats (the CENTRA once named two
  # categories "Parado/a y ha trabajado antes"), by order among those.
  differences <- function(t, var) {
    # Non-answers the table does not show (ratings are published without
    # "No sabe") are left out, as the CENTRA does.
    labels <- ns$value_labels(ds, var)
    non_answer <- labels[ns$is_dk_na_label(labels) | !is.na(ns$missing_code_type(labels))]
    shown <- vapply(t$rows, function(r) key(r$label), "")
    absent <- names(non_answer)[!key(non_answer) %in% shown]
    exclude <- if (length(absent)) paste0(var, "=", paste(absent, collapse = ","))
    est <- tryCatch(svy_frequencies(ds, var, exclude_codes = exclude), error = function(e) NULL)
    if (is.null(est)) {
      return(NULL)
    }
    est_label <- key(vapply(est$rows, function(r) if (is.null(r$label)) "" else r$label, ""))
    est_pct <- vapply(est$rows, function(r) if (is.null(r$percent)) NA_real_ else r$percent, numeric(1))
    used <- integer()
    vapply(t$rows, function(r) {
      at <- setdiff(which(est_label == key(r$label)), used)
      if (!length(at)) {
        return(NA_real_)
      }
      used <<- c(used, at[1])
      abs(est_pct[at[1]] - r$percent)
    }, numeric(1))
  }
  answer_fit <- function(t, v) mean(vapply(t$rows, function(r) any(key(ns$value_labels(ds, v)) == key(r$label)), logical(1)))
  for (t in tables) {
    scores <- vapply(labels, similarity, numeric(1), b = t$question)
    best <- order(-scores)[1]
    if (scores[best] < 0.5 || answer_fit(t, candidates[best]) < 0.6) {
      out[[length(out) + 1]] <- data.frame(study = id, question = substr(t$question, 1, 90), variable = NA, answers = length(t$rows), matched = 0, max_diff = NA, agrees = NA, note = "no variable matches")
      next
    }
    # Questions worded almost alike, with the same answers (the party best
    # placed for the problems of Spain, of Andalusia, or one's own), cannot be
    # told apart by their labels: among them, the one whose estimates are
    # closest is taken, and the row says so.
    near <- which(scores >= scores[best] - 0.1)
    near <- near[vapply(near, function(i) answer_fit(t, candidates[i]) >= 0.6, logical(1))]
    diffs <- lapply(near, function(i) differences(t, candidates[i]))
    worst <- vapply(diffs, function(d) if (is.null(d) || all(is.na(d))) Inf else max(d, na.rm = TRUE), numeric(1))
    pick <- which.min(worst)
    var <- candidates[near[pick]]
    d <- diffs[[pick]]
    if (is.null(d)) next
    out[[length(out) + 1]] <- data.frame(
      study = id, question = substr(t$question, 1, 90), variable = var, answers = length(t$rows),
      matched = sum(!is.na(d)), max_diff = if (any(!is.na(d))) round(max(d, na.rm = TRUE), 3) else NA,
      agrees = if (any(!is.na(d))) all(d[!is.na(d)] <= TOLERANCE + 1e-9) else NA,
      note = if (length(near) > 1) paste("chosen by values among", paste(candidates[near], collapse = ", ")) else ""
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
