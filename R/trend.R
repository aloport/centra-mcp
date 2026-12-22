# Trends: the same question in several studies, from the file of each. Each
# wave is its own sample, estimated with its own weight and design. From
# cis-mcp (Jordi Muñoz); the CENTRA has no file that pools its studies.

# Changes in how the CENTRA works that can move a series, with their dates.
TREND_BREAKS <- list(
  list(date = "2019-12-01", what = "The first Bar\u00f3metro (June 2019) has no weight variable: its estimates are unweighted, the later ones weighted.")
)

#' @rdname estimates
#' @export
svy_trend <- function(ds, variable, wave = NULL, statistic = c("proportion", "mean"), codes = NULL, limit = Inf,
                      max_categories = Inf, conf_level = 0.95, filters = NULL, ...) {
  statistic <- match.arg(statistic)
  codes <- as_codes(codes, "codes")
  if (inherits(ds, "centra_dataset")) blocked("Give two or more studies: the CENTRA publishes one file for each.")
  samples <- samples_of_studies(ds, variable, parse_codes(filters))
  if (statistic == "mean" && length(samples$waves) && length(samples$waves[[1]]$variables) > 1) {
    blocked("Give a single variable for a trend of means.")
  }
  estimate <- function(w) {
    run <- if (statistic == "mean") svy_mean else if (length(w$variables) > 1) svy_multiple else svy_frequencies
    tryCatch(run(w$ds, w$variables, conf_level = conf_level, filters = samples$filters, ...),
      error = function(e) if (grepl("No cases remain", conditionMessage(e))) NULL else stop(e)
    )
  }
  # The newest waves first, up to the limit.
  results <- list()
  without <- samples$without
  pending <- rev(samples$waves)
  while (length(pending) && length(results) < limit) {
    w <- pending[[1]]
    pending <- pending[-1]
    w$res <- estimate(w)
    if (is.null(w$res)) without <- c(without, w$code) else results <- c(list(w), results)
  }
  if (!length(results)) {
    stop("No cases remain after filters and exclusions in any wave.", call. = FALSE)
  }
  newest <- results[[length(results)]]
  var <- newest$variables
  table <- if (statistic == "mean") trend_means(results) else trend_percentages(results, codes, max_categories)
  bases <- vapply(results, function(r) r$res$method$base_unweighted, numeric(1))
  method <- trend_method(results, samples)
  out <- list(
    variable = if (length(var) == 1) {
      list(name = var, label = variable_label(newest$ds, var))
    } else {
      lapply(var, function(v) list(name = v, label = variable_label(newest$ds, v)))
    },
    statistic = if (statistic == "proportion") "percentage" else "mean",
    wave_variable = samples$wave_variable
  )
  out <- c(out, table)
  if (length(pending)) {
    out$waves_not_shown <- list(
      waves = length(pending), first = pending[[length(pending)]]$code, last = pending[[1]]$code,
      note = "Older waves, left out because of limit. Ask for other years, or raise the limit."
    )
  }
  if (length(without)) {
    out$waves_without_data <- sort(without)
    out$waves_without_data_note <- "The question was not asked, or all answers were excluded, in these waves."
  }
  out$studies_left_out <- samples$left_out
  out$breaks <- trend_breaks(results, statistic)
  out$comparability <- samples$comparability
  out$vote_notice <- vote_notice(newest$ds, var)
  out$source_note <- source_note(method, wave_bases(bases))
  out$method <- method
  out
}

# ------------------------------------------------------------------- the samples

# One or several variables: several are the answers to the same question.
trend_variables <- function(variable) {
  if (length(variable) > 1) {
    return(as.character(unlist(variable)))
  }
  parts <- trimws(strsplit(as.character(variable), ",", fixed = TRUE)[[1]])
  parts[nzchar(parts)]
}

# A dataset with only some of its rows.
ds_rows <- function(ds, rows) {
  out <- new_dataset(ds$code, ds$title, ds$url, ds$meta, length(rows),
    reader = function(columns) lapply(ds_frame(ds, columns), function(x) x[rows]),
    merged = ds$merged, mtime = ds$mtime, notes = ds$notes, updated = ds$updated
  )
  # What looks like a weight does not depend on the rows.
  out$weight_candidates <- weight_candidates(ds)
  copy_details(ds, out)
}

# In a file that pools several studies, each is a sample of its own, so those
# left out by a filter are not part of the population.
keep_waves <- function(ds, filters) {
  wave <- if (isTRUE(ds$merged)) wave_variable(ds)
  if (is.null(wave) || is.null(filters[[wave]])) {
    return(ds)
  }
  kept <- which(codes_of(ds_col(ds, wave)) %in% filters[[wave]])
  if (length(kept) == ds$n_rows || !length(kept)) ds else ds_rows(ds, kept)
}

