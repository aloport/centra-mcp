# What Andalusia thinks, question by question: where it stands now (its last
# waves pooled), where it stood when the series began, and how far it is from
# the rest of Spain in the same CIS barometers. Read from the files the build
# has written (indicators and explorer); written to piensa.json, with the
# readings of dashboard/lecturas.json checked against it.
#
# The rules are those of the provinces and profiles: a level is the mean of the
# last waves (the last 4 within 18 months, else the last 3 within 37 months; a
# single wave is said to be one), its error the larger of the sampling error and
# the wave-to-wave spread; a change or a gap counts only if it clears 1.96 of
# those errors, is at least PIENSA_MIN in size and, for a gap, keeps its sign in
# two waves out of three. A change is measured after the last break of the
# series (a new design or a new wording), never across it, and in the
# Barómetro Andaluz only between waves by the same fieldwork firm.

LECTURAS_FILE <- file.path("dashboard", "lecturas.json")
PIENSA_MIN <- list(share = 3, saldo = 6, mean = 0.25)
PIENSA_RESIDUAL <- "^(ns|nc|np|n_s|n_c|n_p|ns_nc|no_sabe|no_contesta|no_sabe_no_contesta|otro|otros|otras|otra|ninguno|ninguna|nulo|en_blanco|no_recuerda|prefiere_no_decir)$|^(no_procede|no_sabe_|no_contesta_|otro_|otros_|otra_|otras_)"

num <- function(x) as.numeric(unlist(x))
piensa_se <- function(x) {
  x <- num(x)
  if (length(x) < 3 || any(is.na(x[1:3]))) return(NA_real_)
  max((x[3] - x[2]) / (2 * 1.96), 0.05)
}

# The mean of some waves of one answer and its robust error.
piensa_pool <- function(vals, ses) {
  ok <- !is.na(vals) & !is.na(ses)
  vals <- vals[ok]
  ses <- ses[ok]
  if (!length(vals)) return(NULL)
  k <- length(vals)
  list(m = mean(vals), se = robust_se(sqrt(sum(ses^2)) / k, vals), k = k)
}

# The waves of a series, oldest first, with their dates.
piensa_dates <- function(ids, wdate) {
  d <- wdate[ids]
  ids <- ids[!is.na(d)]
  ids[order(wdate[ids])]
}

# The waves pooled at the start: the first 4 within 18 months of the first, or
# the first 3 within 37 months; the first alone if no more.
piensa_first <- function(ws, wdate) {
  w <- ws[1]
  use <- utils::head(ws[as.numeric(wdate[ws] - wdate[w]) <= 18 * 30.4], 4)
  if (length(use) < POOL_MIN) use <- utils::head(ws[as.numeric(wdate[ws] - wdate[w]) <= 37 * 30.4], POOL_MIN)
  use
}
piensa_now <- function(ws, wdate) pool_waves(ws, wdate) %||% utils::tail(ws, 1)

piensa_min <- function(key, kind) if (identical(key, "saldo")) PIENSA_MIN$saldo else if (kind == "mean") PIENSA_MIN$mean else PIENSA_MIN$share

# A verdict needs at least two surveys on each side (enough = FALSE: none,
# NA in the file, and the page shows the figures without one).
piensa_sig <- function(d, se, min, per_wave = NULL, enough = TRUE) {
  if (!enough) return(NA_integer_)
  if (is.null(d) || is.na(d) || is.na(se)) return(0L)
  ok <- abs(d) >= 1.96 * se && abs(d) >= min && (is.null(per_wave) || same_sign(per_wave, d))
  if (ok) as.integer(sign(d)) else 0L
}

