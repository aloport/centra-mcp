# The curated indicators: read the specs, recode each wave and estimate.
#
# A spec (dashboard/specs/<family>.json) says, for every indicator and wave,
# which variable holds the question and how its codes map to stable category
# keys (categorical), which answers count for a mean or a rating, or which
# variables are the answers of a multiple-answer question. Specs were written
# and verified wave by wave against the CENTRA's published tables.

read_specs <- function(dir = "dashboard/specs") {
  files <- sort(list.files(dir, pattern = "[.]json$", full.names = TRUE))
  lapply(files, function(f) jsonlite::fromJSON(f, simplifyVector = FALSE))
}

`%||%` <- function(a, b) if (is.null(a)) b else a

codes_of_var <- function(ds, var) {
  ns <- asNamespace("centramcp")
  if (is.null(var) || !var %in% ds$variables) {
    return(NULL)
  }
  ns$codes_of(ns$ds_col(ds, var))
}

# The group each respondent of a wave belongs to, for every breakdown of the
# desgloses spec: a named list of character vectors (NA when unknown).
wave_groups <- function(ds, study, breakdowns) {
  out <- list()
  for (b in breakdowns) {
    wave <- Filter(function(w) identical(w$study, study), b$series[[1]]$waves)
    if (!length(wave)) next
    wave <- wave[[1]]
    if (isTRUE(wave$age_numeric) || (!is.null(wave$age_variable) && is.null(wave$map))) {
      age <- codes_of_var(ds, wave$age_variable %||% wave$variable)
      if (is.null(age)) next
      bad <- !is.na(age) & (age < 16 | age > 110)
      age[bad] <- NA
      g <- as.character(cut(age, c(-Inf, 29, 44, 64, Inf), labels = c("18_29", "30_44", "45_64", "65_mas")))
      fb <- wave$fallback
      if (!is.null(fb) && any(bad)) {
        alt <- codes_of_var(ds, fb$variable)
        if (!is.null(alt)) g[bad] <- unname(unlist(fb$map)[as.character(alt[bad])])
      }
      out[[b$id]] <- g
    } else {
      key <- recode_wave(ds, wave)
      if (is.null(key)) next
      key[!key %in% vapply(b$categories, `[[`, "", "key")] <- NA
      out[[b$id]] <- unname(key)
    }
  }
  # Groups for the profiles page only: three age bands, university or not, and
  # their crossing with sex (twelve profiles). They are estimated like the
  # other groups but written apart (PROFILE_ONLY), not in the breakdown files.
  if (!is.null(out$desg_edad)) {
    e <- out$desg_edad
    out$desg_edad3 <- ifelse(e %in% c("18_29", "30_44", "18_44"), "18_44", ifelse(e %in% c("45_64", "65_mas"), e, NA_character_))
  }
  if (!is.null(out$desg_estudios)) {
    s <- out$desg_estudios
    out$desg_uni <- ifelse(s %in% "superiores", "uni", ifelse(s %in% c("basicos", "medios"), "no_uni", NA_character_))
  }
  if (!is.null(out$desg_edad3) && !is.null(out$desg_sexo) && !is.null(out$desg_uni)) {
    ok <- !is.na(out$desg_edad3) & !is.na(out$desg_sexo) & !is.na(out$desg_uni)
    out$desg_perfil <- ifelse(ok, paste(out$desg_edad3, out$desg_sexo, out$desg_uni, sep = "."), NA_character_)
  }
  # Zones within each province: towns under 20,000, towns of 20,000 to
  # 100,000 and cities over 100,000 (24 zones).
  if (!is.null(out$desg_provincia) && !is.null(out$desg_habitat)) {
    h <- out$desg_habitat
    h3 <- ifelse(h %in% c("hasta_10k", "10_20k"), "pueblo", ifelse(h %in% c("20_50k", "50_100k"), "media", ifelse(h %in% "mas_100k", "grande", NA_character_)))
    ok <- !is.na(out$desg_provincia) & !is.na(h3)
    out$desg_habitat3 <- h3
    out$desg_zona <- ifelse(ok, paste(out$desg_provincia, h3, sep = "."), NA_character_)
  }
  # The twelve profiles crossed with where one lives (towns under 20,000 or
  # cities) and ideology (left 1-4, centre 5-6, right 7-10): 72 cells, for the
  # profile picker, read only over several pooled waves.
  if (!is.null(out$desg_perfil) && !is.null(out$desg_habitat3) && !is.null(out$desg_ideologia)) {
    h2 <- ifelse(out$desg_habitat3 %in% "pueblo", "pueblo", ifelse(out$desg_habitat3 %in% c("media", "grande"), "ciudad", NA_character_))
    i3 <- ifelse(out$desg_ideologia %in% c("izquierda", "centro", "derecha"), out$desg_ideologia, NA_character_)
    ok <- !is.na(out$desg_perfil) & !is.na(h2) & !is.na(i3)
    out$desg_perfilx <- ifelse(ok, paste(out$desg_perfil, h2, i3, sep = "."), NA_character_)
  }
  out
}