# The files of several studies. `variable` is one name for all, or a list with
# the name in each study: list("barometro-2019-06" = "P2008b", ...). A study
# without the variable is listed among the waves without data.
samples_of_studies <- function(datasets, variable, filters) {
  codes <- vapply(datasets, function(d) d$code, character(1))
  if (length(datasets) < 2 || anyDuplicated(codes)) blocked("Give two or more different studies.")
  by_study <- !is.null(names(variable))
  if (by_study && !all(codes %in% names(variable))) {
    blocked("Give the name of the variable in every study. It is missing for: %s.", paste(setdiff(codes, names(variable)), collapse = ", "))
  }
  dates <- tryCatch(study_dates(), error = function(e) NULL)
  without <- character()
  waves <- list()
  for (ds in datasets) {
    names <- trend_variables(if (by_study) variable[[ds$code]] else variable)
    if (!by_study && !all(tolower(names) %in% tolower(ds$variables))) {
      without <- c(without, ds$code)
      next
    }
    waves[[length(waves) + 1]] <- list(
      code = ds$code, ds = ds, variables = vapply(names, function(v) numeric_var(ds, v, "row"), character(1), USE.NAMES = FALSE),
      details = compact_list(list(study = ds$code, title = ds$title, date = dates$date[match(ds$code, dates$code)]))
    )
  }
  if (length(waves) < 2) {
    blocked(
      "The variable is in fewer than two of the studies given. Names change between studies: give them per study, as \"%s=P2007; %s=P20\".",
      codes[1], codes[length(codes)]
    )
  }
  waves <- unname(waves[order(vapply(waves, function(w) w$details$date %||% "", character(1)), vapply(waves, `[[`, "", "code"))])
  list(waves = waves, filters = filters, comparability = same_question(waves), without = without)
}

# Whether a variable has the same categories and label in every study. Stops if
# a code means one thing in a study and another thing in the next.
same_question <- function(waves) {
  newest <- waves[[length(waves)]]
  labels <- function(w) {
    x <- value_labels(w$ds, w$variables[1])
    stats::setNames(canonical_answer_label(x), names(x))
  }
  now <- labels(newest)
  changed <- list()
  for (w in waves[-length(waves)]) {
    then <- labels(w)
    shared <- intersect(names(then), names(now))
    different <- shared[then[shared] != now[shared]]
    moved <- different[then[different] %in% now]
    if (length(moved)) {
      blocked(
        "The codes of %s in study %s and %s in study %s mean different things: %s is \"%s\" in the first and \"%s\" in the second. %s",
        w$variables[1], w$ds$code, newest$variables[1], newest$ds$code, moved[1], then[[moved[1]]], now[[moved[1]]],
        "Estimate each study by itself and compare categories by their label."
      )
    }
    notes <- c(
      if (length(different)) sprintf("code %s is \"%s\", and \"%s\" in %s", different[1], then[[different[1]]], now[[different[1]]], newest$ds$code),
      if (length(setdiff(names(now), names(then)))) paste("it does not have the codes", paste(setdiff(names(now), names(then)), collapse = ", ")),
      if (length(setdiff(names(then), names(now)))) paste("it has other codes:", paste(setdiff(names(then), names(now)), collapse = ", "))
    )
    question <- function(w) normalise_text(variable_label(w$ds, w$variables[1]))
    if (!identical(question(w), question(newest))) {
      notes <- c(notes, sprintf("the question is \"%s\"", variable_label(w$ds, w$variables[1])))
    }
    if (length(notes)) changed[[length(changed) + 1]] <- list(study = w$ds$code, differences = notes)
  }
  if (length(changed)) {
    return(list(
      compared_with = newest$ds$code, changes = changed,
      note = "Check the wording in the questionnaires (centra_read_document, or centra_search_questions with the studies) before reading this as a trend."
    ))
  }
  list(note = paste("The variable has the same label and categories in every study. The wording in the questionnaire can still differ."))
}

# ------------------------------------------------------------------- the results

wave_row <- function(r, estimates) {
  info <- lapply(stats::setNames(WAVE_INFO, tolower(WAVE_INFO)), function(v) {
    if (is.null(r$ds$studies) && v %in% r$ds$variables) {
      x <- codes_of(ds_col(r$ds, v))
      x <- x[!is.na(x)]
      if (length(x)) as.numeric(names(which.max(table(x))))
    }
  })
  c(
    list(wave = r$code), Filter(function(x) !is.null(x) && !is.na(x), r$details), Filter(Negate(is.null), info),
    list(n_unweighted = r$res$method$base_unweighted, n_weighted = r$res$method$base_weighted), estimates,
    list(design = r$res$method$design)
  )
}

trend_means <- function(results) {
  list(waves = lapply(results, function(r) wave_row(r, r$res$overall[setdiff(names(r$res$overall), c("n_unweighted", "n_weighted"))])))
}