# The figures of one answer in one series: est[[wave]] is c(p, lo, hi), and
# resto[[wave]] the same for the rest of Spain (CIS waves).
piensa_key <- function(key, kind, est, resto, wdate, since = NULL, wfirm = NULL) {
  ws <- piensa_dates(names(est), wdate)
  if (!length(ws)) return(NULL)
  # One fieldwork firm: the Barómetro's waves by another firm differ by their
  # house effect, so levels and changes come from the reference firm, the one
  # of most waves (as the trends do), or the latest wave's when the reference
  # never asked the question. Studies without a firm (the CIS, Identidad) keep all.
  if (!is.null(wfirm)) {
    f <- wfirm[ws]
    ref <- attr(wfirm, "ref")
    use <- if (!is.null(ref) && any(f == ref, na.rm = TRUE)) ref else f[length(f)]
    if (!is.na(use)) ws <- ws[is.na(f) | f == use]
  }
  val <- vapply(ws, function(w) num(est[[w]])[1], 0)
  se <- vapply(ws, function(w) piensa_se(est[[w]]), 0)
  names(val) <- names(se) <- ws
  out <- list()
  # Now and the start, both after the last break.
  wc <- if (!is.null(since) && !is.na(wdate[since])) ws[wdate[ws] >= wdate[since]] else ws
  if (!length(wc)) wc <- utils::tail(ws, 1)
  now <- piensa_now(wc, wdate)
  pn <- piensa_pool(val[now], se[now])
  if (is.null(pn)) return(NULL)
  r1 <- function(x) round(x, if (kind == "mean") 2 else 1)
  day <- function(w) format(wdate[w])
  out$now <- list(r1(pn$m), round(pn$se, 2), pn$k, day(now[1]), day(now[length(now)]))
  # The start: the earliest waves that are not among those of now.
  before <- wc[!wc %in% now & wdate[wc] < wdate[now[1]]]
  if (length(before)) {
    first <- piensa_first(before, wdate)
    {
      pf <- piensa_pool(val[first], se[first])
      d <- pn$m - pf$m
      dse <- sqrt(pn$se^2 + pf$se^2)
      out$first <- list(r1(pf$m), round(pf$se, 2), pf$k, day(first[1]), day(first[length(first)]))
      out$ch <- list(r1(d), round(dse, 2), piensa_sig(d, dse, piensa_min(key, kind), enough = pn$k >= 2 && pf$k >= 2))
    }
  }
  # Andalusia against the rest of Spain, in the CIS waves that have both.
  if (length(resto)) {
    cw <- piensa_dates(intersect(names(resto), ws), wdate)
    cw <- cw[vapply(cw, function(w) !is.null(resto[[w]]) && !is.na(num(resto[[w]])[1]), logical(1))]
    if (length(cw)) {
      cn <- piensa_now(cw, wdate)
      a <- val[cn]
      r <- vapply(cn, function(w) num(resto[[w]])[1], 0)
      rse <- vapply(cn, function(w) piensa_se(resto[[w]]), 0)
      gap <- a - r
      gse <- sqrt(se[cn]^2 + rse^2)
      k <- length(cn)
      g <- mean(gap)
      ge <- robust_se(sqrt(sum(gse^2)) / k, gap)
      out$cis <- list(r1(mean(a)), r1(mean(r)), r1(g), round(ge, 2), piensa_sig(g, ge, piensa_min(key, kind), if (k >= 2) gap, enough = k >= 2), k, day(cn[1]), day(cn[length(cn)]))
      # The same gap when the series began: whether Andalusia has come closer
      # to the rest of Spain or moved away.
      cb <- cw[!cw %in% cn & wdate[cw] < wdate[cn[1]]]
      if (length(cb)) {
        cf <- piensa_first(cb, wdate)
        a0 <- val[cf]
        r0 <- vapply(cf, function(w) num(resto[[w]])[1], 0)
        g0 <- a0 - r0
        g0se <- sqrt(se[cf]^2 + vapply(cf, function(w) piensa_se(resto[[w]]), 0)^2)
        k0 <- length(cf)
        gm <- mean(g0)
        gme <- robust_se(sqrt(sum(g0se^2)) / k0, g0)
        out$cis0 <- list(r1(mean(a0)), r1(mean(r0)), r1(gm), round(gme, 2), piensa_sig(gm, gme, piensa_min(key, kind), if (k0 >= 2) g0, enough = k0 >= 2), k0, day(cf[1]), day(cf[length(cf)]))
      }
    }
  }
  out
}

