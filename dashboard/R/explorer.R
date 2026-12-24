# The explorer: every question of every Andalusian study of the CENTRA with
# microdata (the Barómetros, the electoral, identity and social trends studies
# and the rest), with its answers; a question asked again in later Barómetros
# or Identidad surveys is grouped across them automatically.
#
# Questions are grouped across waves when their labels say the same, or when
# the variable keeps its name and the label is much alike, or when labels are
# nearly the same and so are the answers. A wave contributes one variable to a
# group. Answers are aligned across waves by their label ("NS" is "No sabe"),
# not by their code, since codes change. This is automatic: the dashboard says
# so, shows the wording of each wave, and leaves curated series to the specs.

SKIP_VARIABLES <- "^(ID|ID1|CUEST_ID|CUESTIONARIO|ESTRATO_CENTRA|PESO|PESOS|C_PESOS|TEL|TIPO_TEL)$"

clean_label <- function(x) {
  x <- gsub("\\([^)]*\\)", " ", x)
  x <- sub("^\\s*(P\\.?C?\\.?\\s?[0-9][0-9A-Za-z._]*|[A-Z]{1,6}[0-9][0-9A-Za-z._]*)\\s*[.-]+\\s*", "", x)
  trimws(gsub("\\s+", " ", x))
}

label_words <- function(x) {
  w <- strsplit(gsub("[^a-z0-9]+", " ", asNamespace("centramcp")$normalise_text(clean_label(x))), " ", fixed = TRUE)[[1]]
  unique(w[nchar(w) > 2])
}

jacc <- function(a, b) if (!length(a) || !length(b)) 0 else length(intersect(a, b)) / length(union(a, b))

# The Andalusian studies of the CENTRA with microdata that the explorer covers:
# all but the survey of Catalonia and the evaluation of a school programme
# (ApS-SEL), whose sample is the programme's.
EXPLORER_EXCLUDE <- "catalu|aps-sel|aps sel"

explorer_studies <- function() {
  ns <- asNamespace("centramcp")
  rows <- lapply(ns$studies(), function(s) {
    if (!isTRUE(s$has_microdata) || grepl(EXPLORER_EXCLUDE, ns$normalise_text(s$title))) return(NULL)
    data.frame(id = s$id, title = s$title, series = s$series %||% "otros",
      start = s$fieldwork_start %||% s$reference_month %||% NA_character_, end = s$fieldwork_end %||% NA_character_,
      n = s$sample_size %||% NA_integer_, stringsAsFactors = FALSE)
  })
  do.call(rbind, Filter(Negate(is.null), rows))
}

# Questions are grouped only within a family of studies that repeats its
# questionnaire: the Barómetros, the Identidad surveys, the CIS's barometers; any other study is a
# family of its own, so its questions stand alone.
study_family <- function(study, series) ifelse(series %in% c("barometro", "identidad", "cis"), series, study)

