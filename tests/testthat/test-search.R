# The searches read only local files here: the published catalogue and index
# are turned off and the cache is a temporary folder, so nothing goes online.
local_offline_cache <- function(env = parent.frame()) {
  dir <- tempfile("centra-cache")
  dir.create(file.path(dir, "questions"), recursive = TRUE)
  old <- Sys.getenv(c("CENTRA_MCP_CACHE_DIR", "CENTRA_MCP_CATALOGUE_URL", "CENTRA_MCP_QUESTIONS_URL"), unset = NA)
  Sys.setenv(CENTRA_MCP_CACHE_DIR = dir, CENTRA_MCP_CATALOGUE_URL = "none", CENTRA_MCP_QUESTIONS_URL = "none")
  ns <- asNamespace("centramcp")
  rm(list = ls(ns$.questions), envir = ns$.questions)
  rm(list = ls(ns$.published), envir = ns$.published)
  cat_env <- ns$.catalogue
  cat_env$value <- list(version = 1L, built_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%S%z"), studies = list(
    list(id = "barometro-2026-09", title = "Barómetro Andaluz de septiembre de 2026", series = "barometro",
      fieldwork_start = "2026-09-11", has_microdata = TRUE, summary = "Situación sociopolítica y vivienda",
      contents = list("Bloque I. Personal", "Bloque II. Vivienda"))
  ))
  cat_env$checked <- Sys.time()
  withr::defer({
    for (k in names(old)) if (is.na(old[[k]])) Sys.unsetenv(k) else do.call(Sys.setenv, stats::setNames(list(old[[k]]), k))
    cat_env$value <- NULL
    rm(list = ls(ns$.questions), envir = ns$.questions)
    rm(list = ls(ns$.published), envir = ns$.published)
  }, envir = env)
  dir
}

test_that("searches work without the published index of questions", {
  local_offline_cache()
  r <- centramcp::search_studies("vivienda")
  expect_equal(r$total_matches, 1L)
  q <- centramcp:::search_questions("vivienda")
  expect_equal(q$total_matches, 0L)
})

test_that("questions of studies loaded on this computer are searched", {
  local_offline_cache()
  ds <- fake_barometer()
  centramcp:::index_study(ds, list(id = "barometro-2026-09", title = "Barómetro", fieldwork_start = "2026-09-11"))
  q <- centramcp:::search_questions("escala colocaría")
  expect_equal(q$questions[[1]]$variable, "P2003")
  r <- centramcp::search_studies("escala colocaría")
  expect_equal(r$studies[[1]]$matched_questions[[1]]$variable, "P2003")
})