# The headline answer: the spec's, the balance, the mean, else the most chosen
# answer that is not a "no sabe" or an "otros".
piensa_headline <- function(kind, keys, now_of, form = NULL) {
  h <- form$headline
  if (!is.null(h)) {
    hk <- paste0("b_", h)
    if (hk %in% keys) return(hk)
    if (h %in% keys) return(h)
  }
  if ("saldo" %in% keys) return("saldo")
  if ("mean" %in% keys) return("mean")
  # A yes or no: the share that says yes.
  if ("si" %in% keys && length(setdiff(keys[!grepl(PIENSA_RESIDUAL, keys)], c("si", "no"))) == 0) return("si")
  cand <- keys[!grepl(PIENSA_RESIDUAL, keys) & !startsWith(keys, "b_") & keys != "saldo"]
  if (!length(cand)) return(keys[1])
  cand[which.max(vapply(cand, now_of, 0))]
}

# A mean's scale, from the spec or its label ("(1-10)", "de 0 a 10").
piensa_scale <- function(text, unit = NULL) {
  x <- paste(unit %||% "", text %||% "")
  m <- regmatches(x, regexec("\\(?\\b(?:de )?([01])\\s*(?:-|a|al)\\s*(10|7|5|100)\\b", x))[[1]]
  if (length(m) == 3) as.numeric(m[2:3]) else NULL
}

# One item: its series (each wave a list of v and, for the CIS, resto), its
# answers' figures and the headline answer's points for a small chart.
# Questions about each one's own region (its elections, its government): the
# rest of Spain answers about another region, so no comparison.
PIENSA_OWN_REGION <- "auton[oó]mic|comunidad aut[oó]noma|su comunidad|su regi[oó]n|parlamento de andaluc|junta de andaluc|elecciones andaluzas"

