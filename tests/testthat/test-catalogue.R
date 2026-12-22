test_that("fieldwork periods are read in every form the centrA writes them", {
  pp <- centramcp:::parse_period
  expect_equal(pp("Del 27 de marzo al 16 de abril de 2026")[c("start", "end")], list(start = "2026-03-27", end = "2026-04-16"))
  expect_equal(pp("Del 11 al 25 de septiembre de 2026")[c("start", "end")], list(start = "2026-09-11", end = "2026-09-25"))
  expect_equal(pp("Del 21 al 28 de octubre y del 5 y 11 de noviembre de 2026")[c("start", "end")], list(start = "2026-10-21", end = "2026-11-11"))
  expect_equal(pp("Del 30 de diciembre al 10 de enero de 2021")[c("start", "end")], list(start = "2020-12-30", end = "2021-01-10"))
  expect_equal(pp("Junio 2019")$start, "2019-06-01")
  expect_equal(pp(""), list())
})

test_that("Barómetro months and ids come from the titles", {
  bm <- centramcp:::barometer_month
  expect_equal(bm("Barómetro Andaluz de junio de 2026"), "2026-06")
  expect_equal(bm("Barómetro Andaluz de Septiembre 2022"), "2022-09")
  expect_null(bm("Identidad de Andalucía 2026"))
  expect_equal(centramcp:::study_id(list(title = "Barómetro Andaluz de marzo 2023", slug = "x")), "barometro-2023-03")
  expect_equal(centramcp:::study_id(list(title = "Identidad de Andalucía 2025", slug = "identidad-de-andalucia-2025")), "identidad-de-andalucia-2025")
  expect_equal(centramcp:::study_id(NULL, list(zenodo_title = "Seguimiento", zenodo_id = "8207465")), "zenodo-8207465")
})

test_that("the technical details and documents of a page are parsed", {
  html <- paste0(
    '<h1 class="corchete plazo-cerrado">Estudio Preelectoral 2026</h1>',
    '<span class="d-block border-bottom border-disabled px-3 py-1">Periodo de realización</span><div class="text-dark">Del 27 de marzo al 16 de abril de 2026</div>',
    '<span class="d-block border-bottom border-disabled px-3 py-1">Muestra</span><div class="text-dark">8000</div>',
    '<span class="d-block border-bottom border-disabled px-3 py-1">Resumen</span><p><span>E</span><span>s</span><span>te estudio</span> analiza</p>',
    '<a class="nav-link" id="documentos-tab-41" href="#documentos-41">Documentos</a>',
    '<h5><a href="encuestas/descargar/41/documento/238/ElecANDA_2026_PRElect_Cuest.pdf">Cuestionario (PDF)</a></h5>',
    '<h5><a href="encuestas/descargar/41/documento/248/Preelectoral_2026.sav">Fichero de datos</a></h5>',
    '<a href="https://doi.org/10.5281/zenodo.18802186">Zenodo</a>'
  )
  r <- centramcp:::parse_study_html(html, "https://x", "electorales")
  expect_equal(r$title, "Estudio Preelectoral 2026")
  expect_equal(r$fieldwork_text, "Del 27 de marzo al 16 de abril de 2026")
  expect_equal(r$sample_size_text, "8000")
  expect_equal(r$summary, "Este estudio analiza")
  expect_equal(r$zenodo_id, "18802186")
  expect_equal(r$centra_study, "41")
  types <- vapply(r$documents, `[[`, "", "type")
  expect_equal(types[[1]], "questionnaire")
  expect_match(r$documents[[1]]$url, "/contenido/datos/encuestas/documentos/ElecANDA_2026_PRElect_Cuest.pdf$")
  rec <- centramcp:::build_record(c(r, list(slug = "estudio-preelectoral-2026")))
  expect_true(rec$has_microdata)
  expect_equal(rec$microdata[[1]]$format, "sav")
  expect_equal(rec$fieldwork_start, "2026-03-27")
})

test_that("a study with one SPSS file for each place is split", {
  rec <- list(id = "capitales-2023", title = "Capitales 2023", series = "electorales", has_microdata = TRUE, microdata = list(
    list(name = "Capitales2023_Sevilla.sav", format = "sav", url = "u1", source = "centrA"),
    list(name = "Capitales2023_Cadiz.sav", format = "sav", url = "u2", source = "centrA")
  ))
  parts <- centramcp:::split_by_file(rec)
  expect_length(parts, 3)
  expect_false(parts[[1]]$has_microdata)
  expect_equal(vapply(parts[-1], `[[`, "", "id"), c("capitales-2023-sevilla", "capitales-2023-cadiz"))
})

test_that("document types follow titles and file names", {
  dt <- centramcp:::document_type
  expect_equal(dt("BaroM_2026_06.pdf", "Descargar Barómetro Andaluz Junio 2026 (PDF)"), "full_report")
  expect_equal(dt("Elecciones_2026_Andalucia_PRElectoral_FT.pdf", "Ficha técnica (PDF)"), "technical_sheet")
  expect_equal(dt("ElecANDA_2026_PRElect_Voto.pdf", "Estimación de voto (PDF)"), "vote_estimate")
  expect_equal(dt("Identidad28F_202602.pdf", "Tablas de frecuencia (PDF)"), "frequencies")
  expect_equal(dt("Diseño_de_Registro_Barometro_Andaluz_Junio_2026.xlsx", ""), "codebook")
  expect_equal(dt("README_Barometro_Andaluz_Junio_2026.txt", ""), "readme")
})
