test_that("don't-know and no-answer labels are recognised, and parties are not", {
  dk <- centramcp:::is_dk_na_label
  expect_true(all(dk(c("No sabe", "No contesta", "NS", "NC", "NS/NC", "No sabe/No contesta", "No la recuerda",
    "No lo conozco (No leer)", "Prefiere no opinar", "No  contesta", "(NO LEER) No sabe"))))
  expect_false(any(dk(c("Ninguno", "PP", "Nueva Canarias", "No hay suficientes viviendas públicas", "Otro partido"))))
  expect_equal(
    centramcp:::missing_code_type(c("No procede", "NO PROCEDE (NO LEER)", "No procede, ya lo perdí (NO LEER)", "Sevilla")),
    c("not_applicable", "not_applicable", NA, NA)
  )
})

test_that("vote variables are told apart by their label", {
  ds <- fake_barometer()
  expect_equal(centramcp:::vote_type(ds, "P2007"), "direct")
  set_label <- function(label) {
    attr(ds$meta$P2003, "label") <- label
    centramcp:::vote_type(ds, "P2003")
  }
  expect_equal(set_label("¿Y podría decirme a qué partido o coalición votó en las últimas elecciones al Parlamento de Andalucía?"), "recall")
  expect_equal(set_label("¿Podría decirme por qué partido siente usted más simpatía o lo considera más cercano a sus propias ideas?"), "closeness")
  expect_equal(set_label("¿Y el próximo 17 de mayo en las elecciones andaluzas, a qué partido votará usted?"), "direct")
  expect_null(set_label("¿Y en caso de que no votase al partido que me ha comentado, a qué otro partido votaría?"))
  expect_null(set_label("[PP] ¿Y con qué probabilidad votaría usted a los siguientes partidos?"))
})

test_that("the weight and the strata are found", {
  ds <- fake_barometer()
  expect_equal(centramcp:::detect_weight(ds), "Peso")
  expect_equal(ds$strata_from, c("C1", "C2"))
  expect_true("ESTRATO_CENTRA" %in% ds$variables)
  expect_error(centramcp:::analytic_var(ds, "ESTRATO_CENTRA", "a filter"), "BLOCKED")
})

test_that("don't-know labels written in different ways are the same answer", {
  expect_equal(
    centramcp:::canonical_answer_label(c("NS", "No sabe", "NC", "No contesta", "N.S./N.C.", "PP")),
    c("no sabe", "no sabe", "no contesta", "no contesta", "ns/nc", "pp")
  )
})

test_that("UTF-8 texts read as Latin-1 are restored, and true Latin-1 is kept", {
  utf8 <- "Almería, ¿Podría?"
  garbled <- iconv(utf8, from = "latin1", to = "UTF-8")
  expect_false(identical(garbled, utf8))
  expect_identical(centramcp:::repair_latin1(garbled), utf8)
  latin1 <- "cumpleaños"
  expect_identical(centramcp:::repair_latin1(latin1), latin1)
  expect_identical(centramcp:::repair_latin1(c("PP", NA)), c("PP", NA))
})

test_that("the weight of June 2020 (Coefpond, 'Coeficiente Ponderación') is found", {
  ds <- fake_barometer()
  names(ds$loaded)[names(ds$loaded) == "Peso"] <- "Coefpond"
  names(ds$meta)[names(ds$meta) == "Peso"] <- "Coefpond"
  ds$variables <- names(ds$meta)
  attr(ds$meta$Coefpond, "label") <- "Coeficiente Ponderación"
  ds$weight_candidates <- NULL
  expect_equal(centramcp:::detect_weight(ds), "Coefpond")
})
