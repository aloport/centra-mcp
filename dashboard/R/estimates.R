# Fast design-based estimates for the dashboard.
#
# The dashboard needs some tens of thousands of estimates (every indicator, wave
# and group). centramcp's svy_frequencies() builds a survey design for each, which
# would take most of an hour. These functions compute the same numbers directly:
# the weighted share or mean of a domain, its Taylor-linearised standard error
# with the strata of the CENTRA's samples (province x size of municipality, one
# interview per PSU, single-PSU strata centred on the grand mean as with
# survey.lonely.psu = "adjust"), a logit interval with Student's t for shares as
# in centramcp::svy_frequencies(), and a normal interval for means as in
# centramcp::svy_mean(). check_estimates.R compares them with the package.

# The sample a wave's estimates are drawn from: weights, strata, and the rows
# with a valid weight.
# `weight_map` gives a weight for each code of a variable (the province
# coefficients reconstructed for December 2019, whose file has none).
wave_sample <- function(ds, weight_map = NULL) {
  ns <- asNamespace("centramcp")
  if (!is.null(weight_map)) {
    weight <- paste0("coeficientes por ", weight_map$variable)
    code <- as.character(ns$codes_of(ns$ds_col(ds, weight_map$variable)))
    w <- as.numeric(unlist(weight_map$weights)[code])
  } else {
    weight <- ns$detect_weight(ds)
    w <- if (is.null(weight)) rep(1, ds$n_rows) else as.numeric(ns$codes_of(ns$ds_col(ds, weight)))
  }
  frame <- !is.na(w) & w >= 0
  strata <- if (ns$STRATA_VARIABLE %in% ds$variables) ns$ds_col(ds, ns$STRATA_VARIABLE) else NULL
  if (!is.null(strata) && any(is.na(strata[frame]))) strata <- NULL
  list(w = ifelse(frame, w, 0), frame = frame, strata = if (!is.null(strata)) as.character(strata), weight = weight)
}

# Linearised variance of a ratio whose influence values are z (zero outside the
# domain), over the rows of the frame.
strat_variance <- function(z, strata, frame) {
  z <- z[frame]
  if (is.null(strata)) {
    n <- length(z)
    return(n / (n - 1) * sum((z - mean(z))^2))
  }
  h <- strata[frame]
  nh <- ave(z, h, FUN = length)
  zbar <- ave(z, h, FUN = mean)
  lonely <- nh == 1
  dev <- ifelse(lonely, z - mean(z), z - zbar)
  scale <- ifelse(lonely, 1, nh / (nh - 1))
  sum(scale * dev^2)
}

# Without strata the package uses its direct formula: sum over the domain of
# (w (x - m))^2 times n / (n - 1), n the size of the whole frame.
domain_se <- function(x, w, dom, est, sample) {
  W <- sum(w[dom])
  if (is.null(sample$strata)) {
    n <- sum(sample$frame)
    return(sqrt(n / (n - 1) * sum((w[dom] * (x[dom] - est))^2)) / W)
  }
  z <- numeric(length(x))
  z[dom] <- w[dom] * (x[dom] - est) / W
  sqrt(strat_variance(z, sample$strata, sample$frame))
}

domain_df <- function(dom, sample) {
  kept <- dom & sample$w > 0
  if (is.null(sample$strata)) sum(kept) - 1 else sum(kept) - length(unique(sample$strata[kept]))
}

# Share of `hit` among the rows of `dom`, in percent, with its interval.
share <- function(hit, dom, sample, level = 0.95) {
  dom <- dom & sample$frame & sample$w > 0
  n <- sum(dom)
  if (n == 0) {
    return(NULL)
  }
  w <- sample$w
  x <- as.numeric(hit)
  if (sum(w[dom]) <= 0) {
    return(NULL)
  }
  p <- sum(w[dom] * x[dom]) / sum(w[dom])
  se <- domain_se(x, w, dom, p, sample)
  ci <- if (p > 0 && p < 1) {
    half <- stats::qt(1 - (1 - level) / 2, domain_df(dom, sample)) * se / (p * (1 - p))
    stats::plogis(stats::qlogis(p) + c(-half, half))
  } else {
    c(p, p)
  }
  list(p = 100 * p, lo = 100 * ci[1], hi = 100 * ci[2], n = n, se = 100 * se)
}

# Ratio of two totals among the rows of `dom`, in percent, with its interval:
# the share of all mentions of a multiple-answer question that go to one answer
# (y, the mentions of that answer by each person; x, all the person's mentions),
# the basis of the CENTRA's published tables for those questions.
ratio_share <- function(y, x, dom, sample, level = 0.95) {
  dom <- dom & sample$frame & sample$w > 0
  n <- sum(dom)
  w <- sample$w
  X <- sum(w[dom] * x[dom])
  if (n == 0 || X == 0) {
    return(NULL)
  }
  r <- sum(w[dom] * y[dom]) / X
  if (is.null(sample$strata)) {
    m <- sum(sample$frame)
    se <- sqrt(m / (m - 1) * sum((w[dom] * (y[dom] - r * x[dom]))^2)) / X
  } else {
    z <- numeric(length(y))
    z[dom] <- w[dom] * (y[dom] - r * x[dom]) / X
    se <- sqrt(strat_variance(z, sample$strata, sample$frame))
  }
  ci <- if (r > 0 && r < 1) {
    half <- stats::qt(1 - (1 - level) / 2, domain_df(dom, sample)) * se / (r * (1 - r))
    stats::plogis(stats::qlogis(r) + c(-half, half))
  } else {
    c(r, r)
  }
  list(p = 100 * r, lo = 100 * ci[1], hi = 100 * ci[2], n = n, se = 100 * se)
}

# Mean of `x` among the rows of `dom`, with its interval.
mean_ci <- function(x, dom, sample, level = 0.95) {
  dom <- dom & !is.na(x) & sample$frame & sample$w > 0
  n <- sum(dom)
  if (n < 2) {
    return(NULL)
  }
  w <- sample$w
  if (sum(w[dom]) <= 0) {
    return(NULL)
  }
  m <- sum(w[dom] * x[dom]) / sum(w[dom])
  se <- domain_se(ifelse(is.na(x), 0, x), w, dom, m, sample)
  half <- stats::qnorm(1 - (1 - level) / 2) * se
  list(m = m, lo = m - half, hi = m + half, n = n, se = se)
}

# Rows that centramcp leaves out of a variable's estimates in its default
# conventions (system missing, declared missing that is not a labelled
# non-answer): its `asked` rows are the rest.
asked_rows <- function(ds, var) {
  ns <- asNamespace("centramcp")
  v <- ns$codes_of(ns$ds_col(ds, var))
  out <- ns$value_exclusions(ds, var, v, drop_dk_na = FALSE, keep_declared_missing = FALSE)
  !Reduce(`|`, lapply(out, function(e) e$hit & !is.na(e$hit)), rep(FALSE, length(v)))
}
