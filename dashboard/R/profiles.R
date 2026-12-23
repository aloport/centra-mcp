# Profiles: how opinion differs by age (three bands), sex and university
# education, and what sets apart each of the twelve profiles that cross them.
# As for the provinces, the last four waves of each question within the last
# year and a half are pooled (about four times the interviews of one wave).
#
# Reads the groups the indicators step wrote to <out>/perfil/<id>.json
# (desg_edad3, desg_sexo is in the breakdown files, desg_uni, desg_perfil) and
# writes one file, perfiles.json; build.R removes the perfil folder afterwards.
PROFILE_DIMS <- list(
  list(id = "edad", title = "Edad", breakdown = "desg_edad3", file = "perfil",
    groups = list(list(key = "18_44", label = "18 a 44 años"), list(key = "45_64", label = "45 a 64 años"), list(key = "65_mas", label = "65 años o más"))),
  list(id = "sexo", title = "Sexo", breakdown = "desg_sexo", file = "by",
    groups = list(list(key = "mujer", label = "Mujeres"), list(key = "hombre", label = "Hombres"))),
  list(id = "estudios", title = "Estudios", breakdown = "desg_uni", file = "perfil",
    groups = list(list(key = "uni", label = "Universitarios"), list(key = "no_uni", label = "Sin estudios universitarios")))
)

profile_cells <- function() {
  out <- character(0)
  for (e in c("18_44", "45_64", "65_mas")) for (s in c("mujer", "hombre")) for (u in c("uni", "no_uni")) out <- c(out, paste(e, s, u, sep = "."))
  out
}

# Pooled estimate of one group over some waves: the mean of the wave figures,
# its standard error, and the interviews.
pool_group <- function(entries, k) {
  xs <- Filter(Negate(is.null), lapply(entries, function(e) {
    if (is.null(e) || is.null(e$v[[k]]) || (e$n %||% 0) < 30) NULL else c(e$v[[k]][[1]], (e$v[[k]][[3]] - e$v[[k]][[2]]) / 3.92, e$n)
  }))
  if (!length(xs)) return(NULL)
  m <- do.call(rbind, xs)
  c(v = mean(m[, 1]), se = sqrt(sum(m[, 2]^2)) / nrow(m), n = sum(m[, 3]), waves = nrow(m))
}

