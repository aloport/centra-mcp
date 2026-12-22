# The catalogue of the CENTRA's studies.
#
# The CENTRA has no catalogue API. Its studies are described in two places,
# and the catalogue joins them:
#
# * Zenodo, communities "fcentra" and "fcentrabar": every Barómetro Andaluz
#   since June 2019 and some other studies, with the microdata (.sav, .csv,
#   .xlsx), the record layout ("Diseño de registro"), a README, the fieldwork
#   dates, keywords, licence and DOI.
# * The CENTRA website: a page for each Barómetro and for each study of the
#   series Electorales, Identidad de Andalucía and Tendencias sociales, with
#   the technical details (fieldwork period, sample, universe, sampling design,
#   sampling error, fieldwork firm, cost), a summary, the blocks of the
#   questionnaire and the documents (PDF). Electoral and identity studies keep
#   their microdata there, not on Zenodo.
#
# A page and a Zenodo record are the same study when the page cites the
# record's DOI or, for the Barómetro, when they have the same year and month.
#
# The catalogue is kept in the cache and refreshed once a day: the lists are
# read again, and only the pages of studies not yet known are fetched. A copy
# built with the package (inst/extdata/catalogue.json) is used until then, so
# the first search does not wait for some fifty pages.

# 2: a second download address for the files on the website.
CATALOGUE_VERSION <- 2L

MONTHS <- c(
  enero = 1, febrero = 2, marzo = 3, abril = 4, mayo = 5, junio = 6, julio = 7, agosto = 8,
  septiembre = 9, setiembre = 9, octubre = 10, noviembre = 11, diciembre = 12
)
MONTH_PATTERN <- paste(names(MONTHS), collapse = "|")

SERIES <- c(
  barometro = "Bar\u00f3metro Andaluz",
  electorales = "Electorales",
  identidad = "Identidad de Andaluc\u00eda",
  tendencias = "Tendencias sociales",
  otros = "Otros datos de investigaci\u00f3n (Zenodo)"
)

.catalogue <- new.env(parent = emptyenv())

catalogue_path <- function() file.path(cache_dir(), "catalogue.json")

# ------------------------------------------------------------------ the pages

# Lines of text of an HTML fragment (see html_lines in documents.R).
page_lines <- function(html) {
  html <- gsub("(?is)<(script|style)\\b.*?</\\1>", " ", html, perl = TRUE)
  html_lines(html)
}

strip_tags <- function(x) {
  x <- gsub("<[^>]+>", " ", x, perl = TRUE)
  x <- xml2::xml_text(xml2::read_html(charToRaw(enc2utf8(paste0("<p>", x, "</p>"))), encoding = "UTF-8"))
  trim(gsub("\\s+", " ", x, perl = TRUE))
}

slugify <- function(x) {
  x <- normalise_text(x)
  x <- gsub("[^a-z0-9]+", "-", x, perl = TRUE)
  gsub("^-+|-+$", "", x, perl = TRUE)
}

# Labels of the technical details on a study's page, and the field each fills.
FIELD_LABELS <- c(
  "referencia" = "reference",
  "periodo de realizacion" = "fieldwork_text",
  "muestra" = "sample_size_text",
  "metodologia" = "methodology",
  "direccion cientifica" = "scientific_direction",
  "visado colegial" = "professional_endorsement",
  "ambito" = "scope",
  "universo" = "universe",
  "diseno muestral" = "sample_design",
  "distribucion de la muestra" = "sample_distribution",
  "procedimiento de muestreo" = "sampling_procedure",
  "error muestral" = "sampling_error",
  "trabajo de campo" = "fieldwork_firm",
  "importe (iva incluido)" = "cost",
  "resumen" = "summary",
  "como citar" = "citation"
)

# Inline tags, removed without a space: some summaries are split into spans in
# the middle of words ("E", "s", "te estudio").
drop_inline_tags <- function(html) gsub("(?i)</?(span|strong|em|b|i|u|font|sup|sub)\\b[^>]*>", "", html, perl = TRUE)

