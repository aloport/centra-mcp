# Everything that depends on how the CENTRA codes and labels its files.
#
# The rest of the statistical core (stats.R, compare.R, microdata.R) is that
# of cis-mcp by Jordi Muñoz. Rules about the CENTRA belong here and nowhere
# else. The guiding rule is his: stop rather than guess, since a wrong weight
# or an unrecognised "NS/NC" gives a plausible figure that nobody will question.

# -------------------------------------------------------------- missing values

# The CENTRA labels don't-know and no-answer like the CIS: "No sabe",
# "No contesta", "NS", "NC", "NS/NC", "No sabe/No contesta". They are recognised
# by their label, compared in lower case, without accents, full stops or the
# interviewer's "(NO LEER)".
DK_NA_PATTERN <- paste0(
  "^\\W*(n/?s|n/?c|n/?r|ns\\s*/\\s*nc|no consta|no sabe|no lo sabe|no contesta|no responde|no especifica|",
  "no (lo|la) recuerda|no recuerda|no conoce|no (lo|la) conozco|no (lo|la|le|los|las|les) conoce|",
  "no (lo|la)/(lo|la) conoce|prefiere no (contestar|responder|opinar))\\b"
)

# The question did not apply to the respondent. Unlike the CIS, the CENTRA
# shows "No procede" as a category in its tables, so here it is kept in
# percentages, like "No sabe" and "No contesta", left out with drop_dk_na, and
# never averaged. "No procede, ya lo perdí" (the job) or "No procede porque no
# tiene móvil" are answers.
STRUCTURAL_LABEL_PATTERN <- "^\\W*(no procede|np|no aplicable|pregunta no realizada|no se pregunta)\\W*$"

clean_answer_label <- function(label) {
  x <- gsub("(no leer)", " ", normalise_text(label), fixed = TRUE)
  x <- gsub("no leer", " ", x, fixed = TRUE)
  trim(gsub("\\s+", " ", gsub(".", "", x, fixed = TRUE), perl = TRUE))
}

is_dk_na_label <- function(label) {
  !is.na(label) & grepl(DK_NA_PATTERN, clean_answer_label(label), perl = TRUE)
}

# Don't-know labels written the same way, so that "NS" and "No sabe" in two
# studies are not taken as different answers.
canonical_answer_label <- function(labels) {
  x <- clean_answer_label(labels)
  dk <- is_dk_na_label(labels)
  both <- grepl("^\\W*(ns\\s*/\\s*nc|ns-nc|no sabe\\s*/\\s*no contesta)", x, perl = TRUE)
  nc <- grepl("^\\W*(n/?c|no contesta|no responde|prefiere no)\\b", x, perl = TRUE)
  x[dk & both] <- "ns/nc"
  x[dk & !both & nc] <- "no contesta"
  x[dk & !both & !nc] <- "no sabe"
  x
}

# Type of a missing-value label: "not_applicable" (a bare "No procede") or NA.
# The type "structural", always excluded, is kept in stats.R for the code
# shared with cis-mcp, and no CENTRA label has it.
missing_code_type <- function(label) {
  out <- rep(NA_character_, length(label))
  out[!is.na(label) & grepl(STRUCTURAL_LABEL_PATTERN, clean_answer_label(label), perl = TRUE)] <- "not_applicable"
  out
}

# Labelled codes that are not answers on the variable's own scale.
non_answer_codes <- function(labels) {
  labels[is_dk_na_label(labels) | !is.na(missing_code_type(labels))]
}

# Codes reserved for non-answers (97 to 99, 997 to 999...) on a variable whose
# other answers are a short scale. A second line of defence for labels the
# patterns above do not recognise: means refuse these codes.
reserved_codes <- function(codes) {
  high <- codes[codes >= 77]
  rest <- codes[codes < 77]
  if (length(rest) < 2 || max(rest) > 11) {
    return(numeric())
  }
  high
}

# The labelled codes that are answers on the variable's scale.
scale_answers <- function(labels) {
  codes <- setdiff(as.numeric(names(labels)), as.numeric(names(non_answer_codes(labels))))
  setdiff(codes, reserved_codes(codes))
}

