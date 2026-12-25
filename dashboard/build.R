# Build the data of the dashboard of the Barómetro Andaluz.
#
# Usage, from the root of the repository:
#   Rscript dashboard/build.R [output folder, default dashboard/site/data]
#
# Writes meta.json (the waves, the indicators, the explorer and the coverage of
# questions), one file per curated indicator in ind/, one per question of every
# Andalusian study of the CENTRA in explorer/ and their search index in
# preguntas.json. Uses the microdata through centramcp, so the
# first run downloads them (about a minute); later runs read the cache.

suppressMessages(library(centramcp))
ns <- asNamespace("centramcp")
for (f in c("estimates.R", "indicators.R", "cis.R", "explorer.R", "cis_explorer.R", "changes.R", "trends.R", "provinces.R", "profiles.R", "zones.R", "piensa.R")) source(file.path("dashboard", "R", f))

args <- commandArgs(trailingOnly = TRUE)
final <- if (length(args)) args[1] else file.path("dashboard", "site", "data")
# Built in a folder beside the final one and swapped in at the end, so that a
# site being served never shows half a build.
out <- paste0(sub("/+$", "", final), ".building")
unlink(out, recursive = TRUE)
for (d in c("ind", "explorer")) dir.create(file.path(out, d), recursive = TRUE, showWarnings = FALSE)
messages <- character()
log <- function(x) {
  messages <<- c(messages, x)
  message(x)
}

# ------------------------------------------------------------------- the waves