# One vector of percentages for each wave, in the order of `categories`.
trend_percentages <- function(results, codes, max_categories) {
  labels <- character()
  for (r in rev(results)) {
    more <- vapply(r$res$rows, function(x) x$label %||% NA_character_, character(1))
    names(more) <- vapply(r$res$rows, function(x) format_code(x$code), character(1))
    labels <- c(labels, more[setdiff(names(more), names(labels))])
  }
  newest <- results[[length(results)]]
  all <- sorted_codes(as.numeric(names(labels)), value_labels(newest$ds, newest$variables[1]))
  value <- function(r, code, field) {
    hit <- Filter(function(x) x$code == code, r$res$rows)
    if (length(hit)) hit[[1]][[field]] %||% 0 else 0
  }
  largest <- vapply(all, function(code) max(vapply(results, value, numeric(1), code = code, field = "percent")), numeric(1))
  if (length(codes)) {
    unknown <- setdiff(codes, all)
    if (length(unknown)) blocked("These codes have no cases in any wave: %s.", paste(format_code(unknown), collapse = ", "))
    shown <- codes
  } else {
    shown <- all[rank(-largest, ties.method = "first") <= max_categories]
  }
  describe <- function(code) {
    # A category with no cases in some waves: not offered then, or just rare.
    cases <- vapply(results, function(r) value(r, code, "n_unweighted") > 0, logical(1))
    list(code = code, label = unname(labels[format_code(code)]), waves_with_cases = if (!all(cases)) {
      range <- which(cases)[c(1, sum(cases))]
      name <- function(i) paste(c(results[[i]]$details$study %||% format_code(results[[i]]$code), results[[i]]$details$date), collapse = ", ")
      sprintf("%d of %d, from %s to %s", sum(cases), length(cases), name(range[1]), name(range[2]))
    })
  }
  out <- list(
    categories = lapply(shown, describe),
    waves = lapply(results, function(r) {
      first <- r$res$rows[[1]]
      pick <- function(field) vapply(shown, function(code) value(r, code, field), numeric(1))
      wave_row(r, if (!is.null(first$suppressed)) {
        list(suppressed = first$suppressed)
      } else {
        list(percent = pick("percent"), ci_low = pick("ci_low"), ci_high = pick("ci_high"), low_base = first$low_base)
      })
    })
  )
  others <- setdiff(all, shown)
  if (length(others)) out$other_categories <- lapply(others, function(code) list(code = code, label = unname(labels[format_code(code)])))
  out
}

# The method block of the newest wave, with what is the same for all.
trend_method <- function(results, samples) {
  newest <- results[[length(results)]]
  method <- newest$res$method
  method[c(
    "base_unweighted", "base_weighted", "rows_after_filters", "rows_in_file", "excluded", "design", "design_note",
    "rows_with_invalid_weight_dropped"
  )] <- NULL
  method$rows_in_file <- samples$rows
  if (length(samples$chosen)) method$waves_selected <- samples$chosen
  if (is.null(newest$ds$merged) || !newest$ds$merged) {
    # Several files: what follows is different in each.
    method[c(
      "study", "study_code", "file", "file_name", "file_source", "file_updated", "file_notes", "weight_alternatives",
      "fieldwork", "doi", "weight_note"
    )] <- NULL
    codes <- vapply(results, function(r) r$ds$code, character(1))
    method$study_code <- paste(codes, collapse = ", ")
    method$study <- sprintf("%d estudios, de %s a %s", length(codes), codes[1], codes[length(codes)])
    weights <- unique(vapply(results, function(r) r$res$method$weight, character(1)))
    if (length(weights) > 1) method$weight <- paste(weights, collapse = " / ")
  }
  method$per_wave <- "Each wave is estimated separately with its own design; bases and design are given per wave."
  method
}

# Changes between the first and the last wave that can move the series.
trend_breaks <- function(results, statistic) {
  # A wave can also be a year.
  dates <- vapply(results, function(r) {
    r$details$date %||% if (r$code %in% 1900:2100) paste0(r$code, "-12-31") else NA_character_
  }, character(1))
  out <- Filter(function(b) any(dates < b$date, na.rm = TRUE) && any(dates >= b$date, na.rm = TRUE), TREND_BREAKS)
  if (statistic == "mean") out <- c(out, scale_breaks(results))
  if (length(out)) out
}

# A scale that starts at 0 in some studies and at 1 in others.
scale_breaks <- function(results) {
  lowest <- vapply(results, function(r) {
    var <- r$variables
    x <- codes_of(ds_col(r$ds, var))
    x <- x[!is.na(x) & !is_declared_missing(r$ds, var, x) & !x %in% as.numeric(names(non_answer_codes(value_labels(r$ds, var))))]
    if (length(x) >= 100 && min(x) %in% 0:1) min(x) else NA_real_
  }, numeric(1))
  known <- which(!is.na(lowest))
  at <- known[-1][diff(lowest[known]) != 0]
  lapply(at, function(i) {
    before <- known[match(i, known) - 1]
    list(
      date = results[[i]]$details$date, wave = results[[i]]$code,
      what = sprintf(
        "The lowest answer given is %s from this study and was %s before it: the scale may have changed, and then the means are not comparable.",
        format_code(lowest[i]), format_code(lowest[before])
      )
    )
  })
}
