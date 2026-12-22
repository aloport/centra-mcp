test_that("the curated wording of a variable is read", {
  w <- centramcp:::variable_wording("barometro-2026-09", "PC6")
  expect_equal(w$code, "P.C.6")
  expect_match(w$question, "nacionalidad espa", fixed = TRUE)
  expect_length(w$answers, 3)
  expect_true(length(w$documents) >= 1)
})

test_that("variables outside the questionnaire say why", {
  w <- centramcp:::variable_wording("barometro-2026-09", "Peso")
  expect_false(is.null(w$not_in_questionnaire))
})

test_that("a study without curated wording gives nothing", {
  expect_null(centramcp:::variable_wording("no-such-study", "X"))
  expect_equal(centramcp:::wording_line(NULL), "")
})

test_that("every curated file parses and maps variables", {
  files <- list.files(system.file("extdata", "wording", package = "centramcp"), pattern = "[.]json$", full.names = TRUE)
  expect_gt(length(files), 50)
  for (f in files) {
    w <- jsonlite::fromJSON(f, simplifyVector = FALSE)
    expect_identical(w$study, sub("[.]json$", "", basename(f)))
    # Studies that publish no questionnaire list every variable apart, with the reason.
    expect_gt(length(w$variables) + length(w$not_in_questionnaire), 0)
    expect_true(all(vapply(w$variables, function(v) is.character(v$question) && nzchar(v$question), logical(1))))
  }
})