# The technical details of a study. Each label is a span of class
# "d-block border-bottom" followed by its value.
parse_fields <- function(html) {
  parts <- strsplit(html, "<span[^>]*class=\"d-block border-bottom[^\"]*\"[^>]*>", perl = TRUE)[[1]][-1]
  out <- list()
  for (part in parts) {
    label <- normalise_text(strip_tags(sub("(?s)</span>.*$", "", part, perl = TRUE)))
    field <- FIELD_LABELS[label]
    if (is.na(field)) next
    value <- sub("(?s)^.*?</span>", "", part, perl = TRUE)
    # The value ends where the documents start.
    value <- sub("(?is)<(ul|div|a|h5)\\b[^>]*(nav-tabs|nav-link|tab-content|tab-pane|documentos-tab|file-document).*$", "", value, perl = TRUE)
    lines <- html_lines(drop_inline_tags(value))
    lines <- lines[nzchar(lines) & !grepl("^\\.ajustar-imagenes", lines)]
    if (!length(lines)) next
    out[[field]] <- paste(lines, collapse = if (field %in% c("summary", "citation")) " " else "\n")
  }
  out
}

# "- Bloque I. Personal" lines after "Contenidos principales".
parse_contents <- function(lines) {
  at <- grep("^contenidos principales", normalise_text(lines))
  if (!length(at)) {
    return(NULL)
  }
  after <- lines[(at[1] + 1):min(length(lines), at[1] + 30)]
  items <- after[grepl("^-\\s*", after)]
  if (length(items)) trim(sub("^-\\s*", "", items))
}

# The documents a block links to. Links go through
# "<section>/descargar/<study>/documento/<n>/<file>", which the server
# answers with the page; the file is at its static address.
parse_documents <- function(html) {
  pattern <- "(?is)<a\\b[^>]*href=\"((?:https://www\\.centrodeestudiosandaluces\\.es/)?([a-z]+)/descargar/([0-9]+)/documento/([0-9]+)/([^\"]+))\"[^>]*>(.*?)</a>"
  hits <- regmatches(html, gregexpr(pattern, html, perl = TRUE))[[1]]
  docs <- lapply(hits, function(h) {
    m <- regmatches(h, regexec(pattern, h, perl = TRUE))[[1]]
    file <- utils::URLdecode(m[6])
    title <- strip_tags(m[7])
    list(
      name = file, title = if (nzchar(title)) title else file, centra_study = m[4], section = m[3],
      url = static_document_url(m[3], file), source = "CENTRA",
      # The website's own download link: it serves files kept outside the
      # documentos folder (the identity questionnaires of 2021 and 2022).
      alt_url = paste0(CENTRA_URL, "/", m[3], "/descargando/", m[5], "/documento")
    )
  })
  docs <- docs[!duplicated(vapply(docs, `[[`, "", "url"))]
  lapply(docs, function(d) c(d, list(type = document_type(d$name, d$title), format = document_format(d$url))))
}

# Other links: the Zenodo record, the DOI of the report, the press release.
parse_links <- function(html) {
  zenodo <- regmatches(html, regexpr("zenodo\\.([0-9]{5,})", html, perl = TRUE))
  report <- regmatches(html, regexpr("10\\.54790/[A-Za-z0-9._/-]+", html, perl = TRUE))
  press <- regmatches(html, regexpr("https://www\\.centrodeestudiosandaluces\\.es/noticias/[a-z0-9-]+", html, perl = TRUE))
  list(
    zenodo_id = if (length(zenodo)) sub("zenodo\\.", "", zenodo),
    report_doi = if (length(report)) report,
    press_release = if (length(press)) press
  )
}

