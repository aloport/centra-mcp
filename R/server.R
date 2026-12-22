# Entry points.

#' Run the MCP server
#'
#' Clients start it with `Rscript -e "centramcp::serve()"`.
#'
#' @param type `"stdio"` (default) for a client on the same computer, or `"http"`.
#' @param ... Passed to [mcptools::mcp_server()], for example `port` with `"http"`.
#' @return Does not return while the server runs.
#' @export
serve <- function(type = c("stdio", "http"), ...) {
  mcptools::mcp_server(tools = centra_tools(), type = match.arg(type), session_tools = FALSE, ...)
}

#' Check the installation
#'
#' Reads the catalogue, describes a study and loads its microdata.
#'
#' @param study Study id.
#' @return The dataset, invisibly.
#' @export
check <- function(study = NULL) {
  cat("Cache directory:", cache_dir(), "\n")
  cat_ <- catalogue()
  n_data <- sum(vapply(cat_$studies, function(s) isTRUE(s$has_microdata), logical(1)))
  cat(sprintf("Catalogue: %d studies, %d with microdata (built %s)\n", length(cat_$studies), n_data, cat_$built_at))
  if (!is.null(cat_$refresh_error)) cat("  could not refresh:", cat_$refresh_error, "\n")
  study <- study %||% Filter(function(s) identical(s$series, "barometro") && isTRUE(s$has_microdata), cat_$studies)[[1]]$id
  record <- get_study(study)
  cat(sprintf("Study %s: %s (%s to %s)\n", record$id, record$title, record$fieldwork_start %||% "?", record$fieldwork_end %||% "?"))
  cat("  documents:", paste(vapply(record$documents, function(d) paste0(d$name, " [", d$type, "]"), ""), collapse = ", "), "\n")
  ds <- load_study(study)
  cat(sprintf("  microdata: %s from %s, %d cases, %d variables\n", ds$file_name, ds$source, ds$n_rows, length(ds$variables)))
  cat("  weight:", detect_weight(ds) %||% "none", "\n")
  cat("  strata:", if (length(ds$strata_from)) paste(ds$strata_from, collapse = " x ") else "none", "\n")
  cat("Questions indexed for", length(unique(question_table()$study)), "studies\n")
  invisible(ds)
}
