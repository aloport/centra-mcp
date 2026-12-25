# Zones within the provinces: towns under 20,000 inhabitants, towns of 20,000
# to 100,000 and cities over 100,000, in each of the eight provinces (24
# zones). One wave gives too few interviews per zone, so, as for the
# provinces, the last four waves of each question within the last year and a
# half are pooled. The list is ranked by how far towns and big cities differ
# within the provinces (the mean of the eight gaps, in units of the smallest
# change worth reporting) and by how many provinces share the direction, with
# one question per family (the political climate once, not in its three
# questions and its index; the media once) and each answer once.
ZONE_SIZES <- list(list(key = "pueblo", label = "Pueblos (menos de 20.000 habitantes)"), list(key = "media", label = "Ciudades medias (20.000 a 100.000)"),
  list(key = "grande", label = "Grandes ciudades (más de 100.000)"))

build_zones <- function(out, indicators, waves, log, months = 15, pool = 4, top = 30, min_n = 150) {
  ind_dir <- file.path(out, "ind")
  prof_dir <- file.path(out, "perfil")
  wdate <- stats::setNames(as.Date(ifelse(is.na(waves$end) | waves$end == "", waves$start, waves$end)), waves$id)
  latest <- max(wdate[waves$microdata], na.rm = TRUE)
  min_change <- TREND_MIN_CHANGE
  zone_keys <- as.vector(outer(PROV_KEYS, vapply(ZONE_SIZES, `[[`, "", "key"), paste, sep = "."))
  cand <- list()
  for (ind in indicators) {
    if (identical(ind$family, "desgloses")) next
    fm <- file.path(ind_dir, paste0(ind$id, ".json"))
    fp <- file.path(prof_dir, paste0(ind$id, ".json"))
    if (!file.exists(fm) || !file.exists(fp)) next
    main <- jsonlite::read_json(fm, simplifyVector = FALSE)$series
    prof <- jsonlite::read_json(fp, simplifyVector = FALSE)$series
    keys <- province_keys(ind)
    if (!length(keys)) next
    series_label <- function(s) {
      for (x in ind$series %||% list()) if (identical(x$key, s)) return(x$label)
      NULL
    }
    for (s in names(main)) {
      ws <- names(main[[s]])
      ws <- ws[ws %in% names(wdate) & vapply(ws, function(w) !is.null(prof[[s]][[w]]$desg_zona), logical(1))]
      if (!length(ws)) next
      ws <- ws[order(wdate[ws])]
      w <- ws[length(ws)]
      if (as.numeric(latest - wdate[w]) > months * 30.4) next
      use <- pool_waves(ws, wdate, pool)
      if (is.null(use)) next
      best <- NULL
      for (k in keys) {
        unit <- province_unit(ind, k)
        tot <- Filter(Negate(is.null), lapply(use, function(uw) main[[s]][[uw]]$v[[k]]))
        if (length(tot) < length(use)) next
        v_tot <- mean(vapply(tot, function(t) t[[1]], 0))
        if (unit == "pct" && v_tot < 3) next
        cells <- lapply(zone_keys, function(z) pool_group(lapply(use, function(uw) prof[[s]][[uw]]$desg_zona[[z]]), k))
        names(cells) <- zone_keys
        cells <- Filter(function(x) !is.null(x) && x[["n"]] >= min_n, cells)
        sizes <- lapply(ZONE_SIZES, function(z) pool_group(lapply(use, function(uw) prof[[s]][[uw]]$desg_habitat3[[z$key]]), k))
        if (length(cells) < 18 || any(vapply(sizes, is.null, logical(1)))) next
        # Towns against big cities, province by province.
        gaps <- vapply(PROV_KEYS, function(p) {
          a <- cells[[paste(p, "grande", sep = ".")]]
          b <- cells[[paste(p, "pueblo", sep = ".")]]
          if (is.null(a) || is.null(b)) NA_real_ else a[["v"]] - b[["v"]]
        }, 0)
        if (sum(!is.na(gaps)) < 6) next
        gap <- mean(gaps, na.rm = TRUE)
        same <- mean(sign(gaps[!is.na(gaps)]) == sign(gap))
        # The gap between big cities and towns in Andalusia, wave by wave: it must hold in two of every three.
        gap_w <- vapply(use, function(uw) {
          a <- prof[[s]][[uw]]$desg_habitat3$grande$v[[k]]
          b <- prof[[s]][[uw]]$desg_habitat3$pueblo$v[[k]]
          if (is.null(a) || is.null(b)) NA_real_ else a[[1]] - b[[1]]
        }, 0)
        if (!same_sign(gap_w, gap)) next
        sv <- vapply(sizes, function(x) x[["v"]], 0)
        sse <- vapply(sizes, function(x) x[["se"]], 0)
        z <- (sv[3] - sv[1]) / sqrt(sse[3]^2 + sse[1]^2)
        rel <- abs(gap) / min_change[[unit]]
        if (2 * stats::pnorm(-abs(z)) >= 0.05 || rel < 1) next
        score <- rel * same * topic_weight(ind)
        if (is.null(best) || score > best$score) {
          best <- list(id = paste(ind$id, s, k, sep = "."), indicator = ind$id, title = ind$title, family = ind$family %||% "",
            qfamily = question_family(ind$id, s, indicators),
            series = s, series_label = series_label(s), key = k, label = province_label(ind, k), unit = unit,
            waves = I(use), from = use[1], to = use[length(use)], total = round(v_tot, 2),
            sizes = lapply(seq_along(ZONE_SIZES), function(i) list(key = ZONE_SIZES[[i]]$key, v = round(sv[i], 2), lo = round(sv[i] - 1.96 * sse[i], 2), hi = round(sv[i] + 1.96 * sse[i], 2), n = sizes[[i]][["n"]])),
            cells = lapply(cells, function(x) c(round(x[["v"]], 2), round(x[["se"]], 3), x[["n"]])),
            gap = round(gap, 2), same = round(same, 2), rel = round(rel, 2), score = score)
        }
      }
      if (!is.null(best)) cand[[length(cand) + 1]] <- best
    }
  }
  keep <- cap_list(cand, top)
  log(sprintf("zones: %d answers where towns and big cities differ, %d kept", length(cand), length(keep)))
  list(latest = format(latest), sizes = ZONE_SIZES, provinces = I(PROV_KEYS), items = keep)
}
