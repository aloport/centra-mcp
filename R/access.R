# Finding, downloading and loading microdata.
#
# The CENTRA publishes its microdata openly: the Barómetro and some studies on
# Zenodo, the electoral and identity studies on its own website. No
# registration is needed. The SPSS file is used when there is one, since only
# it has the labels and the missing values; a CSV is the fallback.
#
# The website answers a missing file with its own home page and status 200, so
# a download counts only if it starts the way an SPSS file does.

study_dir <- function(id) file.path(cache_dir(), "microdata", id)

# The file to use: SPSS first, then CSV, and Zenodo before the website when
# both have it.
choose_microdata <- function(record) {
  files <- c(record$microdata %||% list(), record$mirrors %||% list())
  usable <- Filter(function(f) f$format %in% c("sav", "zsav", "csv"), files)
  if (!isTRUE(record$has_microdata)) usable <- list()
  if (!length(usable)) {
    other <- vapply(files, `[[`, "", "name")
    blocked(
      "The CENTRA publishes no usable microdata for %s (%s).%s Its documents can be read with centra_read_document.",
      record$id, record$title,
      if (length(other)) paste0(" Files it has: ", paste(other, collapse = ", "), ".") else ""
    )
  }
  # Only the best format is tried: a CSV has no labels or missing values, and
  # must not stand in for an SPSS file that failed to download.
  best <- if (any(vapply(usable, function(f) f$format %in% c("sav", "zsav"), logical(1)))) c("sav", "zsav") else "csv"
  usable <- Filter(function(f) f$format %in% best, usable)
  rank <- vapply(usable, function(f) match(f$format, c("sav", "zsav", "csv")) * 10 + (f$source != "Zenodo"), numeric(1))
  usable[order(rank)]
}

looks_like <- function(path, format) {
  if (!file.exists(path) || file.size(path) < 100) {
    return(FALSE)
  }
  head <- readBin(path, "raw", 4)
  if (format %in% c("sav", "zsav")) {
    return(identical(rawToChar(head), "$FL2") || identical(rawToChar(head), "$FL3"))
  }
  bytes <- readBin(path, "raw", 200)
  !grepl("^\\s*<(!doctype|html)", tolower(rawToChar(bytes[bytes != 0])))
}

download_microdata <- function(record, file) {
  dir <- study_dir(record$id)
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  target <- file.path(dir, paste0("data.", file$format))
  tmp <- tempfile(pattern = ".part-", tmpdir = dir)
  on.exit(unlink(tmp), add = TRUE)
  # The direct address first, then the website's own download link.
  for (url in c(file$url, file$alt_url)) {
    result <- http_download(url, tmp)
    if (result$status == 200 && looks_like(tmp, file$format)) break
  }
  if (result$status != 200 || !looks_like(tmp, file$format)) {
    return(sprintf("%s (%s) did not return a %s file (HTTP %s)", file$name, file$source, toupper(file$format), result$status))
  }
  if (!file.rename(tmp, target)) stop("Could not save the microdata in the cache.", call. = FALSE)
  meta <- list(
    id = record$id, title = record$title, file = file$name, format = file$format, source = file$source, url = file$url,
    downloaded_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z")
  )
  writeLines(enc2utf8(as.character(jsonlite::toJSON(meta, auto_unbox = TRUE, pretty = TRUE))), file.path(dir, "meta.json"), useBytes = TRUE)
  NULL
}

read_meta <- function(id) {
  tryCatch(jsonlite::fromJSON(file.path(study_dir(id), "meta.json")), error = function(e) NULL, warning = function(w) NULL)
}

# The study's file in the cache, downloaded if it is not there yet.
locate_microdata <- function(record) {
  files <- choose_microdata(record)
  meta <- read_meta(record$id)
  if (!is.null(meta$format) && isTRUE(meta$url %in% vapply(files, `[[`, "", "url"))) {
    path <- file.path(study_dir(record$id), paste0("data.", meta$format))
    if (file.exists(path)) {
      return(list(path = path, meta = meta))
    }
  }
  problems <- character()
  for (file in files) {
    problem <- download_microdata(record, file)
    if (is.null(problem)) {
      meta <- read_meta(record$id)
      return(list(path = file.path(study_dir(record$id), paste0("data.", meta$format)), meta = meta))
    }
    problems <- c(problems, problem)
  }
  blocked(
    "Could not download the microdata of %s: %s. The file the CENTRA links to may be broken; the user can ask %s.",
    record$id, paste(problems, collapse = "; "), "investigacion@fundacioncentra.es"
  )
}

#' Load the microdata of a study of the CENTRA
#'
#' Downloads the file the first time, from Zenodo or the CENTRA website.
#'
#' @param code The study's id, such as `"barometro-2026-06"`.
#' @return A dataset for [svy_frequencies()] and the other estimates.
#' @export
load_study <- function(code) {
  record <- resolve_study(code)
  id <- record$id
  found <- locate_microdata(record)
  items <- .datasets$items
  cached <- items[[id]]
  if (!is.null(cached) && identical(cached$path, found$path) && identical(cached$mtime, file.mtime(found$path))) {
    .datasets$items <- c(items[id], items[setdiff(names(items), id)])
    return(cached)
  }
  ds <- read_microdata(found$path, found$meta$format, id, record$title, found$meta$url)
  ds$path <- found$path
  ds$record <- record
  ds$file_name <- found$meta$file
  ds$source <- found$meta$source
  add_design_strata(ds)
  index_path <- file.path(questions_dir(), paste0(id, ".json"))
  if (!file.exists(index_path) || file.mtime(index_path) < file.mtime(found$path)) {
    tryCatch(index_study(ds, record), error = function(e) NULL)
  }
  .datasets$items <- utils::head(c(stats::setNames(list(ds), id), items[setdiff(names(items), id)]), max_datasets())
  ds
}

# The studies whose microdata are in the cache.
downloaded_studies <- function() {
  dirs <- list.dirs(file.path(cache_dir(), "microdata"), recursive = FALSE, full.names = FALSE)
  Filter(Negate(is.null), lapply(dirs, function(id) {
    meta <- read_meta(id)
    if (!is.null(meta$file)) list(study = id, title = meta$title, file = meta$file, source = meta$source)
  }))
}
