#!/usr/bin/env python3
"""Walk-forward back-test of game forecasts made at the start of each game's own week.

Three periods, used for three different jobs and never mixed:
  training    2002-2014   rating settings are chosen here (tune.py)
  validation  2015-2020   candidate models are compared here and one is picked
  test        2021-2025   scored once, after the pick, and reported whatever it says
The season in progress is reported separately as "live".

Every forecast for season S comes from a model fitted on seasons before S, using ratings that had only seen games before the
forecast's week. Independent models never read a betting line. Market models are labelled as such and are not evidence of
independent accuracy: a model that reads the spread is mostly the spread.

Run:  python scripts/forecast/backtest.py --split validation|test|live [--out docs/forecasting/backtest-validation.json]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

import evaluate as E
import features as F
import walk as W

SPLITS = {"validation": (2015, 2020), "test": (2021, 2025)}
PARAMS = Path(__file__).with_name("params.json")

CORE = ["home", "kf_margin", "kf_eff"]
FULL = CORE + ["pass_net", "rush_net", "qb_adj", "rest_diff", "bye_diff", "div"]

# name -> (kind, columns, independent of betting lines?)
MODELS: dict[str, tuple[str, list[str], bool]] = {
    "coin flip": ("const", [], True),
    "home field only": ("fit", ["home"], True),
    "win percentage": ("fit", ["home", "winpct"], True),
    "site Elo 'The Math', as shipped": ("raw_elo", ["elo_site_math", 48.0], True),
    "site Elo, flat start each season, as shipped before Oct 2026": ("raw_elo", ["elo_restart", 48.0], True),
    "site Elo 'The Math', recalibrated": ("fit", ["home", "elo_site_math"], True),
    "Elo, tuned (log margin)": ("fit", ["home", "elo_log"], True),
    "Kalman margin rating": ("fit", ["home", "kf_margin"], True),
    "Kalman efficiency rating": ("fit", ["home", "kf_eff"], True),
    "Kalman margin + efficiency": ("fit", CORE, True),
    "offense/defense per play": ("fit", ["home", "pass_net", "rush_net"], True),
    "Kalman + offense/defense": ("fit", CORE + ["pass_net", "rush_net"], True),
    "Kalman + quarterback": ("fit", CORE + ["qb_adj"], True),
    "Kalman + quarterback (starter not known ahead)": ("fit", CORE + ["qb_adj_expected"], True),
    "Kalman margin, the filter's own probability (nothing fitted)": ("kf_probit", ["kf_margin"], True),
    "Kalman margin + quarterback (no efficiency rating)": ("fit", ["home", "kf_margin", "qb_adj"], True),
    "tuned Elo + quarterback": ("fit", ["home", "elo_log", "qb_adj"], True),
    "tuned Elo + Kalman margin + quarterback": ("fit", ["home", "elo_log_100", "kf_margin", "qb_adj"], True),
    "Kalman margin + quarterback level": ("fit", ["home", "kf_margin", "qb_level"], True),
    "Kalman + rest": ("fit", CORE + ["rest_diff", "bye_diff"], True),
    "Kalman + division game": ("fit", CORE + ["div"], True),
    "full independent": ("fit", FULL, True),
    "full independent, recent seasons weighted (half-life 6)": ("fit_hl", FULL, True),
    "Kalman + quarterback, recent seasons weighted (half-life 6)": ("fit_hl", CORE + ["qb_adj"], True),
    "gradient boosting on the full set": ("gbm", FULL, True),
    "closing spread (market)": ("fit", ["spread"], False),
    "closing spread + full independent": ("fit", ["spread"] + FULL, False),
    "site ratings model for later games (Elo + market ratings)": ("fit", ["home", "elo_site_ratings", "market"], False),
    "site ratings model, market ratings from past weeks only": ("fit", ["home", "elo_site_ratings", "market_strict"], False),
    "Kalman + quarterback + market ratings (past weeks only)": ("fit", CORE + ["qb_adj", "market_strict"], False),
}


def predict(df: pd.DataFrame, name: str, seasons: list[int]) -> tuple[np.ndarray, np.ndarray | None, dict]:
    kind, cols, _ = MODELS[name]
    if kind == "const":
        return np.where(df["season"].isin(seasons), 0.5, np.nan), None, {}
    if kind == "raw_elo":
        d = df[cols[0]].to_numpy() + cols[1] * df["home"].to_numpy()
        p = 1 / (1 + 10 ** (-d / 400))
        return np.where(df["season"].isin(seasons), p, np.nan), None, {}
    if kind == "kf_probit":
        from scipy.stats import norm

        n = cols[0]
        mu = df[n].to_numpy() + df[n + "_hfa"].to_numpy()
        sd = np.sqrt(df[n + "_obs_sd"].to_numpy() ** 2 + df[n + "_var"].to_numpy() + 2 * df[n + "_drift_sd"].to_numpy() ** 2 * np.maximum(df["weeks_ahead"].to_numpy(), 0))
        return np.where(df["season"].isin(seasons), norm.cdf(mu / sd), np.nan), np.where(df["season"].isin(seasons), mu, np.nan), {}
    if kind == "gbm":
        from sklearn.ensemble import HistGradientBoostingClassifier

        p = np.full(len(df), np.nan)
        se = df["season"].to_numpy()
        y = df["y"].to_numpy()
        X = df[cols].to_numpy(float)
        for s in seasons:
            tr = (se < s) & (se >= W.FIRST_TRAIN) & (y != 0.5) & ~np.isnan(y)
            te = se == s
            if not te.any():
                continue
            gb = HistGradientBoostingClassifier(max_depth=3, learning_rate=0.04, max_iter=150, l2_regularization=1.0, min_samples_leaf=40, random_state=0)
            gb.fit(X[tr], y[tr])
            p[te] = gb.predict_proba(X[te])[:, 1]
        return p, None, {}
    hl = 6.0 if kind == "fit_hl" else None
    return W.walk_forward(df, cols, seasons, l2=1.0, half_life=hl)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", required=True, choices=["validation", "test", "live"])
    ap.add_argument("--out")
    ap.add_argument("--reference", default="site Elo 'The Math', recalibrated")
    args = ap.parse_args()

    g, tg, qg = F.load()
    params = {k: v for k, v in json.loads(PARAMS.read_text()).items() if not k.startswith("_")}
    ctx = F.build_context(g, tg, qg, params)
    idx, asof = F.game_week_pairs(g)
    df = F.table(ctx, idx, asof)
    df["elo_log_100"] = df["elo_log"] / 100.0
    last = int(g.loc[g["played"], "season"].max())
    lo, hi = SPLITS.get(args.split, (last, last))
    seasons = list(range(lo, hi + 1))
    sel = df["season"].isin(seasons).to_numpy() & ~df["y"].isna().to_numpy()
    y = df["y"].to_numpy()
    mar = df["margin"].to_numpy()
    week_cluster = (df["season"] * 100 + df["week"]).to_numpy()

    preds, margins, coefs = {}, {}, {}
    for name in MODELS:
        preds[name], margins[name], coefs[name] = predict(df, name, seasons)
    ref = preds[args.reference]
    mkt = preds["closing spread (market)"]
    rows = []
    for name, (kind, cols, indep) in MODELS.items():
        p = preds[name]
        m = sel & ~np.isnan(p)
        s = E.summary(p[m], y[m], None if margins[name] is None else margins[name][m], mar[m])
        both = m & ~np.isnan(ref)
        d, dlo, dhi = E.cluster_bootstrap(E.log_loss(p[both], y[both]) - E.log_loss(ref[both], y[both]), week_cluster[both])
        bm = m & ~np.isnan(mkt)
        dm, dmlo, dmhi = E.cluster_bootstrap(E.log_loss(p[bm], y[bm]) - E.log_loss(mkt[bm], y[bm]), week_cluster[bm])
        rows.append({"model": name, "independent": indep, **s, "vsReference": [d, dlo, dhi], "vsMarket": [dm, dmlo, dmhi]})
    by_season = {}
    for name in MODELS:
        p = preds[name]
        by_season[name] = {int(s): round(float(E.log_loss(p[sel & (df["season"] == s)], y[sel & (df["season"] == s)]).mean()), 4) for s in seasons}

    print(f"{args.split}: seasons {lo}-{hi}, {int(sel.sum())} games. Log-loss differences are vs '{args.reference}' and vs the closing spread, with 95% intervals from resampling weeks.")
    print(f"{'model':62s} {'n':>5s} {'logloss':>8s} {'brier':>7s} {'acc':>6s} {'auc':>6s} {'ece':>6s} {'slope':>6s} {'MAE':>6s} {'RMSE':>6s}  {'vs ref (95%)':>26s}  {'vs market (95%)':>26s}")
    for r in rows:
        mae = f"{r['marginMAE']:.2f}" if "marginMAE" in r else "  -"
        rmse = f"{r['marginRMSE']:.2f}" if "marginRMSE" in r else "  -"
        v, vm = r["vsReference"], r["vsMarket"]
        print(f"{('  ' if r['independent'] else 'M ') + r['model']:62s} {r['n']:5d} {r['logLoss']:8.4f} {r['brier']:7.4f} {r['accuracy']:6.3f} {r['auc']:6.3f} {r['ece']:6.3f} {r['calSlope']:6.2f} {mae:>6s} {rmse:>6s}  {v[0]:+.4f} [{v[1]:+.4f},{v[2]:+.4f}]  {vm[0]:+.4f} [{vm[1]:+.4f},{vm[2]:+.4f}]")
    last_coefs = {n: c[max(c)] for n, c in coefs.items() if c}
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"split": args.split, "seasons": [lo, hi], "games": int(sel.sum()), "reference": args.reference, "params": params,
                                   "models": rows, "logLossBySeason": by_season, "coefficientsLastSeason": last_coefs}, indent=1) + "\n")
        print("wrote", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
