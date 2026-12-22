test_that("frequencies are weighted, stratified and carry their source", {
  ds <- fake_barometer()
  r <- svy_frequencies(ds, "P2007")
  w <- ds$loaded$Peso
  v <- as.numeric(ds$loaded$P2007)
  expect_equal(r$rows[[1]]$percent, round(100 * sum(w[v == 1]) / sum(w), 2))
  expect_match(r$method$design, "strata: C1 x C2")
  expect_match(r$source_note, "Centro de Estudios Andaluces")
  expect_match(r$vote_notice$notice, "not the CENTRA's vote estimate")
})

test_that("means refuse don't-know codes unless they are dropped", {
  ds <- fake_barometer()
  expect_error(svy_mean(ds, "P2003", drop_dk_na = FALSE), "98")
  r <- svy_mean(ds, "P2003", drop_dk_na = TRUE)
  v <- as.numeric(ds$loaded$P2003)
  keep <- v <= 10
  expect_equal(round(r$overall$mean, 3), round(sum((v * ds$loaded$Peso)[keep]) / sum(ds$loaded$Peso[keep]), 3))
})

test_that("a stratum left with one interview by a filter does not stop the estimate", {
  ds <- fake_barometer(n = 120)
  expect_no_error(svy_frequencies(ds, "P2007", filters = "C1=1"))
})

test_that("trends stop when a code means different things", {
  a <- fake_barometer(seed = 1)
  b <- fake_barometer(seed = 2)
  b$code <- "barometro-test-2"
  attr(b$meta$P2007, "labels") <- c(PP = 1, PSOE = 2, "Adelante Andalucía" = 3, "Por Andalucía" = 4, Vox = 5, "No sabe" = 98, "No contesta" = 99)
  expect_error(svy_trend(list(a, b), "P2007"), "mean different things")
  c <- fake_barometer(seed = 3)
  c$code <- "barometro-test-3"
  r <- svy_trend(list(a, c), "P2003", statistic = "mean", drop_dk_na = TRUE)
  expect_length(r$waves, 2)
})

test_that("don't know declared missing in the file is a category, as when it is not", {
  ds <- fake_barometer()
  plain <- svy_frequencies(ds, "P2007")
  attr(ds$meta$P2007, "na_values") <- c(98, 99)
  declared <- svy_frequencies(ds, "P2007")
  expect_equal(vapply(declared$rows, `[[`, 1, "percent"), vapply(plain$rows, `[[`, 1, "percent"))
  expect_equal(length(svy_frequencies(ds, "P2007", drop_dk_na = TRUE)$rows), 5)
})