PROFILE_ONLY <- c("desg_edad3", "desg_uni", "desg_perfil", "desg_habitat3", "desg_zona", "desg_perfilx")

round_triplet <- function(x, digits) if (is.null(x)) NULL else round(c(x[[1]], x[[2]], x[[3]]), digits)

# The category key of every respondent in one wave: the map of the variable,
# and for the codes listed in `fallback` the map of another variable (the
# quota bracket for the 33 interviews of March 2024 whose age is 0).
recode_wave <- function(ds, wave) {
  v <- codes_of_var(ds, wave$variable)
  if (is.null(v)) {
    return(NULL)
  }
  key <- unname(unlist(wave$map)[as.character(v)])
  fb <- wave$fallback
  if (!is.null(fb)) {
    alt <- codes_of_var(ds, fb$variable)
    use <- !is.na(v) & v %in% unlist(fb$codes) & !is.null(alt)
    if (any(use)) key[use] <- unname(unlist(fb$map)[as.character(alt[use])])
  }
  key
}

# Ordered answers, from the favourable end to the unfavourable one; the
# middle option is the nested list (the same scales as the site's colours).
ORDINAL_SCALES <- list(
  list("muy_buena", "buena", c("ni_buena_ni_mala", "regular"), "mala", "muy_mala"),
  list("mucho_mejor", "mejor", "ni_mejor_ni_peor", "peor", "mucho_peor"),
  list("mejorado_mucho", "mejorado_algo", "igual", "empeorado_algo", "empeorado_mucho"),
  list("mejor", "igual", "peor"),
  list("mejorara", "igual", "empeorara"),
  list("mejorado", "igual", "empeorado"),
  list("positiva", "ni_positiva_ni_negativa", "negativa"),
  list("bien", "ni_bien_ni_mal", "mal"),
  list("muy", "bastante", "ni_mucho_ni_poco", "poco", "nada"),
  list("muy_identificado", "identificado", "ni_mucho_ni_poco", "poco_identificado", "nada_identificado"),
  list("confortable", "llega", "dificultades", "muchas_dificultades"),
  list("nada_probable", "poco_probable", "probable", "bastante_probable", "muy_probable"),
  # Confidence in a leader (CIS): mucha and bastante against poca and ninguna.
  list("mucha", "bastante", "poca", "ninguna"),
  # The ideological term one identifies with: the right minus the left.
  list("muy_radical_derecha", "algo_radical_derecha", "centro_derecha", "moderado_derecha", c("solo_moderado", "solo_centro"),
    "moderado_izquierda", "centro_izquierda", "algo_radical_izquierda", "muy_radical_izquierda"),
  # Bipolar identity scales: the balance is the Andalusian (or provincial)
  # side minus the other side.
  list("solo_andaluz", "mas_andaluz", "tan_andaluz_como_espanol", "mas_espanol", "solo_espanol"),
  list("solo_provincia", "mas_provincia", "tan_provincia_como_andaluz", "mas_andaluz_que_provincia", "solo_andaluz")
)
SCALE_MIDDLE <- c("ni_buena_ni_mala", "regular", "ni_mejor_ni_peor", "igual", "ni_positiva_ni_negativa", "ni_bien_ni_mal", "ni_mucho_ni_poco", "probable", "tan_andaluz_como_espanol", "tan_provincia_como_andaluz", "solo_moderado", "solo_centro")
NON_ANSWERS <- c("otros", "ninguno", "blanco", "nulo", "no_votaria", "no_voto", "no_edad", "ns", "nc", "no_procede", "ns_nc")

PARTY_KEYS <- c("pp", "psoe", "vox", "cs", "aa", "aa_coalicion", "podemos", "iu", "por_andalucia", "sumar", "salf", "pacma")

# How an indicator is drawn by default: its type, the order of its answers from
# one end of the scale to the other, its bands and the band that heads it.
form_of <- function(ind) {
  keys <- vapply(ind$categories %||% list(), `[[`, "", "key")
  type <- if (identical(ind$kind, "rating")) "lideres" else if (identical(ind$kind, "mean")) "media" else
    if (!is.null(ind$form_type)) ind$form_type else if (sum(keys %in% PARTY_KEYS) >= 3) "partidos" else
    if (!is.null(ind$saldo)) (if (any(keys %in% c("solo_andaluz", "solo_provincia"))) "bipolar" else "valorada") else "nominal"
  order <- unlist(ind$order)
  if (is.null(order) && !is.null(ind$saldo)) {
    middle <- keys[keys %in% SCALE_MIDDLE]
    order <- c(rev(unlist(ind$saldo$neg)), middle, rev(unlist(ind$saldo$pos)))
  }
  bands <- lapply(ind$bands %||% list(), function(b) list(key = b$key, label = b$label, keys = I(unlist(b$keys))))
  list(type = type, order = if (length(order)) I(order), bands = if (length(bands)) bands, headline = ind$headline, band_kind = ind$band_kind)
}

