# Reading the documents of a study: the technical sheet, questionnaire,
# frequency tables, vote estimate, crosstabs and reports on the CENTRA website,
# and the README and record layout ("Diseño de registro") on Zenodo. The
# extraction of text is that of cis-mcp (Jordi Muñoz), with Word and text files
# added.

# Types, by the title the page gives each document and its file name, in this
# order: the first that matches wins.
DOCUMENT_PATTERNS <- c(
  full_report = "descargar barometro|barometro completo|^barom_|\\bbarom_",
  vote_estimate = "estimacion de voto|_voto\\b|_voto[._]",
  crosstabs = "cruces",
  frequencies = "frecuencia|_frec\\b|_frec[._]|_fr[._]|marginales",
  questionnaire = "cuestionario|_cuest",
  technical_sheet = "ficha.tecnica|ficha_tecnica|_ft\\b|_ft[._]",
  codebook = "dise.o.de.registro",
  readme = "readme",
  press_release = "nota de prensa|prensa",
  report = "informe|resultados"
)

DOCUMENT_ALIASES <- c(
  cuestionario = "questionnaire", "ficha tecnica" = "technical_sheet", ficha = "technical_sheet",
  frecuencias = "frequencies", "tablas de frecuencia" = "frequencies", marginales = "frequencies", resultados = "frequencies",
  cruces = "crosstabs", tabulaciones = "crosstabs", estimacion = "vote_estimate", "estimacion de voto" = "vote_estimate",
  informe = "report", barometro = "full_report", "informe completo" = "full_report", report = "report",
  "diseno de registro" = "codebook", libro_de_codigos = "codebook", codigos = "codebook", readme = "readme",
  "nota de prensa" = "press_release"
)

# Everything a full Barómetro report holds.
FULL_REPORT_HOLDS <- c("technical_sheet", "questionnaire", "frequencies", "vote_estimate", "crosstabs", "report")

document_type <- function(name, title = "") {
  text <- paste(normalise_text(title), normalise_text(name))
  hit <- vapply(DOCUMENT_PATTERNS, grepl, logical(1), x = text, perl = TRUE)
  if (any(hit)) names(DOCUMENT_PATTERNS)[which(hit)[1]] else "other"
}

document_format <- function(url) {
  ext <- tolower(tools::file_ext(sub("[?#].*$", "", sub("/content$", "", url))))
  if (ext %in% c("pdf", "docx", "doc", "xlsx", "xls", "txt", "csv", "html", "htm", "sav", "zsav", "mdb", "zip")) sub("^htm$", "html", ext) else "other"
}

field_of <- function(documents, field, type = character(1)) vapply(documents, function(d) d[[field]] %||% NA, type)

plain_name <- function(x) gsub("[^a-z0-9]", "", normalise_text(x))

# The document with a name, or the main one of a type: PDF before Word before
# the rest, the shortest name first. When the type is missing, a Barómetro's
# full report holds it.
pick_document <- function(documents, wanted) {
  if (!length(documents)) blocked("The study has no documents the server knows of.")
  names <- field_of(documents, "name")
  titles <- field_of(documents, "title")
  types <- field_of(documents, "type")
  hit <- which(plain_name(names) == plain_name(wanted) | plain_name(titles) == plain_name(wanted))
  note <- NULL
  if (!length(hit)) {
    key <- gsub("_", " ", normalise_text(wanted), fixed = TRUE)
    type <- if (key %in% names(DOCUMENT_ALIASES)) DOCUMENT_ALIASES[[key]] else gsub(" ", "_", key, fixed = TRUE)
    hit <- which(types == type)
    if (!length(hit) && type %in% FULL_REPORT_HOLDS && any(types == "full_report")) {
      hit <- which(types == "full_report")
      note <- paste(
        "This study publishes its technical sheet, questionnaire, frequency tables, vote estimate and crosstabs in one",
        "PDF, which is the document returned. Use search (a question number such as \"P2007\", or a word) to go to the part needed."
      )
    }
    formats <- match(field_of(documents[hit], "format"), c("pdf", "docx", "xlsx", "xls", "txt", "html"))
    hit <- hit[order(formats, nchar(names[hit]))]
  }
  if (!length(hit)) {
    shown <- paste0(names, " (", types, ")")
    blocked("The study has no document '%s'. Available: %s.", wanted, paste(utils::head(shown, 40), collapse = ", "))
  }
  doc <- documents[[hit[1]]]
  doc$note <- note
  doc
}

