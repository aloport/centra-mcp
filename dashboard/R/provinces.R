# What sets the provinces apart now: for every indicator asked in the last
# months, the answer on which the eight provinces differ most, pooling its last
# four waves of the last year and a half (one wave alone gives about 450
# interviews a province, too few for a stable map). A province counts as
# different when it separates from Andalusia as a whole after Holm's correction
# by at least half the smallest change worth reporting. The list is ranked by
# the spread between the highest and the lowest province, in units of that
# smallest change, weighted by how well the provincial order repeats from wave
# to wave, plus the number of provinces that separate. Spreads under 1.5 units
# are left out, and the list keeps one answer per family of questions and each
# answer once (QUESTION_FAMILY).
PROV_KEYS <- c("almeria", "cadiz", "cordoba", "granada", "huelva", "jaen", "malaga", "sevilla")
PROV_NEUTRAL <- c("otros", "ninguno", "blanco", "nulo", "no_votaria", "no_voto", "no_edad", "ns", "nc", "no_procede", "ns_nc", "know")

# How much a topic counts when ranking "the most important differences":
# parties, government, politics, economy, problems and identity in full;
# ideology and religiosity a little less; recalled past vote less (in age it is
# partly mechanical); media and social networks much less. Lists keep at most
# MEDIA_CAP items about media (with one item per family, the media are one).
TOPIC_WEIGHT <- c(partidos_simpatia = 1, partidos_intencion = 1, partidos_recuerdo = 0.6, lideres = 1, politica = 1, economia = 1,
  problemas = 1, ideologia = 0.85, identidad = 1, medios = 0.35)
MEDIA_CAP <- 2
topic_weight <- function(ind) {
  w <- TOPIC_WEIGHT[ind$family %||% ""]
  if (is.na(w)) 0.8 else unname(w)
}

# Families of questions that tell one story: the same question in two surveys,
# the views of one question (its mean, its groups, its scale, the term one
# picks), an index and the questions it joins, the same question about
# oneself, Andalusia and Spain, a leader rated, trusted or judged by the
# record of his government. A list keeps one answer per family and each answer
# once (Vox once, whether as the vote, the closest party or the party for
# one's problems). site/lib/provcontrasts.js keeps the same table for files
# built before the family was written into them (qfamily).
QUESTION_FAMILY <- list(
  ideologia = c("ideologia_media", "ideologia_grupos", "ideologia_escala", "identificacion_ideologica"),
  voto = c("intencion_voto", "cis_intencion_generales"),
  simpatia = c("simpatia_partido", "simpatia_partido_identidad"),
  recuerdo = c("recuerdo_2018", "recuerdo_2022", "recuerdo_2026", "participacion_recuerdo"),
  partido_problemas = c("partido_problemas_personales", "partido_problemas_andalucia", "partido_problemas_espana"),
  problema_general = c("problema_andalucia", "problema_espana"),
  problema_personal = "problema_personal",
  economia_personal = c("economia_personal_actual", "economia_personal_pasado", "economia_personal_futuro", "indice_economia_personal"),
  economia_general = c("economia_andalucia_actual", "economia_andalucia_pasado", "economia_andalucia_futuro", "economia_andalucia_meses",
    "indice_economia_andaluza", "cis_economia_espana"),
  hogar = "ingresos_hogar",
  empleo = "riesgo_paro",
  clase = "cis_clase_subjetiva",
  clima_politico = c("politica_andalucia_actual", "politica_andalucia_pasado", "politica_andalucia_futuro", "politica_andaluza_rumbo", "indice_clima_politico"),
  politica_espanola = c("politica_espanola_rumbo", "politica_espanola_rumbo_andalucia"),
  `lider:juanma_moreno` = c("gestion_junta", "gestion_moreno", "indice_gobierno_andaluz"),
  `lider:sanchez` = "gestion_sanchez",
  pertenencia = c("sentimiento_pertenencia", "sentimiento_pertenencia_barometro", "escala_andaluz_espanol", "indice_identidad_andaluza"),
  provincia = "identidad_provincial",
  orgullo = c("orgullo_andaluz", "orgullo_espanol"),
  imagen = c("imagen_resto_espana", "imagen_evolucion_anual", "imagen_evolucion_cuatro_anos"),
  bandera = c("bandera_evoca", "bandera_ideologia_partido"),
  acento = "critica_acento",
  riesgo = "disposicion_riesgo_identidad",
  religion = c("religiosidad", "cis_religion"),
  medios = c("medios_informacion", "red_mas_usada", "redes_frecuencia", "hogar_fijo_internet"),
  simbolos = "identificacion_simbolos",
  presidente = "cis_preferencia_presidente"
)
# Batteries whose items are separate objects (each symbol, each leader): a
# family per item; a leader's is the same in every battery that rates him.
QUESTION_LEADERS <- c("valoracion_lideres", "cis_lideres_nacionales", "cis_confianza_lideres")
QUESTION_BATTERY <- c("identificacion_simbolos", QUESTION_LEADERS)