MONTHS_ES <- c("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
studies <- ns$studies()
# The Barómetro, and the yearly Identidad de Andalucía survey for the identity indicators.
in_dashboard <- function(s) isTRUE(s$has_microdata) && (identical(s$series, "barometro") || grepl("^identidad-de-andalucia-[0-9]{4}$", s$id))
chosen <- Filter(in_dashboard, studies)
chosen <- chosen[order(vapply(chosen, function(s) s$fieldwork_start %||% s$id, ""))]
waves <- do.call(rbind, lapply(chosen, function(s) {
  barometer <- identical(s$series, "barometro")
  start <- s$fieldwork_start %||% NA
  label <- if (barometer) {
    ym <- sub("^barometro-", "", s$id)
    paste(MONTHS_ES[as.integer(substr(ym, 6, 7))], substr(ym, 1, 4))
  } else {
    paste("Identidad", substr(start, 1, 4))
  }
  firm <- s$fieldwork_firm %||% ""
  firm <- if (grepl("invest", firm, ignore.case = TRUE)) "Invest Group" else if (grepl("cotesa", firm, ignore.case = TRUE)) "COTESA" else
    if (grepl("dialoga", firm, ignore.case = TRUE)) "Dialoga" else if (grepl("nexo", firm, ignore.case = TRUE)) "Nexo" else
    if (grepl("ps[ií]k|as[eé]", firm, ignore.case = TRUE)) "Asé-Psiké" else trimws(sub("\\s+para la Fundaci.*$", "", firm))
  data.frame(
    id = s$id, series = if (barometer) "barometro" else "identidad", label = label, firm = firm,
    start = start, end = s$fieldwork_end %||% NA, doi = s$doi %||% NA,
    report_doi = s$report_doi %||% NA, url = s$web_url %||% NA, stringsAsFactors = FALSE
  )
}))
waves$n <- NA_integer_
waves$weight <- NA_character_
for (i in seq_len(nrow(waves))) {
  ds <- tryCatch(load_study(waves$id[i]), error = function(e) NULL)
  if (is.null(ds)) {
    log(sprintf("%s: microdata could not be loaded", waves$id[i]))
    next
  }
  waves$n[i] <- ds$n_rows
  waves$weight[i] <- ns$detect_weight(ds) %||% NA
}
# Waves whose microdata cannot be read are left out, except those that some
# indicator shows from the CENTRA's published tables (Identidad 2023).
specs <- read_specs()
published_only <- unique(unlist(lapply(specs, function(s) lapply(s$indicators, function(i) vapply(i$published_only %||% list(), function(p) p$study, "")))))
waves$microdata <- !is.na(waves$n)
waves <- waves[waves$microdata | waves$id %in% published_only, ]
# The CIS barometers (Andalusian respondents), from their files or their cached estimates.
cis_rows <- cis_waves()
if (!is.null(cis_rows)) {
  cis_rows$microdata <- TRUE
  waves$title <- NA_character_
  waves <- rbind(waves, cis_rows[, names(waves)])
  log(sprintf("waves: %d CIS barometers, %s Andalusian interviews", nrow(cis_rows), format(sum(cis_rows$n), big.mark = ".", decimal.mark = ",")))
}
log(sprintf("waves: %d Barómetros and %d identity surveys with microdata, %s interviews", sum(waves$series == "barometro" & waves$microdata),
  sum(waves$series == "identidad" & waves$microdata), format(sum(waves$n, na.rm = TRUE), big.mark = ".", decimal.mark = ",")))

# How each wave is weighted: its file's weight, the reconstructed province
# coefficients (December 2019), or none.
# Waves whose sample has another composition (see the method page): drawn with caution.
waves$muestra_distinta <- waves$series == "barometro" & waves$firm %in% c("Invest Group", "Dialoga")
waves$weighting <- ifelse(waves$id %in% names(weight_maps(specs)), "reconstruida", ifelse(is.na(waves$weight), "ninguna", "fichero"))

# ---------------------------------------------------------- curated indicators

indicators <- build_indicators(specs, waves, out, log)
cis_cache_write(log)
checks <- attr(indicators, "checks")
checks_total <- NULL
if (!is.null(checks)) {
  checks$status <- vapply(seq_len(nrow(checks)), function(i) check_status(checks[i, ]), "")
  checks$diferencia <- round(checks$builder - checks$published, 3)
  # The full table of checks, for anyone to download from the method page.
  utils::write.csv(data.frame(
    indicador = checks$indicator, serie = checks$series, oleada = checks$study, categoria = checks$category, base = checks$basis,
    publicada = checks$published, panel = round(checks$builder, 3), diferencia = checks$diferencia, estado = checks$status
  ), file.path(out, "checks.csv"), row.names = FALSE, na = "")
  checks_total <- as.list(table(factor(checks$status, levels = c("reproducida", "documentada", "otra_base", "no_mostrada", "difiere"))))
  checks_total$n <- nrow(checks)
  log(sprintf("checks: %d recomputed; %d reproduced within 0.1 of the published table, %d documented differences, %d on another basis, %d of figures the panel does not show, %d differ",
    nrow(checks), checks_total$reproducida, checks_total$documentada, checks_total$otra_base, checks_total$no_mostrada, checks_total$difiere))
}

# ------------------------------------------------- what moved since the last wave

events <- jsonlite::fromJSON(file.path("dashboard", "site", "assets", "events.json"), simplifyVector = FALSE)$events
noise <- wave_noise(attr(indicators, "changes"), indicators, waves, log)
moved <- build_changes(attr(indicators, "changes"), indicators, waves, checks, events, log, noise = noise)
# The same for the CIS: its last barometer against the one before, with the
# CIS's own wave-to-wave noise.
noise_cis <- wave_noise(attr(indicators, "changes"), indicators, waves, log, series = "cis")
moved_cis <- tryCatch(build_changes(attr(indicators, "changes"), indicators, waves, NULL, events, log, noise = noise_cis, series = "cis"), error = function(e) {
  log(paste("changes cis failed:", conditionMessage(e)))
  NULL
})
if (!is.null(moved)) {
  jsonlite::write_json(list(latest = moved$summary$latest, method = moved$summary$method, comparisons = moved$all,
    latest_cis = moved_cis$summary$latest, comparisons_cis = moved_cis$all),
    file.path(out, "cambios.json"), auto_unbox = TRUE, digits = NA, null = "null")
}

# --------------------------------------------- trends over one and five years

# The indicators as meta.json will hold them, so that the trends read the same structure.
ind_json <- jsonlite::fromJSON(jsonlite::toJSON(lapply(indicators, identity), auto_unbox = TRUE, null = "null", digits = NA), simplifyVector = FALSE)
trends <- tryCatch(build_trends(file.path(out, "ind"), ind_json, waves, log, noise_factor = noise$factor, noise_cis = noise_cis$factor), error = function(e) {
  log(paste("trends failed:", conditionMessage(e)))
  list(latest = NA, horizons = list())
})
resumen <- trends$resumen
trends$resumen <- NULL
jsonlite::write_json(trends, file.path(out, "tendencias.json"), auto_unbox = TRUE, digits = NA, null = "null")
jsonlite::write_json(resumen %||% list(), file.path(out, "resumen.json"), auto_unbox = TRUE, digits = NA, null = "null")
trends_summary <- lapply(trends$horizons, function(h) list(id = h$id, label = h$label, n_tested = h$n_tested, n_found = h$n_found %||% 0))

# ------------------------------------------------ what sets the provinces apart
provs <- tryCatch(build_provinces(file.path(out, "ind"), ind_json, waves, log), error = function(e) {
  log(paste("provinces failed:", conditionMessage(e)))
  list(latest = NA, items = list())
})
jsonlite::write_json(provs, file.path(out, "provincias.json"), auto_unbox = TRUE, digits = NA, null = "null")

# ------------------------------------------- age, sex, university and profiles
profs <- tryCatch(build_profiles(out, ind_json, waves, log), error = function(e) {
  log(paste("profiles failed:", conditionMessage(e)))
  list(latest = NA, dims = list(), perfil = list(cells = list(), items = list()))
})
jsonlite::write_json(profs, file.path(out, "perfiles.json"), auto_unbox = TRUE, digits = NA, null = "null")
zones <- tryCatch(build_zones(out, ind_json, waves, log), error = function(e) {
  log(paste("zones failed:", conditionMessage(e)))
  list(latest = NA, items = list())
})
jsonlite::write_json(zones, file.path(out, "zonas.json"), auto_unbox = TRUE, digits = NA, null = "null")
# The groups of profiles and zones are not published one wave at a time.
unlink(file.path(out, "perfil"), recursive = TRUE)

breakdowns <- lapply(Filter(function(i) identical(i$family, "desgloses"), indicators), function(i) {
  list(id = i$id, title = i$title, groups = i$categories, caveats = i$caveats)
})
FAMILY_ORDER <- c("partidos_simpatia", "partidos_intencion", "partidos_recuerdo", "lideres", "politica", "economia", "problemas", "ideologia", "identidad", "medios")
specs <- specs[order(match(vapply(specs, `[[`, "", "id"), FAMILY_ORDER), na.last = TRUE)]
families <- lapply(Filter(function(s) !identical(s$id, "desgloses"), specs), function(s) {
  list(id = s$id, title = s$family, description = s$description, indicators = I(vapply(s$indicators, `[[`, "", "id")))
})

# --------------------------------------------------------------------- explorer

# Every question of every Andalusian study of the CENTRA. The full list goes to
# preguntas.json, which the site reads when someone searches; meta keeps the
# questions of three or more Barómetros, for the coverage and the front pages.
questions <- build_explorer(ns$question_table(), waves[waves$series == "barometro" & waves$microdata, ], out, log,
  weight_maps = weight_maps(specs), curated = attr(indicators, "curated"))
# A guard: far fewer questions than the microdata hold means the explorer broke
# (a helper of another file shadowing one of its functions did it once), and a
# broken site is not published.
if (length(questions) < 1500) stop(sprintf("explorer: only %d questions with estimates (expected about 1.900): not publishing", length(questions)))
# The CIS's barometers: every question of their Andalusian respondents (from
# their files here, or from the estimates kept in dashboard/cis/explorer).
questions <- c(questions, tryCatch(cis_explorer(out, log, waves[waves$series == "barometro" & waves$microdata, ], curated = attr(indicators, "curated")), error = function(e) {
  log(paste("explorer cis failed:", conditionMessage(e)))
  list()
}))
explorer <- Filter(function(e) e$barometros >= 3, questions)
jsonlite::write_json(lapply(questions, explorer_search_entry), file.path(out, "preguntas.json"), auto_unbox = TRUE, digits = NA, null = "null")

# ----------------------------------------------------------------- the coverage

barometer_ids <- waves$id[waves$series == "barometro" & waves$microdata]
coverage <- lapply(explorer, function(e) list(id = e$id, title = e$title, waves = I(as.integer(barometer_ids %in% e$waves))))
coverage <- coverage[order(-vapply(coverage, function(x) sum(x$waves), 0))]

meta <- list(
  built_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
  source = paste(
    "Fundación Centro de Estudios Andaluces (CENTRA), Barómetro Andaluz. Cálculo propio a partir de los microdatos",
    "publicados (Zenodo, CC BY-NC-ND 4.0) con centramcp. Barómetros del CIS: entrevistados de Andalucía, cálculo propio a partir de los microdatos del CIS."
  ),
  waves = waves, families = families, breakdowns = breakdowns,
  indicators = Filter(function(i) !identical(i$family, "desgloses"), indicators),
  explorer = explorer, coverage = coverage, checks = checks_total, changes = moved$summary, changes_cis = moved_cis$summary, noise = noise, noise_cis = noise_cis, trends = trends_summary, log = messages,
  # The commit of the code, only when it is known to contain this code: in
  # the workflow, or locally with a clean working tree.
  commit = substr(if (nzchar(Sys.getenv("GITHUB_SHA"))) Sys.getenv("GITHUB_SHA") else tryCatch({
    dirty <- system2("git", c("status", "--porcelain", "--", "dashboard", "R"), stdout = TRUE, stderr = FALSE)
    if (length(dirty)) "" else system2("git", c("rev-parse", "HEAD"), stdout = TRUE, stderr = FALSE)[1]
  }, error = function(e) ""), 1, 7)
)
jsonlite::write_json(meta, file.path(out, "meta.json"), auto_unbox = TRUE, digits = NA, null = "null", na = "null")
# What Andalusia thinks, from the files just written, and its readings checked.
tryCatch(build_piensa(out, log), error = function(e) log(sprintf("piensa failed: %s", conditionMessage(e))))
old <- paste0(sub("/+$", "", final), ".old")
unlink(old, recursive = TRUE)
if (dir.exists(final)) invisible(file.rename(final, old))
if (!file.rename(out, final)) stop("Could not move the new data into ", final)
unlink(old, recursive = TRUE)
log(sprintf("written to %s", final))
