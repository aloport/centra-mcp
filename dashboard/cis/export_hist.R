# The historical CIS studies (barometers since 1979 and the Andalusian
# studies): for each, the variables of the questions the panel follows, found
# by the CIS's standard labels, with their answer labels, the fieldwork dates
# and the number of Andalusian respondents. Writes a JSON read by
# gen_specs_hist.py. Microdata stay on this computer.
#
# Run from the repository root with CIS_MCP_DATA_DIR set:
#   Rscript dashboard/cis/export_hist.R <codes file, one per line> <out.json>
suppressMessages({library(centramcp); library(cismcp)})
ns <- asNamespace("centramcp"); cs <- asNamespace("cismcp")
args <- commandArgs(trailingOnly = TRUE)
codes <- unique(trimws(readLines(args[1])))
TARGETS <- list(
  ideologia = "^escala de autoubicacion ideologica( \\(1-10\\))?$",
  eco_personal = "^valoracion de la situacion economica personal( actual)?$",
  eco_espana = "^valoracion de la situacion economica (general |actual )*(de espana|del pais)$|^valoracion de la situacion economica general$",
  problema = "^(primer problema|principal problema (de espana|que existe actualmente en espana|del pais))( \\(primera respuesta\\))?$",
  problema_personal = "^(primer problema (personal|que (a ud\\.? )?(le )?afecta))|problema que (a ud\\.? )?personalmente le afecta mas",
  voto_generales = "^intencion de voto en (unas )?(supuestas )?elecciones generales( \\[recodificada\\])?$",
  voto_andaluzas = "^intencion de voto en (unas )?(supuestas )?elecciones autonomicas( de andalucia)?( \\[recodificada\\])?$",
  religion = "^religiosidad de la persona entrevistada",
  clase = "^clase social subjetiva",
  sexo = "^sexo( de la persona entrevistada| del entrevistado)?$",
  edad = "^edad( de la persona entrevistada| del entrevistado)?$",
  estudios = "^nivel de estudios alcanzado|^estudios( de la persona entrevistada)?$"
)
out <- list()
for (code in codes) {
  ds <- tryCatch(cs$load_study(code), error = function(e) NULL)
  if (is.null(ds)) { message(code, ": not loaded"); next }
  vars <- ds$variables
  labs <- vapply(vars, function(v) { l <- tryCatch(cs$variable_label(ds, v), error = function(e) ""); if (is.null(l) || !length(l)) "" else as.character(l)[1] }, "")
  folded <- ns$normalise_text(labs)
  ccaa <- if ("CCAA" %in% vars) ns$codes_of(ns$ds_col(ds, "CCAA")) else NULL
  prov <- if ("PROV" %in% vars) ns$codes_of(ns$ds_col(ds, "PROV")) else NULL
  and <- if (!is.null(ccaa)) !is.na(ccaa) & ccaa == 1 else if (!is.null(prov)) prov %in% c(4, 11, 14, 18, 21, 23, 29, 41) else rep(FALSE, ds$n_rows)
  found <- list()
  for (t in names(TARGETS)) {
    hit <- vars[grepl(TARGETS[[t]], folded, perl = TRUE)]
    if (!length(hit)) next
    v <- hit[1]
    vl <- tryCatch(cs$value_labels(ds, v), error = function(e) NULL)
    found[[t]] <- list(variable = v, label = labs[[v]], values = if (length(vl)) as.list(stats::setNames(names(vl), as.character(vl))) else list())
  }
  weight <- intersect(c("PESOCCAA", "PESO"), vars)
  dates <- NULL
  if (all(c("IA_E1_DIA", "IA_E1_MES", "IA_E1_ANYO") %in% vars)) {
    yr <- as.numeric(ns$codes_of(ns$ds_col(ds, "IA_E1_ANYO")))
    # Some files keep the year in two digits ("20" for 2020).
    yr <- ifelse(!is.na(yr) & yr < 100, ifelse(yr < 50, 2000 + yr, 1900 + yr), yr)
    d <- as.Date(sprintf("%04d-%02d-%02d", yr, ns$codes_of(ns$ds_col(ds, "IA_E1_MES")), ns$codes_of(ns$ds_col(ds, "IA_E1_DIA"))))
    if (any(!is.na(d[and]))) dates <- c(format(min(d[and], na.rm = TRUE)), format(max(d[and], na.rm = TRUE)))
  }
  out[[code]] <- list(n_andalucia = sum(and), n = ds$n_rows, has_ccaa = !is.null(ccaa), weight = if (length(weight)) weight[1], dates = dates, vars = found)
  message(sprintf("%s: %d Andalusians, %s", code, sum(and), paste(names(found), collapse = ",")))
}
jsonlite::write_json(out, args[2], auto_unbox = TRUE, pretty = TRUE)
