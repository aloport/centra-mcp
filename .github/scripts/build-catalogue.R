# Build the catalogue of studies and the index of questions, and export them
# for the catalogue release. As the questions-catalogue workflow of ceo-mcp
# (Jordi Muñoz).
#
# Usage: Rscript .github/scripts/build-catalogue.R <output-dir>
#
# Reads every page of the CENTRA website and the Zenodo communities again,
# downloads the microdata of every study (only new files, when the cache is
# kept between runs), and refuses to export a catalogue that looks broken. It
# writes catalogue.json.gz, questions.json.gz, their .sha256 files and
# release-notes.md to the output directory.

args <- commandArgs(trailingOnly = TRUE)
out_dir <- if (length(args)) args[[1]] else "catalogue"

cat_ <- centramcp::update_catalogue(full = TRUE)
studies <- cat_$studies
with_data <- vapply(Filter(function(s) isTRUE(s$has_microdata), studies), `[[`, "", "id")
cat(sprintf("Catalogue: %d studies, %d with microdata.\n", length(studies), length(with_data)))

# Guard against publishing a partial catalogue after a network or parsing failure.
barometers <- sum(vapply(studies, function(s) identical(s$series, "barometro"), logical(1)))
if (length(studies) < 60 || barometers < 25) {
  stop(sprintf("Only %d studies (%d Barómetros) found; not exporting.", length(studies), barometers), call. = FALSE)
}

indexed <- centramcp::update_questions()
failed <- setdiff(with_data, indexed)
cat(sprintf("Questions: %d studies indexed, %d failed.\n", length(indexed), length(failed)))
if (length(failed) > 0.1 * length(with_data)) {
  stop("More than 10% of the studies with microdata could not be indexed; not exporting.", call. = FALSE)
}

info <- centramcp:::export_published(out_dir)
cat(sprintf("Exported %d studies and the questions of %d (%d labels) to %s\n", info$studies, info$indexed, info$labels, out_dir))

writeLines(c(
  "Catálogo de `centra-mcp`: los estudios de la Fundación Centro de Estudios Andaluces (CENTRA), de sus",
  "comunidades en Zenodo y de su web, y las etiquetas de las variables de sus ficheros SPSS.",
  "",
  sprintf("* Generado: %s UTC", format(Sys.time(), "%Y-%m-%d %H:%M", tz = "UTC")),
  sprintf("* Estudios: %d (%d con microdatos)", info$studies, length(with_data)),
  sprintf("* Estudios con preguntas indexadas: %d", info$indexed),
  sprintf("* Etiquetas: %d", info$labels),
  if (length(failed)) sprintf("* Estudios que no se han podido indexar: %s", paste(failed, collapse = ", ")),
  "",
  "Fuente: datos publicados por el CENTRA (Junta de Andalucía). Las etiquetas no son la redacción literal de los",
  "cuestionarios. Fichero generado automáticamente cada semana por el workflow `catalogue`."
), file.path(out_dir, "release-notes.md"))