# Fieldwork dates from "Del 27 de marzo al 16 de abril de 2026", "Del 11 al
# 25 de septiembre de 2026", "Del 21 al 28 de octubre y del 5 y 11 de
# noviembre de 2026" or "Junio 2019": each day takes the next month named, and
# the year is the last one named, or the one before for days in a later month
# than the end (December to January).
parse_period <- function(text) {
  if (is.null(text) || !nzchar(text)) {
    return(list())
  }
  t <- normalise_text(text)
  years <- as.integer(regmatches(t, gregexpr("(19|20)[0-9]{2}", t))[[1]])
  if (!length(years)) {
    return(list())
  }
  year <- years[length(years)]
  tokens <- regmatches(t, gregexpr(paste0("\\b(", MONTH_PATTERN, ")\\b|\\b[0-9]{1,4}\\b"), t, perl = TRUE))[[1]]
  pending <- integer()
  days <- list()
  for (tok in tokens) {
    if (tok %in% names(MONTHS)) {
      for (d in pending) days[[length(days) + 1]] <- c(MONTHS[[tok]], d)
      pending <- integer()
    } else if (nchar(tok) <= 2) {
      pending <- c(pending, as.integer(tok))
    }
  }
  date <- function(y, m, d) tryCatch(format(as.Date(sprintf("%04d-%02d-%02d", y, m, d))), error = function(e) NULL)
  if (length(days)) {
    months <- vapply(days, `[`, numeric(1), 1)
    last <- months[length(months)]
    with_year <- lapply(days, function(md) c(if (md[1] > last) year - 1L else year, md))
    stamp <- vapply(with_year, function(x) x[1] * 10000 + x[2] * 100 + x[3], numeric(1))
    s <- with_year[[which.min(stamp)]]
    e <- with_year[[which.max(stamp)]]
    return(compact_list(list(start = date(s[1], s[2], s[3]), end = date(e[1], e[2], e[3]))))
  }
  month <- regmatches(t, regexpr(MONTH_PATTERN, t, perl = TRUE))
  if (length(month)) {
    return(list(start = date(year, MONTHS[[month]], 1), month_only = TRUE))
  }
  list()
}

compact_list <- function(x) x[!vapply(x, is.null, logical(1))]

# Year and month of a Barómetro, from its title: "Barómetro Andaluz de junio
# de 2026", "Barómetro Andaluz de Septiembre 2022".
barometer_month <- function(title) {
  t <- normalise_text(title)
  m <- regmatches(t, regexec(paste0("(", MONTH_PATTERN, ")\\s+(?:de\\s+)?((19|20)[0-9]{2})"), t, perl = TRUE))[[1]]
  if (length(m) >= 3) sprintf("%s-%02d", m[3], MONTHS[[m[2]]])
}

is_barometer_title <- function(title) grepl("^barometro andaluz", normalise_text(title))

# The block of a study inside a page: from its title to the next list or the
# end of the content.
study_block <- function(html) {
  start <- regexpr("(?i)<h1[^>]*class=\"corchete[^\"]*\"[^>]*>", html, perl = TRUE)
  if (start < 0) {
    return(html)
  }
  rest <- substring(html, start)
  end <- regexpr("(?i)(Encuestas Anteriores|Todos los bar\u00f3metros|Calendario de actividades)", rest, perl = TRUE)
  if (end > 0) substring(rest, 1, end) else rest
}

# A study's page, or the block of the newest study on a list page.
parse_study_html <- function(html, url, series) {
  titles <- regmatches(html, gregexpr("(?is)<h1[^>]*>.*?</h1>", html, perl = TRUE))[[1]]
  titles <- vapply(titles, strip_tags, "", USE.NAMES = FALSE)
  # The first h1 of a list page is the name of the list.
  title <- titles[length(titles)]
  lines <- page_lines(drop_inline_tags(html))
  fields <- parse_fields(html)
  date_line <- regmatches(html, gregexpr("(?is)<h4[^>]*class=\"mb-2\"[^>]*>.*?</h4>", html, perl = TRUE))[[1]]
  date_line <- date_line[length(date_line)]
  documents <- parse_documents(html)
  centra_ids <- unique(vapply(documents, `[[`, "", "centra_study"))
  tab <- regmatches(html, regexpr("documentos-tab-([0-9]+)", html, perl = TRUE))
  c(
    list(
      title = title, series = series, web_url = url,
      centra_study = if (length(centra_ids)) centra_ids[1] else if (length(tab)) sub("documentos-tab-", "", tab),
      published = if (length(date_line)) strip_tags(date_line),
      contents = parse_contents(lines),
      documents = documents
    ),
    fields,
    parse_links(html)
  )
}

# The slugs of the studies a list page links to.
listed_slugs <- function(html, section) {
  links <- regmatches(html, gregexpr(paste0("href=\"(?:", CENTRA_URL, "/)?", section, "/([a-z0-9-]+)\""), html, perl = TRUE))[[1]]
  slugs <- unique(sub(paste0("^.*", section, "/([a-z0-9-]+)\"$"), "\\1", links))
  setdiff(slugs, c("cat", "page", "descargar", "rss"))
}

