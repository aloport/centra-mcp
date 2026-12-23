# Compare the dashboard's fast estimates with centramcp::svy_frequencies() and
# svy_mean() on many waves, variables and groups. Run from the repository root:
#   Rscript dashboard/R/check_estimates.R
suppressMessages(library(centramcp))
ns <- asNamespace("centramcp")
source("dashboard/R/estimates.R")

cases <- list(
  list("barometro-2026-09", "P2005", "C1=4"), list("barometro-2026-09", "P2005", NULL), list("barometro-2024-06", "P2003", "C3=2"),
  list("barometro-2019-06", "P2005", NULL), list("barometro-2019-06", "P2005", "P.C.1=8"), list("barometro-2022-06", "P2005", "PC3=1"),
  list("identidad-de-andalucia-2026", "P2005", NULL), list("barometro-2025-09", "P2010", NULL), list("barometro-2023-12", "BMGU11_3", NULL)
)
worst <- 0
for (cs in cases) {
  ds <- load_study(cs[[1]]); var <- cs[[2]]; filt <- cs[[3]]
  ref <- svy_frequencies(ds, var, filters = filt)
  smp <- wave_sample(ds)
  v <- ns$codes_of(ns$ds_col(ds, var))
  dom <- asked_rows(ds, var)
  if (!is.null(filt)) { f <- ns$parse_codes(filt); dom <- dom & ns$codes_of(ns$ds_col(ds, names(f)[1])) %in% f[[1]] }
  for (r in ref$rows) {
    s <- share(v == r$code, dom, smp)
    d <- max(abs(c(s$p - r$percent, s$lo - r$ci_low, s$hi - r$ci_high)))
    worst <- max(worst, d)
    if (d > 0.006) cat(sprintf("MISMATCH %s %s %s code %s: fast %.3f [%.3f, %.3f] vs pkg %.2f [%.2f, %.2f]\n", cs[[1]], var, filt %||% "", r$code, s$p, s$lo, s$hi, r$percent, r$ci_low, r$ci_high))
  }
  cat(sprintf("%-30s %-9s %-9s rows %2d base fast %d pkg %d\n", cs[[1]], var, filt %||% "-", length(ref$rows), s$n, ref$method$base_unweighted))
}
for (cs in list(list("barometro-2026-09", "P2003", NULL), list("barometro-2026-09", "P2003", "C1=4"), list("barometro-2019-06", "P2003", "P.C.3=2"))) {
  ds <- load_study(cs[[1]]); ref <- svy_mean(ds, cs[[2]], filters = cs[[3]], drop_dk_na = TRUE)
  smp <- wave_sample(ds); v <- ns$codes_of(ns$ds_col(ds, cs[[2]])); labs <- ns$value_labels(ds, cs[[2]])
  bad <- as.numeric(names(ns$non_answer_codes(labs))); x <- ifelse(v %in% bad | !asked_rows(ds, cs[[2]]), NA, v)
  dom <- rep(TRUE, length(v)); if (!is.null(cs[[3]])) { f <- ns$parse_codes(cs[[3]]); dom <- ns$codes_of(ns$ds_col(ds, names(f)[1])) %in% f[[1]] }
  m <- mean_ci(x, dom, smp)
  d <- max(abs(c(m$m - ref$overall$mean, m$lo - ref$overall$ci_low, m$hi - ref$overall$ci_high)))
  worst <- max(worst, if (d > 0.0006) d * 100 else 0)
  cat(sprintf("mean %-25s %-6s %-8s fast %.4f [%.4f, %.4f] pkg %.4f [%.4f, %.4f]\n", cs[[1]], cs[[2]], cs[[3]] %||% "-", m$m, m$lo, m$hi, ref$overall$mean, ref$overall$ci_low, ref$overall$ci_high))
}
cat(sprintf("\nWorst difference in percentage points: %.4f (the package rounds to 0.01)\n", worst))
