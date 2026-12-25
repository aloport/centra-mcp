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
# between every pair of waves), times the length of the period. The fitted
# line is held within its scale (a share between 0 and 100 %) and the change
# is read between its two ends as shown. The p-values of each horizon are
# corrected for the number of series (Benjamini-Hochberg), and a trend is
# shown only when it also moves a minimum amount. The last year needs a last
# year: a series whose last wave is more than six months older than the
# latest wave of its survey is not read on that horizon.

TREND_FIRM <- "COTESA"
TREND_MIN_POINTS <- c(medio = 5, largo = 8)
TREND_MIN_YEARS <- c(medio = 1.2, largo = 3)
TREND_MIN_CHANGE <- c(pct = 3, saldo = 6, media = 0.2, nota = 0.3)
TREND_MIN_SHARE <- 5
TREND_MAX_AGE <- 365.25 / 2
TREND_BOUNDS <- list(pct = c(0, 100), saldo = c(-100, 100), nota = c(0, 10))
clamp_unit <- function(v, unit) {
  b <- TREND_BOUNDS[[unit]]
  if (is.null(b)) v else pmin(b[2], pmax(b[1], v))
}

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
  out <- lapply(cats, function(c) list(series = first, key = c$key, label = c$label, unit = "pct"))
  # The big themes of the problems and the party blocs (those that join answers).
  for (b in (ind$form$bands %||% ind$bands) %||% list()) if (length(unlist(b$keys)) > 1 && !is.null(ind$form$band_kind %||% ind$band_kind)) out[[length(out) + 1]] <- list(series = first, key = paste0("b_", b$key), label = b$label, unit = "pct")
  out
}

# Two sources of one question (the Barómetro Andaluz and the CIS), as in the
# site's joint index (site/lib/joint.js): the CIS is put on the Barómetro's
# level by its mean difference with the Barómetro within 46 days (precision
# weighted), and the drawn line is a local linear trend with Gaussian time
# weights of 60 days. The test reads the adjusted estimates, not the line.
JOINT_WINDOW <- 46
JOINT_BANDWIDTH <- 60
joint_se <- function(p) ifelse(!is.na(p$hi) & !is.na(p$lo) & p$hi > p$lo, (p$hi - p$lo) / 3.92, NA)
joint_local <- function(p, t) {
  d <- abs(as.numeric(p$date - t))
  k <- d <= JOINT_WINDOW
  if (!any(k)) return(NULL)
  w <- (1 - d[k] / (JOINT_WINDOW + 1)) / p$se[k]^2
  list(v = sum(w * p$v[k]) / sum(w), se = sqrt(sum(w^2 * p$se[k]^2)) / sum(w))
}
joint_offset <- function(ref, other) {
  num <- 0
  den <- 0
  pairs <- 0
  for (i in seq_len(nrow(other))) {
    r <- joint_local(ref, other$date[i])
    if (is.null(r)) next
    w <- 1 / (other$se[i]^2 + r$se^2)
    num <- num + w * (other$v[i] - r$v)
    den <- den + w
    pairs <- pairs + 1
  }
  if (pairs < 3) NULL else num / den
}
joint_trend <- function(p, t) {
  d <- as.numeric(p$date - t)
  k <- abs(d) <= 3 * JOINT_BANDWIDTH
  d <- d[k]
  w <- exp(-0.5 * (d / JOINT_BANDWIDTH)^2) / p$se[k]^2
  s0 <- sum(w); s1 <- sum(w * d); s2 <- sum(w * d^2)
  det <- s0 * s2 - s1^2
  l <- if (sum(k) >= 3 && det > 1e-6 * s0 * s2) w * (s2 - s1 * d) / det else w / s0
  v <- sum(l * p$v[k])
  se <- sqrt(sum(l^2 * p$se[k]^2))
  c(v, v - 1.96 * se, v + 1.96 * se)
}
# The points of both sources on the Barómetro's level, or NULL. Like the
# site's index, it starts with the Barómetro: the CIS joins from `start` (60
# days before the first Barómetro of the question), and its decades before
# that are its own line, not the index.
joint_points <- function(ref, other, start = min(ref$date) - 60) {
  ref$se <- joint_se(ref)
  other$se <- joint_se(other)
  fill <- function(x) { x$se[is.na(x$se)] <- stats::median(x$se, na.rm = TRUE); x }
  ref <- fill(ref)
  other <- fill(other)
  if (anyNA(ref$se) || anyNA(other$se) || nrow(ref) < 3 || nrow(other) < 3) return(NULL)
  off <- joint_offset(ref, other)
  if (is.null(off)) return(NULL)
  other <- other[other$date >= start, , drop = FALSE]
  other$v <- other$v - off
  other$lo <- other$lo - off
  other$hi <- other$hi - off
  all <- rbind(ref, other)
  all <- all[order(all$date), ]
  attr(all, "offset") <- off
  all
}

