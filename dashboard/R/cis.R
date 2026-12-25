# The CIS studies in the panel (barometers since 1979 and the Andalusian
# studies): the respondents living in Andalusia (CCAA = 1, or the Andalusian
# provinces in the older files), weighted with the CIS's regional weight
# (PESOCCAA) where the file has it, else its national weight (PESO), else none;
# estimated with the same functions as the CENTRA's waves.
#
# The CIS's microdata are read only where they are on the builder's computer
# (the cismcp data folder, CIS_MCP_DATA_DIR). Every estimate is kept in
# dashboard/cis/cache/<study>.json, and a build without the files (the
# workflow on GitHub) takes the estimates from there: the repository holds
# estimates, never microdata.
CIS_DIR <- file.path("dashboard", "cis")
CIS_CACHE <- file.path(CIS_DIR, "cache")

is_cis <- function(study) startsWith(study, "cis-")

cis_studies <- function() {
  f <- file.path(CIS_DIR, "estudios.json")
  if (!file.exists(f)) return(list())
  jsonlite::read_json(f, simplifyVector = FALSE)$studies
}

# One row per CIS barometer, with the columns of the CENTRA's waves.
cis_waves <- function() {
  st <- cis_studies()
  if (!length(st)) return(NULL)
  data.frame(
    id = vapply(st, `[[`, "", "id"), series = "cis", label = vapply(st, `[[`, "", "label"), firm = "CIS",
    start = vapply(st, `[[`, "", "start"), end = vapply(st, `[[`, "", "end"), doi = NA_character_, report_doi = NA_character_,
    url = paste0("https://www.cis.es/es/estudios"), n = vapply(st, function(s) as.integer(s$n), 0L),
    # The weight the estimates use (cis_sample): gen_specs_hist.py writes it for
    # the older studies, null when the file has none and the study goes
    # unweighted; the barometers since July 2023 (gen_specs.py) all bring PESOCCAA.
    weight = vapply(st, function(s) if ("weight" %in% names(s)) s$weight %||% NA_character_ else "PESOCCAA", ""),
    # An Andalusian study of the CIS (pre- and post-electoral, regional barometers) by its title.
    title = vapply(st, function(s) s$title %||% NA_character_, ""),
    stringsAsFactors = FALSE
  )
}

cis_load <- function(study) {
  if (!requireNamespace("cismcp", quietly = TRUE)) return(NULL)
  if (!nzchar(Sys.getenv("CIS_MCP_DATA_DIR"))) {
    local <- path.expand("~/mcp-servers/cis-data")
    if (dir.exists(local)) Sys.setenv(CIS_MCP_DATA_DIR = local)
  }
  tryCatch(asNamespace("cismcp")$load_study(sub("^cis-", "", study)), error = function(e) NULL)
}

# The Andalusian respondents (CCAA = 1, or the Andalusian provinces in the
# older files without it), with the regional weight, or the file's weight when
# it has no regional one; no strata.
cis_sample <- function(ds) {
  ns <- asNamespace("centramcp")
  and <- if ("CCAA" %in% ds$variables) { cc <- ns$codes_of(ns$ds_col(ds, "CCAA")); !is.na(cc) & cc == 1 }
    else if ("PROV" %in% ds$variables) ns$codes_of(ns$ds_col(ds, "PROV")) %in% c(4, 11, 14, 18, 21, 23, 29, 41) else rep(FALSE, ds$n_rows)
  wv <- intersect(c("PESOCCAA", "PESO"), ds$variables)
  w <- if (length(wv)) as.numeric(ns$codes_of(ns$ds_col(ds, wv[1]))) else rep(1, ds$n_rows)
  frame <- and & !is.na(w) & w >= 0
  list(w = ifelse(frame, w, 0), frame = frame, strata = NULL, weight = if (length(wv)) wv[1] else "ninguna")
}

# The rest of Spain, to set Andalusia against: everyone else in the file, with
# the national weight (PESO), which makes the file add up for Spain.
cis_sample_resto <- function(ds) {
  ns <- asNamespace("centramcp")
  and <- cis_sample(ds)$frame
  wv <- intersect(c("PESO", "PONDERA", "PESOCCAA"), ds$variables)
  w <- if (length(wv)) as.numeric(ns$codes_of(ns$ds_col(ds, wv[1]))) else rep(1, ds$n_rows)
  has_region <- any(c("CCAA", "PROV") %in% ds$variables)
  frame <- has_region & !and & !is.na(w) & w >= 0
  list(w = ifelse(frame, w, 0), frame = frame, strata = NULL, weight = if (length(wv)) wv[1] else "ninguna")
}

# The cache: one file per study, with the estimate of every indicator and series.
cis_cache_env <- new.env()
cis_cache_read <- function(study) {
  if (!is.null(cis_cache_env[[study]])) return(cis_cache_env[[study]])
  f <- file.path(CIS_CACHE, paste0(study, ".json"))
  x <- if (file.exists(f)) jsonlite::read_json(f, simplifyVector = FALSE) else list()
  # Numbers come back as lists: the estimates are vectors, also those of each
  # group (province, sex, age...).
  fix <- function(e) {
    if (is.null(e)) return(NULL)
    for (k in c("v", "raw", "m")) if (!is.null(e[[k]])) e[[k]] <- lapply(e[[k]], function(z) as.numeric(unlist(z)))
    if (!is.null(e$by)) e$by <- lapply(e$by, function(g) lapply(g, fix))
    if (!is.null(e$resto)) e$resto$v <- lapply(e$resto$v, function(z) as.numeric(unlist(z)))
    e
  }
  x$estimates <- lapply(x$estimates %||% list(), function(ind) lapply(ind, fix))
  cis_cache_env[[study]] <- x
  x
}
cis_cache_get <- function(study, ind_id, series_key) cis_cache_read(study)$estimates[[ind_id]][[series_key]]
cis_cache_put <- function(study, ind_id, series_key, est) {
  x <- cis_cache_read(study)
  x$study <- study
  # Older studies keep no profile cells: the profiles read only the last waves.
  if (as.integer(sub("^cis-", "", study)) < 3413 && !is.null(est$by)) est$by <- est$by[setdiff(names(est$by), PROFILE_ONLY)]
  x$estimates[[ind_id]][[series_key]] <- est
  x$dirty <- TRUE
  cis_cache_env[[study]] <- x
}
cis_cache_write <- function(log) {
  dir.create(CIS_CACHE, recursive = TRUE, showWarnings = FALSE)
  n <- 0
  for (study in ls(cis_cache_env)) {
    x <- cis_cache_env[[study]]
    if (!isTRUE(x$dirty)) next
    x$dirty <- NULL
    jsonlite::write_json(x, file.path(CIS_CACHE, paste0(study, ".json")), auto_unbox = TRUE, digits = NA, null = "null")
    n <- n + 1
  }
  if (n) log(sprintf("cis: estimates of %d barometers written to %s", n, CIS_CACHE))
}