# The favourable and unfavourable answers of an ordered scale, or NULL: the
# balance (saldo) is the share of the first minus the share of the second.
ordinal_split <- function(keys) {
  for (scale in ORDINAL_SCALES) {
    flat <- unlist(scale)
    if (sum(keys %in% flat) < 3) next
    # An answer the scale does not name may be a non-answer ("ninguna", "ya lo
    # perdió"), a middle ("depende") or the strong end in other words ("mucho",
    # "muy importante", which goes with "muy"); any other and the scale does
    # not fit. (Leaving one out made "Mucho" vanish from "mucho + bastante".)
    extra <- keys[!keys %in% c(flat, NON_ANSWERS)]
    extra <- extra[!grepl("^(ningun|ninguna|no_procede|no_sabe|no_contesta|otra|otro|ns_|nc_|ya_)", extra)]
    if (length(extra)) {
      strong <- extra[grepl("^(muy|mucho|mucha|muchisimo|muchisima)($|_)", extra) & grepl("^muy", scale[[1]][1])]
      middle <- extra[grepl("^(ni_|depende|regular|indiferente|igual|normal)", extra)]
      if (length(extra) > length(strong) + length(middle) || length(strong) > 1) next
      if (length(strong)) scale[[1]] <- c(scale[[1]], strong)
      flat <- unlist(scale)
    }
    middle <- which(vapply(scale, function(x) any(x %in% SCALE_MIDDLE), logical(1)) & lengths(scale) >= 1 & seq_along(scale) > 1 & seq_along(scale) < length(scale))
    if (length(scale) == 4) {
      pos <- unlist(scale[1:2])
      neg <- unlist(scale[3:4])
    } else {
      mid <- if (length(middle)) middle[1] else ceiling(length(scale) / 2)
      pos <- unlist(scale[seq_len(mid - 1)])
      neg <- unlist(scale[(mid + 1):length(scale)])
    }
    return(list(pos = intersect(pos, keys), neg = intersect(neg, keys)))
  }
  NULL
}

