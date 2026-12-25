# What moved in the last Barómetro.
#
# Every figure of the last Barómetro is compared with the same figure in the
# last earlier Barómetro that asked the question (the waves are independent
# samples, so the variances add). Rules fixed before looking at the results
# leave some comparisons out, each with its reason; the rest are tested
# together, with the Benjamini-Hochberg correction (5 % false discovery rate)
# and, more strictly, Holm's. The front page shows the larger changes that
# pass; data/cambios.json keeps every comparison.
#
# The comparisons are answer by answer: the theme bands of the problems and
# the party blocs ("b_" keys) sum answers that are already compared one by
# one (a band of one answer is that answer twice), so they are neither
# compared nor counted in the corrections.

RESIDUAL_ANSWERS <- c("otros", "otro", "otra", "otras", "todos", "todo")
NON_SUBSTANTIVE <- c("ns", "nc", "no_procede", "ns_nc")
DUPLICATE_INDICATORS <- c("ideologia_escala", "ideologia_grupos")
is_band_key <- function(key) startsWith(as.character(key), "b_")

# Interviewer instructions and layout out, lower case, no accents or
# punctuation: two wordings that differ only in these are the same question.
spoken_wording <- function(x) {
  if (is.null(x) || !nzchar(x)) {
    return("")
  }
  x <- gsub("\\((?=[^)]*[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1]{3})[^a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1)]*\\)", " ", x, perl = TRUE)
  words <- strsplit(trimws(x), "\\s+")[[1]]
  lower <- grepl("[a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1\u00fc]", words)
  upperish <- !lower & grepl("[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1\u00dc0-9]", words)
  capsish <- upperish | words %in% c("y", "o", "e", "a", "de", "en", "la", "el")
  # A run of words in capitals with at least three real words is an instruction.
  r <- rle(capsish)
  ends <- cumsum(r$lengths)
  starts <- ends - r$lengths + 1
  drop <- rep(FALSE, length(words))
  for (j in which(r$values)) {
    idx <- starts[j]:ends[j]
    if (sum(grepl("[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1\u00dc]{2,}", words[idx])) >= 3) drop[idx] <- TRUE
  }
  x <- paste(words[!drop], collapse = " ")
  x <- chartr("\u00e1\u00e9\u00ed\u00f3\u00fa\u00fc\u00f1\u00c1\u00c9\u00cd\u00d3\u00da\u00dc\u00d1", "aeiouunAEIOUUN", x)
  trimws(gsub("[^a-z0-9]+", " ", tolower(x)))
}

# How much more the figures move from one Barómetro to the next than sampling
# error allows: the robust standard deviation (median absolute deviation /
# 0.6745) of the standardised changes between consecutive Barómetros made by
# the same fieldwork firm, before the last wave, leaving out the same answers
# as the comparisons. Real changes in opinion are part of it, so it is a
# conservative yardstick for what counts as a change on the front page.
# The CIS's barometers have their own: series = "cis".
wave_noise <- function(changes, indicators, waves, log, series = "barometro") {
  if (is.null(changes) || !nrow(changes)) {
    return(list(factor = 1, n = 0, beyond = NA))
  }
  info <- stats::setNames(indicators, vapply(indicators, `[[`, "", "id"))
  bar <- waves$id[waves$series == series & waves$microdata]
  before <- stats::setNames(c(NA, bar[-length(bar)]), bar)
  firm <- stats::setNames(waves$firm, waves$id)
  fam <- vapply(changes$indicator, function(i) info[[i]]$family %||% "", "")
  ok <- changes$study %in% bar & changes$study != bar[length(bar)] & changes$prev == before[changes$study] &
    firm[changes$study] == firm[changes$prev] & changes$se > 0 &
    !changes$key %in% c(NON_SUBSTANTIVE, RESIDUAL_ANSWERS, "saldo") & !is_band_key(changes$key) & !fam %in% c("desgloses", "partidos_recuerdo") &
    (changes$key == "mean" | pmax(changes$now, changes$before) >= 2)
  z <- changes$diff[ok] / changes$se[ok]
  factor <- stats::mad(z, center = 0)
  if (!length(z)) return(list(factor = 1, n = 0, beyond = NA))
  log(sprintf("wave-to-wave noise (%s): %d changes between consecutive waves of the same firm; robust SD of z = %.2f; %.0f%% beyond 1.96",
    series, length(z), factor, 100 * mean(abs(z) > 1.96)))
  # The distribution of z, for the page that explains the factor: counts in
  # half-unit bins from -10 to 10, and how many fall outside on each side.
  breaks <- seq(-10, 10, by = 0.5)
  inside <- z[z >= -10 & z < 10]
  counts <- as.integer(table(cut(inside, breaks, right = FALSE)))
  hist <- list(width = 0.5, from = -10, counts = counts, below = sum(z < -10), above = sum(z >= 10))
  list(factor = round(factor, 2), n = length(z), beyond = round(mean(abs(z) > 1.96), 3), hist = hist)
}