piensa_item <- function(type, kind, series, wdate, form = NULL, breaks = list(), labels = list(), scale = NULL, title = NULL, saldo = NULL, need = NULL, wfirm = NULL, regional = FALSE) {
  keys <- unique(unlist(lapply(series, function(s) unlist(lapply(s, function(w) names(w$v))))))
  if (!length(keys)) return(NULL)
  # The Andalusian series to read the level from: the CENTRA's when there is
  # one, the CIS's otherwise; the CIS series gives the comparison with Spain.
  main <- series[[1]]
  cis <- if ("cis" %in% names(series)) series[["cis"]] else if (any(startsWith(names(main), "cis-"))) main else NULL
  # A series' own breaks: a new design of the Barómetro does not cut the CIS's.
  since_of <- function(key, cis_series = FALSE) {
    b <- Filter(function(x) any(unlist(x$affects) %in% c("*", key)) && startsWith(x$study, "cis-") == cis_series, breaks)
    if (!length(b)) return(NULL)
    st <- vapply(b, `[[`, "", "study")
    st[which.max(wdate[st])]
  }
  # A 1-to-5 agreement scale ("5 Totalmente de acuerdo", "4", "3"...): the
  # share in agreement (4 and 5) in each wave, its error that of the two
  # answers added (an upper bound: the two are negatively correlated).
  agree <- c("4", "5")
  lab_of <- function(k) labels[[k]] %||% k
  sk <- vapply(keys, function(k) sub("^([1-5])\\b.*$", "\\1", lab_of(k)), "")
  if (kind == "categorical" && all(agree %in% sk) && any(grepl("acuerdo", vapply(keys, lab_of, ""), ignore.case = TRUE))) {
    ka <- keys[sk %in% agree]
    add <- function(s) lapply(s, function(w) {
      parts <- lapply(ka, function(k) num(w$v[[k]]))
      if (any(vapply(parts, length, 0L) < 3)) return(w)
      p <- sum(vapply(parts, `[`, 0, 1))
      se <- sqrt(sum(vapply(parts, piensa_se, 0)^2))
      w$v$b_acuerdo <- c(p, p - 1.96 * se, p + 1.96 * se)
      if (!is.null(w$resto$v)) {
        rp <- lapply(ka, function(k) num(w$resto$v[[k]]))
        if (all(vapply(rp, length, 0L) >= 3)) {
          q <- sum(vapply(rp, `[`, 0, 1)); qs <- sqrt(sum(vapply(rp, piensa_se, 0)^2))
          w$resto$v$b_acuerdo <- c(q, q - 1.96 * qs, q + 1.96 * qs)
        }
      }
      w
    })
    series <- lapply(series, add)
    keys <- c(keys, "b_acuerdo")
    labels$b_acuerdo <- "De acuerdo (4 y 5 de 5)"
    if (is.null(form$headline)) form$headline <- "acuerdo"
  }
  main <- series[[1]]
  cis <- if ("cis" %in% names(series)) series[["cis"]] else if (any(startsWith(names(main), "cis-"))) main else NULL
  out <- list()
  for (key in keys) {
    if (kind %in% c("categorical", "multiple") && grepl(PIENSA_RESIDUAL, key) && !startsWith(key, "b_")) next
    est <- Filter(Negate(is.null), lapply(main, function(w) w$v[[key]]))
    if (!length(est)) next
    since <- since_of(key, identical(cis, main))
    k <- piensa_key(key, kind, est, list(), wdate, since, wfirm)
    if (is.null(k)) next
    if (!is.null(cis) && !regional) {
      ce <- Filter(Negate(is.null), lapply(cis, function(w) w$v[[key]]))
      cr <- Filter(Negate(is.null), lapply(cis, function(w) w$resto$v[[key]]))
      if (length(cr)) {
        kc <- piensa_key(key, kind, ce, cr, wdate, since_of(key, TRUE))
        if (!is.null(kc$cis)) k$cis <- kc$cis
        if (!is.null(kc$cis0)) k$cis0 <- kc$cis0
        # A CIS series of its own (beside the CENTRA's): its own long run too.
        if (!identical(cis, main) && !is.null(kc$first)) {
          k$cis_first <- kc$first
          k$cis_ch <- kc$ch
        }
      }
    }
    out[[key]] <- k
  }
  if (!length(out)) return(NULL)
  # Answers the latest wave no longer offers (a new wording of the options)
  # are not "now": their last waves are older than the others'.
  last <- max(as.Date(vapply(out, function(k) k$now[[5]], "")))
  out <- Filter(function(k) as.Date(k$now[[5]]) == last, out)
  h <- piensa_headline(kind, names(out), function(k) out[[k]]$now[[1]], form)
  # The headline's points: Andalusia in each wave, and the rest of Spain where
  # the CIS has it.
  pts <- function(s, f) {
    ws <- piensa_dates(names(s), wdate)
    ws <- ws[vapply(ws, function(w) !is.null(f(s[[w]])), logical(1))]
    lapply(ws, function(w) list(format(wdate[w]), round(num(f(s[[w]]))[1], 2)))
  }
  sp <- list(a = pts(main, function(w) w$v[[h]]))
  if (!is.null(cis)) {
    if (!identical(cis, main)) sp$c <- pts(cis, function(w) w$v[[h]])
    if (!regional) sp$r <- pts(cis, function(w) w$resto$v[[h]])
    if (!length(sp$r)) sp$r <- NULL
  }
  # A question of many answers: its three most chosen now, to show together.
  nominal <- kind %in% c("categorical", "multiple") && !h %in% c("saldo", "si") && !startsWith(h, "b_")
  plain <- names(out)[!grepl(PIENSA_RESIDUAL, names(out)) & !startsWith(names(out), "b_") & names(out) != "saldo"]
  top <- if (nominal && length(plain) >= 3) utils::head(plain[order(-vapply(plain, function(k) out[[k]]$now[[1]], 0))], 3)
  # Answers of a scale ("mucho, bastante, poco"), in the scale's order, not by size.
  scale_words <- "^(muy|mucho|mucha|bastante|algo|poco|poca|nada|ninguna|totalmente|de acuerdo|en desacuerdo|ni )|satisfech|de acuerdo|importante|interesad|preocupad|informad"
  lab_of <- function(k) labels[[k]] %||% k
  if (length(top) && mean(grepl(scale_words, vapply(top, lab_of, ""), ignore.case = TRUE)) >= 2 / 3 && length(labels))
    top <- top[order(match(top, names(labels)))]
  # What a balance subtracts from what.
  sl <- if (!is.null(saldo) && "saldo" %in% names(out)) list(pos = I(unname(unlist(labels[unlist(saldo$pos)]))), neg = I(unname(unlist(labels[unlist(saldo$neg)]))))
  # Only the answers shown are kept.
  keep <- unique(c(h, top, need, if ("saldo" %in% names(out)) "saldo", names(out)[startsWith(names(out), "b_")]))
  list(t = type, kind = kind, h = h, top = if (length(top)) I(top), scale = scale, labels = labels[intersect(names(labels), keep)], sl = sl,
    k = out[intersect(names(out), keep)], sp = sp, title = title)
}