# Estimates of one wave of a series, for the whole sample and each group.
estimate_wave <- function(ind, wave, ds, sample, groups, log) {
  ns <- asNamespace("centramcp")
  domains <- list(total = rep(TRUE, ds$n_rows))
  by <- list()
  one <- function(dom) {
    if (ind$kind == "categorical") {
      v <- codes_of_var(ds, wave$variable)
      if (is.null(v)) {
        return(NULL)
      }
      map <- unlist(wave$map)
      asked <- asked_rows(ds, wave$variable)
      key <- recode_wave(ds, wave)
      unmapped <- unique(v[asked & !is.na(v) & is.na(key)])
      if (length(unmapped)) log(sprintf("%s %s %s: codes without a key %s (left out)", ind$id, wave$study, wave$variable, paste(unmapped, collapse = ",")))
      base <- dom & asked & !is.na(key)
      offered <- unique(map)
      vals <- list()
      raw <- list()
      n <- NULL
      for (cat in vapply(ind$categories, `[[`, "", "key")) {
        if (!cat %in% offered) next
        s <- share(!is.na(key) & key == cat, base, sample)
        if (is.null(s)) next
        vals[[cat]] <- round(c(s$p, s$lo, s$hi), 2)
        raw[[cat]] <- c(s$p, s$se)
        n <- s$n
      }
      # The balance of an ordered scale: the mean of +100 (favourable), -100
      # (unfavourable) and 0 (any other answer) over the same base.
      if (!is.null(n) && !is.null(ind$saldo)) {
        x <- ifelse(base, ifelse(key %in% ind$saldo$pos, 100, ifelse(key %in% ind$saldo$neg, -100, 0)), NA)
        sm <- mean_ci(x, rep(TRUE, length(x)), sample)
        if (!is.null(sm)) {
          vals$saldo <- round(c(sm$m, sm$lo, sm$hi), 2)
          raw$saldo <- c(sm$m, sm$se)
        }
      }
      # Answers grouped into bands (religiosity: "nada religiosa o atea"), each
      # with its own interval, over the same base.
      if (!is.null(n)) for (bd in ind$bands %||% list()) {
        keys <- intersect(unlist(bd$keys), offered)
        if (!length(keys)) next
        s <- share(!is.na(key) & key %in% keys, base, sample)
        if (is.null(s)) next
        vals[[paste0("b_", bd$key)]] <- round(c(s$p, s$lo, s$hi), 2)
        raw[[paste0("b_", bd$key)]] <- c(s$p, s$se)
      }
      if (is.null(n)) NULL else list(n = n, v = vals, raw = raw)
    } else if (ind$kind %in% c("mean", "rating")) {
      if (!is.null(wave$components)) {
        # A composite index: each answer scored from 0 to 10, each respondent's
        # mean over the questions they answered (at least half of them), and
        # its weighted mean and interval like any mean.
        sc <- vapply(wave$components, function(cp) {
          cv <- codes_of_var(ds, cp$variable)
          if (is.null(cv)) return(rep(NA_real_, ds$n_rows))
          out <- as.numeric(unlist(cp$scores)[as.character(cv)])
          out[!asked_rows(ds, cp$variable)] <- NA
          out
        }, numeric(ds$n_rows))
        if (is.null(dim(sc))) sc <- matrix(sc, ncol = 1)
        answered <- rowSums(!is.na(sc))
        x <- ifelse(answered >= ceiling(ncol(sc) / 2) & answered > 0, rowMeans(sc, na.rm = TRUE), NA)
      } else {
        v <- codes_of_var(ds, wave$variable)
        if (is.null(v)) {
          return(NULL)
        }
        valid <- unlist(wave$valid) %||% c(-Inf, Inf)
        x <- ifelse(asked_rows(ds, wave$variable) & !is.na(v) & v >= valid[1] & v <= valid[2] & !v %in% unlist(wave$exclude), v, NA)
      }
      m <- mean_ci(x, dom, sample)
      if (is.null(m)) {
        return(NULL)
      }
      vals <- list(mean = round(c(m$m, m$lo, m$hi), 3))
      raw <- list(mean = c(m$m, m$se))
      nk <- NULL
      if (!is.null(wave$know_variable)) {
        k <- codes_of_var(ds, wave$know_variable)
        if (!is.null(k)) {
          s <- share(!is.na(k) & k == (wave$know_code %||% 1), dom & asked_rows(ds, wave$know_variable), sample)
          if (!is.null(s)) {
            vals$know <- round(c(s$p, s$lo, s$hi), 2)
            raw$know <- c(s$p, s$se)
            nk <- s$n
          }
        }
      }
      # nk: the base of the share that knows the leader (all who were asked).
      list(n = m$n, nk = nk, v = vals, raw = raw)
    } else if (ind$kind == "multiple") {
      vars <- unlist(wave$variables)
      vars <- vars[!names(vars) %in% unlist(wave$excluded_variables)]
      if (!length(vars)) {
        return(NULL)
      }
      cols <- lapply(names(vars), function(v) codes_of_var(ds, v))
      names(cols) <- names(vars)
      cols <- Filter(Negate(is.null), cols)
      if (!length(cols)) {
        return(NULL)
      }
      asked <- Reduce(`|`, lapply(cols, function(x) !is.na(x)))
      mentioned <- function(v) {
        yes <- wave$mention_code
        if (is.null(yes)) {
          labs <- ns$value_labels(ds, v)
          yes <- as.numeric(names(labs)[grepl("^\\W*(si|mencionad|seleccionad[oa]$|marcad)", ns$normalise_text(labs))])
          if (!length(yes)) yes <- 1
        }
        !is.na(cols[[v]]) & cols[[v]] %in% yes
      }
      vals <- list()
      shares <- list()
      n <- NULL
      keys <- unique(unname(vars[names(cols)]))
      # Mentions of each answer by each person: several variables can hold
      # the same answer (first and second mention).
      counts <- lapply(keys, function(key) Reduce(`+`, lapply(names(cols)[vars[names(cols)] == key], function(v) as.numeric(mentioned(v)))))
      names(counts) <- keys
      total <- Reduce(`+`, counts)
      raw <- list()
      for (key in keys) {
        s <- share(counts[[key]] > 0, dom & asked, sample)
        if (is.null(s)) next
        vals[[key]] <- round(c(s$p, s$lo, s$hi), 2)
        raw[[key]] <- c(s$p, s$se)
        n <- s$n
        r <- ratio_share(counts[[key]], total, dom & asked, sample)
        if (!is.null(r)) shares[[key]] <- round(c(r$p, r$lo, r$hi), 2)
      }
      if (is.null(n)) NULL else list(n = n, v = vals, m = shares, raw = raw)
    }
  }
  total <- one(domains$total)
  if (is.null(total)) {
    return(NULL)
  }
  for (b in names(groups)) {
    g <- groups[[b]]
    keys <- sort(unique(g[!is.na(g)]))
    # Groups with fewer than 30 interviews in a wave give no usable estimate;
    # the 72 profile cells, which are only read pooled over waves, keep 10.
    min_n <- if (identical(b, "desg_perfilx")) 10 else 30
    ests <- Filter(Negate(is.null), stats::setNames(lapply(keys, function(k) {
      est <- one(!is.na(g) & g == k)
      if (is.null(est) || est$n < min_n) {
        return(NULL)
      }
      est
    }), keys))
    # Provinces against the rest of Andalusia: each province is a set of strata
    # of its own, so the two estimates are independent and the variances add.
    # Holm across the provinces, for each answer: cls is 1 (above the rest),
    # -1 (below) or 0 (not distinguishable).
    if (identical(b, "desg_provincia") && length(ests) > 1) {
      rests <- lapply(names(ests), function(k) one(!is.na(g) & g != k))
      names(rests) <- names(ests)
      measures <- unique(unlist(lapply(ests, function(e) names(e$raw))))
      for (mk in measures) {
        diffs <- vapply(names(ests), function(k) {
          a <- ests[[k]]$raw[[mk]]
          r <- rests[[k]]$raw[[mk]]
          if (is.null(a) || is.null(r)) NA_real_ else a[1] - r[1]
        }, 0)
        ses <- vapply(names(ests), function(k) {
          a <- ests[[k]]$raw[[mk]]
          r <- rests[[k]]$raw[[mk]]
          if (is.null(a) || is.null(r)) NA_real_ else sqrt(a[2]^2 + r[2]^2)
        }, 0)
        ok <- !is.na(diffs) & !is.na(ses) & ses > 0
        if (!any(ok)) next
        q <- rep(NA_real_, length(diffs))
        q[ok] <- stats::p.adjust(2 * stats::pnorm(-abs(diffs[ok] / ses[ok])), "holm")
        for (j in which(ok)) {
          k <- names(ests)[j]
          ests[[k]]$cls[[mk]] <- if (q[j] < 0.05) as.integer(sign(diffs[j])) else 0L
        }
      }
    }
    by[[b]] <- lapply(ests, function(e) {
      e$raw <- NULL
      e
    })
  }
  c(total, list(by = by))
}