fetch_page <- function(path) {
  url <- paste0(CENTRA_URL, "/", path)
  page <- http_get_page(url)
  # Unknown addresses answer with the home page, sometimes with status 200.
  ok <- page$status == 200 && grepl("corchete", page$text, fixed = TRUE)
  if (ok) page$text
}

# Pages of a list: barometro, barometro/page/2, ...
list_pages <- function(first_path) {
  out <- list()
  path <- first_path
  for (k in 1:20) {
    html <- fetch_page(path)
    if (is.null(html)) break
    out[[length(out) + 1]] <- html
    nxt <- paste0(first_path, "/page/", k + 1)
    if (!grepl(paste0("href=\"(", CENTRA_URL, "/)?", nxt, "\""), html, perl = TRUE)) break
    path <- nxt
  }
  out
}

# Every study on the website: list pages give the slugs, and the newest study
# of each list is described on the list itself. `known` are pages already
# parsed, which are not fetched again.
read_website <- function(known = list()) {
  studies <- list()
  sections <- c(list(list(path = BAROMETER_LIST_PATH, section = "barometro", series = "barometro")), lapply(names(SURVEY_CATEGORIES), function(cat) {
    list(path = paste0("encuestas/cat/", cat), section = "encuestas", series = switch(cat,
      electorales = "electorales", "identidad-andaluza" = "identidad", "tendencias-sociales" = "tendencias"
    ))
  }))
  for (s in sections) {
    pages <- list_pages(s$path)
    if (!length(pages)) next
    # The newest study, described on the first page of the list.
    featured <- parse_study_html(study_block(pages[[1]]), paste0(CENTRA_URL, "/", s$path), s$series)
    if (nzchar(featured$title %||% "")) studies[[length(studies) + 1]] <- c(featured, list(slug = NULL, section = s$section))
    slugs <- unique(unlist(lapply(pages, listed_slugs, section = s$section)))
    for (slug in slugs) {
      url <- paste0(CENTRA_URL, "/", s$section, "/", slug)
      record <- known[[url]]
      if (is.null(record)) {
        html <- tryCatch(fetch_page(paste0(s$section, "/", slug)), error = function(e) NULL)
        if (is.null(html)) next
        record <- parse_study_html(study_block(html), url, s$series)
      }
      studies[[length(studies) + 1]] <- c(record[setdiff(names(record), c("slug", "section"))], list(slug = slug, section = s$section))
    }
  }
  # A featured study that also has its own page is the same study. The
  # CENTRA numbers its studies within each section: Barómetro 44 and survey 44
  # are different studies.
  key <- function(x) paste(x$section, x$centra_study)
  page_ids <- unlist(lapply(studies, function(x) if (!is.null(x$slug) && !is.null(x$centra_study)) key(x)))
  keep <- vapply(studies, function(x) !is.null(x$slug) || is.null(x$centra_study) || !key(x) %in% page_ids, logical(1))
  studies[keep]
}

# ------------------------------------------------------------------- Zenodo

zenodo_records <- function() {
  records <- list()
  for (community in ZENODO_COMMUNITIES) {
    for (page in 1:20) {
      res <- http_get_json(
        paste0(ZENODO_API, "/communities/", community, "/records"),
        list(size = 25, page = page, sort = "newest")
      )
      hits <- res$hits$hits
      if (!length(hits)) break
      for (h in hits) records[[as.character(h$id)]] <- h
      if (page * 25 >= (res$hits$total %||% 0)) break
    }
  }
  unname(records)
}

zenodo_text <- function(html) {
  if (is.null(html) || !nzchar(html)) {
    return(NULL)
  }
  lines <- html_lines(html)
  paste(lines[nzchar(lines)], collapse = "\n")
}