# Union-find over (study, variable) nodes. A group has at most one variable of
# each study; labels of fewer than three words ("¿Cuál?") are grouped only
# with the same variable name and alike answers.
group_questions <- function(table, studies, min_waves = 1) {
  ns <- asNamespace("centramcp")
  # Fieldwork records (register number, weight, postcode) are not questions.
  technical <- grepl("^(numero de registro|registro|coeficiente|ponderacion|peso|codigo postal|cuestionario|entrevistador)\\b", asNamespace("centramcp")$normalise_text(table$label))
  t <- table[table$study %in% studies$id & !grepl(SKIP_VARIABLES, toupper(table$variable)) & nzchar(table$label) & !technical, ]
  t$fam <- study_family(t$study, studies$series[match(t$study, studies$id)])
  t$key <- vapply(t$label, function(l) paste(label_words(l), collapse = " "), "")
  t$code <- code_key(t$variable)
  t$words <- lapply(t$label, label_words)
  t$vals <- lapply(t$values, function(v) unique(ns$normalise_text(trimws(strsplit(v, "|", fixed = TRUE)[[1]]))))
  n <- nrow(t)
  parent <- seq_len(n)
  members <- as.list(seq_len(n))
  find <- function(i) {
    while (parent[i] != i) i <- parent[i]
    i
  }
  # Two groups are joined only if they have no study in common.
  unite <- function(i, j) {
    a <- find(i)
    b <- find(j)
    if (a == b || any(t$study[members[[a]]] %in% t$study[members[[b]]])) return(invisible(FALSE))
    parent[b] <<- a
    members[[a]] <<- c(members[[a]], members[[b]])
    invisible(TRUE)
  }
  short <- lengths(t$words) < 3
  alike_answers <- function(i, j) jacc(t$vals[[i]], t$vals[[j]]) >= 0.5
  for (ix in split(seq_len(n), paste(t$fam, t$key))) {
    if (length(ix) < 2 || !nchar(t$key[ix[1]]) || short[ix[1]]) next
    # Same label: the same variable name first, then any.
    ix <- ix[order(t$code[ix] != t$code[ix[1]])]
    for (j in ix[-1]) unite(ix[1], j)
  }
  for (ix in split(seq_len(n), paste(t$fam, t$code))) {
    if (length(ix) < 2) next
    for (a in seq_along(ix)) for (b in seq_along(ix)) {
      i <- ix[a]
      j <- ix[b]
      if (b <= a || t$study[i] == t$study[j]) next
      if (jacc(t$words[[i]], t$words[[j]]) >= 0.5 && (!(short[i] || short[j]) || alike_answers(i, j))) unite(i, j)
    }
  }
  # Nearly the same label and answers, under another name. Only labels that
  # share their two longest words are compared, which keeps this fast.
  signature <- vapply(t$words, function(w) paste(sort(utils::head(w[order(-nchar(w), w)], 2)), collapse = " "), "")
  for (ix in split(seq_len(n), paste(t$fam, signature))) {
    if (length(ix) < 2) next
    for (a in seq_along(ix)) for (b in seq_along(ix)) {
      i <- ix[a]
      j <- ix[b]
      if (b <= a || t$study[i] == t$study[j] || find(i) == find(j) || short[i] || short[j]) next
      if (jacc(t$words[[i]], t$words[[j]]) >= 0.8 && alike_answers(i, j)) unite(i, j)
    }
  }
  t$group <- vapply(seq_len(n), find, 1L)
  out <- list()
  for (ix in split(seq_len(n), t$group)) {
    if (length(unique(t$study[ix])) < min_waves) next
    out[[length(out) + 1]] <- t[ix[order(t$study[ix])], c("study", "variable", "label", "values", "wording")]
  }
  out
}

# Answers of one wave, aligned by label.
# Spellings of one answer that change between waves.
ANSWER_ALIASES <- c(
  positivo = "positiva", negativo = "negativa", ni_positivo_ni_negativo = "ni_positiva_ni_negativa",
  muy_positivo = "muy_positiva", muy_negativo = "muy_negativa",
  twitter = "x_twitter", x = "x_twitter", x_antes_twitter = "x_twitter", x_antestwitter = "x_twitter", x_twitter_antes = "x_twitter",
  tik_tok = "tiktok", podcasts = "podcast", you_tube = "youtube", linkdin = "linkedin",
  otra = "otros", otras = "otros", otro = "otros", otra_cual = "otros", otro_cual = "otros", otros_cual = "otros", otro_anotar = "otros",
  otros_partidos = "otros", otros_partidos_cual = "otros", anotar_otros_partidos = "otros", otro_partido = "otros", otra_situacion = "otros",
  no_sabe = "ns", no_contesta = "nc", no_sabe_no_contesta = "ns_nc"
)
# Party names, applied only when an answer list has three or more of them.
PARTY_PATTERNS <- c(
  pp = "^(pp|p_p|partido_popular|partido_popular_pp)$",
  psoe = "^(psoe|psoe_a|partido_socialista|partidos?_socialista_obrero_espanol(_psoe)?|partido_socialista_obrero_espanol_psoe_a)$",
  vox = "^vox$", cs = "^(cs|c_s|ciudadanos|cidadanos)$", podemos = "^podemos$",
  iu = "^(iu|izquierda_unida|izda_unida)$", aa = "^adelante_andalucia", por_andalucia = "^por_andalucia",
  sumar = "^(sumar|movimiento_sumar)$", pacma = "^pacma$", salf = "^(se_acabo_la_fiesta|salf)", mas_pais = "^mas_pais$",
  blanco = "^(en_blanco|blanco|voto_en_blanco)$", nulo = "^(nulo|voto_nulo)$", no_votaria = "^(no_votaria|no_votare|no_iria_a_votar)$"
)
CANON_LABELS <- c(ns = "No sabe", nc = "No contesta", ns_nc = "No sabe / no contesta", otros = "Otros", x_twitter = "X (Twitter)",
  tiktok = "TikTok", youtube = "YouTube", podcast = "Pódcast", pp = "PP", psoe = "PSOE", vox = "Vox", cs = "Ciudadanos",
  podemos = "Podemos", iu = "IU", aa = "Adelante Andalucía", por_andalucia = "Por Andalucía", sumar = "Sumar", pacma = "PACMA",
  salf = "Se Acabó La Fiesta", mas_pais = "Más País", blanco = "En blanco", nulo = "Nulo", no_votaria = "No votaría")