fold_text <- function(s) trimws(tolower(chartr("áéíóúüñÁÉÍÓÚÜÑ", "aeiouunAEIOUUN", s %||% "")))
title_words <- function(s) {
  w <- strsplit(gsub("[^a-z0-9]+", " ", fold_text(gsub("\\([^)]*\\)", " ", s %||% ""))), " ")[[1]]
  w <- w[nchar(w) > 2 & !w %in% c("que", "los", "las", "del", "con", "por", "una", "uno", "sus", "mas", "para", "como", "cis", "encuesta", "entre")]
  unique(substr(w, 1, 5))
}
table_family <- function(id) {
  hit <- names(QUESTION_FAMILY)[vapply(QUESTION_FAMILY, function(ids) id %in% ids, logical(1))]
  if (length(hit)) hit[1] else NULL
}
# The family of an answer. A question the table does not know joins another
# whose title shares most of its words (three of four), or stands alone.
question_family <- function(id, series = "main", indicators = list()) {
  if (id %in% QUESTION_BATTERY && !is.null(series) && !identical(series, "main")) {
    return(paste(if (id %in% QUESTION_LEADERS) "lider" else table_family(id) %||% id, series, sep = ":"))
  }
  fam <- table_family(id)
  if (!is.null(fam)) return(fam)
  titles <- vapply(indicators, function(i) i$title %||% "", "")
  ids <- vapply(indicators, function(i) i$id %||% "", "")
  a <- title_words(titles[match(id, ids)])
  fam <- id
  best <- 0
  for (j in which(ids != id)) {
    b <- title_words(titles[j])
    common <- length(intersect(a, b))
    r <- common / max(1, min(length(a), length(b)))
    if (common >= 2 && r >= 0.75 && r > best) {
      best <- r
      fam <- table_family(ids[j]) %||% min(id, ids[j])
    }
  }
  fam
}
# The answer itself, to show it once: the party, the problem, the leader.
family_answer_key <- function(x) {
  if (x$indicator %in% QUESTION_BATTERY && !identical(x$series, "main")) return(fold_text(x$series_label %||% x$series))
  if (x$key %in% c("saldo", "mean")) return(NA_character_)
  fold_text(x$label)
}

# The best of each list: one answer per family of questions and each answer
# once, at most two series of one indicator and MEDIA_CAP about media. With
# rest = TRUE, also the answers left out (for the page of each province).
cap_list <- function(cand, top, per_indicator = 2, rest = FALSE) {
  cand <- cand[order(-vapply(cand, `[[`, 0, "score"))]
  seen <- list(); fams <- character(0); answers <- character(0); keep <- list(); other <- list(); media <- 0
  for (x in cand) {
    x$score <- NULL
    n_seen <- seen[[x$indicator]] %||% 0
    fam <- x$qfamily %||% x$indicator
    ans <- family_answer_key(x)
    is_media <- identical(x$family, "medios")
    if (length(keep) >= top || n_seen >= per_indicator || fam %in% fams || (!is.na(ans) && ans %in% answers) || (is_media && media >= MEDIA_CAP)) {
      if (rest) other[[length(other) + 1]] <- x
      next
    }
    if (is_media) media <- media + 1
    seen[[x$indicator]] <- n_seen + 1
    fams <- c(fams, fam)
    if (!is.na(ans)) answers <- c(answers, ans)
    keep[[length(keep) + 1]] <- x
  }
  if (rest) list(keep = keep, rest = other) else keep
}

province_keys <- function(ind) {
  form <- ind$form %||% list()
  # A 1-10 scale is read by its mean and its three groups (ideologia_media,
  # ideologia_grupos): its single points ("6") say nothing on their own.
  if (identical(form$type, "escala_numerica")) return(character(0))
  if (!is.null(form$headline)) return(c(if (!is.null(ind$saldo)) "saldo", paste0("b_", form$headline)))
  if (!is.null(ind$saldo)) return("saldo")
  if (identical(ind$kind, "mean") || identical(ind$kind, "rating")) return("mean")
  keys <- vapply(ind$categories %||% list(), function(c) c$key, "")
  keys <- keys[!keys %in% PROV_NEUTRAL & !startsWith(keys, "b_")]
  # The party blocs and the big themes of the problems, too.
  if (!is.null(ind$form$band_kind %||% ind$band_kind)) keys <- c(keys, paste0("b_", vapply(Filter(function(b) length(unlist(b$keys)) > 1, (ind$form$bands %||% ind$bands) %||% list()), `[[`, "", "key")))
  keys
}