# --------------------------------------------------------------------- weights

# The CENTRA calls its weight Peso, PESO or C_PESOS, with the label
# "Coeficiente de Ponderación" or "Coef_Pesos". Some studies have none
# (the Barómetro of June 2019, Jóvenes andaluces 2021, the capitals of 2023).
WEIGHT_NAME_PATTERN <- "^(peso|pesos|c_pesos|coef_pesos|coefpond|coef_pond|pondera|ponderacion|pond|ponderador)(_?v?[0-9]+)?$"
# The label of June 2020's weight, Coefpond, is "Coeficiente Ponderación", without "de".
WEIGHT_LABEL_PATTERN <- paste0(
  "^\\W*(pondera\\w*|coef(iciente)?s?(_|\\s+(de\\s+)?)(pondera\\w*|pesos?)|peso de pondera\\w*|",
  "factor de (pondera|eleva)\\w*)\\b"
)

# The analyses are of Andalusia, so there are no regional weights; these
# variables are kept for the code shared with cis-mcp.
REGION_VARIABLES <- character()

# Weights saved with a value label for every value. Labels that are only
# numbers do not make a variable categorical.
numeric_labels_only <- function(labels) {
  if (!length(labels)) {
    return(TRUE)
  }
  !anyNA(suppressWarnings(as.numeric(sub(",", ".", trim(names(labels)), fixed = TRUE))))
}

# Variables that look like weights, best first, each with, if it cannot be
# used, the problem. Cached in the dataset, since checking the values reads the
# columns. Without a label about weighting, a name like PESO counts only if its
# values average about 1.
weight_candidates <- function(ds) {
  if (!is.null(ds$weight_candidates)) {
    return(ds$weight_candidates)
  }
  out <- list()
  for (var in ds$variables) {
    if (identical(var, STRATA_VARIABLE)) next
    name <- normalise_text(var)
    label <- variable_label(ds, var)
    norm_label <- if (is.na(label)) "" else normalise_text(label)
    by_label <- grepl(WEIGHT_LABEL_PATTERN, norm_label, perl = TRUE)
    by_name <- grepl(WEIGHT_NAME_PATTERN, name, perl = TRUE)
    if (!by_label && !by_name) next
    values <- codes_of(ds_col(ds, var))
    if (!by_label && is.numeric(values) && any(!is.na(values)) && abs(mean(values, na.rm = TRUE) - 1) > 0.5) next
    out[[length(out) + 1]] <- list(
      name = var, label = if (!is.na(label)) label, scope = "andalucia",
      reason = if (by_name && by_label) "name and label" else if (by_name) "name" else "label",
      problem = weight_problem(values, attr(ds$meta[[var]], "labels", exact = TRUE))
    )
  }
  rank <- vapply(out, function(c) match(c$reason, c("name and label", "name", "label")), integer(1))
  ds$weight_candidates <- out[order(rank)]
  ds$weight_candidates
}

# Why a variable that looks like a weight cannot be used, or NULL.
weight_problem <- function(values, labels) {
  if (!is.numeric(values)) {
    return("it is a text variable")
  }
  valid <- values[!is.na(values)]
  if (!length(valid)) {
    return("it is empty")
  }
  if (any(valid < 0)) {
    return("it has negative values")
  }
  if (!numeric_labels_only(labels)) {
    return("its values have category labels")
  }
  if (length(unique(valid)) == 1 && valid[1] != 1) {
    return("it has the same value for every case, and it is not 1")
  }
  if (mean(is.na(values)) > 0.05) {
    return("it is missing for more than 5% of the cases")
  }
  NULL
}

analysis_scope <- function(filters) "andalucia"