READABLE_FORMATS <- c("pdf", "docx", "xlsx", "xls", "txt", "html")

# Download a document to the cache. The website answers files it does not
# have with its home page, so a file must start as its format does.
fetch_document <- function(id, doc) {
  if (!doc$format %in% READABLE_FORMATS) {
    blocked("'%s' is a .%s file, which the server does not read. The user can open %s.", doc$name, doc$format, doc$url)
  }
  key <- substr(digest::digest(doc$url, serialize = FALSE), 1, 10)
  path <- file.path(cache_dir(), "documents", id, paste0(key, ".", doc$format))
  if (file.exists(path)) {
    return(path)
  }
  dir.create(dirname(path), recursive = TRUE, showWarnings = FALSE)
  tmp <- tempfile(pattern = ".part-", tmpdir = dirname(path))
  on.exit(unlink(tmp), add = TRUE)
  # The direct address first, then the website's own download link.
  for (url in c(doc$url, doc$alt_url)) {
    status <- http_download(url, tmp)$status
    size <- if (file.exists(tmp)) file.size(tmp) else 0
    head <- if (size > 0) readBin(tmp, "raw", 8) else raw()
    starts <- function(magic) length(head) >= length(magic) && identical(head[seq_along(magic)], magic)
    ok <- switch(doc$format,
      pdf = starts(charToRaw("%PDF")),
      docx = ,
      xlsx = starts(charToRaw("PK")),
      xls = starts(as.raw(c(0xD0, 0xCF, 0x11, 0xE0))),
      !grepl("^\\s*<(!doctype html|html)", bytes_to_text(readBin(tmp, "raw", min(size, 2000))), ignore.case = TRUE, perl = TRUE) || doc$format == "html"
    )
    if (status == 200 && size > 0 && ok) break
  }
  if (status != 200 || size == 0 || !ok) {
    blocked("Could not download '%s' (HTTP %s): the CENTRA links to it, but its server does not return the file.", doc$name, status)
  }
  if (size > max_download_bytes()) blocked("The document '%s' is over the size limit.", doc$name)
  if (!file.rename(tmp, path)) stop("Could not save the document in the cache.", call. = FALSE)
  path
}

# Text of a file in pages, kept next to it.
extract_pages <- function(path) {
  cache <- paste0(path, ".pages.json")
  if (file.exists(cache)) {
    return(as.character(jsonlite::fromJSON(cache)))
  }
  pages <- switch(tolower(tools::file_ext(path)),
    pdf = pdf_pages(path),
    html = table_pages(html_lines(bytes_to_text(readBin(path, "raw", file.size(path)))), "page"),
    xls = ,
    xlsx = spreadsheet_pages(path),
    docx = table_pages(docx_lines(path), "document"),
    txt = table_pages(trim(strsplit(bytes_to_text(readBin(path, "raw", file.size(path))), "\r?\n")[[1]]), "text"),
    blocked("The server reads PDF, Word, Excel, text and HTML documents, not .%s.", tools::file_ext(path))
  )
  writeLines(enc2utf8(as.character(jsonlite::toJSON(pages))), cache, useBytes = TRUE)
  pages
}

# A Word document as lines: one for each paragraph, and one for each row of a
# table, with cells separated by " | ".
docx_lines <- function(path) {
  dir <- tempfile("docx")
  on.exit(unlink(dir, recursive = TRUE), add = TRUE)
  xml <- tryCatch(utils::unzip(path, files = "word/document.xml", exdir = dir), error = function(e) character(), warning = function(w) character())
  if (!length(xml)) blocked("Could not read the Word document.")
  doc <- xml2::read_xml(xml)
  ns <- xml2::xml_ns(doc)
  body <- xml2::xml_find_first(doc, "//w:body", ns)
  # Line breaks and tabs inside a paragraph count as spaces.
  text_of <- function(node) {
    parts <- xml2::xml_find_all(node, ".//w:t|.//w:br|.//w:tab|.//w:cr", ns)
    paste(ifelse(xml2::xml_name(parts) == "t", xml2::xml_text(parts), " "), collapse = "")
  }
  lines <- character()
  for (node in xml2::xml_children(body)) {
    tag <- xml2::xml_name(node)
    if (tag == "p") {
      lines <- c(lines, text_of(node))
    } else if (tag == "tbl") {
      rows <- xml2::xml_find_all(node, ".//w:tr", ns)
      lines <- c(lines, vapply(rows, function(r) {
        paste(vapply(xml2::xml_find_all(r, "./w:tc", ns), text_of, ""), collapse = " | ")
      }, ""))
    }
  }
  trim(gsub("[ \t\u00a0]+", " ", lines, perl = TRUE))
}