# A weight map given for a wave in any spec applies to every indicator of that
# wave, so that a wave is weighted alike everywhere.
weight_maps <- function(specs) {
  out <- list()
  for (s in specs) for (i in s$indicators) for (se in i$series) for (w in se$waves) {
    if (!is.null(w$weight_map) && is.null(out[[w$study]])) out[[w$study]] <- w$weight_map
  }
  out
}

# The series a check of the spec refers to: its own field, or else the series
# whose wave holds the check's variable (the leaders' checks name only the
# variable).
check_series <- function(ind, ck) {
  if (!is.null(ck$series)) {
    return(ck$series)
  }
  for (s in ind$series) for (w in s$waves) {
    if (!identical(w$study, ck$study) || is.null(ck$variable)) next
    held <- c(w[["variable", exact = TRUE]], w$know_variable, names(unlist(w$variables)))
    if (ck$variable %in% held) {
      return(s$key)
    }
  }
  ind$series[[1]]$key
}

# The builder's figure for a check, on the check's basis. Checks of
# multiple-answer questions compare the share of all mentions, the basis of the
# published tables; a check on the first mention alone cannot be recomputed
# from the panel and is compared with the agent's figure on the panel's basis.
# A category the panel splits (18-44 years, in 18-29 and 30-44) is summed.
CHECK_SUMS <- list("18_44" = c("18_29", "30_44"))
check_value <- function(ind, est, ck) {
  cat <- ck$category %||% ""
  basis <- ck$basis %||% ""
  out <- list(value = NULL, basis = if (nzchar(basis)) basis else "tabla publicada", comparable = TRUE, agent = NULL)
  if (is.null(est)) {
    return(out)
  }
  first <- function(x) if (is.null(x)) NULL else as.numeric(x[1])
  if (identical(ind$kind, "multiple")) {
    if (grepl("primera menci", basis)) {
      out$comparable <- FALSE
      out$agent <- ck$computed_respondents
      out$value <- first(est$v[[cat]])
    } else if (grepl("una respuesta por persona", basis)) {
      out$value <- first(est$v[[cat]])
    } else {
      out$value <- first(est$m[[cat]])
    }
    return(out)
  }
  sum_of <- unlist(ck$sum_of) %||% CHECK_SUMS[[cat]]
  if (cat %in% c("mean", "media")) {
    out$value <- first(est$v$mean)
  } else if (cat %in% c("know", "conoce")) {
    out$value <- first(est$v$know)
  } else if (!is.null(ck$sum_of) && all(sum_of %in% names(est$v))) {
    out$value <- sum(vapply(sum_of, function(k) est$v[[k]][1], 0))
    out$basis <- paste("suma de", paste(sum_of, collapse = " + "))
  } else if (!is.null(est$v[[cat]])) {
    out$value <- first(est$v[[cat]])
  } else if (identical(ind$kind, "rating") && grepl("^punto_", cat)) {
    # The share of one score of a rating: the panel shows the mean only.
    out$basis <- "distribución de puntuaciones (el panel solo muestra la media)"
    out$comparable <- FALSE
  } else if (!is.null(sum_of) && all(sum_of %in% names(est$v))) {
    out$value <- sum(vapply(sum_of, function(k) est$v[[k]][1], 0))
    out$basis <- paste("suma de", paste(sum_of, collapse = " + "))
  }
  out
}

