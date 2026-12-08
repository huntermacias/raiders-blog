"""Scoring rules, calibration and resampling used by the back-test. Ties count as half a win for the home team throughout."""

from __future__ import annotations

import numpy as np

EPS = 1e-6


def log_loss(p, y):
    p = np.clip(p, EPS, 1 - EPS)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def brier(p, y):
    return (p - y) ** 2


def auc(p, y):
    """Chance a home win was given a higher probability than a home loss (ties in the game left out)."""
    m = y != 0.5
    p, y = p[m], y[m]
    order = np.argsort(p, kind="mergesort")
    ranks = np.empty(len(p))
    ranks[order] = np.arange(1, len(p) + 1)
    # average ranks for tied probabilities
    sp = p[order]
    i = 0
    while i < len(sp):
        j = i
        while j + 1 < len(sp) and sp[j + 1] == sp[i]:
            j += 1
        if j > i:
            ranks[order[i : j + 1]] = (i + j + 2) / 2.0
        i = j + 1
    n1, n0 = (y == 1).sum(), (y == 0).sum()
    if n1 == 0 or n0 == 0:
        return float("nan")
    return float((ranks[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def ece(p, y, bins: int = 10):
    """Expected calibration error on the favorite's side (probabilities folded to 0.5-1), equal-width bins."""
    f = np.where(p >= 0.5, p, 1 - p)
    w = np.where(p >= 0.5, y, 1 - y)
    edges = np.linspace(0.5, 1.0, bins + 1)
    idx = np.clip(np.digitize(f, edges) - 1, 0, bins - 1)
    tot = 0.0
    for k in range(bins):
        m = idx == k
        if m.any():
            tot += m.sum() * abs(f[m].mean() - w[m].mean())
    return float(tot / len(p))


def calibration_slope(p, y):
    """Slope and intercept of a logistic regression of the result on the forecast's log-odds: 1 and 0 when perfectly calibrated;
    a slope under 1 means the forecasts are too extreme."""
    z = np.log(np.clip(p, EPS, 1 - EPS) / (1 - np.clip(p, EPS, 1 - EPS)))
    X = np.column_stack([np.ones(len(z)), z])
    b = logit_fit(X, y)
    return float(b[1]), float(b[0])


def logit_fit(X, y, l2=1e-6, w=None):
    b = np.zeros(X.shape[1])
    w = np.ones(len(y)) if w is None else w
    for _ in range(60):
        p = 1 / (1 + np.exp(-(X @ b)))
        g = X.T @ (w * (y - p)) - l2 * b
        hess = (X * (w * p * (1 - p) + 1e-9)[:, None]).T @ X + l2 * np.eye(len(b))
        step = np.linalg.solve(hess, g)
        b += step
        if np.abs(step).max() < 1e-9:
            break
    return b


def summary(p, y, margin_pred=None, margin=None) -> dict:
    ok = ~np.isnan(y) & ~np.isnan(p)
    p, y = p[ok], y[ok]
    dec = y != 0.5
    out = {
        "n": int(len(y)),
        "logLoss": float(log_loss(p, y).mean()),
        "brier": float(brier(p, y).mean()),
        "accuracy": float(((p > 0.5) == (y > 0.5))[dec].mean()),
        "auc": auc(p, y),
        "ece": ece(p, y),
    }
    s, i = calibration_slope(p, y)
    out["calSlope"], out["calIntercept"] = s, i
    if margin_pred is not None:
        e = (margin_pred[ok] - margin[ok])
        out["marginMAE"] = float(np.abs(e).mean())
        out["marginRMSE"] = float(np.sqrt((e**2).mean()))
    return out


def cluster_bootstrap(values: np.ndarray, clusters: np.ndarray, draws: int = 2000, seed: int = 7) -> tuple[float, float, float]:
    """Mean of `values` with a 95% interval from resampling whole clusters (a season-week, or a season) with replacement.
    Games in the same week share teams and news, and the same game forecast from several earlier weeks is one game, so rows
    are not independent; resampling clusters keeps the interval honest."""
    rng = np.random.default_rng(seed)
    ids, inv = np.unique(clusters, return_inverse=True)
    sums = np.bincount(inv, weights=values, minlength=len(ids))
    cnts = np.bincount(inv, minlength=len(ids)).astype(float)
    pick = rng.integers(0, len(ids), size=(draws, len(ids)))
    means = sums[pick].sum(axis=1) / cnts[pick].sum(axis=1)
    lo, hi = np.percentile(means, [2.5, 97.5])
    return float(values.mean()), float(lo), float(hi)
