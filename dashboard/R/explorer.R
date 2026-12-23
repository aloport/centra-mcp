# The explorer: every question asked in three or more Barómetros, grouped
# automatically, with its answers in each wave.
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

# Union-find over (study, variable) nodes.
group_questions <- function(table, min_waves = 3) {
  ns <- asNamespace("centramcp")
  t <- table[grepl("^barometro-", table$study) & !grepl(SKIP_VARIABLES, toupper(table$variable)) & nzchar(table$label), ]
  t$key <- vapply(t$label, function(l) paste(label_words(l), collapse = " "), "")
  t$code <- code_key(t$variable)
  t$words <- lapply(t$label, label_words)
  t$vals <- lapply(t$values, function(v) unique(ns$normalise_text(trimws(strsplit(v, "|", fixed = TRUE)[[1]]))))
  n <- nrow(t)
  parent <- seq_len(n)
  find <- function(i) {
    while (parent[i] != i) i <- parent[i]
    i
  }
  unite <- function(i, j) {
    a <- find(i)
    b <- find(j)
    if (a != b) parent[b] <<- a
  }
  by_key <- split(seq_len(n), t$key)
  for (ix in by_key) if (length(ix) > 1 && nchar(t$key[ix[1]]) > 0) for (j in ix[-1]) unite(ix[1], j)
  by_code <- split(seq_len(n), t$code)
  for (ix in by_code) {
    if (length(ix) < 2) next
    for (a in seq_along(ix)) for (b in seq_along(ix)) {
      if (b <= a || t$study[ix[a]] == t$study[ix[b]]) next
      if (jacc(t$words[[ix[a]]], t$words[[ix[b]]]) >= 0.5) unite(ix[a], ix[b])
    }
  }
  # Nearly the same label and answers, under another name. Only labels that
  # share their two longest words are compared, which keeps this fast.
  signature <- vapply(t$words, function(w) paste(sort(utils::head(w[order(-nchar(w), w)], 2)), collapse = " "), "")
  for (ix in split(seq_len(n), signature)) {
    if (length(ix) < 2) next
    for (a in seq_along(ix)) for (b in seq_along(ix)) {
      i <- ix[a]
      j <- ix[b]
      if (b <= a || t$study[i] == t$study[j] || find(i) == find(j)) next
      if (jacc(t$words[[i]], t$words[[j]]) >= 0.8 && jacc(t$vals[[i]], t$vals[[j]]) >= 0.5) unite(i, j)
    }
  }
  t$group <- vapply(seq_len(n), find, 1L)
  groups <- split(seq_len(n), t$group)
  out <- list()
  for (ix in groups) {
    if (length(unique(t$study[ix])) < min_waves) next
    # One variable per wave: the one most like the group's most common label.
    common <- names(sort(table(t$key[ix]), decreasing = TRUE))[1]
    ref <- strsplit(common, " ")[[1]]
    ix <- ix[order(t$study[ix], -vapply(ix, function(i) jacc(t$words[[i]], ref), 0))]
    ix <- ix[!duplicated(t$study[ix])]
    out[[length(out) + 1]] <- t[ix, c("study", "variable", "label", "values", "wording")]
  }
  out
}

# Answers of one wave, aligned by label.
answer_key <- function(labels) {
  ns <- asNamespace("centramcp")
  k <- ns$normalise_text(ns$canonical_answer_label(labels))
  gsub("[^a-z0-9]+", "_", gsub("\\*", "", k))
}

# A variable name without dots, underscores and spaces, in capitals: P.C.4 and PC4 are the same code.
code_key <- function(x) toupper(gsub("[._ ]", "", x))

