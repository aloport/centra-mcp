# The CIS barometers in the panel: the respondents living in Andalusia
# (CCAA = 1) in the CIS's monthly barometers, weighted with the CIS's regional
# weight (PESOCCAA), estimated with the same functions as the CENTRA's waves.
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
    url = paste0("https://www.cis.es/es/estudios"), n = vapply(st, function(s) as.integer(s$n), 0L), weight = "PESOCCAA",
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

# The Andalusian respondents, with the regional weight; no strata.
cis_sample <- function(ds) {
  ns <- asNamespace("centramcp")
  cc <- ns$codes_of(ns$ds_col(ds, "CCAA"))
  w <- if ("PESOCCAA" %in% ds$variables) as.numeric(ns$codes_of(ns$ds_col(ds, "PESOCCAA"))) else rep(1, ds$n_rows)
  frame <- !is.na(cc) & cc == 1 & !is.na(w) & w >= 0
  list(w = ifelse(frame, w, 0), frame = frame, strata = NULL, weight = "PESOCCAA")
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