# The change of every figure of a wave from the wave before in which the
# indicator was measured (same survey series), with its 95% interval and the
# p-value of a two-sided test: the waves are independent samples, so the
# variances add. Written as d = {key: [change, low, high]} and prev = the wave
# compared with. The raw figures and standard errors are then dropped.
add_changes <- function(by_wave, waves, breaks = list(), series_key = NULL, rating = FALSE) {
  ids <- waves$id[waves$id %in% names(by_wave)]
  # A break at a wave, affecting this answer (or all), stops the comparison
  # with the wave before: the change is not written and not tested.
  # A break anywhere after the wave compared and up to this one cuts it (the
  # break is dated at the first wave it affects, which may not ask the question).
  pos <- stats::setNames(seq_along(waves$id), waves$id)
  cut_at <- function(study, key, prev) {
    any(vapply(breaks, function(b) {
      at <- if (!is.null(b$study) && b$study %in% names(pos)) pos[[b$study]] else NA
      if (is.na(at) || at <= pos[[prev]] || at > pos[[study]]) {
        return(FALSE)
      }
      affects <- unlist(b$affects)
      # An answer key, or a series key (a leader, a symbol of a battery).
      is.null(affects) || "*" %in% affects || any(c(key, series_key) %in% affects)
    }, logical(1)))
  }
  type <- stats::setNames(waves$series, waves$id)
  tests <- list()
  for (k in seq_along(ids)) {
    cur <- ids[k]
    earlier <- ids[seq_len(k - 1)]
    earlier <- earlier[type[earlier] == type[cur]]
    if (!length(earlier)) next
    prev <- earlier[length(earlier)]
    a <- by_wave[[cur]]$raw
    b <- by_wave[[prev]]$raw
    d <- list()
    for (key in intersect(names(a), names(b))) {
      if (cut_at(cur, if (identical(key, "saldo")) "*" else key, prev) ||
        (identical(key, "saldo") && length(breaks) && any(vapply(breaks, function(b) !is.null(b$study) && b$study %in% names(pos) && pos[[b$study]] > pos[[prev]] && pos[[b$study]] <= pos[[cur]], logical(1))))) next
      diff <- a[[key]][1] - b[[key]][1]
      se <- sqrt(a[[key]][2]^2 + b[[key]][2]^2)
      digits <- if (identical(key, "mean")) 3 else 2
      d[[key]] <- round(c(diff, diff - 1.96 * se, diff + 1.96 * se), digits)
      tests[[length(tests) + 1]] <- data.frame(study = cur, prev = prev, key = key, now = a[[key]][1], before = b[[key]][1],
        diff = diff, se = se, p = 2 * stats::pnorm(-abs(diff / se)),
        n_now = by_wave[[cur]]$n %||% NA_real_, n_before = by_wave[[prev]]$n %||% NA_real_)
    }
    if (length(d)) {
      by_wave[[cur]]$d <- d
      by_wave[[cur]]$prev <- prev
    }
  }
  for (w in names(by_wave)) by_wave[[w]]$raw <- NULL
  list(by_wave = by_wave, tests = do.call(rbind, tests))
}

