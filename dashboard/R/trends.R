# Trends: what rises and what falls over the last two years and over the
# whole run of one fieldwork firm, for the long series.
#
# Each series is a set of wave estimates. A trend is tested on the waves of
# one fieldwork firm (COTESA), because the waves of other firms recruit samples
# of another composition (see the method page), and on the waves after the
# last change of question that affects the series. The test is Mann-Kendall's,
# which asks whether later waves tend to be higher (or lower) than earlier
# ones, without assuming a straight line and with little weight for one odd
# wave; the size of the trend is the Theil-Sen slope (the median of the slopes
# between every pair of waves), times the length of the period. The p-values
# of each horizon are corrected for the number of series (Benjamini-Hochberg),
# and a trend is shown only when it also moves a minimum amount.

TREND_FIRM <- "COTESA"
TREND_MIN_POINTS <- c(medio = 5, largo = 8)
TREND_MIN_YEARS <- c(medio = 1.2, largo = 3)
TREND_MIN_CHANGE <- c(pct = 3, saldo = 6, media = 0.2, nota = 0.3)
TREND_MIN_SHARE <- 5

theil_sen <- function(t, y) {
  n <- length(y)
  slopes <- unlist(lapply(seq_len(n - 1), function(i) {
    j <- (i + 1):n
    keep <- t[j] != t[i]
    (y[j][keep] - y[i]) / (t[j][keep] - t[i])
  }))
  if (!length(slopes)) NA_real_ else stats::median(slopes)
}

mann_kendall_p <- function(y) {
  n <- length(y)
  s <- sum(unlist(lapply(seq_len(n - 1), function(i) sign(y[(i + 1):n] - y[i]))))
  ties <- table(y)
  v <- (n * (n - 1) * (2 * n + 5) - sum(ties * (ties - 1) * (2 * ties + 5))) / 18
  if (v <= 0) return(1)
  z <- if (s > 0) (s - 1) / sqrt(v) else if (s < 0) (s + 1) / sqrt(v) else 0
  2 * stats::pnorm(-abs(z))
}

# The series that a trend can be read from: the balance of an ordered scale,
# the mean of a scale, each leader's rating, or each substantive answer.
trend_targets <- function(ind, series_keys) {
  first <- series_keys[1]
  if (identical(ind$kind, "rating")) {
    return(lapply(ind$series, function(s) list(series = s$key, key = "mean", label = s$label, unit = "nota")))
  }
  if (identical(ind$kind, "mean")) {
    ss <- if (length(ind$series)) ind$series else list(list(key = first, label = ind$title))
    return(lapply(ss, function(s) list(series = s$key, key = "mean", label = if (length(ss) > 1) s$label else ind$title, unit = "media")))
  }
  form <- ind$form %||% list()
  if (identical(form$type, "intensidad") && !is.null(form$headline)) {
    hb <- Filter(function(b) identical(b$key, form$headline), form$bands %||% list())
    if (length(hb)) return(list(list(series = first, key = paste0("b_", form$headline), label = hb[[1]]$label, unit = "pct")))
  }
  if (!is.null(ind$saldo)) {
    return(list(list(series = first, key = "saldo", label = "Saldo", unit = "saldo")))
  }
  cats <- Filter(function(c) !c$key %in% c(NON_SUBSTANTIVE, RESIDUAL_ANSWERS), ind$categories %||% list())
  lapply(cats, function(c) list(series = first, key = c$key, label = c$label, unit = "pct"))
}

