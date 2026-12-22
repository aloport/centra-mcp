# Searching the catalogue and the questions, on the local copies.
#
# The way of searching is that of cis-mcp (Jordi Muñoz): every word of a query
# is required, a word matches the words that start like it ("inmigrante" finds
# "inmigración"), several phrasings are searched and merged, and matches in
# titles count more. The CENTRA has no search API, so everything is local.

STOPWORDS <- c(
  "a", "al", "ante", "con", "de", "del", "desde", "e", "el", "en", "entre", "es", "esta", "este", "esto", "ha", "hacia",
  "hasta", "la", "las", "le", "les", "lo", "los", "mas", "me", "mi", "muy", "no", "o", "para", "pero", "por", "que", "se",
  "sin", "sobre", "su", "sus", "u", "un", "una", "unas", "unos", "y", "ya"
)

MAX_QUERIES <- 7

# The words of a query, keeping "quoted phrases" together.
query_terms <- function(query) {
  parts <- regmatches(query, gregexpr("\"[^\"]*\"|[^\\s\"]+", query, perl = TRUE))[[1]]
  quoted <- startsWith(parts, "\"")
  parts <- trim(gsub("[^\\p{L}\\p{N}\\s-]+", " ", parts, perl = TRUE))
  keep <- nzchar(gsub("[\\s-]+", "", parts, perl = TRUE)) & (quoted | !normalise_text(parts) %in% STOPWORDS)
  unique(trim(gsub("^-+|-+$", "", parts[keep], perl = TRUE)))
}

# The beginning of a word, so that "inmigrante" finds "inmigración". Numbers
# and short words are kept whole.
word_stem <- function(word) {
  word <- normalise_text(word)
  if (grepl("^[0-9]+$", word) || nchar(word) <= 4) {
    return(word)
  }
  substr(word, 1, max(4, nchar(word) - 3))
}

# Texts as " word word ", for matching the start of words.
word_text <- function(text) paste0(" ", gsub("[^a-z0-9]+", " ", normalise_text(text)), " ")

# Whether each text has a term (all the words of a phrase).
has_term <- function(term, texts) {
  stems <- vapply(strsplit(term, "[\\s-]+", perl = TRUE)[[1]], word_stem, character(1))
  Reduce(`&`, lapply(stems, function(s) grepl(paste0(" ", s), texts, fixed = TRUE)), rep(TRUE, length(texts)))
}

# Share of the terms in each text.
term_shares <- function(terms, texts) {
  if (!length(terms)) {
    return(rep(0, length(texts)))
  }
  Reduce(`+`, lapply(terms, has_term, texts = texts)) / length(terms)
}

year_bounds <- function(year_from = NULL, year_to = NULL) {
  year <- function(x, name) {
    if (is.null(x)) {
      return(NULL)
    }
    x <- suppressWarnings(as.integer(x))
    if (length(x) != 1 || is.na(x) || x < 1900 || x > 2100) blocked("%s must be a year, such as 2024.", name)
    x
  }
  from <- year(year_from, "year_from")
  to <- year(year_to, "year_to")
  if (!is.null(from) && !is.null(to) && from > to) blocked("year_from cannot be later than year_to.")
  list(from = from %||% 0L, to = to %||% 9999L)
}

in_years <- function(dates, bounds) {
  years <- suppressWarnings(as.integer(substr(dates, 1, 4)))
  !is.na(years) & years >= bounds$from & years <= bounds$to
}

# Run each phrasing with `score_one(terms)`, which gives a score for every
# item, and merge: the best phrasing counts in full and the others a quarter.
fused_scores <- function(query, alternatives, n, score_one) {
  queries <- unique(trim(c(query, unlist(alternatives))))
  queries <- utils::head(queries[nzchar(queries)], MAX_QUERIES)
  best <- rep(0, n)
  rest <- rep(0, n)
  found_by <- vector("list", n)
  searches <- list()
  for (q in queries) {
    terms <- query_terms(q)
    if (!length(terms)) next
    s <- score_one(terms)
    hit <- s > 0
    searches[[length(searches) + 1]] <- list(query = q, matches = sum(hit))
    rest <- rest + pmin(best, s)
    best <- pmax(best, s)
    for (i in which(hit)) found_by[[i]] <- c(found_by[[i]], q)
  }
  if (!length(searches)) blocked("Give at least one word to search for.")
  list(score = best + 0.25 * (rest), found_by = found_by, searches = searches)
}

# ------------------------------------------------------------------ studies

shorten <- function(x, n) {
  x <- trim(gsub("\\s+", " ", x %||% "", perl = TRUE))
  if (nchar(x) > n) paste0(substr(x, 1, n - 3), "...") else x
}

study_summary <- function(s) {
  compact_list(list(
    id = s$id, title = s$title, series = s$series,
    fieldwork_start = s$fieldwork_start, fieldwork_end = s$fieldwork_end, reference_month = s$reference_month,
    sample_size = s$sample_size, has_microdata = isTRUE(s$has_microdata),
    summary = if (nzchar(s$summary %||% "")) shorten(s$summary, 280),
    contents = if (length(s$contents)) I(unlist(s$contents))
  ))
}

