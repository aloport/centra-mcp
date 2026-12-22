# The published catalogue, as in ceo-mcp (Jordi Muñoz).
#
# A GitHub workflow rebuilds the catalogue of studies and the index of
# questions every week and publishes them as assets of the "catalogue"
# release: gzip-compressed JSON (never RDS, which can carry code), each with a
# sha256sum-style checksum next to it. A server uses them on first use instead
# of reading some fifty pages and downloading sixty files. A file is used only
# if it matches its checksum, and is checked for a new version at most once a
# day. A failure is remembered for an hour, so that searches do not wait on the
# network each time. "none" in CENTRA_MCP_CATALOGUE_URL or
# CENTRA_MCP_QUESTIONS_URL turns them off.

CATALOGUE_EXPORT_FORMAT <- "centra-mcp-catalogue/1"
QUESTIONS_EXPORT_FORMAT <- "centra-mcp-questions/1"
EXPORT_SOURCE <- paste(
  "Built with the centramcp package from the Zenodo communities fcentra and fcentrabar and the website of the",
  "Fundaci\u00f3n Centro de Estudios Andaluces (CENTRA). Labels come from the SPSS files; the wording of the questions",
  "was copied from the CENTRA's questionnaires and checked word for word."
)

.published <- new.env(parent = emptyenv())

write_gz_json <- function(doc, path) {
  json <- enc2utf8(as.character(jsonlite::toJSON(doc, auto_unbox = TRUE, null = "null", digits = NA)))
  dir.create(dirname(path), recursive = TRUE, showWarnings = FALSE)
  tmp <- tempfile(pattern = ".export-", tmpdir = dirname(path))
  on.exit(unlink(tmp), add = TRUE)
  con <- gzfile(tmp, "wb")
  writeLines(json, con, useBytes = TRUE)
  close(con)
  if (!file.rename(tmp, path)) stop("Could not write ", path, call. = FALSE)
  # Binary mode keeps a bare newline on every platform, as sha256sum -c expects.
  con <- file(paste0(path, ".sha256"), "wb")
  writeLines(paste0(digest::digest(file = path, algo = "sha256"), "  ", basename(path)), con)
  close(con)
  invisible(path)
}

# Write catalogue.json.gz and questions.json.gz, with their checksums, to `dir`.
export_published <- function(dir) {
  cat_ <- read_catalogue_file()
  if (is.null(cat_)) blocked("No catalogue to export. Run centramcp::update_catalogue() first.")
  built_at <- format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
  write_gz_json(c(list(format = CATALOGUE_EXPORT_FORMAT, source = EXPORT_SOURCE), cat_), file.path(dir, "catalogue.json.gz"))
  files <- list.files(questions_dir(), pattern = "[.]json$", full.names = TRUE)
  studies <- Filter(Negate(is.null), lapply(files, function(f) tryCatch(jsonlite::fromJSON(f, simplifyVector = FALSE), error = function(e) NULL)))
  studies <- studies[order(vapply(studies, function(s) s$id, ""))]
  n_labels <- sum(vapply(studies, function(s) length(s$variables), integer(1)))
  write_gz_json(list(
    format = QUESTIONS_EXPORT_FORMAT, built_at = built_at, source = EXPORT_SOURCE,
    n_studies = length(studies), n_labels = n_labels, studies = studies
  ), file.path(dir, "questions.json.gz"))
  invisible(list(studies = length(cat_$studies), indexed = length(studies), labels = n_labels))
}

published_dir <- function() file.path(cache_dir(), "published")

# Download a published file and its checksum; the path of the verified copy.
verified_download <- function(url) {
  dir.create(published_dir(), recursive = TRUE, showWarnings = FALSE)
  path <- file.path(published_dir(), basename(url))
  sums_path <- paste0(path, ".sha256")
  fresh <- file.exists(sums_path) && as.numeric(difftime(Sys.time(), file.mtime(sums_path), units = "secs")) < catalogue_refresh()
  if (!fresh) {
    tmp_sums <- tempfile(tmpdir = published_dir())
    on.exit(unlink(tmp_sums), add = TRUE)
    status <- http_download(paste0(url, ".sha256"), tmp_sums)$status
    if (status != 200) stop("HTTP ", status, " for the checksum", call. = FALSE)
    file.rename(tmp_sums, sums_path)
  }
  expected <- tolower(sub("[[:space:]].*$", "", readLines(sums_path, n = 1, warn = FALSE)))
  if (!grepl("^[0-9a-f]{64}$", expected)) stop("The checksum file is malformed.", call. = FALSE)
  matches <- function() file.exists(path) && identical(digest::digest(file = path, algo = "sha256"), expected)
  if (!matches()) {
    unlink(path)
    tmp_file <- tempfile(tmpdir = published_dir())
    on.exit(unlink(tmp_file), add = TRUE)
    status <- http_download(url, tmp_file)$status
    if (status != 200) stop("HTTP ", status, call. = FALSE)
    file.rename(tmp_file, path)
    if (!matches()) {
      unlink(path)
      stop("The downloaded file does not match its checksum.", call. = FALSE)
    }
  }
  path
}

# A published document, or NULL when it is turned off or cannot be had.
published_doc <- function(url, format) {
  if (!nzchar(url) || identical(tolower(url), "none")) {
    return(NULL)
  }
  failed <- .published$failed[[url]]
  if (!is.null(failed) && Sys.time() < failed) {
    return(NULL)
  }
  doc <- tryCatch(
    {
      path <- verified_download(url)
      d <- jsonlite::parse_gzjson_raw(readBin(path, "raw", file.size(path)), simplifyVector = FALSE)
      if (!identical(d$format, format)) stop("unsupported format ", d$format %||% "none", call. = FALSE)
      d
    },
    error = function(e) {
      .published$failed[[url]] <- Sys.time() + 3600
      .published$error[[url]] <- conditionMessage(e)
      NULL
    }
  )
  doc
}

published_catalogue <- function() {
  doc <- published_doc(catalogue_url(), CATALOGUE_EXPORT_FORMAT)
  if (!is.null(doc) && identical(as.integer(doc$version), CATALOGUE_VERSION)) doc
}

# The published questions, as the rows of question_table().
published_question_rows <- function() {
  key <- questions_url()
  if (!is.null(.published$questions) && identical(.published$questions_url, key) &&
    as.numeric(difftime(Sys.time(), .published$questions_at, units = "secs")) < catalogue_refresh()) {
    return(.published$questions)
  }
  doc <- published_doc(key, QUESTIONS_EXPORT_FORMAT)
  # Without the published index (turned off, not yet published, offline) the
  # local one is used alone.
  rows <- if (!is.null(doc)) do.call(rbind, Filter(Negate(is.null), lapply(doc$studies, question_rows)))
  .published$questions <- rows
  .published$questions_url <- key
  .published$questions_at <- Sys.time()
  .published$questions_built <- doc$built_at
  rows
}
