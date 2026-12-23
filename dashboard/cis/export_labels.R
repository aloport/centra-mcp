# Exports the answer labels of every CIS barometer in the panel (from the
# microdata on this computer) to a JSON file read by gen_specs.py. Run from the
# repository root with CIS_MCP_DATA_DIR set: Rscript dashboard/cis/export_labels.R labels.json

suppressMessages({library(centramcp); library(cismcp)})
ns <- asNamespace("centramcp"); cs <- asNamespace("cismcp")
studies <- c(3413,3420,3423,3427,3431,3435,3441,3445,3450,3457,3463,3468,3474,3478,3485,3489,3492,3496,3502,3505,3510,3514,3517,3524,3528,3530,3536,3540,3544,3546,3557,3562,3567,3571,3577,3582)
vars <- c("ESCIDEOL","ECOESP","ECOPER","RELIGION","CONFIANZAPTE","CONFIANZAOPOSIC","PREFPTE","INTENCIONG","VALORALIDERES_1","VALORALIDERES_2","VALORALIDERES_3","VALORALIDERES_4","LIDERESCONOCE_1","LIDERESCONOCE_2","LIDERESCONOCE_3","LIDERESCONOCE_4","PESPANNA1","PPERSONAL1","CLASESUB","SEXO","EDAD","PROV","ESTUDIOS","TAMUNI","INTENCIONA")
out <- list()
for (s in studies) {
  ds <- cs$load_study(as.character(s))
  cc <- ns$codes_of(ns$ds_col(ds, "CCAA"))
  and <- !is.na(cc) & cc == 1
  d <- ns$codes_of(ns$ds_col(ds, "IA_E1_DIA")); m <- ns$codes_of(ns$ds_col(ds, "IA_E1_MES")); y <- ns$codes_of(ns$ds_col(ds, "IA_E1_ANYO"))
  dates <- as.Date(sprintf("%04d-%02d-%02d", y, m, d))[and]
  v <- list()
  for (x in intersect(vars, ds$variables)) {
    vl <- tryCatch(cs$value_labels(ds, x), error = function(e) NULL)
    v[[x]] <- list(label = cs$variable_label(ds, x), values = if (length(vl)) as.list(stats::setNames(names(vl), as.character(vl))) else list())
  }
  out[[as.character(s)]] <- list(n_andalucia = sum(and), start = format(min(dates, na.rm = TRUE)), end = format(max(dates, na.rm = TRUE)), vars = v)
  cat(s, sum(and), format(min(dates, na.rm = TRUE)), "\n")
}
jsonlite::write_json(out, commandArgs(trailingOnly = TRUE)[1], auto_unbox = TRUE, pretty = TRUE)