build_trends <- function(ind_dir, indicators, waves, log, noise_factor = 4, noise_cis = noise_factor) {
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
  # The long run starts when each series can (the trend firm, the last change
  # of question): no single year names it, each card gives its own window.
  horizons <- list(
    medio = list(from = latest - 730, label = "Último año frente al anterior"),
    largo = list(from = min(firm_dates), label = "Últimos años")
  )
  cand <- list()
  skipped <- list()
  n_stale <- 0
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
    # Two sources of the same question: one joint series, read on both.
    two <- "cis" %in% series_keys && length(series_keys) == 2 && !identical(ind$kind, "rating")
    ref_key <- setdiff(series_keys, "cis")[1]
    targets <- trend_targets(ind, series_keys)
    if (two) {
      targets <- Filter(function(tg) !identical(tg$series, "cis"), targets)
      targets <- lapply(targets, function(tg) { tg$series <- ref_key; tg$joint <- TRUE; if (identical(tg$unit, "media")) tg$label <- ind$title; tg })
    }
    for (tg in targets) {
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
      joint <- NULL
      if (isTRUE(tg$joint)) {
        sc <- d$series[["cis"]]
        cis_pts <- do.call(rbind, lapply(names(sc), function(w) {
          v <- sc[[w]]$v[[tg$key]]
          if (!w %in% bar$id || is.null(v) || is.null(v[[1]])) return(NULL)
          data.frame(wave = w, date = date_of[[w]], firm = "CIS", v = v[[1]], lo = v[[2]] %||% NA, hi = v[[3]] %||% NA, stringsAsFactors = FALSE)
        }))
        # The CENTRA's waves of the trend firm and the CIS's, on one level,
        # from the first Barómetro of the question (of any firm) on, as on the site.
        if (!is.null(cis_pts) && nrow(cis_pts) >= 3) joint <- joint_points(pts[pts$firm == TREND_FIRM, ], cis_pts, start = min(pts$date) - 60)
      }
      if (!is.null(joint)) {
        # The drawn line: the trend of both sources at each of their waves.
        line <- t(vapply(seq_len(nrow(joint)), function(i) joint_trend(joint, joint$date[i]), numeric(3)))
        drawn <- lapply(seq_len(nrow(joint)), function(i) list(joint$wave[i], round(line[i, 1], 2), round(line[i, 2], 2), round(line[i, 3], 2), TRUE))
        pts <- joint[, c("wave", "date", "firm", "v", "lo", "hi")]
        tg$series <- "conjunto"
      } else {
        drawn <- NULL
      }
      # A CIS series is read on the CIS's waves and its own calendar; the
      # joint series on both, up to the newest of them.
      cis_series <- all(pts$firm == "CIS")
      sfirm <- if (cis_series) "CIS" else if (!is.null(joint)) c(TREND_FIRM, "CIS") else TREND_FIRM
      slatest <- if (cis_series) latest_cis else if (!is.null(joint)) max(latest, latest_cis) else latest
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
        # The long run is read from the same year for every survey, so that a CIS series back to 1979 is compared like with like.
        h_from <- if (cis_series) (if (h == "medio") slatest - 730 else max(cis_from, horizons[[h]]$from)) else horizons[[h]]$from
        use <- pts[pts$firm %in% sfirm & pts$date >= max(h_from, cut), ]
        if (h == "medio") {
          # A series last asked more than six months before the latest wave of
          # its survey has no last year: its "last year" would be an older one.
          if (!nrow(use)) next
          if (as.numeric(slatest - max(use$date)) > TREND_MAX_AGE) { n_stale <- n_stale + 1; next }
          # The last twelve months against the twelve before: the mean of the
          # waves of each year, with the spread between waves as its error.
          split <- slatest - 365
          in_now <- use$date > split
          now <- use$v[in_now]
          before <- use$v[!in_now]
          if (length(now) < 2 || length(before) < 2) next
          # Each wave's error is its sampling error times the usual wave-to-wave
          # noise (the factor measured over all consecutive waves).
          # Each source with its own noise (the CIS's is measured on its barometers).
          se <- ifelse(use$firm == "CIS", noise_cis, noise_factor) * (use$hi - use$lo) / (2 * 1.96)
          if (anyNA(se) || any(se <= 0)) next
          # The mean of each year weighs each wave by its precision: two
          # sources with five times more CIS waves do not let the CIS decide alone.
          wm <- function(v, s) { w <- 1 / s^2; c(sum(w * v) / sum(w), sqrt(1 / sum(w))) }
          a <- wm(now, se[in_now])
          b <- wm(before, se[!in_now])
          tt <- list(p.value = 2 * stats::pnorm(-abs((a[1] - b[1]) / sqrt(a[2]^2 + b[2]^2))))
          now <- a[1]
          before <- b[1]
          cand[[length(cand) + 1]] <- list(
            horizon = h, indicator = ind$id, title = ind$title, family = ind$family_title %||% "", series = tg$series, key = tg$key,
            label = tg$label, unit = tg$unit, slope = NA, change = mean(now) - mean(before), before = round(mean(before), 2), now = round(mean(now), 2),
            p = tt$p.value, n = nrow(use), from = use$wave[1], to = use$wave[nrow(use)],
            # The two years: the last wave of the first, the first of the second, and the date between them.
            before_to = use$wave[max(which(!in_now))], now_from = use$wave[min(which(in_now))], split = format(split),
            points = drawn %||% lapply(seq_len(nrow(pts)), function(i) list(pts$wave[i], round(pts$v[i], 2), round(pts$lo[i], 2), round(pts$hi[i], 2), pts$firm[i] %in% sfirm))
          )
          next
        }
        if (nrow(use) < TREND_MIN_POINTS[[h]]) next
        t <- as.numeric(use$date - use$date[1]) / 365.25
        if (max(t) < TREND_MIN_YEARS[[h]]) next
        slope <- theil_sen(t, use$v)
        intercept <- stats::median(use$v - slope * t)
        # The ends of the fitted line within the scale (a share does not fall
        # below 0 %), and the change between them as the card shows it.
        ends <- clamp_unit(c(intercept, intercept + slope * max(t)), tg$unit)
        cand[[length(cand) + 1]] <- list(
          horizon = h, indicator = ind$id, title = ind$title, family = ind$family_title %||% "", series = tg$series, key = tg$key,
          label = tg$label, unit = tg$unit, slope = slope, change = ends[2] - ends[1], p = mann_kendall_p(use$v), n = nrow(use),
          fit_from = round(ends[1], 2), fit_to = round(ends[2], 2),
          from = use$wave[1], to = use$wave[nrow(use)],
          points = drawn %||% lapply(seq_len(nrow(pts)), function(i) list(pts$wave[i], round(pts$v[i], 2), round(pts$lo[i], 2), round(pts$hi[i], 2), pts$firm[i] %in% sfirm))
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
  if (n_stale) log(sprintf("trends medio: %d series left out, their last wave more than six months before the latest of their survey", n_stale))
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