parse_zenodo <- function(h) {
  m <- h$metadata
  collected <- Filter(function(d) identical(d$type, "collected"), m$dates %||% list())
  files <- lapply(h$files %||% list(), function(f) {
    list(name = f$key, size = f$size, url = f$links$self, source = "Zenodo")
  })
  cited_by <- Filter(function(r) identical(r$relation, "isCitedBy") && identical(r$scheme, "doi"), m$related_identifiers %||% list())
  description <- zenodo_text(m$description)
  list(
    zenodo_id = as.character(h$id),
    doi = h$doi %||% m$doi,
    zenodo_url = paste0("https://", ZENODO_HOST, "/records/", h$id),
    zenodo_title = trim(m$title %||% ""),
    zenodo_published = m$publication_date,
    fieldwork_start = if (length(collected)) trim(collected[[1]]$start %||% ""),
    fieldwork_end = if (length(collected)) trim(collected[[1]]$end %||% ""),
    keywords = unlist(m$keywords),
    license = m$license$id,
    description = description,
    report_doi = if (length(cited_by)) cited_by[[1]]$identifier,
    files = files,
    communities = vapply(m$communities %||% list(), function(c) c$id %||% "", "")
  )
}

# ------------------------------------------------------------- the catalogue

DATA_FORMATS <- c("sav", "zsav", "csv", "xlsx", "xls", "dta", "mdb")

file_format <- function(name) tolower(tools::file_ext(sub("[?#].*$", "", name)))

# The microdata among a study's files, the SPSS file first.
microdata_files <- function(files) {
  data <- Filter(function(f) {
    fmt <- file_format(f$name)
    n <- normalise_text(f$name)
    fmt %in% DATA_FORMATS && !grepl("^dise.o.de.registro|registro|readme|ficha|cuestionario", n)
  }, files)
  rank <- vapply(data, function(f) match(file_format(f$name), c("sav", "zsav", "dta", "csv", "xlsx", "xls", "mdb")), integer(1))
  data[order(rank)]
}

# Files on Zenodo that are documents, not data.
zenodo_documents <- function(files) {
  data <- vapply(microdata_files(files), `[[`, "", "name")
  docs <- Filter(function(f) !f$name %in% data, files)
  lapply(docs, function(f) {
    list(
      name = f$name, title = f$name, url = f$url, source = "Zenodo", type = document_type(f$name, ""),
      format = document_format(f$name)
    )
  })
}

study_id <- function(web = NULL, zenodo = NULL) {
  title <- web$title %||% zenodo$zenodo_title
  if (is_barometer_title(title)) {
    month <- barometer_month(title)
    if (!is.null(month)) {
      return(paste0("barometro-", month))
    }
  }
  if (!is.null(web$slug)) {
    return(web$slug)
  }
  if (!is.null(web)) {
    return(slugify(web$title))
  }
  paste0("zenodo-", zenodo$zenodo_id)
}

first_of <- function(...) {
  for (x in list(...)) if (!is.null(x) && length(x) && !all(is.na(x)) && any(nzchar(x))) return(x)
  NULL
}