# Bytes as UTF-8 text. Older pages are in Windows-1252, and some do not say so.
bytes_to_text <- function(bytes) {
  text <- rawToChar(bytes[bytes != 0])
  if (!validUTF8(text)) text <- iconv(text, "windows-1252", "UTF-8", sub = " ")
  Encoding(text) <- "UTF-8"
  sub("^\ufeff", "", text)
}

# ----------------------------------------------------------------- extraction

TABLE_ROWS_PER_PAGE <- 60

pdf_pages <- function(path) {
  pages <- tryCatch(suppressMessages(pdftools::pdf_text(path)), error = function(e) blocked("Could not read the PDF: %s", conditionMessage(e)))
  gsub("[ \t]+\n", "\n", enc2utf8(pages))
}

# HTML as lines of text: one for each paragraph or table row, with cells
# separated by " | ". The HTML parser decodes the entities.
html_lines <- function(html) {
  x <- gsub("(?is)<(script|style|head)\\b.*?</\\1>|<!--.*?-->", " ", html, perl = TRUE)
  x <- gsub("\\s+", " ", x, perl = TRUE)
  x <- gsub("(?i)</t[dh]>", " | ", x, perl = TRUE)
  x <- gsub("(?i)</(p|div|h[1-6]|li)>|<br\\b[^>]*>", "\n", x, perl = TRUE)
  x <- gsub("(?i)</?(tr|table)\\b[^>]*>", "\r", x, perl = TRUE)
  x <- gsub("<[^>]*>", " ", x, perl = TRUE)
  # A paragraph inside a cell does not end the row.
  x <- gsub("\r", "\n", gsub("[ \n]*\n[ \n]*\\|", " |", x, perl = TRUE), fixed = TRUE)
  options <- c("RECOVER", "NOERROR", "NOWARNING", "NONET", "HUGE")
  x <- xml2::xml_text(xml2::read_html(charToRaw(enc2utf8(paste0("<pre>", x, "</pre>"))), encoding = "UTF-8", options = options))
  x <- gsub("\u00a0", " ", x, fixed = TRUE)
  trim(gsub("[ \t]+", " ", strsplit(x, "\n", fixed = TRUE)[[1]], perl = TRUE))
}

# Lines in pages of TABLE_ROWS_PER_PAGE, without the empty ones.
table_pages <- function(rows, where) {
  rows <- rows[nzchar(trim(gsub("|", "", rows, fixed = TRUE)))]
  if (!length(rows)) {
    return(character())
  }
  starts <- seq(1, length(rows), by = TABLE_ROWS_PER_PAGE)
  vapply(starts, function(s) {
    e <- min(length(rows), s + TABLE_ROWS_PER_PAGE - 1)
    sprintf("[%s, rows %d-%d]\n%s", where, s, e, paste(rows[s:e], collapse = "\n"))
  }, character(1))
}

spreadsheet_pages <- function(path) {
  sheets <- tryCatch(readxl::excel_sheets(path), error = function(e) blocked("Could not read the spreadsheet: %s", conditionMessage(e)))
  unlist(lapply(sheets, function(sheet) {
    data <- readxl::read_excel(path, sheet = sheet, col_names = FALSE, col_types = "list", .name_repair = "minimal")
    if (!nrow(data) || !ncol(data)) {
      return(character())
    }
    cells <- vapply(data, function(column) vapply(column, cell_text, character(1)), character(nrow(data)))
    cells <- matrix(cells, nrow = nrow(data))
    rows <- apply(cells, 1, function(r) sub("( \\| )+$", "", paste(r, collapse = " | ")))
    table_pages(enc2utf8(rows), paste0("sheet: ", sheet))
  }), use.names = FALSE)
}

# A spreadsheet cell as text; numbers without binary noise (3.9, not 3.8999999999999999).
cell_text <- function(value) {
  if (is.null(value) || !length(value) || is.na(value)) {
    return("")
  }
  if (is.numeric(value)) {
    return(format(signif(value, 12), scientific = FALSE, trim = TRUE, drop0trailing = TRUE))
  }
  trim(gsub("\\s+", " ", as.character(value), perl = TRUE))
}