# The weight for an analysis. NULL only when nothing in the file looks like a
# weight. When something does but cannot be used, it stops: running unweighted
# would give a wrong figure without saying so.
detect_weight <- function(ds, filters = list()) {
  candidates <- weight_candidates(ds)
  if (!length(candidates)) {
    return(NULL)
  }
  usable <- Filter(function(c) is.null(c$problem), candidates)
  if (length(usable)) {
    return(usable[[1]]$name)
  }
  described <- vapply(candidates, function(c) paste0(c$name, " (", c$problem, ")"), character(1))
  blocked(
    paste(
      "%s seems to have a weight, but none can be used automatically: %s. Check the technical sheet, and pass",
      "weight=\"<variable>\", or weight=\"none\" if the study needs no weighting."
    ),
    source_label(ds), paste(described, collapse = "; ")
  )
}

# How the weight was chosen, for the method block.
weight_method <- function(ds, weight, weight_var, filters = list(), variables = character()) {
  automatic <- is.null(weight) || identical(tolower(weight), "auto")
  if (is.null(weight_var)) {
    return(if (automatic) {
      list(weight_note = paste(
        "The file has no weight variable, so the estimates are unweighted. The CENTRA's samples give each province",
        "a minimum number of interviews (often 200 or 300) and are weighted when published: check the technical sheet."
      ))
    })
  }
  if (!automatic) {
    return(list(weight_detection = "requested"))
  }
  candidates <- weight_candidates(ds)
  chosen <- Filter(function(c) c$name == weight_var, candidates)[[1]]
  out <- list(weight_detection = paste0("automatic, by ", chosen$reason))
  others <- Filter(function(c) c$name != weight_var, candidates)
  if (length(others)) out$weight_alternatives <- lapply(others, function(c) c[c("name", "label")])
  out
}

# ---------------------------------------------------------------------- design

# The CENTRA's samples are stratified by province and size of municipality
# (five groups), with quotas of sex and age, by telephone (CATI). There are no
# clusters. The strata are rebuilt from the province and size variables when
# the file has them, under this name, and used automatically; without them the
# design is the province alone, or none.
STRATA_VARIABLE <- "ESTRATO_CENTRA"
CLUSTER_VARIABLES <- character()
STRATA_VARIABLES <- STRATA_VARIABLE

PROVINCES <- c("almeria", "cadiz", "cordoba", "granada", "huelva", "jaen", "malaga", "sevilla")

NO_DESIGN_NOTE <- paste(
  "The file has no province or size of municipality to rebuild the strata, so standard errors take only the weights",
  "into account. The CENTRA's samples are stratified with quotas of sex and age: intervals are approximate."
)

# Identifiers of the interview, not answers: refused as filters or groupings.
DESIGN_ONLY_PATTERN <- "^(ID|ID1|IDENTIFICADOR|CUEST_ID|CUESTIONARIO|REGISTRO|ENTREVISTADOR|ESTRATO_CENTRA)$"

# The province variable: labels of the eight provinces, and a label that does
# not speak of birth or origin.
find_province <- function(ds) {
  for (var in ds$variables) {
    labels <- normalise_text(value_labels(ds, var))
    if (length(labels) < 8 || length(labels) > 12 || !all(PROVINCES %in% gsub("[^a-z]", "", labels))) next
    label <- normalise_text(variable_label(ds, var) %|NA|% "")
    if (grepl("naci|origen|procedencia|residencia anterior", label)) next
    return(var)
  }
  NULL
}

find_size <- function(ds) {
  for (var in ds$variables) {
    label <- normalise_text(variable_label(ds, var) %|NA|% "")
    n <- length(value_labels(ds, var))
    if (grepl("tama.o\\s+(de\\s+)?(h.bitat|municipio)|habitat", label) && n >= 3 && n <= 10) {
      return(var)
    }
  }
  NULL
}

# Add the strata to a dataset just loaded.
add_design_strata <- function(ds) {
  province <- find_province(ds)
  if (is.null(province)) {
    return(invisible(ds))
  }
  size <- find_size(ds)
  parts <- c(province, size)
  values <- ds_frame(ds, parts)
  codes <- lapply(values, codes_of)
  strata <- do.call(paste, c(codes, sep = "-"))
  strata[Reduce(`|`, lapply(codes, is.na))] <- NA_character_
  label <- paste0("Estrato muestral reconstruido: ", paste(parts, collapse = " x "), " (centra-mcp)")
  ds$meta[[STRATA_VARIABLE]] <- structure(character(0), label = label)
  ds$variables <- names(ds$meta)
  ds$loaded[[STRATA_VARIABLE]] <- strata
  ds$strata_from <- parts
  invisible(ds)
}