# Every claim of the readings, kept only while the data still say it.
piensa_check <- function(ck, items) {
  it <- items[[ck$item]]
  if (is.null(it)) return(list(ok = FALSE, why = "no item"))
  k <- it$k[[ck$key %||% it$h]]
  if (is.null(k)) return(list(ok = FALSE, why = "no key"))
  val <- switch(ck$what,
    now = k$now[[1]], first = k$first[[1]] %||% NA, ch = k$ch[[1]] %||% NA, ch_sig = k$ch[[3]] %||% NA,
    cis_and = k$cis[[1]] %||% NA, resto = k$cis[[2]] %||% NA, gap = k$cis[[3]] %||% NA, gap_sig = k$cis[[5]] %||% NA,
    gap0 = k$cis0[[3]] %||% NA, gap0_sig = k$cis0[[5]] %||% NA, and0 = k$cis0[[1]] %||% NA, resto0 = k$cis0[[2]] %||% NA,
    cis_first = k$cis_first[[1]] %||% NA, cis_ch = k$cis_ch[[1]] %||% NA, cis_ch_sig = k$cis_ch[[3]] %||% NA, NA)
  if (is.null(val) || length(val) != 1 || is.na(suppressWarnings(as.numeric(val)))) return(list(ok = FALSE, why = paste("no", ck$what)))
  val <- as.numeric(val)
  ok <- switch(ck$op, ">" = val > ck$value, "<" = val < ck$value, ">=" = val >= ck$value, "<=" = val <= ck$value, "==" = val == ck$value,
    "between" = val >= ck$value[[1]] && val <= ck$value[[2]], FALSE)
  # Another answer of the same item to beat ("the first answer").
  if (ok && !is.null(ck$above)) for (o in unlist(ck$above)) {
    ov <- it$k[[o]]$now[[1]]
    if (!is.null(ov) && !is.na(ov) && val <= ov) ok <- FALSE
  }
  list(ok = isTRUE(ok), value = val)
}