build_record <- function(web = NULL, zenodo = NULL) {
  period <- parse_period(web$fieldwork_text)
  web_microdata <- Filter(function(d) d$format %in% DATA_FORMATS, web$documents %||% list())
  web_documents <- Filter(function(d) !d$format %in% DATA_FORMATS, web$documents %||% list())
  zenodo_files <- zenodo$files %||% list()
  microdata <- c(
    lapply(microdata_files(zenodo_files), function(f) c(f, list(format = file_format(f$name)))),
    lapply(web_microdata, function(d) list(name = d$name, url = d$url, alt_url = d$alt_url, source = "CENTRA", format = d$format))
  )
  # The same file on Zenodo and on the website: Zenodo's copy is kept, and the
  # website's stays as the second choice of choose_microdata().
  same <- duplicated(tolower(vapply(microdata, `[[`, "", "name")))
  mirrors <- microdata[same]
  microdata <- microdata[!same]
  title <- first_of(web$title, zenodo$zenodo_title)
  sample <- suppressWarnings(as.integer(gsub("[^0-9]", "", web$sample_size_text %||% "")))
  if (!length(sample) || is.na(sample)) {
    # Some pages give the size only in the design: "3.600 entrevistas".
    text <- paste(web$sample_design %||% "", web$sample_distribution %||% "")
    m <- regmatches(text, regexpr("[0-9]{1,3}(\\.[0-9]{3})+(?=\\s+entrevistas)|[0-9]{3,5}(?=\\s+entrevistas)", text, perl = TRUE))
    sample <- if (length(m)) as.integer(gsub(".", "", m, fixed = TRUE))
  }
  # Without fieldwork dates, the month in the title places the study in time.
  title_month <- if (is.null(zenodo$fieldwork_start) && is.null(period$start)) parse_period(first_of(web$title, zenodo$zenodo_title))$start
  rec <- list(
    id = study_id(web, zenodo),
    title = title,
    series = if (is_barometer_title(title)) "barometro" else web$series %||% "otros",
    reference = web$reference,
    fieldwork_start = first_of(zenodo$fieldwork_start, period$start),
    fieldwork_end = first_of(zenodo$fieldwork_end, period$end),
    fieldwork = web$fieldwork_text,
    reference_month = if (!is.null(title_month)) substr(title_month, 1, 7),
    published = web$published %||% zenodo$zenodo_published,
    sample_size = if (length(sample) && !is.na(sample)) sample,
    scope = web$scope, universe = web$universe, sample_design = web$sample_design,
    sample_distribution = web$sample_distribution, sampling_procedure = web$sampling_procedure,
    sampling_error = web$sampling_error, methodology = web$methodology,
    fieldwork_firm = web$fieldwork_firm, cost = web$cost,
    scientific_direction = web$scientific_direction, professional_endorsement = web$professional_endorsement,
    summary = web$summary, contents = web$contents, citation = web$citation,
    zenodo_description = zenodo$description, keywords = zenodo$keywords,
    web_url = web$web_url, zenodo_id = zenodo$zenodo_id, zenodo_url = zenodo$zenodo_url, doi = zenodo$doi,
    report_doi = first_of(web$report_doi, zenodo$report_doi), press_release = web$press_release,
    license = zenodo$license,
    documents = c(web_documents, zenodo_documents(zenodo_files)),
    microdata = microdata,
    mirrors = if (length(mirrors)) mirrors,
    centra_study = web$centra_study
  )
  # A CSV counts as microdata only in a survey: some Zenodo records are other
  # kinds of database.
  survey <- grepl("encuesta|entrevista|survey|barometro|cuestionario", normalise_text(paste(title, zenodo$description %||% "", web$sample_design %||% "", paste(unlist(zenodo$keywords), collapse = " "))))
  rec$has_microdata <- any(vapply(rec$microdata, function(f) f$format %in% c("sav", "zsav") || (f$format == "csv" && survey), logical(1)))
  compact_list(rec)
}

# A study published as several SPSS files, one for each place (the capitals of
# 2023), becomes one study for each file, so that every tool works on one file.
split_by_file <- function(record) {
  savs <- Filter(function(f) f$format %in% c("sav", "zsav"), record$microdata %||% list())
  if (length(savs) < 2) {
    return(list(record))
  }
  stems <- sub("[.][^.]+$", "", vapply(savs, `[[`, "", "name"))
  # The part that differs between the names: "EstudioCapitalesAndaluzas2023_Sevilla" -> "Sevilla".
  parts <- sub("^.*[_-]", "", stems)
  if (anyDuplicated(parts)) parts <- stems
  children <- lapply(seq_along(savs), function(i) {
    child <- record
    child$id <- paste0(record$id, "-", slugify(parts[i]))
    child$title <- paste0(record$title, " (", parts[i], ")")
    child$microdata <- list(savs[[i]])
    child$has_microdata <- TRUE
    child$part_of <- record$id
    child
  })
  record$microdata <- Filter(function(f) !f$format %in% c("sav", "zsav"), record$microdata)
  record$has_microdata <- FALSE
  record$parts <- vapply(children, `[[`, "", "id")
  record$parts_note <- "The microdata are one file for each part: analyse each part by its id."
  c(list(record), children)
}