answer_key <- function(labels) {
  ns <- asNamespace("centramcp")
  labels <- gsub("<[^>]+>", "", labels)
  k <- ns$normalise_text(ns$canonical_answer_label(labels))
  # "Muy buena " and "Muy buena" are one answer: no leading or trailing "_".
  k <- gsub("^_+|_+$", "", gsub("[^a-z0-9]+", "_", gsub("\\*", "", k)))
  # Mention flags coded "+" and "-" (June 2020).
  k[trimws(labels) == "+"] <- "si"
  k[trimws(labels) %in% c("-", "_")] <- ""
  hit <- k %in% names(ANSWER_ALIASES)
  k[hit] <- ANSWER_ALIASES[k[hit]]
  party <- vapply(k, function(x) { m <- names(PARTY_PATTERNS)[vapply(PARTY_PATTERNS, function(p) grepl(p, x), logical(1))]; if (length(m)) m[1] else NA_character_ }, "")
  if (sum(!is.na(party)) >= 3) k[!is.na(party)] <- party[!is.na(party)]
  unname(k)
}

# Answers that mean "not mentioned" in a mention flag.
NOT_MENTIONED <- c("", "no", "no_seleccionado", "no_mencionado", "no_marcado", "no_citado", "no_senalado", "no_lo_menciona", "no_menciona", "no_elegido")
# A 0-10 (or 1-10) scale whose points carry labels ("0 Nada en absoluto", "1", ...): the number of each code, or NULL.
scale_points <- function(labs) {
  num <- suppressWarnings(as.integer(sub("^\\s*([0-9]{1,2})([^0-9].*)?$", "\\1", labs)))
  num[!grepl("^\\s*[0-9]{1,2}([^0-9]|$)", labs)] <- NA
  ok <- !is.na(num) & num >= 0 & num <= 10
  if (sum(ok) < 6 || anyDuplicated(num[ok])) return(NULL)
  stats::setNames(num[ok], names(labs)[ok])
}

# A variable name without dots, underscores and spaces, in capitals: P.C.4 and PC4 are the same code.
code_key <- function(x) toupper(gsub("[._ ]", "", x))