build_piensa <- function(data_dir, log) {
  meta <- jsonlite::read_json(file.path(data_dir, "meta.json"), simplifyVector = FALSE)
  wv <- meta$waves
  day <- function(w) { x <- w$end %||% w$start %||% ""; if (!nzchar(x)) x <- w$start %||% ""; x }
  wdate <- stats::setNames(as.Date(vapply(wv, day, ""), format = "%Y-%m-%d"), vapply(wv, `[[`, "", "id"))
  # The fieldwork firm of each Barómetro (none for the CIS's).
  wfirm <- stats::setNames(vapply(wv, function(w) if (identical(w$series, "barometro") && !is.null(w$firm)) w$firm else NA_character_, ""), vapply(wv, `[[`, "", "id"))
  # The reference firm: the one of most waves (the trends' firm).
  attr(wfirm, "ref") <- names(sort(table(wfirm[!is.na(wfirm)]), decreasing = TRUE))[1]
  items <- list()
  # The readings first: the answers their needles and claims name are kept.
  spec_f <- LECTURAS_FILE
  lecturas <- if (file.exists(spec_f)) jsonlite::read_json(spec_f, simplifyVector = FALSE) else list()
  need <- list()
  for (a in lecturas$agujas %||% list()) need[[a$item]] <- c(need[[a$item]], a$key)
  for (t in lecturas$temas %||% list()) for (cl in t$claims %||% list()) for (ck in cl$checks %||% list()) {
    need[[ck$item]] <- c(need[[ck$item]], ck$key, unlist(ck$above))
  }
  for (h in lecturas$historias %||% list()) for (ck in h$checks %||% list()) need[[ck$item]] <- c(need[[ck$item]], ck$key, unlist(ck$above))
  # The curated indicators.
  for (ind in meta$indicators) {
    if (identical(ind$family, "desgloses")) next
    f <- file.path(data_dir, "ind", paste0(ind$id, ".json"))
    if (!file.exists(f)) next
    d <- jsonlite::read_json(f, simplifyVector = FALSE)
    keys <- names(d$series)
    # Leaders and other many-series indicators: one item per series is not a
    # question; the first series stands for the indicator.
    series <- if (length(keys) > 1 && !"cis" %in% keys) d$series[1] else d$series
    # Of several series (one per leader), the first stands for the indicator: named.
    one_of <- if (length(keys) > 1 && !"cis" %in% keys) (ind$series[[1]]$label %||% keys[1]) else NULL
    labels <- stats::setNames(lapply(ind$categories %||% list(), `[[`, "label"), vapply(ind$categories %||% list(), `[[`, "", "key"))
    for (b in ind$form$bands %||% list()) labels[[paste0("b_", b$key)]] <- b$label
    if (!is.null(ind$saldo)) labels$saldo <- "Saldo"
    it <- tryCatch(piensa_item("i", ind$kind, series, wdate, form = ind$form, breaks = ind$breaks %||% list(), labels = labels, saldo = ind$saldo, need = need[[ind$id]], wfirm = wfirm,
      regional = any(grepl(PIENSA_OWN_REGION, c(ind$title, ind$question), ignore.case = TRUE)),
      scale = if (ind$kind %in% c("mean", "rating")) piensa_scale(ind$question, ind$unit)), error = function(e) { log(sprintf("piensa %s: %s", ind$id, conditionMessage(e))); NULL })
    if (!is.null(it)) it$title <- if (!is.null(one_of)) sprintf("%s: %s", ind$title, one_of) else ind$title
    if (!is.null(it)) items[[ind$id]] <- it
  }
  # The questions of the explorer that no indicator measures.
  idx <- jsonlite::read_json(file.path(data_dir, "preguntas.json"), simplifyVector = FALSE)
  for (e in idx) {
    if (!is.null(e$curated) || isTRUE(e$classification)) next
    f <- file.path(data_dir, "explorer", paste0(e$id, ".json"))
    if (!file.exists(f)) next
    d <- jsonlite::read_json(f, simplifyVector = FALSE)
    # Dates of the studies that are not waves of a panel.
    for (sid in names(d$studies %||% list())) if (is.na(wdate[sid])) wdate[sid] <- as.Date(d$studies[[sid]]$end %||% d$studies[[sid]]$start %||% "", format = "%Y-%m-%d")
    kind <- if (any(vapply(d$waves, function(w) isTRUE(w$multiple), logical(1)))) "multiple" else d$kind
    scale <- if (identical(kind, "mean")) piensa_scale(paste(d$title, unlist(lapply(d$waves, `[[`, "label"))))
    if (identical(kind, "mean") && is.null(scale)) next
    labels <- stats::setNames(lapply(d$categories %||% list(), `[[`, "label"), vapply(d$categories %||% list(), `[[`, "", "key"))
    it <- tryCatch(piensa_item("q", if (kind == "multiple") "categorical" else kind, list(main = d$waves), wdate, labels = labels, scale = scale, title = d$title, saldo = d$saldo, need = need[[e$id]], wfirm = wfirm,
      regional = any(grepl(PIENSA_OWN_REGION, c(d$title, unlist(lapply(d$waves, `[[`, "wording"))), ignore.case = TRUE))),
      error = function(err) { log(sprintf("piensa %s: %s", e$id, conditionMessage(err))); NULL })
    if (is.null(it)) next
    if (kind == "multiple") it$multiple <- TRUE
    items[[e$id]] <- it
  }
  # The readings, each claim checked.
  failed <- 0
  for (i in seq_along(lecturas$temas)) for (j in seq_along(lecturas$temas[[i]]$claims)) {
    cl <- lecturas$temas[[i]]$claims[[j]]
    res <- lapply(cl$checks %||% list(), piensa_check, items = items)
    ok <- length(res) > 0 && all(vapply(res, `[[`, logical(1), "ok"))
    lecturas$temas[[i]]$claims[[j]]$ok <- ok
    lecturas$temas[[i]]$claims[[j]]$checks <- NULL
    if (!ok) {
      failed <- failed + 1
      log(sprintf("piensa: claim no longer holds (%s): %s", lecturas$temas[[i]]$id, substr(cl$text, 1, 90)))
    }
  }
  out <- list(built_at = meta$built_at, items = items, lecturas = lecturas)
  jsonlite::write_json(out, file.path(data_dir, "piensa.json"), auto_unbox = TRUE, digits = NA, null = "null", na = "null")
  # The stories of the front page: each a few answers of one item over time,
  # Andalusia (and the rest of Spain where the CIS has it), shown only while
  # their checks hold.
  ind_files <- list()
  read_series <- function(id) {
    if (!is.null(ind_files[[id]])) return(ind_files[[id]])
    f <- file.path(data_dir, "ind", paste0(id, ".json"))
    x <- if (file.exists(f)) jsonlite::read_json(f, simplifyVector = FALSE)$series else NULL
    ind_files[[id]] <<- x
    x
  }
  historias <- list()
  for (h in lecturas$historias %||% list()) {
    res <- lapply(h$checks %||% list(), piensa_check, items = items)
    if (!length(res) || !all(vapply(res, `[[`, logical(1), "ok"))) {
      log(sprintf("piensa: story no longer holds: %s", h$id))
      next
    }
    ser <- read_series(h$item)
    if (is.null(ser)) next
    sk <- h$series %||% names(ser)[1]
    s1 <- ser[[sk]]
    pts <- function(key, resto = FALSE) {
      ws <- piensa_dates(names(s1), wdate)
      # The Barómetro's waves by its reference firm, as the checks read them.
      f <- wfirm[ws]
      if (any(!is.na(f))) ws <- ws[is.na(f) | f == attr(wfirm, "ref")]
      if (!is.null(h$from)) ws <- ws[wdate[ws] >= as.Date(h$from)]
      out <- lapply(ws, function(w) {
        e <- if (resto) s1[[w]]$resto else s1[[w]]
        v <- if (!is.null(e)) num(e$v[[key]]) else NULL
        if (length(v) < 3 || is.na(v[1])) return(NULL)
        list(format(wdate[w]), round(v[1], 2), round(v[2], 2), round(v[3], 2))
      })
      Filter(Negate(is.null), out)
    }
    # The figures beside the chart: the same "now" and start as everywhere
    # else (the last surveys pooled), never the end of the trend line.
    cis_line <- identical(h$series, "cis") || identical(items[[h$item]]$sp$c, NULL) && any(startsWith(names(s1), "cis-"))
    fig_of <- function(l) {
      k <- items[[h$item]]$k[[l$key]]
      if (is.null(k)) return(NULL)
      yr <- function(a, b) if (is.null(a)) NULL else if (substr(a, 1, 4) == substr(b, 1, 4)) substr(a, 1, 4) else paste0(substr(a, 1, 4), "-", substr(b, 1, 4))
      if (isTRUE(l$resto) || (cis_line && !is.null(k$cis))) {
        j <- if (isTRUE(l$resto)) 2 else 1
        list(now = k$cis[[j]], now_when = yr(k$cis[[7]], k$cis[[8]]), then = k$cis0[[j]] %||% NULL, then_when = if (!is.null(k$cis0)) yr(k$cis0[[7]], k$cis0[[8]]))
      } else list(now = k$now[[1]], now_when = yr(k$now[[4]], k$now[[5]]), then = k$first[[1]] %||% NULL, then_when = if (!is.null(k$first)) yr(k$first[[4]], k$first[[5]]))
    }
    lines <- lapply(h$lines, function(l) list(key = l$key, label = l$label, resto = isTRUE(l$resto), colour = l$colour, points = pts(l$key, isTRUE(l$resto)), fig = fig_of(l)))
    historias[[length(historias) + 1]] <- list(id = h$id, kicker = h$kicker, title = h$title, text = h$text, unit = h$unit, item = h$item,
      from = h$from, lines = Filter(function(l) length(l$points) >= 2, lines), big = h$big)
  }
  # The largest gaps with the rest of Spain that hold in three CIS surveys or
  # more, one answer per question, for the front page; a gap in points (a
  # balance counts half, a mean on 0-10 times ten).
  brechas <- list()
  comparable <- character()
  todas <- list()
  for (id in names(items)) {
    it <- items[[id]]
    # What people did (their vote) is not what they think.
    if (grepl("recuerdo de voto|participaci[oó]n (electoral|en las)", it$title %||% "", ignore.case = TRUE)) next
    # Each question once, by its clearest robust gap (the headline if none).
    cands <- unique(c(it$h, unlist(it$top)))
    cands <- cands[vapply(cands, function(kk) !is.null(it$k[[kk]]$cis) && (it$k[[kk]]$cis[[6]] %||% 0) >= 3, logical(1))]
    if (length(cands) && !grepl("ocupaci[oó]n|poblaci[oó]n activa|consistencia del voto|probabilidad de ir a votar|clase social", it$title %||% id, ignore.case = TRUE)) {
      scl <- function(kk) if (identical(kk, "saldo")) 0.5 else if (it$kind %in% c("mean", "rating")) 10 / diff(unlist(it$scale) %||% c(0, 10)) else 1
      sigs <- cands[vapply(cands, function(kk) isTRUE((it$k[[kk]]$cis[[5]] %||% 0) != 0), logical(1))]
      kk <- if (length(sigs)) sigs[which.max(vapply(sigs, function(z) abs(it$k[[z]]$cis[[3]]) * scl(z), 0))] else if (it$h %in% cands) it$h else cands[1]
      hk <- it$k[[kk]]
      sg <- sprintf("%.1f|%.1f", hk$cis[[1]], hk$cis[[2]])
      if (!sg %in% comparable) {
        comparable <- c(comparable, sg)
        sc <- scl(kk)
        todas[[length(todas) + 1]] <- list(id = id, t = it$t, key = kk, label = it$labels[[kk]] %||% kk, title = it$title, kind = it$kind,
          and = hk$cis[[1]], resto = hk$cis[[2]], gap = hk$cis[[3]], pts = round(hk$cis[[3]] * sc, 2), se = round(hk$cis[[4]] * sc, 2), sig = hk$cis[[5]], k = hk$cis[[6]])
      }
    }
    keys <- unique(c(it$h, unlist(it$top)))
    best <- NULL
    for (key in keys) {
      k <- it$k[[key]]
      g <- k$cis
      if (is.null(g) || is.na(g[[5]] %||% NA) || g[[5]] == 0 || g[[6]] < 3) next
      sc <- if (identical(key, "saldo")) 0.5 else if (it$kind %in% c("mean", "rating")) 10 / diff(unlist(it$scale) %||% c(0, 10)) else 1
      size <- abs(g[[3]]) * sc
      if (is.null(best) || size > best$size) best <- list(id = id, key = key, size = size, t = it$t, kind = it$kind, scale = it$scale, sl = it$sl,
        label = it$labels[[key]] %||% key, title = it$title, and = g[[1]], resto = g[[2]], gap = g[[3]], k = g[[6]], from = g[[7]], to = g[[8]], two = !is.null(it$sp$c))
    }
    if (!is.null(best)) brechas[[length(brechas) + 1]] <- best
  }
  brechas <- brechas[order(-vapply(brechas, `[[`, 0, "size"), vapply(brechas, function(b) if (identical(b$t, "i")) 0 else 1, 0))]
  # The same figures under another name (a CIS question and the indicator
  # built on it) once, the indicator first; facts about the person out.
  sig <- vapply(brechas, function(b) sprintf("%.1f|%.1f", b$and, b$resto), "")
  brechas <- brechas[!duplicated(sig) & !vapply(brechas, function(b) grepl("ocupaci[oó]n|poblaci[oó]n activa|consistencia del voto|recuerdo|probabilidad de ir a votar", b$title %||% b$id, ignore.case = TRUE), logical(1))]
  # The headline needles alone, for the front page.
  home <- Filter(Negate(is.null), lapply(lecturas$agujas %||% list(), function(a) {
    it <- items[[a$item]]
    k <- if (!is.null(it)) it$k[[a$key %||% it$h]]
    if (is.null(k)) return(NULL)
    list(item = a$item, key = a$key %||% it$h, label = a$label, t = it$t, kind = it$kind, scale = it$scale, sl = it$sl, k = k, two = !is.null(it$sp$c))
  }))
  jsonlite::write_json(list(built_at = meta$built_at, agujas = home, historias = historias, brechas = utils::head(brechas, 40), comparables = length(unique(comparable)), todas = todas), file.path(data_dir, "piensa_portada.json"), auto_unbox = TRUE, digits = NA, null = "null", na = "null")
  log(sprintf("piensa: %d items, %d of them against the rest of Spain; %d claims that no longer hold", length(items),
    sum(vapply(items, function(it) any(vapply(it$k, function(k) !is.null(k$cis), logical(1))), logical(1))), failed))
  invisible(out)
}