build_profiles <- function(out, indicators, waves, log, months = 15, pool = 4, top = 24) {
  ind_dir <- file.path(out, "ind")
  prof_dir <- file.path(out, "perfil")
  wdate <- stats::setNames(as.Date(ifelse(is.na(waves$end) | waves$end == "", waves$start, waves$end)), waves$id)
  latest <- max(wdate[waves$microdata], na.rm = TRUE)
  min_change <- TREND_MIN_CHANGE
  dims <- lapply(PROFILE_DIMS, function(d) c(d, list(cand = list())))
  cells <- profile_cells()
  perfil_items <- list()
  for (ind in indicators) {
    if (identical(ind$family, "desgloses")) next
    fm <- file.path(ind_dir, paste0(ind$id, ".json"))
    fb <- file.path(ind_dir, paste0(ind$id, ".by.json"))
    fp <- file.path(prof_dir, paste0(ind$id, ".json"))
    if (!file.exists(fm) || !file.exists(fb) || !file.exists(fp)) next
    main <- jsonlite::read_json(fm, simplifyVector = FALSE)$series
    src <- list(by = jsonlite::read_json(fb, simplifyVector = FALSE)$series, perfil = jsonlite::read_json(fp, simplifyVector = FALSE)$series)
    keys <- province_keys(ind)
    if (!length(keys)) next
    series_label <- function(s) {
      for (x in ind$series %||% list()) if (identical(x$key, s)) return(x$label)
      NULL
    }
    for (s in names(main)) {
      ws <- names(main[[s]])
      ws <- ws[ws %in% names(wdate) & vapply(ws, function(w) !is.null(src$perfil[[s]][[w]]$desg_perfil), logical(1))]
      if (!length(ws)) next
      ws <- ws[order(wdate[ws])]
      w <- ws[length(ws)]
      if (as.numeric(latest - wdate[w]) > months * 30.4) next
      use <- utils::tail(ws[as.numeric(wdate[w] - wdate[ws]) <= 18 * 30.4], pool)
      for (k in keys) {
        unit <- province_unit(ind, k)
        tot <- Filter(Negate(is.null), lapply(use, function(uw) main[[s]][[uw]]$v[[k]]))
        if (length(tot) < length(use)) next
        v_tot <- mean(vapply(tot, function(t) t[[1]], 0))
        if (unit == "pct" && v_tot < 3) next
        base <- list(indicator = ind$id, title = ind$title, family = ind$family %||% "", series = s, series_label = series_label(s),
          key = k, label = province_label(ind, k), unit = unit, waves = I(use), from = use[1], to = use[length(use)], total = round(v_tot, 2))
        # The three dimensions, each on its own.
        for (di in seq_along(dims)) {
          d <- dims[[di]]
          entries <- function(gk) lapply(use, function(uw) src[[d$file]][[s]][[uw]][[d$breakdown]][[gk]])
          g <- lapply(d$groups, function(gr) pool_group(entries(gr$key), k))
          if (any(vapply(g, is.null, logical(1)))) next
          v <- vapply(g, function(x) x[["v"]], 0)
          se <- vapply(g, function(x) x[["se"]], 0)
          hi <- which.max(v); lo <- which.min(v)
          gap <- v[hi] - v[lo]
          rel <- gap / min_change[[unit]]
          z <- gap / sqrt(se[hi]^2 + se[lo]^2)
          p_adj <- min(1, 2 * stats::pnorm(-abs(z)) * choose(length(v), 2))
          # Does the order of the two ends hold wave after wave?
          signs <- vapply(use, function(uw) {
            a <- src[[d$file]][[s]][[uw]][[d$breakdown]][[d$groups[[hi]]$key]]$v[[k]]
            b <- src[[d$file]][[s]][[uw]][[d$breakdown]][[d$groups[[lo]]$key]]$v[[k]]
            if (is.null(a) || is.null(b)) NA_real_ else sign(a[[1]] - b[[1]])
          }, 0)
          persist <- mean(signs > 0, na.rm = TRUE)
          if (p_adj >= 0.05 || rel < 1) next
          dims[[di]]$cand[[length(dims[[di]]$cand) + 1]] <- c(base, list(
            groups = lapply(seq_along(g), function(i) list(key = d$groups[[i]]$key, v = round(v[i], 2), lo = round(v[i] - 1.96 * se[i], 2), hi = round(v[i] + 1.96 * se[i], 2), n = g[[i]][["n"]])),
            high = d$groups[[hi]]$key, low = d$groups[[lo]]$key, gap = round(gap, 2), rel = round(rel, 2), persist = round(persist, 2),
            score = rel * (0.25 + persist)))
        }
        # The twelve profiles, for "elige un perfil".
        cv <- lapply(cells, function(ck) pool_group(lapply(use, function(uw) src$perfil[[s]][[uw]]$desg_perfil[[ck]]), k))
        names(cv) <- cells
        cv <- Filter(Negate(is.null), cv)
        if (length(cv) >= 10) {
          perfil_items[[length(perfil_items) + 1]] <- c(base, list(cells = lapply(cv, function(x) c(round(x[["v"]], 2), round(x[["se"]], 3), x[["n"]]))))
        }
      }
    }
  }
  dims_out <- lapply(dims, function(d) {
    cand <- d$cand
    cand <- cand[order(-vapply(cand, `[[`, 0, "score"))]
    seen <- list(); keep <- list()
    for (x in cand) {
      n_seen <- seen[[x$indicator]] %||% 0
      if (n_seen >= 2) next
      seen[[x$indicator]] <- n_seen + 1
      x$score <- NULL
      keep[[length(keep) + 1]] <- x
      if (length(keep) >= top) break
    }
    log(sprintf("profiles %s: %d answers with a clear gap, %d kept", d$id, length(cand), length(keep)))
    list(id = d$id, title = d$title, groups = d$groups, items = keep)
  })
  log(sprintf("profiles: %d answers with the twelve profiles", length(perfil_items)))
  list(latest = format(latest), months = months, dims = dims_out,
    perfil = list(cells = I(cells), items = perfil_items))
}