province_unit <- function(ind, key) {
  if (identical(key, "saldo")) return("saldo")
  if (identical(key, "mean")) return(if (identical(ind$kind, "rating")) "nota" else "media")
  "pct"
}

province_label <- function(ind, key) {
  if (identical(key, "saldo")) return("Saldo")
  if (identical(key, "mean")) return(if (identical(ind$kind, "rating")) "Nota media" else "Media")
  if (startsWith(key, "b_")) {
    for (b in c(ind$form$bands %||% list(), ind$bands %||% list())) if (identical(paste0("b_", b$key), key)) return(b$label)
  }
  for (c in ind$categories %||% list()) if (identical(c$key, key)) return(c$label)
  key
}

# What counts as a robust difference (provinces, zones, profiles): it is read on
# several surveys, never on one. The pool is the last four waves of the last
# year and a half, or, for a yearly series (Identidad), its last three within
# three years; fewer than three waves give no contrast. The error of a pooled
# difference is the larger of its sampling error and its spread from wave to
# wave (a random-effects error: what one survey's noise can move), and the
# difference must keep its sign in at least two of every three waves.
POOL_MIN <- 3
POOL_SAME_SIGN <- 2 / 3
pool_waves <- function(ws, wdate, pool = 4) {
  w <- ws[length(ws)]
  use <- utils::tail(ws[as.numeric(wdate[w] - wdate[ws]) <= 18 * 30.4], pool)
  if (length(use) < POOL_MIN) use <- utils::tail(ws[as.numeric(wdate[w] - wdate[ws]) <= 37 * 30.4], POOL_MIN)
  if (length(use) < POOL_MIN) NULL else use
}
robust_se <- function(se_pooled, per_wave) {
  per_wave <- per_wave[!is.na(per_wave)]
  if (length(per_wave) < 2) return(se_pooled)
  max(se_pooled, stats::sd(per_wave) / sqrt(length(per_wave)))
}
same_sign <- function(per_wave, overall) {
  per_wave <- per_wave[!is.na(per_wave)]
  length(per_wave) > 0 && mean(sign(per_wave) == sign(overall)) >= POOL_SAME_SIGN
}

