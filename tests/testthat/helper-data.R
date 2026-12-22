# A small synthetic Barómetro: province, size of municipality, a weight saved
# as the centrA does, a party question with "No sabe"/"No contesta", and a 1-10
# scale with 98/99.
fake_barometer <- function(n = 800, seed = 1) {
  set.seed(seed)
  lab <- function(x, labels, label) haven::labelled(x, labels = labels, label = label)
  provinces <- c("Almería", "Cádiz", "Córdoba", "Granada", "Huelva", "Jaén", "Málaga", "Sevilla")
  data <- data.frame(ID = seq_len(n))
  data$Peso <- structure(round(runif(n, 0.6, 1.4), 3), label = "Coeficiente de Ponderación")
  data$C1 <- lab(sample(1:8, n, TRUE), stats::setNames(1:8, provinces), "Provincia")
  data$C2 <- lab(sample(1:5, n, TRUE), stats::setNames(1:5, c("<=10.000", "10.001-20.000", "20.001-50.000", "50.001-100.000", ">100.000")), "Tamaño de hábitat")
  data$P2007 <- lab(sample(c(1:5, 98, 99), n, TRUE, prob = c(.3, .25, .15, .1, .1, .05, .05)),
    c(PP = 1, PSOE = 2, Vox = 3, "Por Andalucía" = 4, "Adelante Andalucía" = 5, "No sabe" = 98, "No contesta" = 99),
    "¿Si mañana se celebrasen elecciones al Parlamento de Andalucía, a qué partido votaría? (RESPUESTA ESPONTÁNEA)")
  data$P2003 <- lab(sample(c(1:10, 98, 99), n, TRUE), c("No sabe" = 98, "No contesta" = 99),
    "Cuando se habla de política... En una escala de 1 a 10, ¿dónde se colocaría usted?")
  data$C3 <- lab(sample(1:2, n, TRUE), c(Hombre = 1, Mujer = 2), "Sexo")
  ds <- centramcp::as_centra_dataset(tibble::as_tibble(data), "barometro-test", "Barómetro de prueba")
  centramcp:::add_design_strata(ds)
  ds
}
