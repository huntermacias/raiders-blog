"""Walk-forward fitting: the forecast for a season is made by a model fitted only on the seasons before it."""

from __future__ import annotations

import numpy as np
import pandas as pd

from evaluate import logit_fit

FIRST_TRAIN = 2002


def _design(df: pd.DataFrame, cols: list[str]) -> np.ndarray:
    return df[cols].to_numpy(float)


def walk_forward(df: pd.DataFrame, cols: list[str], seasons: list[int], l2: float = 1.0, min_train_seasons: int = 4,
                 half_life: float | None = None, standardize: bool = True) -> tuple[np.ndarray, np.ndarray, dict]:
    """Returns (win probability, expected home margin, coefficients by season) for every row of df, NaN where no model could be
    fitted yet. Two models per season, both linear in `cols` with no intercept (a neutral-site game between equal teams is a coin
    flip, so home field has to be a column): a logistic regression for the result and a ridge regression for the margin.
    half_life (in seasons) down-weights old seasons when given."""
    p = np.full(len(df), np.nan)
    m = np.full(len(df), np.nan)
    coefs = {}
    X_all = _design(df, cols)
    y_all = df["y"].to_numpy(float)
    mar = df["margin"].to_numpy(float)
    se = df["season"].to_numpy()
    ok = ~np.isnan(y_all) & ~np.isnan(X_all).any(axis=1)
    for s in seasons:
        tr = ok & (se < s) & (se >= FIRST_TRAIN)
        te = se == s
        if len(np.unique(se[tr])) < min_train_seasons or not te.any():
            continue
        X = X_all[tr]
        scale = X.std(axis=0) if standardize else np.ones(X.shape[1])
        scale[scale == 0] = 1.0
        w = None if half_life is None else 0.5 ** ((s - 1 - se[tr]) / half_life)
        b = logit_fit(X / scale, y_all[tr], l2=l2, w=w) / scale
        Xs = X / scale
        ww = np.ones(len(Xs)) if w is None else w
        bm = np.linalg.solve((Xs * ww[:, None]).T @ Xs + l2 * np.eye(Xs.shape[1]), (Xs * ww[:, None]).T @ mar[tr]) / scale
        rows = te & ~np.isnan(X_all).any(axis=1)
        p[rows] = 1 / (1 + np.exp(-(X_all[rows] @ b)))
        m[rows] = X_all[rows] @ bm
        coefs[s] = {"win": dict(zip(cols, b.round(5))), "margin": dict(zip(cols, bm.round(5)))}
    return p, m, coefs