read_pages <- function(pages, start_page = 1, max_chars = 12000) {
  start_page <- suppressWarnings(as.integer(start_page))
  if (length(start_page) != 1 || is.na(start_page) || start_page < 1 || start_page > length(pages)) {
    blocked("start_page must be between 1 and %d.", length(pages))
  }
  out <- character()
  used <- 0
  last <- start_page - 1
  for (i in seq(start_page, length(pages))) {
    text <- pages[[i]]
    if (used > 0 && used + nchar(text) > max_chars) break
    if (nchar(text) > max_chars) text <- paste0(substr(text, 1, max_chars), "\n[page truncated]")
    out <- c(out, sprintf("--- page %d ---\n%s", i, text))
    used <- used + nchar(text)
    last <- i
  }
  result <- list(pages_total = length(pages), pages_returned = c(start_page, last), text = paste(out, collapse = "\n"))
  if (last < length(pages)) result$next_start_page <- last + 1
  result
}

# Accent- and case-insensitive search returning snippets of the original text.
# normalise_text() maps one character to one character, so positions in the
# normalised text are positions in the original.
search_pages <- function(pages, query, context_chars = 400, max_hits = 15) {
  needle <- normalise_text(query)
  hits <- list()
  for (i in seq_along(pages)) {
    text <- pages[[i]]
    positions <- gregexpr(needle, normalise_text_keep_length(text), fixed = TRUE)[[1]]
    for (pos in positions[positions > 0]) {
      if (length(hits) >= max_hits) break
      a <- max(1, pos - context_chars %/% 2)
      b <- min(nchar(text), pos + nchar(needle) - 1 + context_chars %/% 2)
      hits[[length(hits) + 1]] <- list(page = i, snippet = trim(substr(text, a, b)))
    }
  }
  hits
}

PDF_TABLE_WARNING <- paste(
  "Text extracted from a PDF does not keep the layout of tables: values can be attached to the wrong row or column.",
  "Take figures from the microdata whenever the study has them."
)

read_document <- function(study, document = "questionnaire", search = NULL, start_page = 1, max_chars = 12000) {
  record <- resolve_study(study)
  doc <- pick_document(record$documents %||% list(), document)
  path <- tryCatch(fetch_document(record$id, doc), error = function(e) {
    # Network errors are passed on as they are; the hint is for broken links.
    if (!inherits(e, "centra_blocked") || !grepl("does not return the file", conditionMessage(e), fixed = TRUE)) stop(e)
    others <- Filter(function(d) d$name != doc$name && d$format %in% READABLE_FORMATS, record$documents %||% list())
    hint <- if (length(others)) {
      paste0(
        " Other documents of the study: ", paste(vapply(others, function(d) paste0(d$name, " (", d$type, ")"), ""), collapse = ", "),
        ". Frequency tables and the codebook also give the wording of the questions."
      )
    } else {
      ""
    }
    page <- if (!is.null(record$web_url)) paste0(" The study's page: ", record$web_url, ".") else ""
    blocked("%s%s%s", sub("^BLOCKED: ", "", conditionMessage(e)), hint, page)
  })
  out <- compact_list(list(
    study = record$id, study_title = record$title, document = doc$name, title = doc$title, type = doc$type,
    format = doc$format, source = doc$source, url = doc$url, note = doc$note
  ))
  others <- Filter(function(d) identical(d$type, doc$type) && d$name != doc$name, record$documents %||% list())
  if (length(others)) out$others_of_this_type <- utils::head(field_of(others, "name"), 30)
  pages <- extract_pages(path)
  if (!any(nzchar(trim(pages)))) {
    out$warning <- "The document has no text the server can read: it may be a scanned image."
    return(out)
  }
  if (!is.null(search) && nzchar(trim(search))) {
    out$pages_total <- length(pages)
    out$hits <- search_pages(pages, search)
    if (!length(out$hits)) out$note <- paste(c(out$note, "Not found. The search looks for the exact words, ignoring accents and case."), collapse = " ")
  } else {
    out <- c(out, read_pages(pages, start_page, max_chars))
  }
  if (doc$format == "pdf" && !doc$type %in% c("questionnaire", "press_release")) out$table_warning <- PDF_TABLE_WARNING
  out
}