build_indicators <- function(specs, waves, out, log) {
  breakdowns <- unlist(lapply(Filter(function(s) identical(s$id, "desgloses"), specs), `[[`, "indicators"), recursive = FALSE)
  maps <- weight_maps(specs)
  for (st in names(maps)) log(sprintf("%s: weighted with the reconstructed coefficients by %s", st, maps[[st]]$variable))
  index <- list()
  cache <- new.env()
  checks_log <- list()
  changes_log <- list()
  wording_log <- list()
  wave_data <- function(study) {
    if (is.null(cache[[study]])) {
      if (is_cis(study)) {
        # A CIS barometer: its file if it is on this computer, otherwise its cached estimates.
        ds <- cis_load(study)
        cache[[study]] <- if (is.null(ds)) FALSE else list(ds = ds, sample = cis_sample(ds), groups = wave_groups(ds, study, breakdowns))
      } else {
        ds <- load_study(study)
        cache[[study]] <- list(ds = ds, sample = wave_sample(ds, maps[[study]]), groups = wave_groups(ds, study, breakdowns))
      }
    }
    if (isFALSE(cache[[study]])) NULL else cache[[study]]
  }
  for (spec in specs) {
    for (ind in spec$indicators) {
      if (identical(ind$kind, "categorical") && !identical(spec$id, "desgloses")) ind$saldo <- ordinal_split(vapply(ind$categories, `[[`, "", "key"))
      res <- list()
      wording <- list()
      for (series in ind$series) {
        res[[series$key]] <- list()
        for (wave in series$waves) {
          if (!wave$study %in% waves$id[waves$microdata]) next
          wd <- tryCatch(wave_data(wave$study), error = function(e) NULL)
          if (is.null(wd) && is_cis(wave$study)) {
            est <- cis_cache_get(wave$study, ind$id, series$key)
          } else if (is.null(wd)) {
            log(sprintf("%s: could not load %s", ind$id, wave$study))
            next
          } else {
            groups <- if (identical(spec$id, "desgloses")) list() else wd$groups
            est <- tryCatch(estimate_wave(ind, wave, wd$ds, wd$sample, groups, log), error = function(e) {
              log(sprintf("%s %s: %s", ind$id, wave$study, conditionMessage(e)))
              NULL
            })
            # The rest of Spain in the same barometer, to set Andalusia against.
            if (!is.null(est) && is_cis(wave$study) && !identical(spec$id, "desgloses")) {
              if (is.null(wd$resto)) wd$resto <- cache[[wave$study]]$resto <- cis_sample_resto(wd$ds)
              er <- tryCatch(estimate_wave(ind, wave, wd$ds, wd$resto, list(), function(x) NULL), error = function(e) NULL)
              if (!is.null(er)) est$resto <- list(n = er$n, v = er$v)
            }
            if (!is.null(est) && is_cis(wave$study)) cis_cache_put(wave$study, ind$id, series$key, est)
          }
          if (!is.null(est)) res[[series$key]][[wave$study]] <- est
          # The verbatim wording of the questionnaire (curated in the package),
          # or the spec's when the study has none. A multiple-answer question
          # shows its question, not the item of its first variable.
          multi <- length(ind$series) > 1
          if (series$key == ind$series[[1]]$key || multi) {
            # [[ with exact matching: wave$variable would partially match variables.
            var <- wave[["variable", exact = TRUE]] %||% names(unlist(wave$variables))[1]
            cw <- if (is_cis(wave$study)) list() else asNamespace("centramcp")$variable_wording(wave$study, var)
            text <- cw$question %||% wave$wording
            if (!is.null(text)) {
              entry <- list(variable = var, number = cw$code, text = text,
                item = if (!identical(ind$kind, "multiple")) cw$item, answers = if (length(cw$answers) && !identical(ind$kind, "multiple")) I(cw$answers),
                verbatim = !is.null(cw$question), note = wave$note)
              if (multi) wording[[series$key]][[wave$study]] <- entry else wording[[wave$study]] <- entry
            }
          }
        }
      }
      # Changes from the wave before, and the tests behind them.
      for (key in names(res)) {
        ch <- add_changes(res[[key]], waves, breaks = ind$breaks %||% list(), series_key = key, rating = identical(ind$kind, "rating"))
        res[[key]] <- ch$by_wave
        if (!is.null(ch$tests)) {
          ch$tests$indicator <- ind$id
          ch$tests$series <- key
          changes_log[[length(changes_log) + 1]] <- ch$tests
        }
      }
      # Figures from published tables for waves without microdata (Identidad 2023).
      published <- list()
      # Keyed by series and wave: an indicator can have several series.
      for (po in ind$published_only %||% list()) {
        sk <- po$series %||% ind$series[[1]]$key
        published[[sk]][[po$study]] <- list(v = lapply(po$values, function(x) round(as.numeric(x), 2)), source = po$source, note = po$note)
      }
      # Every check of the spec, recomputed by the builder.
      ind_checks <- list()
      for (ck in ind$checks %||% list()) {
        if (is.null(ck$published) || is.null(ck$study)) next
        key <- check_series(ind, ck)
        got <- check_value(ind, res[[key]][[ck$study]], ck)
        row <- data.frame(
          indicator = ind$id, series = key, study = ck$study, category = ck$category %||% "", basis = got$basis,
          published = if (got$comparable) as.numeric(ck$published) else NA_real_,
          agent = as.numeric(got$agent %||% ck$computed %||% NA), builder = got$value %||% NA_real_,
          tolerance = as.numeric(ck$tolerance %||% 0.1)
        )
        checks_log[[length(checks_log) + 1]] <- row
        status <- check_status(row)
        ind_checks[[length(ind_checks) + 1]] <- list(
          study = ck$study, series = key, category = row$category, basis = row$basis, published = as.numeric(ck$published),
          dashboard = if (is.na(row$builder)) NULL else round(row$builder, 3), status = status, note = ck$note
        )
      }
      # The groups go in a file of their own, read only when a breakdown or a
      # map is shown: they are most of the weight of an indicator.
      by_groups <- lapply(res, function(s) lapply(s, function(e) e$by[setdiff(names(e$by), PROFILE_ONLY)]))
      by_profile <- lapply(res, function(s) lapply(s, function(e) e$by[intersect(names(e$by), PROFILE_ONLY)]))
      totals <- lapply(res, function(s) lapply(s, function(e) e[setdiff(names(e), "by")]))
      wording_log[[ind$id]] <- wording
      jsonlite::write_json(list(id = ind$id, series = totals, wording = wording, published = published, checks = ind_checks),
        file.path(out, "ind", paste0(ind$id, ".json")), auto_unbox = TRUE, digits = NA, null = "null")
      jsonlite::write_json(list(id = ind$id, series = by_groups),
        file.path(out, "ind", paste0(ind$id, ".by.json")), auto_unbox = TRUE, digits = NA, null = "null")
      # Read by the profiles step and removed before the site is published.
      dir.create(file.path(out, "perfil"), showWarnings = FALSE)
      jsonlite::write_json(list(id = ind$id, series = by_profile),
        file.path(out, "perfil", paste0(ind$id, ".json")), auto_unbox = TRUE, digits = NA, null = "null")
      with_data <- sort(unique(unlist(lapply(res, names))))
      index[[length(index) + 1]] <- list(
        id = ind$id, family = spec$id, family_title = spec$family, title = ind$title, kind = ind$kind, unit = ind$unit,
        question = ind$question, description = ind$description %||% spec$description,
        categories = ind$categories, series = lapply(ind$series, function(s) s[setdiff(names(s), "waves")]),
        waves = I(with_data %||% character()), not_asked = I(unlist(ind$not_asked) %||% character()), breaks = ind$breaks,
        caveats = I(unlist(ind$caveats) %||% character()), checks = check_summary(ind_checks),
        related = I(unlist(ind$related) %||% character()), excluded = ind$excluded, base_rule = ind$base_rule,
        series_type = ind$series_type %||% spec$series_type %||% "barometro",
        saldo = if (!is.null(ind$saldo)) list(pos = I(ind$saldo$pos), neg = I(ind$saldo$neg)),
        middle = ind$middle, changes_suppress = ind$changes_suppress, form = form_of(ind), resumen = ind$resumen,
        breakdown = !identical(spec$id, "desgloses"),
        # Whether any wave has groups (the identity surveys have none).
        groups = any(vapply(res, function(se) any(vapply(se, function(e) length(e$by) > 0, logical(1))), logical(1)))
      )
      log(sprintf("indicator %-34s %2d waves", ind$id, length(with_data)))
    }
  }
  attr(index, "curated") <- do.call(rbind, lapply(specs, function(sp) do.call(rbind, lapply(sp$indicators, function(i) {
    if (identical(sp$id, "desgloses")) {
      return(NULL)
    }
    rows <- unlist(lapply(i$series, function(se) lapply(se$waves, function(w) {
      vars <- c(w[["variable", exact = TRUE]], names(unlist(w$variables)))
      if (length(vars)) paste(w$study, vars)
    })))
    if (!length(rows)) {
      return(NULL)
    }
    parts <- do.call(rbind, strsplit(rows, " ", fixed = TRUE))
    data.frame(indicator = i$id, study = parts[, 1], variable = parts[, 2])
  }))))
  attr(index, "checks") <- do.call(rbind, checks_log)
  attr(index, "changes") <- do.call(rbind, changes_log)
  attr(index, "wording") <- wording_log
  index
}

# The status of one check: reproduced (within 0.1 of the published figure, or
# the check's own tolerance, e.g. 0.4 for a sum of eight rounded rows), documented (differs, but the verifier
# found the same figure and wrote down why), another basis (the published
# table measures something the panel does not show), or differs.
check_status <- function(row) {
  if (is.na(row$builder)) {
    return("no_mostrada")
  }
  if (is.na(row$published)) {
    return("otra_base")
  }
  gap <- abs(row$builder - row$published)
  tol <- if (is.null(row$tolerance) || is.na(row$tolerance)) 0.1 else row$tolerance
  if (gap <= tol + 1e-9) {
    return("reproducida")
  }
  if (!is.na(row$agent) && abs(row$builder - row$agent) <= 0.05 + 1e-9) {
    return("documentada")
  }
  "difiere"
}

check_summary <- function(checks) {
  status <- vapply(checks, `[[`, "", "status")
  list(n = length(status), reproducida = sum(status == "reproducida"), documentada = sum(status == "documentada"),
    otra_base = sum(status == "otra_base"), no_mostrada = sum(status == "no_mostrada"), difiere = sum(status == "difiere"))
}
