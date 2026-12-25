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
# The same crossed with where one lives and ideology: 72 cells.
profile_cells_x <- function() {
  out <- character(0)
  for (c in profile_cells()) for (h in c("pueblo", "ciudad")) for (i in c("izquierda", "centro", "derecha")) out <- c(out, paste(c, h, i, sep = "."))
  out
}

# Pooled estimate of one group over some waves: the mean of the wave figures,
# its standard error, and the interviews.
pool_group <- function(entries, k, min_n = 30) {
  xs <- Filter(Negate(is.null), lapply(entries, function(e) {
    if (is.null(e) || is.null(e$v[[k]]) || (e$n %||% 0) < min_n) NULL else c(e$v[[k]][[1]], (e$v[[k]][[3]] - e$v[[k]][[2]]) / 3.92, e$n)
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
  cells_x <- profile_cells_x()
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
      # A question both surveys ask: the Barómetro, with five times the interviews.
      if (identical(s, "cis") && length(main) > 1) next
      ws <- names(main[[s]])
      ws <- ws[ws %in% names(wdate) & vapply(ws, function(w) !is.null(src$perfil[[s]][[w]]$desg_perfil), logical(1))]
      if (!length(ws)) next
      ws <- ws[order(wdate[ws])]
      w <- ws[length(ws)]
      if (as.numeric(latest - wdate[w]) > months * 30.4) next
      use <- pool_waves(ws, wdate, pool)
      if (is.null(use)) next
      for (k in keys) {
        unit <- province_unit(ind, k)
        tot <- Filter(Negate(is.null), lapply(use, function(uw) main[[s]][[uw]]$v[[k]]))
        if (length(tot) < length(use)) next
        v_tot <- mean(vapply(tot, function(t) t[[1]], 0))
        if (unit == "pct" && v_tot < 3) next
        base <- list(indicator = ind$id, title = ind$title, family = ind$family %||% "", qfamily = question_family(ind$id, s, indicators),
          series = s, series_label = series_label(s),
          key = k, label = province_label(ind, k), unit = unit, waves = I(use), from = use[1], to = use[length(use)], total = round(v_tot, 2))
        # The three dimensions, each on its own; infl keeps how much more than
        # sampling error the gaps move from wave to wave, for the profile picker.
        infl <- 1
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
          # The gap between the two ends, wave by wave: its spread enters the
          # error, and it must hold in two of every three waves.
          gap_w <- vapply(use, function(uw) {
            a <- src[[d$file]][[s]][[uw]][[d$breakdown]][[d$groups[[hi]]$key]]$v[[k]]
            b <- src[[d$file]][[s]][[uw]][[d$breakdown]][[d$groups[[lo]]$key]]$v[[k]]
            if (is.null(a) || is.null(b)) NA_real_ else a[[1]] - b[[1]]
          }, 0)
          se_gap <- robust_se(sqrt(se[hi]^2 + se[lo]^2), gap_w)
          infl <- max(infl, se_gap / sqrt(se[hi]^2 + se[lo]^2))
          z <- gap / se_gap
          p_adj <- min(1, 2 * stats::pnorm(-abs(z)) * choose(length(v), 2))
          persist <- mean(gap_w > 0, na.rm = TRUE)
          if (p_adj >= 0.05 || rel < 1 || persist < POOL_SAME_SIGN) next
          dims[[di]]$cand[[length(dims[[di]]$cand) + 1]] <- c(base, list(
            groups = lapply(seq_along(g), function(i) list(key = d$groups[[i]]$key, v = round(v[i], 2), lo = round(v[i] - 1.96 * se[i], 2), hi = round(v[i] + 1.96 * se[i], 2), n = g[[i]][["n"]])),
            high = d$groups[[hi]]$key, low = d$groups[[lo]]$key, gap = round(gap, 2), rel = round(rel, 2), persist = round(persist, 2),
            score = rel * (0.25 + persist) * topic_weight(ind)))
        }
        # The twelve profiles, for "elige un perfil".
        cv <- lapply(cells, function(ck) pool_group(lapply(use, function(uw) src$perfil[[s]][[uw]]$desg_perfil[[ck]]), k))
        names(cv) <- cells
        cv <- Filter(Negate(is.null), cv)
        if (length(cv) >= 10) {
          # Where one lives and ideology, when the Barómetro has them (not the CIS).
          cvx <- lapply(cells_x, function(ck) pool_group(lapply(use, function(uw) src$perfil[[s]][[uw]]$desg_perfilx[[ck]]), k, min_n = 10))
          names(cvx) <- cells_x
          cvx <- Filter(Negate(is.null), cvx)
          cellsx <- if (length(cvx) >= 36) lapply(cvx, function(x) c(round(x[["v"]], 2), round(x[["se"]], 3), x[["n"]]))
          perfil_items[[length(perfil_items) + 1]] <- c(base, list(infl = round(infl, 2), cells = lapply(cv, function(x) c(round(x[["v"]], 2), round(x[["se"]], 3), x[["n"]])), cellsx = cellsx))
        }
      }
    }
  }
  # Each list keeps one answer per family of questions and each answer once:
  # the PP of the closest party once, whether from the Barómetro or from the
  # Identidad survey; the personal economy once, now, a year ago or next year.
  dims_out <- lapply(dims, function(d) {
    keep <- cap_list(d$cand, top)
    log(sprintf("profiles %s: %d answers with a clear gap, %d kept", d$id, length(d$cand), length(keep)))
    list(id = d$id, title = d$title, groups = d$groups, items = keep)
  })
  log(sprintf("profiles: %d answers with the twelve profiles", length(perfil_items)))
  list(latest = format(latest), months = months, dims = dims_out,
    perfil = list(cells = I(cells), cellsx = I(cells_x), items = perfil_items))
}