# Join the website's studies and the Zenodo records.
join_sources <- function(web, zenodo) {
  zen_ids <- vapply(zenodo, `[[`, "", "zenodo_id")
  zen_month <- vapply(zenodo, function(z) if (is_barometer_title(z$zenodo_title)) barometer_month(z$zenodo_title) %||% "" else "", "")
  used <- character()
  records <- list()
  for (w in web) {
    hit <- if (!is.null(w$zenodo_id)) match(w$zenodo_id, zen_ids) else NA
    if (is.na(hit) && is_barometer_title(w$title)) {
      month <- barometer_month(w$title)
      if (!is.null(month)) hit <- match(month, zen_month)
    }
    z <- if (!is.na(hit)) zenodo[[hit]]
    if (!is.null(z)) used <- c(used, z$zenodo_id)
    records[[length(records) + 1]] <- build_record(w, z)
  }
  for (z in zenodo[!zen_ids %in% used]) records[[length(records) + 1]] <- build_record(NULL, z)
  records <- unlist(lapply(records, split_by_file), recursive = FALSE)
  ids <- vapply(records, `[[`, "", "id")
  # Two records with the same id: the second gets a suffix.
  for (d in unique(ids[duplicated(ids)])) {
    at <- which(ids == d)
    for (k in seq_along(at)[-1]) records[[at[k]]]$id <- paste0(d, "-", k)
  }
  records[order(vapply(records, study_date, ""), decreasing = TRUE)]
}

#' Build or refresh the catalogue of the CENTRA's studies
#'
#' Reads the Zenodo communities and the CENTRA website. With `full = TRUE`
#' every page is read again; otherwise only the pages of new studies.
#'
#' @param full Read every page again.
#' @param base A catalogue whose pages need not be read again; by default the
#'   one in the cache.
#' @return The catalogue, invisibly.
#' @export
update_catalogue <- function(full = FALSE, base = NULL) {
  old <- if (!full) base %||% tryCatch(read_catalogue_file(), error = function(e) NULL)
  known <- list()
  for (p in old$web_pages %||% list()) known[[p$web_url]] <- p
  zenodo <- lapply(zenodo_records(), parse_zenodo)
  web <- read_website(known)
  if (!length(web) && !is.null(old)) stop("Could not read the CENTRA website.", call. = FALSE)
  catalogue <- list(
    version = CATALOGUE_VERSION,
    built_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"),
    # Pages are kept as parsed, so that the next refresh need not fetch them.
    web_pages = Filter(function(w) !is.null(w$slug), web),
    studies = join_sources(web, zenodo)
  )
  dir.create(dirname(catalogue_path()), recursive = TRUE, showWarnings = FALSE)
  writeLines(enc2utf8(as.character(jsonlite::toJSON(catalogue, auto_unbox = TRUE, null = "null", pretty = FALSE, digits = NA))), catalogue_path(), useBytes = TRUE)
  .catalogue$value <- catalogue
  .catalogue$checked <- Sys.time()
  invisible(catalogue)
}

read_catalogue_file <- function(path = catalogue_path()) {
  if (!file.exists(path)) {
    return(NULL)
  }
  x <- jsonlite::fromJSON(path, simplifyVector = FALSE)
  if (!identical(as.integer(x$version), CATALOGUE_VERSION)) {
    return(NULL)
  }
  x
}

seed_catalogue <- function() {
  path <- system.file("extdata", "catalogue.json", package = "centramcp")
  if (nzchar(path)) read_catalogue_file(path)
}

catalogue_age <- function(x) {
  built <- tryCatch(as.POSIXct(x$built_at, format = "%Y-%m-%dT%H:%M:%S%z"), error = function(e) NA)
  if (is.na(built)) Inf else as.numeric(difftime(Sys.time(), built, units = "secs"))
}

# The catalogue, refreshed when it is older than catalogue_refresh(). The
# first time it starts from the weekly published copy (or the one built with
# the package) and reads only the pages of newer studies. If the sites cannot
# be reached, the last copy is used and says how old it is.
catalogue <- function() {
  if (!is.null(.catalogue$value) && as.numeric(difftime(Sys.time(), .catalogue$checked, units = "secs")) < catalogue_refresh()) {
    return(.catalogue$value)
  }
  current <- read_catalogue_file()
  if (is.null(current)) {
    candidates <- Filter(Negate(is.null), list(published_catalogue(), seed_catalogue()))
    # The newer of the two.
    if (length(candidates)) current <- candidates[[which.min(vapply(candidates, catalogue_age, numeric(1)))]]
  }
  if (!is.null(current) && catalogue_age(current) < catalogue_refresh()) {
    .catalogue$value <- current
    .catalogue$checked <- Sys.time()
    return(current)
  }
  fresh <- tryCatch(update_catalogue(base = current), error = function(e) e)
  if (!inherits(fresh, "error")) {
    return(fresh)
  }
  if (is.null(current)) stop("Could not build the catalogue of the CENTRA: ", conditionMessage(fresh), call. = FALSE)
  current$refresh_error <- conditionMessage(fresh)
  .catalogue$value <- current
  .catalogue$checked <- Sys.time()
  current
}