# No pooled files or panels.
WAVE_VARIABLES <- character()
WAVE_INFO <- character()
PANEL_ID_VARIABLES <- character()

wave_variable <- function(ds) NULL
wave_details <- function(ds, wvar, code, rows = NULL) list()

# Kept for the code shared with cis-mcp, which pools many studies in one file.
variable_coverage <- function(ds, var) NULL
check_merged_studies <- function(ds, kept, variables, filters) invisible(TRUE)

# -------------------------------------------------------------- vote variables

VOTE_NOTICES <- c(
  direct = paste(
    "Direct vote intention, as declared by respondents. It is not the CENTRA's vote estimate (\"Estimaci\u00f3n de voto\"),",
    "which it publishes in the study's documents. Do not present these percentages as an estimate or forecast."
  ),
  closeness = paste(
    "Party sympathy or closeness, not vote intention. It is not the CENTRA's vote estimate, which it publishes in the",
    "study's documents."
  ),
  recall = paste(
    "Vote recall, as declared by respondents. It differs from the real result: people forget, hide or change what they",
    "report. Do not present it as the election result."
  )
)

# "direct", "closeness", "recall" or NULL, from the label: names differ
# between studies (P2007, P20).
vote_type <- function(ds, var) {
  label <- variable_label(ds, var)
  label <- if (is.na(label)) "" else normalise_text(label)
  if (grepl("probabilidad|otro partido|segunda opcion", label)) {
    return(NULL)
  }
  if (grepl("recuerdo de voto|voto en las (ultimas|pasadas|anteriores)|(partido|coalicion) (o coalicion )?voto\\b", label)) {
    return("recall")
  }
  if (grepl("simpatia|mas cercano", label) && grepl("partido", label)) {
    return("closeness")
  }
  if (grepl("intencion (directa )?de voto|(a|por) (que|cual) partido (votaria|votara|va a votar|piensa votar)", label)) {
    return("direct")
  }
  NULL
}

# The notices for the vote variables analysed.
vote_notice <- function(ds, variables) {
  types <- lapply(variables, function(v) vote_type(ds, v))
  hit <- !vapply(types, is.null, logical(1))
  if (!any(hit)) {
    return(NULL)
  }
  list(variables = variables[hit], notice = unname(VOTE_NOTICES[unique(unlist(types[hit]))]))
}

# ----------------------------------------------------------------- attribution

# A line to print under a table or chart made from a result, in Spanish like
# the labels. `n` replaces the base of `method` (a range per wave).
source_note <- function(method, n = NULL) {
  study <- method[["study"]] %||% method$study_code
  if (!is.null(method$fieldwork)) study <- paste0(study, ", trabajo de campo ", gsub(" to ", " a ", method$fieldwork, fixed = TRUE))
  if (!is.null(method$doi)) study <- paste0(study, ", https://doi.org/", method$doi)
  weight <- if (is.null(method$weight) || startsWith(method$weight, "none")) "sin ponderar" else paste("ponderado con", method$weight)
  n <- n %||% if (!is.null(method$base_unweighted)) paste("n =", thousands(method$base_unweighted))
  ci <- if (!is.null(method$confidence_level)) {
    sprintf("intervalos de confianza del %s%%", format(100 * method$confidence_level))
  }
  paste0(
    "Fuente: Fundaci\u00f3n Centro de Estudios Andaluces (CENTRA), ", study,
    ". C\u00e1lculo propio a partir de los microdatos: ", paste(c(weight, n, ci), collapse = "; "),
    ". No son cifras oficiales del CENTRA."
  )
}

thousands <- function(x) formatC(x, format = "d", big.mark = ".", decimal.mark = ",")

# The base of each wave of a trend, as a range.
wave_bases <- function(n) {
  range <- if (min(n) == max(n)) thousands(min(n)) else paste0(thousands(min(n)), "\u2013", thousands(max(n)))
  paste("n =", range, "por estudio")
}
