# Strata with a single interview, which a filter can leave, would stop the
# variance estimation of the survey package. Their variance is taken around the
# grand mean, as in cis-mcp's own designs, unless the user has chosen otherwise.
.onLoad <- function(libname, pkgname) {
  if (is.null(getOption("survey.lonely.psu"))) options(survey.lonely.psu = "adjust")
  invisible()
}