studies <- function() catalogue()$studies

# ------------------------------------------------------------------ lookups

# A study by its id, its Zenodo record or DOI, or the CENTRA's own number.
resolve_study <- function(code) {
  code <- trim(as.character(unlist(code))[1] %||% "")
  if (!nzchar(code)) blocked("Give a study id, such as \"barometro-2026-06\". Use centra_search_studies to find it.")
  all <- studies()
  ids <- vapply(all, `[[`, "", "id")
  key <- slugify(code)
  hit <- match(key, ids)
  if (is.na(hit)) {
    zen <- regmatches(code, regexpr("(?<=zenodo[.-])[0-9]+|^[0-9]{6,}$", code, perl = TRUE))
    if (length(zen)) hit <- match(zen, vapply(all, function(s) s$zenodo_id %||% "", ""))
  }
  if (is.na(hit)) {
    # "barometro 2026 06", "barómetro junio 2026".
    month <- barometer_month(code) %||% {
      m <- regmatches(key, regexec("^bar[a-z]*-((19|20)[0-9]{2})-([0-9]{1,2})$", key, perl = TRUE))[[1]]
      if (length(m)) sprintf("%s-%02d", m[2], as.integer(m[4]))
    }
    if (!is.null(month)) hit <- match(paste0("barometro-", month), ids)
  }
  if (is.na(hit)) {
    similar <- tryCatch(vapply(utils::head(search_studies(code, limit = 5)$studies, 5), `[[`, "", "id"), error = function(e) character())
    blocked(
      "'%s' is not a study in the catalogue of the CENTRA.%s Use centra_search_studies to find the id.", code,
      if (length(similar)) paste0(" Similar: ", paste(similar, collapse = ", "), ".") else ""
    )
  }
  all[[hit]]
}

#' The record of a study of the CENTRA
#'
#' @param study The study's id, such as `"barometro-2026-06"`, or its Zenodo
#'   record number or DOI.
#' @return A list with the study's details, documents and microdata.
#' @export
get_study <- function(study) {
  record <- resolve_study(study)
  docs <- lapply(record$documents %||% list(), function(d) d[intersect(c("name", "title", "type", "format", "source", "url"), names(d))])
  data <- lapply(record$microdata %||% list(), function(f) f[intersect(c("name", "format", "source", "size", "url"), names(f))])
  out <- record[setdiff(names(record), c("documents", "microdata", "mirrors", "centra_study"))]
  out$series_name <- SERIES[[record$series]] %||% record$series
  out$documents <- docs
  out$microdata <- data
  out$license_note <- license_note(record)
  out$citation <- record$citation %||% citation_text(record)
  out
}

license_note <- function(record) {
  if (identical(record$license, "cc-by-nc-nd-4.0")) {
    return(paste(
      "Zenodo licence CC BY-NC-ND 4.0: cite the CENTRA, no commercial use, and no distribution of modified versions of",
      "the data. Estimates computed from the data, with their source, are fine to report."
    ))
  }
  if (!is.null(record$license)) paste("Zenodo licence:", record$license)
}

citation_text <- function(record) {
  year <- substr(record$fieldwork_start %||% record$published %||% "", 1, 4)
  doi <- if (!is.null(record$doi)) paste0(" https://doi.org/", record$doi) else if (!is.null(record$web_url)) paste0(" ", record$web_url) else ""
  paste0("Fundaci\u00f3n CENTRA (", year, "). ", record$title, ". Centro de Estudios Andaluces.", doi)
}

# The date that places a study in time: the start of fieldwork, or the month in
# its title, or the date it was published.
study_date <- function(s) s$fieldwork_start %||% s$reference_month %||% s$published %||% ""

# Fieldwork date of each study, for trends.
study_dates <- function() {
  all <- studies()
  data.frame(
    code = vapply(all, `[[`, "", "id"),
    title = vapply(all, function(s) s$title %||% "", ""),
    date = vapply(all, function(s) s$fieldwork_start %||% s$reference_month %||% NA_character_, ""),
    stringsAsFactors = FALSE
  )
}