build_explorer <- function(table, waves, out, log, weight_maps = list(), curated = NULL) {
  ns <- asNamespace("centramcp")
  groups <- group_questions(table)
  log(sprintf("explorer: %d groups of questions in 3+ Barómetros by their labels", length(groups)))
  index <- list()
  for (g in seq_along(groups)) {
    rows <- groups[[g]]
    rows <- rows[order(rows$study), , drop = FALSE]
    newest <- rows[nrow(rows), ]
    # A stable id: the first study and variable of the group, so that links
    # keep working when a new wave adds groups.
    id <- paste0("q", substr(digest::digest(paste(rows$study[1], rows$variable[1]), algo = "md5"), 1, 7))
    res <- list()
    cats <- list()
    kinds <- character()
    for (i in seq_len(nrow(rows))) {
      st <- rows$study[i]
      var <- rows$variable[i]
      ds <- tryCatch(load_study(st), error = function(e) NULL)
      if (is.null(ds) || !var %in% ds$variables) next
      sample <- wave_sample(ds, weight_maps[[st]])
      v <- ns$codes_of(ns$ds_col(ds, var))
      if (!is.numeric(v)) next
      labs <- ns$value_labels(ds, var)
      # Labels the CENTRA left empty ("<VACIO>") are not answers.
      labs <- labs[!grepl("^\\s*<?\\s*vac[ií]o\\s*>?\\s*$", labs, ignore.case = TRUE) & nzchar(trimws(labs))]
      asked <- asked_rows(ds, var)
      entry <- list(variable = var, label = rows$label[i], wording = if (nzchar(rows$wording[i])) rows$wording[i])
      non <- as.numeric(names(ns$non_answer_codes(labs)))
      answers <- labs[!as.numeric(names(labs)) %in% non]
      if (length(answers) < 2 && length(unique(v[asked & !is.na(v)])) > 2) {
        # A numeric scale without labels on its points: its mean.
        x <- ifelse(asked & !v %in% non & !v %in% ns$reserved_codes(sort(unique(v[!is.na(v)]))), v, NA)
        m <- mean_ci(x, rep(TRUE, length(v)), sample)
        if (is.null(m)) next
        entry$kind <- "mean"
        entry$n <- m$n
        entry$v <- list(mean = round(c(m$m, m$lo, m$hi), 3))
      } else {
        if (length(labs) > 40) next
        keys <- answer_key(labs)
        for (j in seq_along(labs)) if (is.null(cats[[keys[j]]])) cats[[keys[j]]] <- unname(labs[j])
        base <- asked & !is.na(v) & as.character(v) %in% names(labs)
        # One answer only (a flag of a multiple-answer question): the share of
        # all who were asked, counting unlabeled codes as not mentioned, or of
        # the whole sample when the file leaves non-mentions empty.
        if (length(answers) == 1) {
          others <- asked & !is.na(v) & !v %in% as.numeric(names(labs))
          base <- if (any(others)) asked & !is.na(v) else rep(TRUE, length(v))
          entry$base <- if (any(others)) "preguntados" else "todos"
        }
        vals <- list()
        n <- NULL
        # Codes that share an answer (two spellings of one party) are added.
        for (key in unique(keys)) {
          codes <- as.numeric(names(labs)[keys == key])
          s <- share(!is.na(v) & v %in% codes, base, sample)
          if (is.null(s)) next
          vals[[key]] <- round(c(s$p, s$lo, s$hi), 2)
          n <- s$n
        }
        if (is.null(n)) next
        entry$kind <- "categorical"
        entry$n <- n
        entry$v <- vals
      }
      kinds <- c(kinds, entry$kind)
      res[[st]] <- entry
    }
    # The kind of most waves; waves of the other kind are left out.
    if (!length(res)) next
    kind <- names(sort(table(kinds), decreasing = TRUE))[1]
    res <- Filter(function(e) identical(e$kind, kind), res)
    res <- lapply(res, function(e) { e$kind <- NULL; e })
    if (length(res) < 3) next
    # Flags at 100 % in every wave carry no information.
    if (kind == "categorical" && all(vapply(res, function(e) length(e$v) == 1 && e$v[[1]][1] >= 99.95, logical(1)))) next
    # Category order: as in the newest wave, then the rest in order of appearance.
    if (kind == "categorical") {
      newest_keys <- names(res[[length(res)]]$v)
      order_keys <- unique(c(newest_keys, names(cats)))
      order_keys <- order_keys[order_keys %in% unique(unlist(lapply(res, function(e) names(e$v))))]
      cats <- lapply(order_keys, function(k) list(key = k, label = cats[[k]]))
    } else {
      cats <- list()
    }
    title <- clean_label(newest$label)
    jsonlite::write_json(list(id = id, title = title, kind = kind, categories = cats, waves = res),
      file.path(out, "explorer", paste0(id, ".json")), auto_unbox = TRUE, digits = NA, null = "null")
    # The curated indicator that measures the same question, if any: one of
    # its waves uses one of this group's variables in the same study.
    same <- if (is.null(curated)) character() else unique(curated$indicator[paste(curated$study, curated$variable) %in% paste(rows$study, rows$variable)])
    index[[length(index) + 1]] <- list(
      id = id, title = title, kind = kind, variables = I(unique(rows$variable)), waves = I(names(res)),
      wording = if (nzchar(newest$wording)) newest$wording,
      curated = if (length(same)) same[1],
      classification = grepl("^(sexo|edad|provincia|tamano de habitat|tamano del? municipio|habitat|nivel de estudios|estudios)\\b", ns$normalise_text(title))
    )
  }
  log(sprintf("explorer: %d of them with estimates in 3+ Barómetros", length(index)))
  index
}
