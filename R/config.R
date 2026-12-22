# Addresses, settings and small helpers. Every setting can be overridden with
# an environment variable, so that the server can be configured from an MCP
# client's JSON configuration block. Adapted from cis-mcp (Jordi Muñoz).

# Names used inside survey's formulas and subsets.
utils::globalVariables(c(".g", ".keep"))

CENTRA_HOST <- "www.centrodeestudiosandaluces.es"
ZENODO_HOST <- "zenodo.org"
CENTRA_URL <- paste0("https://", CENTRA_HOST)
ZENODO_API <- paste0("https://", ZENODO_HOST, "/api")

# The CENTRA's communities on Zenodo: all its research data, and the Barómetro.
ZENODO_COMMUNITIES <- c("fcentra", "fcentrabar")

# Pages of the CENTRA website that list its studies.
BAROMETER_LIST_PATH <- "barometro"
SURVEY_CATEGORIES <- c(
  electorales = "Electorales",
  "identidad-andaluza" = "Identidad de Andaluc\u00eda",
  "tendencias-sociales" = "Tendencias sociales"
)

# Where the website really keeps the files its pages link to. The links on the
# pages (encuestas/descargar/41/documento/238/file.pdf) answer with the study's
# page, not the file.
static_document_url <- function(section, file) {
  paste0(CENTRA_URL, "/contenido/datos/", section, "/documentos/", utils::URLencode(file, reserved = TRUE))
}

setting <- function(name, default) {
  value <- Sys.getenv(name)
  if (!nzchar(value)) {
    return(default)
  }
  if (is.numeric(default)) as.numeric(value) else value
}

# On Windows R's "~" is Documents; the cache lives in the user profile, out of
# folders that are synchronised to the cloud.
cache_dir <- function() {
  dir <- setting("CENTRA_MCP_CACHE_DIR", "")
  if (nzchar(dir)) {
    return(path.expand(dir))
  }
  base <- setting("XDG_CACHE_HOME", "")
  if (!nzchar(base)) {
    home <- if (.Platform$OS.type == "windows") Sys.getenv("USERPROFILE") else path.expand("~")
    base <- file.path(home, ".cache")
  }
  file.path(base, "centra-mcp")
}

http_timeout <- function() setting("CENTRA_MCP_HTTP_TIMEOUT", 60)
download_timeout <- function() setting("CENTRA_MCP_DOWNLOAD_TIMEOUT", 300)
max_download_bytes <- function() setting("CENTRA_MCP_MAX_DOWNLOAD_MB", 200) * 1024^2
max_datasets <- function() max(1L, as.integer(setting("CENTRA_MCP_MAX_DATASETS", 6)))
# The catalogue is checked for new studies once a day.
catalogue_refresh <- function() setting("CENTRA_MCP_CATALOGUE_REFRESH", 86400)

# The catalogue and the index of questions built weekly by the catalogue
# workflow of the GitHub repository (see published.R); "none" turns them off.
RELEASE_URL <- "https://github.com/aloport/centra-mcp/releases/download/catalogue/"
catalogue_url <- function() setting("CENTRA_MCP_CATALOGUE_URL", paste0(RELEASE_URL, "catalogue.json.gz"))
questions_url <- function() setting("CENTRA_MCP_QUESTIONS_URL", paste0(RELEASE_URL, "questions.json.gz"))

# -------------------------------------------------------------------- helpers

`%||%` <- function(a, b) if (is.null(a)) b else a

# Errors the assistant can act on: the message says what to do next.
blocked <- function(fmt, ...) {
  msg <- paste0("BLOCKED: ", sprintf(fmt, ...))
  stop(structure(class = c("centra_blocked", "error", "condition"), list(message = msg, call = NULL)))
}

# trimws() is slow on long texts; PCRE is not.
trim <- function(x) gsub("^\\s+|\\s+$", "", x, perl = TRUE)

# Lower case without accents, one character for one character.
normalise_text_keep_length <- function(x) {
  chartr(
    paste0(
      "\u00e0\u00e1\u00e2\u00e4\u00e8\u00e9\u00ea\u00eb",
      "\u00ec\u00ed\u00ee\u00ef\u00f2\u00f3\u00f4\u00f6\u00f9\u00fa\u00fb\u00fc\u00e7\u00f1\u00b7\u2019"
    ),
    "aaaaeeeeiiiioooouuuucn.'", tolower(enc2utf8(as.character(x)))
  )
}

normalise_text <- function(x) trim(normalise_text_keep_length(x))

# A study identifier as the catalogue knows it ("barometro-2026-06",
# "identidad-de-andalucia-2025", "zenodo-8207465"). Zenodo record numbers and
# DOIs are accepted too.
normalise_code <- function(code) resolve_study(code)$id

clean_limit <- function(limit, max = 100) {
  limit <- suppressWarnings(as.integer(limit))
  if (length(limit) != 1 || is.na(limit)) blocked("limit must be a number.")
  min(max(1L, limit), max)
}
