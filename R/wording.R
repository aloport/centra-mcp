# The wording of every question as printed in its study's questionnaire.
#
# inst/extdata/wording/ holds one file for each study with microdata: for each
# variable of the SPSS file, the question number, the question, the item of a
# battery, the answers as printed and, when the file codes differ from the
# printed ones, a note. Every text was copied from the CENTRA's questionnaires
# and reports and checked word for word against them, and every mapping was
# checked by a second reader. Variables that are not questions (identifiers,
# weights, recodes made by the CENTRA) are listed apart, with the reason.

.wording <- new.env(parent = emptyenv())

curated_wording <- function(study) {
  if (!exists(study, envir = .wording, inherits = FALSE)) {
    path <- system.file("extdata", "wording", paste0(study, ".json"), package = "centramcp")
    assign(study, if (nzchar(path)) tryCatch(jsonlite::fromJSON(path, simplifyVector = FALSE), error = function(e) NULL), envir = .wording)
  }
  get(study, envir = .wording, inherits = FALSE)
}

# The wording of one variable: a list with code, question, item, answers,
# note and documents; or list(not_in_questionnaire = reason); or NULL when the
# study has no curated wording.
variable_wording <- function(study, var) {
  w <- curated_wording(study)
  if (is.null(w)) {
    return(NULL)
  }
  v <- w$variables[[var]]
  if (is.null(v)) {
    why <- w$not_in_questionnaire[[var]]
    return(if (!is.null(why)) list(not_in_questionnaire = why))
  }
  v$answers <- unlist(v$answers)
  v$documents <- unlist(w$documents)
  v
}

# The question and the item of a battery in one line, for searching and lists.
wording_line <- function(w) {
  if (is.null(w) || is.null(w$question)) {
    return("")
  }
  paste(c(w$question, w$item), collapse = " — ")
}