# The answers of one variable in one study: a list with the entry (its shares
# or its mean, with intervals), the labels of its answers, the split of an
# ordered scale and whether it is a mention flag; NULL if it cannot be read.
explore_variable <- function(ds, sample, var, label, wording) {
  ns <- asNamespace("centramcp")
  if (!var %in% ds$variables) return(NULL)
  v <- ns$codes_of(ns$ds_col(ds, var))
  if (!is.numeric(v)) return(NULL)
  labs <- ns$value_labels(ds, var)
  # Labels the CENTRA left empty ("<VACIO>") are not answers.
  labs <- labs[!grepl("^\\s*<?\\s*vac[ií]o\\s*>?\\s*$", labs, ignore.case = TRUE) & nzchar(trimws(labs))]
  asked <- asked_rows(ds, var)
  entry <- list(variable = var, label = label, wording = if (!is.na(wording) && nzchar(wording)) wording)
  non <- as.numeric(names(ns$non_answer_codes(labs)))
  answers <- labs[!as.numeric(names(labs)) %in% non]
  cats <- list()
  if (length(answers) < 2 && length(unique(v[asked & !is.na(v)])) > 2) {
    # A numeric scale without labels on its points: its mean.
    x <- ifelse(asked & !v %in% non & !v %in% ns$reserved_codes(sort(unique(v[!is.na(v)]))), v, NA)
    m <- mean_ci(x, rep(TRUE, length(v)), sample)
    if (is.null(m)) return(NULL)
    entry$kind <- "mean"
    entry$n <- m$n
    entry$v <- list(mean = round(c(m$m, m$lo, m$hi), 3))
    return(list(entry = entry, cats = cats))
  }
  if (!is.null(pts <- scale_points(answers))) {
    # A scale whose points carry labels: its mean, from the number of each point.
    x <- ifelse(asked & as.character(v) %in% names(pts), unname(pts[as.character(v)]), NA)
    m <- mean_ci(x, rep(TRUE, length(v)), sample)
    if (is.null(m)) return(NULL)
    entry$kind <- "mean"
    entry$n <- m$n
    entry$v <- list(mean = round(c(m$m, m$lo, m$hi), 3))
    entry$scale <- paste0(min(pts), "-", max(pts))
    return(list(entry = entry, cats = cats))
  }
  if (length(labs) > 40 || length(labs) < 1) return(NULL)
  keys <- answer_key(labs)
  for (j in seq_along(labs)) if (is.null(cats[[keys[j]]])) cats[[keys[j]]] <- trimws(gsub("<[^>]+>", "", unname(labs[j])))
  base <- asked & !is.na(v) & as.character(v) %in% names(labs)
  akeys <- answer_key(answers)
  positive <- names(answers)[!akeys %in% NOT_MENTIONED]
  flag <- length(positive) == 1 && length(answers) <= 2
  if (!flag) {
    # An item named like a non-answer ("No sabe" in a list of media): its
    # own label is the mention.
    positive <- names(labs)[!keys %in% NOT_MENTIONED]
    flag <- length(positive) == 1 && length(labs) <= 2
  }
  # A mention flag (one answer, perhaps with its "no"): one line, the share
  # who give it. The base is everyone with a code when the file codes the
  # non-mentions; when it leaves them empty, everyone who answered some item
  # of the same battery (variables P_1, P_2, ...), or the whole sample.
  if (flag) {
    pc <- as.numeric(positive)
    if (any(asked & !is.na(v) & v != pc)) {
      base <- asked & !is.na(v)
      entry$base <- "preguntados"
    } else {
      stem <- sub("_[0-9]+$", "", var)
      sibs <- if (stem != var) ds$variables[startsWith(ds$variables, paste0(stem, "_")) & grepl("_[0-9]+$", ds$variables)] else character()
      if (length(sibs) > 1) {
        base <- Reduce(`|`, lapply(sibs, function(sv) { x <- ns$codes_of(ns$ds_col(ds, sv)); !is.na(x) }))
        entry$base <- "bateria"
      } else {
        base <- rep(TRUE, length(v))
        entry$base <- "todos"
      }
    }
    sh <- share(!is.na(v) & v == pc, base, sample)
    if (is.null(sh)) return(NULL)
    mention <- !identical(keys[names(labs) == positive][1], "si")
    entry$kind <- "categorical"
    entry$n <- sh$n
    entry$v <- list(si = round(c(sh$p, sh$lo, sh$hi), 2))
    entry$flag <- TRUE
    return(list(entry = entry, cats = list(si = "Sí"), mention = mention))
  }
  vals <- list()
  n <- NULL
  # Codes that share an answer (two spellings of one party) are added.
  for (key in unique(keys)) {
    codes <- as.numeric(names(labs)[keys == key])
    sh <- share(!is.na(v) & v %in% codes, base, sample)
    if (is.null(sh)) next
    vals[[key]] <- round(c(sh$p, sh$lo, sh$hi), 2)
    n <- sh$n
  }
  if (is.null(n)) return(NULL)
  # An ordered scale (muy buena ... muy mala, positiva ... negativa): its
  # balance, as for the curated indicators: +100 for the favourable
  # answers, -100 for the unfavourable ones, 0 for the rest of the base.
  split <- ordinal_split(unique(answer_key(answers)))
  saldo_split <- NULL
  if (!is.null(split) && length(split$pos) && length(split$neg)) {
    pos_codes <- as.numeric(names(labs)[keys %in% split$pos])
    neg_codes <- as.numeric(names(labs)[keys %in% split$neg])
    x <- ifelse(base, ifelse(v %in% pos_codes, 100, ifelse(v %in% neg_codes, -100, 0)), NA)
    sm <- mean_ci(x, rep(TRUE, length(v)), sample)
    if (!is.null(sm)) {
      vals$saldo <- round(c(sm$m, sm$lo, sm$hi), 2)
      saldo_split <- split
    }
  }
  entry$kind <- "categorical"
  entry$n <- n
  entry$v <- vals
  list(entry = entry, cats = cats, saldo = saldo_split)
}