NO_RESULTS_NOTE <- paste(
  "Nothing found. The catalogue is in Spanish and is searched by words, not by meaning: try other words, with their",
  "accents, through alternative_queries. centra_search_questions searches the wording of the questions in the microdata."
)

#' Search the catalogue of the CENTRA's studies
#'
#' @param query Words to search for.
#' @param alternatives Other phrasings, searched and merged.
#' @param series "barometro", "electorales", "identidad", "tendencias" or "otros".
#' @param year_from,year_to Years of fieldwork.
#' @param has_microdata Only studies with (TRUE) or without (FALSE) microdata.
#' @param order "relevance" (default with a query), "newest" or "oldest".
#' @param limit,offset Paging.
#' @return A list with the matching studies.
#' @export
search_studies <- function(query = NULL, alternatives = NULL, series = NULL, year_from = NULL, year_to = NULL,
                           has_microdata = NULL, order = NULL, limit = 20, offset = 0) {
  limit <- clean_limit(limit)
  offset <- max(0L, suppressWarnings(as.integer(offset %||% 0)), na.rm = TRUE)
  cat <- catalogue()
  all <- cat$studies
  keep <- rep(TRUE, length(all))
  if (!is.null(series) && nzchar(series)) {
    wanted <- normalise_text(series)
    wanted <- names(SERIES)[startsWith(names(SERIES), substr(wanted, 1, 5)) | normalise_text(SERIES) == wanted]
    if (!length(wanted)) blocked("series must be one of: %s.", paste(names(SERIES), collapse = ", "))
    keep <- keep & vapply(all, function(s) s$series %in% wanted, logical(1))
  }
  dates <- vapply(all, study_date, "")
  if (!is.null(year_from) || !is.null(year_to)) keep <- keep & in_years(dates, year_bounds(year_from, year_to))
  if (!is.null(has_microdata)) keep <- keep & vapply(all, function(s) isTRUE(s$has_microdata) == isTRUE(has_microdata), logical(1))
  pool <- all[keep]
  pool_dates <- dates[keep]
  by_text <- !is.null(query) && nzchar(trim(query %||% ""))
  out <- list()
  if (by_text) {
    text_of <- function(f) word_text(vapply(pool, f, ""))
    titles <- text_of(function(s) paste(s$title, s$reference %||% "", SERIES[[s$series]] %||% "", s$id))
    topics <- text_of(function(s) paste(c(unlist(s$contents), unlist(s$keywords)), collapse = " "))
    body <- text_of(function(s) paste(s$summary %||% "", substr(s$zenodo_description %||% "", 1, 2000), s$universe %||% ""))
    everything <- paste(titles, topics, body)
    questions <- question_texts(vapply(pool, `[[`, "", "id"))
    fused <- fused_scores(query, alternatives, length(pool), function(terms) {
      all_words <- term_shares(terms, everything) == 1
      in_questions <- vapply(questions, function(q) if (length(q)) sum(term_shares(terms, q) == 1) else 0L, integer(1))
      score <- (3 * term_shares(terms, titles) + 2 * term_shares(terms, topics) + term_shares(terms, body)) / 6
      score <- ifelse(all_words, 0.5 + score, 0) + ifelse(in_questions > 0, 0.3 + 0.02 * pmin(in_questions, 10), 0)
      score
    })
    hits <- which(fused$score > 0)
    how <- order %||% "relevance"
    hits <- if (how == "relevance") {
      hits[order(-fused$score[hits], pool_dates[hits] == "", -rank(pool_dates[hits]))]
    } else {
      hits[order(pool_dates[hits], decreasing = how != "oldest")]
    }
    shown <- utils::head(utils::tail(hits, max(0, length(hits) - offset)), limit)
    out$studies <- lapply(shown, function(i) {
      row <- study_summary(pool[[i]])
      if (length(fused$searches) > 1) row$found_by <- I(fused$found_by[[i]])
      matched <- matched_questions(pool[[i]]$id, c(query, unlist(alternatives)))
      if (length(matched)) row$matched_questions <- matched
      row
    })
    out$total_matches <- length(hits)
    out$searches <- fused$searches
  } else {
    how <- if (identical(order, "oldest")) "oldest" else "newest"
    idx <- order(pool_dates, decreasing = how == "newest")
    shown <- utils::head(utils::tail(idx, max(0, length(idx) - offset)), limit)
    out$studies <- lapply(pool[shown], study_summary)
    out$total_matches <- length(pool)
  }
  out$returned <- length(out$studies)
  if (offset + out$returned < out$total_matches) out$next_offset <- offset + out$returned
  if (!out$total_matches) out$note <- NO_RESULTS_NOTE
  out$catalogue <- compact_list(list(
    built_at = cat$built_at, studies = length(all),
    refresh_error = if (!is.null(cat$refresh_error)) paste("Could not refresh the catalogue:", cat$refresh_error)
  ))
  out
}