build_provinces <- function(ind_dir, indicators, waves, log, months = 15, top = 40, pool = 4) {
  wdate <- stats::setNames(as.Date(ifelse(is.na(waves$end) | waves$end == "", waves$start, waves$end)), waves$id)
  latest <- max(wdate[waves$microdata], na.rm = TRUE)
  min_change <- TREND_MIN_CHANGE
  cand <- list()
  for (ind in indicators) {
    fb <- file.path(ind_dir, paste0(ind$id, ".by.json"))
    fm <- file.path(ind_dir, paste0(ind$id, ".json"))
    if (!file.exists(fb) || !file.exists(fm) || identical(ind$family, "desgloses")) next
    by <- jsonlite::read_json(fb, simplifyVector = FALSE)$series
    main <- jsonlite::read_json(fm, simplifyVector = FALSE)$series
    keys <- province_keys(ind)
    if (!length(keys)) next
    series_label <- function(s) {
      for (x in ind$series %||% list()) if (identical(x$key, s)) return(x$label)
      NULL
    }
    for (s in names(by)) {
      # A question both surveys ask: the Barómetro, with five times the interviews.
      if (identical(s, "cis") && length(by) > 1) next
      ws <- names(by[[s]])[vapply(by[[s]], function(e) !is.null(e$desg_provincia), logical(1))]
      ws <- ws[ws %in% names(wdate)]
      if (!length(ws)) next
      ws <- ws[order(wdate[ws])]
      w <- ws[length(ws)]
      if (is.na(wdate[w]) || as.numeric(latest - wdate[w]) > months * 30.4) next
      # The last waves of the last year and a half, pooled: about four times the interviews of one wave.
      use <- pool_waves(ws, wdate, pool)
      if (is.null(use)) next
      best <- NULL
      for (k in keys) {
        unit <- province_unit(ind, k)
        per <- lapply(PROV_KEYS, function(p) {
          xs <- lapply(use, function(uw) {
            e <- by[[s]][[uw]]$desg_provincia[[p]]
            if (is.null(e) || is.null(e$v[[k]]) || (e$n %||% 0) < 100) NULL else c(e$v[[k]][[1]], (e$v[[k]][[3]] - e$v[[k]][[2]]) / 3.92, e$n)
          })
          names(xs) <- use
          Filter(Negate(is.null), xs)
        })
        names(per) <- PROV_KEYS
        if (any(vapply(per, length, 0L) < length(use))) next
        tot <- lapply(use, function(uw) { t <- main[[s]][[uw]]$v[[k]]; if (is.null(t)) NULL else c(t[[1]], (t[[3]] - t[[2]]) / 3.92) })
        if (any(vapply(tot, is.null, logical(1)))) next
        v_tot <- mean(vapply(tot, `[`, 0, 1))
        v <- vapply(per, function(xs) mean(vapply(xs, `[`, 0, 1)), 0)
        se <- vapply(per, function(xs) sqrt(sum(vapply(xs, `[`, 0, 2)^2)) / length(xs), 0)
        n <- vapply(per, function(xs) sum(vapply(xs, `[`, 0, 3)), 0)
        if (unit == "pct" && max(v) < 5) next
        # Each province against Andalusia as a whole (its own share is small, so
        # the error is mostly its own), with the wave-to-wave spread of its gap.
        gap_w <- lapply(PROV_KEYS, function(p) vapply(seq_along(use), function(i) per[[p]][[use[i]]][1] - tot[[i]][1], 0))
        names(gap_w) <- PROV_KEYS
        se <- vapply(PROV_KEYS, function(p) robust_se(se[[p]], gap_w[[p]]), 0)
        z <- (v - v_tot) / pmax(se * sqrt(1 - 1 / 8), 1e-9)
        q <- stats::p.adjust(2 * stats::pnorm(-abs(z)), "holm")
        steady <- vapply(PROV_KEYS, function(p) same_sign(gap_w[[p]], v[[p]] - v_tot), logical(1))
        cls <- ifelse(q < 0.05 & steady & abs(v - v_tot) >= min_change[[unit]] / 2, as.integer(sign(v - v_tot)), 0L)
        spread <- max(v) - min(v)
        rel <- spread / min_change[[unit]]
        # Does the pattern repeat wave after wave? Mean rank correlation between the pooled waves.
        mat <- sapply(use, function(uw) vapply(PROV_KEYS, function(p) per[[p]][[uw]][1], 0))
        cors <- if (length(use) > 1) { cm <- suppressWarnings(stats::cor(mat, method = "spearman")); cm[upper.tri(cm)] } else NA_real_
        persist <- if (any(!is.na(cors))) round(mean(cors, na.rm = TRUE), 2) else NA_real_
        distinct <- sum(cls != 0)
        score <- if (rel < 1.5) -1 else (distinct + rel * (0.5 + max(0, persist %||% 0, na.rm = TRUE))) * topic_weight(ind)
        # An order that does not repeat, with few provinces apart, is noise of the sample.
        if (!is.na(persist) && persist < 0.15 && distinct < 3) score <- -1
        if (is.null(best) || score > best$score) {
          vals <- lapply(PROV_KEYS, function(p) list(v = round(v[[p]], 2), lo = round(v[[p]] - 1.96 * se[[p]], 2), hi = round(v[[p]] + 1.96 * se[[p]], 2), n = n[[p]], cls = cls[[p]]))
          names(vals) <- PROV_KEYS
          best <- list(id = paste(ind$id, s, k, sep = "."), indicator = ind$id, title = ind$title, family = ind$family %||% "",
            qfamily = question_family(ind$id, s, indicators),
            series = s, series_label = series_label(s), key = k, label = province_label(ind, k), unit = unit,
            waves = I(use), from = use[1], to = use[length(use)], values = vals, total = round(v_tot, 2),
            spread = round(spread, 2), distinct = distinct, rel = round(rel, 2), persist = if (is.na(persist)) NULL else persist,
            high = names(v)[which.max(v)], low = names(v)[which.min(v)], score = score)
        }
      }
      if (!is.null(best) && best$score > 0) cand[[length(cand) + 1]] <- best
    }
  }
  if (!length(cand)) return(list(latest = format(latest), items = list(), alt = list()))
  # items: the list, one answer per family; alt: the answers it leaves out,
  # for the page of each province (what sets one province apart may be
  # another answer of a family than the one on the list).
  capped <- cap_list(cand, top, rest = TRUE)
  log(sprintf("provinces: %d answers with a clear provincial pattern in the last %d months, %d on the list, %d more for the pages of each province",
    length(cand), months, length(capped$keep), min(top, length(capped$rest))))
  list(latest = format(latest), months = months, items = capped$keep, alt = utils::head(capped$rest, top))
}