# The title of a question: its label without codes and instructions; a label
# of fewer than three words ("¿Cuál?") takes the questionnaire's wording.
question_title <- function(label, wording) {
  # The instructions to the interviewer are not part of the question.
  instructions <- "\\s*\\b(NO LEER|LEER( ALTERNATIVAS| OPCIONES)?|S[OÓ]LO UNA RESPUESTA|UNA SOLA RESPUESTA|RESPUESTA ESPONT[AÁ]NEA|ESPONT[AÁ]NEA|M[AÁ]XIMO (DOS|TRES) RESPUESTAS|MULTIRRESPUESTA|RESPUESTA M[UÚ]LTIPLE|ANOTAR|RECODIFICAR)\\b[.]?"
  title <- trimws(gsub("\\s+", " ", gsub(instructions, " ", clean_label(label))))
  # A code left at the start ("P1306 1.- ¿Y ha cambiado...").
  title <- sub("^[A-Z]{1,6}[0-9][0-9A-Za-z._]*\\s+[0-9]+\\s*[.-]+\\s*", "", title)
  # "practica? RECODIFICAR: Atletismo" keeps its item after a colon.
  title <- gsub("\\s+:", ":", gsub("([?.])\\s*:\\s*", "\\1: ", title))
  title <- sub("[.:]\\s*$", "", title)
  if (length(label_words(label)) < 3 && !is.na(wording) && nzchar(wording)) {
    w <- trimws(gsub("\\s+", " ", gsub("\\([^)]*\\)", " ", wording)))
    title <- if (nchar(w) > 180) paste0(substr(w, 1, 177), "…") else w
  }
  title
}