build_trends <- function(ind_dir, indicators, waves, log, noise_factor = 4) {
  # The CENTRA's Barómetros, and the CIS's barometers for the series that come
  # from them (read on their own: one firm, their own latest wave).
  bar <- waves[waves$series %in% c("barometro", "cis") & waves$microdata, ]
  day <- function(x) as.Date(substr(x, 1, 10))
  date_of <- stats::setNames(day(ifelse(is.na(bar$end) | !nzchar(bar$end), bar$start, bar$end)), bar$id)
  firm_of <- stats::setNames(bar$firm, bar$id)
  is_bar <- bar$series == "barometro"
  latest <- max(date_of[is_bar], na.rm = TRUE)
  latest_cis <- if (any(!is_bar)) max(date_of[!is_bar], na.rm = TRUE) else latest
  firm_dates <- date_of[firm_of == TREND_FIRM]
  cis_from <- if (any(!is_bar)) min(date_of[!is_bar], na.rm = TRUE) else NA
  horizons <- list(
    medio = list(from = latest - 730, label = "Último año frente al anterior"),
    largo = list(from = min(firm_dates), label = paste("Desde", format(min(firm_dates), "%Y")))
  )
  cand <- list()
  skipped <- list()
  skip <- function(ind, tg, reason) skipped[[length(skipped) + 1]] <<- list(indicator = ind$id, series = tg$series, key = tg$key, label = tg$label, unit = tg$unit, verdict = "sin_lectura", reason = reason)
  for (ind in indicators) {
    fam <- ind$family %||% ""
    if (fam %in% c("desgloses", "partidos_recuerdo") || ind$id %in% DUPLICATE_INDICATORS || identical(ind$series_type, "identidad")) next
    f <- file.path(ind_dir, paste0(ind$id, ".json"))
    if (!file.exists(f)) next
    d <- jsonlite::read_json(f)
    series_keys <- names(d$series)
    if (!length(series_keys)) next
    # Waves the audit set aside for some answers (an odd wave, a sample of
    # another composition): left out of those series.
    suppress <- ind$changes_suppress %||% list()
    middle <- unlist((ind$middle %||% list())$keys)
    for (tg in trend_targets(ind, series_keys)) {
      drop <- unlist(lapply(suppress, function(x) { k <- unlist(x$keys %||% list("*")); if ("*" %in% k || tg$key %in% k) x$study }))
      if (identical(tg$unit, "pct") && (tg$key %in% middle || "*" %in% middle)) { skip(ind, tg, "intermedia"); next }
      s <- d$series[[tg$series]]
      if (is.null(s)) next
      pts <- do.call(rbind, lapply(names(s), function(w) {
        v <- s[[w]]$v[[tg$key]]
        if (!w %in% bar$id || w %in% drop || is.null(v) || is.null(v[[1]])) return(NULL)
        data.frame(wave = w, date = date_of[[w]], firm = firm_of[[w]], v = v[[1]], lo = v[[2]] %||% NA, hi = v[[3]] %||% NA, stringsAsFactors = FALSE)
      }))
      if (is.null(pts) || nrow(pts) < 5) { skip(ind, tg, "pocas_oleadas"); next }
      pts <- pts[order(pts$date), ]
      # A CIS series is read on the CIS's waves and its own calendar.
      cis_series <- all(pts$firm == "CIS")
      sfirm <- if (cis_series) "CIS" else TREND_FIRM
      slatest <- if (cis_series) latest_cis else latest
      # A question no longer asked: no reading of its present.
      if (as.numeric(slatest - max(pts$date)) > 365) { skip(ind, tg, "no_se_pregunta"); next }
      if (identical(tg$unit, "pct") && max(pts$v) < TREND_MIN_SHARE) next
      # The last change of question that affects this series starts it afresh.
      cut <- as.Date("1900-01-01")
      for (b in ind$breaks %||% list()) {
        aff <- unlist(b$affects %||% list("*"))
        if (b$study %in% names(date_of) && ("*" %in% aff || tg$key %in% aff || tg$series %in% aff || identical(tg$key, "saldo"))) cut <- max(cut, date_of[[b$study]])
      }
      for (h in names(horizons)) {
        h_from <- if (cis_series) (if (h == "medio") slatest - 730 else cis_from) else horizons[[h]]$from
        use <- pts[pts$firm == sfirm & pts$date >= max(h_from, cut), ]
        if (h == "medio") {
          # The last twelve months against the twelve before: the mean of the
          # waves of each year, with the spread between waves as its error.
          in_now <- use$date > slatest - 365
          now <- use$v[in_now]
          before <- use$v[!in_now]
          if (length(now) < 2 || length(before) < 2) next
          # Each wave's error is its sampling error times the usual wave-to-wave
          # noise (the factor measured over all consecutive waves).
          se <- noise_factor * (use$hi - use$lo) / (2 * 1.96)
          if (anyNA(se)) next
          se_diff <- sqrt(sum(se[in_now]^2) / length(now)^2 + sum(se[!in_now]^2) / length(before)^2)
          tt <- list(p.value = 2 * stats::pnorm(-abs((mean(now) - mean(before)) / se_diff)))
          cand[[length(cand) + 1]] <- list(
            horizon = h, indicator = ind$id, title = ind$title, family = ind$family_title %||% "", series = tg$series, key = tg$key,
            label = tg$label, unit = tg$unit, slope = NA, change = mean(now) - mean(before), before = round(mean(before), 2), now = round(mean(now), 2),
            p = tt$p.value, n = nrow(use), from = use$wave[1], to = use$wave[nrow(use)],
            points = lapply(seq_len(nrow(pts)), function(i) list(pts$wave[i], round(pts$v[i], 2), round(pts$lo[i], 2), round(pts$hi[i], 2), pts$firm[i] == sfirm))
          )
          next
        }
        if (nrow(use) < TREND_MIN_POINTS[[h]]) next
        t <- as.numeric(use$date - use$date[1]) / 365.25
        if (max(t) < TREND_MIN_YEARS[[h]]) next
        slope <- theil_sen(t, use$v)
        intercept <- stats::median(use$v - slope * t)
        cand[[length(cand) + 1]] <- list(
          horizon = h, indicator = ind$id, title = ind$title, family = ind$family_title %||% "", series = tg$series, key = tg$key,
          label = tg$label, unit = tg$unit, slope = slope, change = slope * max(t), p = mann_kendall_p(use$v), n = nrow(use),
          fit_from = round(intercept, 2), fit_to = round(intercept + slope * max(t), 2),
          from = use$wave[1], to = use$wave[nrow(use)],
          points = lapply(seq_len(nrow(pts)), function(i) list(pts$wave[i], round(pts$v[i], 2), round(pts$lo[i], 2), round(pts$hi[i], 2), pts$firm[i] == sfirm))
        )
      }
    }
  }
  # Every series gets a verdict, so that a chart can say "estable" or "sin
  # tendencia clara" as well as "sube" or "baja".
  verdict_of <- function(x) {
    min_change <- TREND_MIN_CHANGE[[x$unit]]
    if (abs(x$change) < min_change) "estable" else if (x$q < 0.05) (if (x$change > 0) "sube" else "baja") else "no_clara"
  }
  for (h in names(horizons)) {
    idx <- which(vapply(cand, function(x) identical(x$horizon, h), logical(1)))
    if (!length(idx)) next
    q <- stats::p.adjust(vapply(cand[idx], `[[`, 0, "p"), "BH")
    for (k in seq_along(idx)) cand[[idx[k]]]$q <- q[k]
  }
  resumen <- list()
  for (x in cand) {
    e <- list(series = x$series, key = x$key, label = x$label, unit = x$unit, horizon = x$horizon, verdict = verdict_of(x),
      change = round(x$change, 2), before = x$before, now = x$now, fit_from = x$fit_from, fit_to = x$fit_to, from = x$from, to = x$to, n = x$n, q = signif(x$q, 3))
    resumen[[x$indicator]] <- c(resumen[[x$indicator]], list(e))
  }
  for (x in skipped) resumen[[x$indicator]] <- c(resumen[[x$indicator]], list(x[setdiff(names(x), "indicator")]))
  out <- lapply(names(horizons), function(h) {
    cs <- Filter(function(x) identical(x$horizon, h), cand)
    if (!length(cs)) return(list(id = h, label = horizons[[h]]$label, n_tested = 0, items = list()))
    q <- stats::p.adjust(vapply(cs, `[[`, 0, "p"), "BH")
    for (i in seq_along(cs)) cs[[i]]$q <- q[i]
    keep <- Filter(function(x) x$q < 0.05 && abs(x$change) >= TREND_MIN_CHANGE[[x$unit]], cs)
    keep <- keep[order(-vapply(keep, function(x) abs(x$change) / TREND_MIN_CHANGE[[x$unit]], 0))]
    keep <- lapply(keep, function(x) { x$horizon <- NULL; x$slope <- if (is.na(x$slope)) NULL else round(x$slope, 3); x$change <- round(x$change, 2); x$p <- signif(x$p, 3); x$q <- signif(x$q, 3); x })
    log(sprintf("trends %s: %d series tested, %d with a clear trend", h, length(cs), length(keep)))
    list(id = h, label = horizons[[h]]$label, from = format(max(horizons[[h]]$from, min(firm_dates))), to = format(latest),
      n_tested = length(cs), n_found = length(keep), items = keep)
  })
  list(latest = format(latest), firm = TREND_FIRM, min_change = as.list(TREND_MIN_CHANGE), horizons = out, resumen = resumen)
}