# series = "cis": the last CIS barometer against the one before, for the series
# that come from the CIS (their Andalusian respondents).
build_changes <- function(changes, indicators, waves, checks, events, log, noise = NULL, series = "barometro") {
  info <- stats::setNames(indicators, vapply(indicators, `[[`, "", "id"))
  bar <- waves$id[waves$series == series & waves$microdata]
  latest <- bar[length(bar)]
  order_of <- stats::setNames(seq_along(waves$id), waves$id)
  if (is.null(changes) || !nrow(changes)) {
    return(NULL)
  }
  # Answer by answer: the bands and blocs are not compared (see the top).
  ch <- changes[changes$study == latest & changes$prev %in% bar & !is_band_key(changes$key), , drop = FALSE]
  if (!nrow(ch)) {
    return(NULL)
  }
  fam <- vapply(ch$indicator, function(i) info[[i]]$family %||% "", "")
  reason <- rep(NA_character_, nrow(ch))
  set <- function(cond, why) reason[is.na(reason) & cond] <<- why
  set(fam == "desgloses", "describe la muestra")
  set(ch$key %in% NON_SUBSTANTIVE, "no es una respuesta sustantiva")
  set(ch$key %in% RESIDUAL_ANSWERS, "respuesta residual, cuyo contenido cambia con los códigos de cada oleada")
  set(ch$key == "saldo", "el saldo resume las respuestas, que se comparan una a una")
  set(fam == "partidos_recuerdo", "recuerdo de voto: describe la muestra y la memoria, no la opinión actual")
  set(ch$indicator %in% DUPLICATE_INDICATORS, "repite la autoubicación ideológica, que se compara con su media")
  set(!ch$key %in% c("mean") & pmax(ch$now, ch$before) < 2, "las dos cifras están por debajo del 2 %")
  set(ch$se <= 0, "sin variación")
  firm <- stats::setNames(waves$firm, waves$id)
  set(firm[ch$prev] != firm[ch$study], "las dos oleadas las hicieron empresas de campo distintas")
  # A change of base: the question asked of a different share of the sample
  # (in September 2026, the party for the problems only of who named one).
  size <- stats::setNames(waves$n, waves$id)
  share_now <- ch$n_now / size[ch$study]
  share_before <- ch$n_before / size[ch$prev]
  set(!is.na(share_now) & !is.na(share_before) & abs(share_now - share_before) > 0.05, "la pregunta se hizo a una parte distinta de la muestra en las dos oleadas")
  # The spec flags: an unstable middle option, and comparisons withdrawn by hand.
  middle <- vapply(ch$indicator, function(i) !is.null(info[[i]]$middle), logical(1))
  set(middle, "la opción intermedia no se recoge igual en todas las oleadas")
  for (k in seq_len(nrow(ch))) {
    sup <- Filter(function(x) identical(x$study, latest) && (is.null(x$key) || identical(x$key, ch$key[k])), info[[ch$indicator[k]]]$changes_suppress %||% list())
    if (length(sup) && is.na(reason[k])) reason[k] <- sup[[1]]$reason %||% "retirada tras revisarla"
  }
  # A break between the two waves that affects the answer (untagged breaks affect all).
  for (k in seq_len(nrow(ch))) {
    if (!is.na(reason[k])) next
    for (b in info[[ch$indicator[k]]]$breaks %||% list()) {
      at <- if (!is.null(b$study) && b$study %in% names(order_of)) order_of[[b$study]] else NA
      if (is.na(at) || at <= order_of[[ch$prev[k]]] || at > order_of[[latest]]) next
      affects <- unlist(b$affects) %||% "*"
      if ("*" %in% affects || any(c(ch$series[k], ch$key[k]) %in% affects)) {
        reason[k] <- "un cambio en la pregunta o en sus respuestas entre las dos oleadas"
        break
      }
    }
  }
  # A change of wording between the two waves.
  wording <- attr(indicators, "wording")
  for (k in seq_len(nrow(ch))) {
    if (!is.na(reason[k])) next
    w <- wording[[ch$indicator[k]]]
    if (length(info[[ch$indicator[k]]]$series) > 1) w <- w[[ch$series[k]]]
    a <- w[[ch$prev[k]]]
    b <- w[[latest]]
    if (is.null(a) || is.null(b)) next
    if (!identical(spoken_wording(paste(a$text, a$item %||% "")), spoken_wording(paste(b$text, b$item %||% "")))) {
      reason[k] <- "cambia el enunciado de la pregunta entre las dos oleadas"
    }
  }
  kept <- is.na(reason)
  # The test uses the wave-to-wave noise, not only sampling error.
  inflate <- max(1, noise$factor %||% 1)
  ch$p_sampling <- ch$p
  ch$p <- 2 * stats::pnorm(-abs(ch$diff / (ch$se * inflate)))
  ch$q <- NA_real_
  ch$holm <- NA_real_
  ch$q[kept] <- stats::p.adjust(ch$p[kept], "BH")
  ch$holm[kept] <- stats::p.adjust(ch$p[kept], "holm")
  ch$reason <- reason
  ch$kept <- kept
  ch$mean <- ch$key == "mean"
  # Both figures reproduced in the CENTRA's published tables.
  ok <- if (is.null(checks)) character() else paste(checks$indicator, checks$series, checks$study, checks$category)[checks$status == "reproducida"]
  cat_key <- function(k) ifelse(k == "know", "conoce", k)
  ch$checked <- paste(ch$indicator, ch$series, ch$prev, cat_key(ch$key)) %in% ok & paste(ch$indicator, ch$series, ch$study, cat_key(ch$key)) %in% ok
  # Whom a series is about when one question asks about several people or
  # things (the confidence in Sánchez and in Feijóo); not the two sources of
  # one question (the Barómetro and the CIS).
  who_of <- function(ind, series) {
    ss <- ind$series %||% list()
    cis <- vapply(ss, function(s) identical(s$source, "cis"), logical(1))
    if (length(ss) < 2 || (any(cis) && !all(cis))) {
      return(NULL)
    }
    s <- Filter(function(x) identical(x$key, series), ss)
    if (length(s)) s[[1]]$label else NULL
  }
  lower_first <- function(x) {
    if (grepl("^[A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00d1][a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00f1\u00fc]", x)) paste0(tolower(substr(x, 1, 1)), substring(x, 2)) else x
  }
  # The words of a comparison, never its code.
  label_of <- function(i, series, key) {
    ind <- info[[i]]
    if (identical(ind$kind, "rating")) {
      s <- Filter(function(x) identical(x$key, series), ind$series)
      name <- if (length(s)) s[[1]]$label else series
      return(if (identical(key, "know")) paste(name, "(lo conoce)") else paste(name, "(nota media)"))
    }
    if (identical(key, "mean")) {
      return(ind$title)
    }
    cat <- Filter(function(x) identical(x$key, key), ind$categories)
    lab <- if (identical(key, "saldo")) "Saldo" else if (length(cat)) cat[[1]]$label else gsub("_", " ", key)
    who <- who_of(ind, series)
    if (is.null(who)) lab else paste0(who, ": ", lower_first(lab))
  }
  ch$label <- mapply(label_of, ch$indicator, ch$series, ch$key)
  ch$title <- vapply(ch$indicator, function(i) info[[i]]$title, "")
  digits <- ifelse(ch$mean, 3, 2)
  rows <- lapply(seq_len(nrow(ch)), function(k) {
    r <- ch[k, ]
    d <- digits[k]
    list(
      indicator = r$indicator, title = r$title, series = r$series, key = r$key, label = r$label, mean = r$mean,
      prev = r$prev, before = round(r$before, d), now = round(r$now, d), diff = round(r$diff, d),
      lo = round(r$diff - 1.96 * r$se, d), hi = round(r$diff + 1.96 * r$se, d),
      lo_noise = round(r$diff - 1.96 * r$se * inflate, d), hi_noise = round(r$diff + 1.96 * r$se * inflate, d),
      p = signif(r$p, 3), p_sampling = signif(r$p_sampling, 3),
      q_bh = if (r$kept) signif(r$q, 3), p_holm = if (r$kept) signif(r$holm, 3), kept = r$kept, reason = if (!r$kept) r$reason,
      checked = r$checked
    )
  })
  # The context of each comparison: elections between the two waves.
  months <- c("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
  kinds <- c(generales = "elecciones generales", autonomicas = "elecciones andaluzas", municipales = "elecciones municipales",
    europeas = "elecciones europeas", pandemia = "declaración del estado de alarma")
  event_text <- function(e) {
    d <- as.Date(e$date)
    paste0(kinds[[e$type]] %||% e$label, " del ", as.integer(format(d, "%d")), " de ", months[as.integer(format(d, "%m"))], " de ", format(d, "%Y"))
  }
  context <- function(prev) {
    a <- waves$end[waves$id == prev]
    b <- waves$start[waves$id == latest]
    between <- Filter(function(e) !isTRUE(e$optional) && length(a) && length(b) && !is.na(a) && !is.na(b) && e$date > a && e$date < b, events)
    if (!length(between)) {
      return(NULL)
    }
    paste0("Entre las dos oleadas: ", paste(vapply(between, event_text, ""), collapse = "; "), ".")
  }
  sig <- which(ch$kept & !is.na(ch$q) & ch$q < 0.05)
  blocks <- lapply(unique(ch$prev[sig]), function(pv) {
    idx <- sig[ch$prev[sig] == pv]
    idx <- idx[order(-abs(ch$diff[idx] / ch$se[idx]))]
    list(prev = pv, context = context(pv), items = rows[idx])
  })
  blocks <- blocks[order(-vapply(blocks, function(b) order_of[[b$prev]], 0))]
  log(sprintf("changes in %s: %d comparisons kept (%d left out by fixed rules), %d beyond sampling error after Benjamini-Hochberg, %d after Holm",
    latest, sum(ch$kept), sum(!ch$kept), length(sig), sum(ch$kept & ch$holm < 0.05, na.rm = TRUE)))
  list(
    summary = list(latest = latest, n_kept = sum(ch$kept), n_sig = length(sig), n_excluded = sum(!ch$kept), noise = inflate,
      n_sig_sampling = sum(ch$kept & stats::p.adjust(ifelse(ch$kept, ch$p_sampling, NA), "BH") < 0.05, na.rm = TRUE),
      n_holm = sum(ch$kept & ch$holm < 0.05, na.rm = TRUE), method = "Benjamini-Hochberg, 5 %", blocks = blocks,
      excluded = as.list(table(ch$reason[!ch$kept]))),
    all = rows
  )
}
