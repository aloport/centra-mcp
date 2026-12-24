# The CIS barometers in "Preguntas": every question asked to their Andalusian
# respondents (CCAA = 1, with the CIS's regional weight), grouped across
# barometers where the same question is asked again, as the CENTRA's
# Barómetros are. Built from the CIS files when they are on this computer; the
# estimates (never the microdata) are kept in dashboard/cis/explorer/, so that
# the workflow, which has no CIS files, publishes them as they were.

CIS_EXPLORER_DIR <- file.path(CIS_DIR, "explorer")
# Fieldwork and design variables, not questions.
CIS_SKIP <- "^(ESTUDIO|ENTREV|REGISTRO|CUES|TIPO_TEL|CCAA|PROV|MUN|CAPITAL|IA_.*|PESO.*|ESTRATO.*|FECHA.*|HORA.*|DURACION.*|NUMENTR.*|NUMREG.*)$"
MONTHS_LONG_ES <- c(ene = "enero", feb = "febrero", mar = "marzo", abr = "abril", may = "mayo", jun = "junio", jul = "julio", ago = "agosto", sep = "septiembre", oct = "octubre", nov = "noviembre", dic = "diciembre")

cis_explorer_studies <- function() {
  st <- jsonlite::read_json(file.path(CIS_DIR, "estudios.json"))$studies
  do.call(rbind, lapply(st, function(s) {
    parts <- strsplit(s$label, " ")[[1]]
    data.frame(id = s$id, title = sprintf("Barómetro del CIS de %s de %s", MONTHS_LONG_ES[[parts[1]]], parts[2]), series = "cis",
      start = s$start, end = s$end, n = s$n, stringsAsFactors = FALSE)
  }))
}

# Batteries whose items carry only their name in the file ("Pedro Sánchez"):
# the question goes in front. Items of other batteries named only by their
# item are left out, since the file does not say what they ask.
CIS_BATTERIES <- c(VALMINIS = "Valoración de los ministros (de 1 a 10)", CONOMINIS = "Conocimiento de los ministros",
  VALORALIDERES = "Valoración de líderes políticos (de 1 a 10)", LIDERESCONOCE = "Conocimiento de líderes políticos")
cis_item_label <- function(variable, label) {
  stem <- sub("_[0-9]+$", "", variable)
  if (stem != variable && stem %in% names(CIS_BATTERIES)) return(paste0(CIS_BATTERIES[[stem]], ": ", label))
  if (stem != variable && length(label_words(label)) < 3) return(NA_character_)
  label
}

# The questions of the CIS barometers, in the form of centramcp's question table.
cis_question_table <- function(studies, log) {
  # Without the CIS package (the workflow), no files to read: the kept estimates are used.
  if (!requireNamespace("cismcp", quietly = TRUE)) return(NULL)
  cs <- asNamespace("cismcp")
  rows <- list()
  for (id in studies$id) {
    ds <- tryCatch(cis_load(id), error = function(e) NULL)
    if (is.null(ds)) next
    vars <- ds$variables[!grepl(CIS_SKIP, toupper(ds$variables))]
    for (v in vars) {
      lab <- tryCatch(cs$variable_label(ds, v), error = function(e) NA_character_)
      if (is.null(lab) || is.na(lab) || !nzchar(lab)) next
      lab <- cis_item_label(v, lab)
      if (is.na(lab)) next
      vl <- tryCatch(cs$value_labels(ds, v), error = function(e) NULL)
      rows[[length(rows) + 1]] <- data.frame(study = id, variable = v, label = lab,
        values = if (length(vl)) paste(as.character(vl), collapse = " | ") else "", wording = "", stringsAsFactors = FALSE)
    }
  }
  if (!length(rows)) return(NULL)
  do.call(rbind, rows)
}

cis_explorer <- function(out, log, bar_waves, curated = NULL) {
  studies <- cis_explorer_studies()
  table <- cis_question_table(studies, log)
  if (is.null(table)) {
    # No CIS files here: the estimates kept from the last build where they were.
    f <- file.path(CIS_EXPLORER_DIR, "index.json")
    if (!file.exists(f)) return(list())
    files <- list.files(CIS_EXPLORER_DIR, pattern = "^q.*\\.json$", full.names = TRUE)
    file.copy(files, file.path(out, "explorer"), overwrite = TRUE)
    idx <- jsonlite::read_json(f, simplifyVector = FALSE)
    # Lists the site reads as lists stay so.
    idx <- lapply(idx, function(e) { e$waves <- I(unlist(e$waves)); e$variables <- I(unlist(e$variables)); e })
    log(sprintf("explorer cis: %d questions from the kept estimates", length(idx)))
    return(idx)
  }
  tmp <- file.path(tempdir(), "cis-explorer")
  unlink(tmp, recursive = TRUE)
  dir.create(file.path(tmp, "explorer"), recursive = TRUE)
  idx <- build_explorer(table, bar_waves, tmp, log, curated = curated, studies = studies,
    loader = cis_load, sampler = function(ds, st) cis_sample(ds))
  unlink(CIS_EXPLORER_DIR, recursive = TRUE)
  dir.create(CIS_EXPLORER_DIR, recursive = TRUE)
  files <- list.files(file.path(tmp, "explorer"), full.names = TRUE)
  file.copy(files, CIS_EXPLORER_DIR, overwrite = TRUE)
  file.copy(files, file.path(out, "explorer"), overwrite = TRUE)
  jsonlite::write_json(idx, file.path(CIS_EXPLORER_DIR, "index.json"), auto_unbox = TRUE, digits = NA, null = "null")
  log(sprintf("explorer cis: %d questions of %d barometers, kept in %s", length(idx), length(unique(table$study)), CIS_EXPLORER_DIR))
  idx
}