# Every question of the studies, estimated study by study (each is loaded
# once). Returns the index of the questions; writes explorer/<id>.json.
# loader and sampler read a study and its sample (the CIS's barometers have their own).
build_explorer <- function(table, waves, out, log, weight_maps = list(), curated = NULL, studies = explorer_studies(),
                           loader = load_study, sampler = function(ds, st) wave_sample(ds, weight_maps[[st]])) {
  ns <- asNamespace("centramcp")
  groups <- group_questions(table, studies)
  log(sprintf("explorer: %d questions in %d studies, %d groups", sum(vapply(groups, nrow, 1L)), length(unique(unlist(lapply(groups, `[[`, "study")))), length(groups)))
  tasks <- do.call(rbind, lapply(seq_along(groups), function(g) data.frame(g = g, study = groups[[g]]$study, variable = groups[[g]]$variable,
    label = groups[[g]]$label, wording = groups[[g]]$wording, stringsAsFactors = FALSE)))
  found <- vector("list", length(groups))
  for (st in unique(tasks$study)) {
    ds <- tryCatch(loader(st), error = function(e) NULL)
    if (is.null(ds)) {
      log(sprintf("explorer: %s could not be loaded", st))
      next
    }
    sample <- sampler(ds, st)
    for (k in which(tasks$study == st)) {
      r <- tryCatch(explore_variable(ds, sample, tasks$variable[k], tasks$label[k], tasks$wording[k]), error = function(e) NULL)
      if (!is.null(r)) found[[tasks$g[k]]][[st]] <- r
    }
  }
  series_of <- stats::setNames(studies$series, studies$id)
  barometer_ids <- waves$id
  index <- list()
  for (g in seq_along(groups)) {
    rows <- groups[[g]]
    got <- found[[g]]
    if (!length(got)) next
    # A stable id: the first study and variable of the group, so that links
    # keep working when a new wave adds groups.
    id <- paste0("q", substr(digest::digest(paste(rows$study[1], rows$variable[1]), algo = "md5"), 1, 7))
    kinds <- vapply(got, function(r) r$entry$kind, "")
    # The kind of most waves; waves of the other kind are left out.
    kind <- names(sort(table(kinds), decreasing = TRUE))[1]
    got <- got[kinds == kind]
    res <- lapply(got, function(r) { e <- r$entry; e$kind <- NULL; e })
    cats <- list()
    for (r in got) for (k in names(r$cats)) if (is.null(cats[[k]])) cats[[k]] <- r$cats[[k]]
    flag_mention <- any(vapply(got, function(r) isTRUE(r$mention), logical(1)))
    saldos <- Filter(Negate(is.null), lapply(got, `[[`, "saldo"))
    # Flags at 100 % in every wave carry no information.
    if (kind == "categorical" && all(vapply(res, function(e) length(e$v) == 1 && e$v[[1]][1] >= 99.95, logical(1)))) next
    # Category order: as in the newest wave, then the rest in order of appearance.
    if (kind == "categorical") {
      newest_keys <- names(res[[length(res)]]$v)
      order_keys <- unique(c(newest_keys, names(cats)))
      order_keys <- order_keys[order_keys %in% unique(unlist(lapply(res, function(e) names(e$v)))) & order_keys != "saldo"]
      if (flag_mention && !is.null(cats[["si"]])) cats[["si"]] <- "Lo menciona"
      for (k in intersect(names(cats), names(CANON_LABELS))) cats[[k]] <- unname(CANON_LABELS[k])
      cats <- lapply(order_keys, function(k) list(key = k, label = cats[[k]]))
    } else {
      cats <- list()
    }
    newest <- rows[rows$study == names(res)[length(res)], ][1, ]
    title <- question_title(newest$label, newest$wording)
    has_saldo <- kind == "categorical" && length(saldos) > 0 && sum(vapply(res, function(e) !is.null(e$v$saldo), logical(1))) >= 1
    saldo_out <- if (has_saldo) list(pos = I(saldos[[1]]$pos), neg = I(saldos[[1]]$neg))
    # The studies that are not waves of the panel travel with the question.
    own <- setdiff(names(res), barometer_ids)
    st_info <- if (length(own)) stats::setNames(lapply(own, function(sid) {
      r <- studies[studies$id == sid, ][1, ]
      list(title = r$title, series = r$series, start = r$start, end = if (!is.na(r$end)) r$end, n = if (!is.na(r$n)) r$n)
    }), own)
    jsonlite::write_json(list(id = id, title = title, kind = kind, categories = cats, waves = res, saldo = saldo_out, studies = st_info),
      file.path(out, "explorer", paste0(id, ".json")), auto_unbox = TRUE, digits = NA, null = "null")
    # The curated indicator that measures the same question, if any: one of
    # its waves uses one of this group's variables in the same study.
    same <- if (is.null(curated)) character() else unique(curated$indicator[paste(curated$study, curated$variable) %in% paste(rows$study, rows$variable)])
    answer_text <- if (kind == "categorical") paste(utils::head(vapply(cats, `[[`, "", "label"), 30), collapse = " · ") else ""
    index[[length(index) + 1]] <- list(
      id = id, title = title, kind = kind, variables = I(unique(rows$variable)), waves = I(names(res)),
      wording = if (!is.na(newest$wording) && nzchar(newest$wording)) newest$wording,
      curated = if (length(same)) same[1],
      saldo = has_saldo,
      classification = grepl("^(sexo|edad|provincia|tamano de habitat|tamano del? municipio|habitat|nivel de estudios|estudios)\\b", ns$normalise_text(title)),
      series = unname(series_of[names(res)[length(res)]]),
      barometros = sum(names(res) %in% barometer_ids),
      source = studies$title[match(names(res)[length(res)], studies$id)],
      answers = if (nzchar(answer_text)) answer_text
    )
  }
  log(sprintf("explorer: %d questions with estimates, %d of them in 3+ Barómetros", length(index), sum(vapply(index, function(e) e$barometros >= 3, logical(1)))))
  index
}

# The entry of a question in the search index (preguntas.json): what the site
# needs to find it and to say where it was asked, the wording cut short.
explorer_search_entry <- function(e) {
  if (!is.null(e$wording) && nchar(e$wording) > 300) e$wording <- paste0(substr(e$wording, 1, 297), "…")
  keep <- c("id", "title", "kind", "waves", "series", "barometros", "source", "answers", "wording", "curated", "classification", "variables")
  e[intersect(keep, names(e))]
}
