#!/usr/bin/env python3
"""Back-test of forecasts made weeks ahead: the forecasts a season simulation is built from.

Before every week of every season, every game still to come that season is forecast from what was known then. A game appears once
for each earlier week, so rows are not independent; intervals come from resampling whole game-weeks. Quarterbacks are each team's
most recent starter (nobody knows a later week's starter in advance). "Market ratings" are the site's ratings backed out of the
closing spreads of the weeks played plus the lines posted for the week about to start, which is what the site can see when it
builds a forecast; a model that uses them is market-informed, not independent.

Rows for the week about to start (weeks_ahead 0) are left out here: those games have a posted line and are covered by backtest.py.

Run:  python scripts/forecast/horizon.py --split validation|test|live [--out docs/forecasting/horizon-validation.json]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

import evaluate as E
import features as F
import walk as W
from backtest import PARAMS, SPLITS

MODELS = {
    "coin flip": ("const", [], True),
    "home field only": ("fit", ["home"], True),
    "win percentage": ("fit", ["home", "winpct"], True),
    "site Elo 'The Math', as shipped": ("raw_elo", ["elo_site_math", 48.0], True),
    "site Elo, flat start each season, as shipped before Oct 2026": ("raw_elo", ["elo_restart", 48.0], True),
    "Elo, tuned (log margin)": ("fit", ["home", "elo_log"], True),
    "Kalman margin rating": ("fit", ["home", "kf_margin"], True),
    "Kalman margin, the filter's own probability (nothing fitted)": ("kf_probit", ["kf_margin"], True),
    "Kalman margin + quarterback": ("fit", ["home", "kf_margin", "qb_adj"], True),
    "Kalman margin + quarterback, shrinking with weeks ahead": ("fit", ["home", "kf_margin", "qb_adj", "kf_x_ahead", "qb_x_ahead"], True),
    "site ratings model (Elo + market ratings), in production": ("fit", ["home", "elo_site_ratings", "market"], False),
    "production formula, market ratings from weeks already played only": ("fit", ["home", "elo_site_ratings", "market_strict"], False),
    "market ratings only": ("fit", ["home", "market"], False),
    "Kalman margin + quarterback + market ratings": ("fit", ["home", "kf_margin", "qb_adj", "market"], False),
    "Kalman margin + market ratings": ("fit", ["home", "kf_margin", "market"], False),
}
BUCKETS = [("1 week ahead", 1, 1), ("2-4 weeks ahead", 2, 4), ("5-8 weeks ahead", 5, 8), ("9+ weeks ahead", 9, 99), ("all later weeks", 1, 99)]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", required=True, choices=["validation", "test", "live"])
    ap.add_argument("--out")
    ap.add_argument("--reference", default="site ratings model (Elo + market ratings), in production")
    args = ap.parse_args()
    from backtest import predict as _  # noqa: F401  (keeps the two scripts' model kinds in one place)
    import backtest as B

    g, tg, qg = F.load()
    params = {k: v for k, v in json.loads(PARAMS.read_text()).items() if not k.startswith("_")}
    ctx = F.build_context(g, tg, qg, params)
    idx, asof = F.horizon_pairs(g)
    df = F.table(ctx, idx, asof, known_qb=False)
    df = df[df["weeks_ahead"] >= 1].reset_index(drop=True)
    df["kf_x_ahead"] = df["kf_margin"] * df["weeks_ahead"] / 10.0
    df["qb_x_ahead"] = df["qb_adj"] * df["weeks_ahead"] / 10.0
    last = int(g.loc[g["played"], "season"].max())
    lo, hi = SPLITS.get(args.split, (last, last))
    seasons = list(range(lo, hi + 1))
    y = df["y"].to_numpy()
    sel = df["season"].isin(seasons).to_numpy() & ~np.isnan(y)
    cluster = (df["season"] * 100 + df["week"]).to_numpy()
    B.MODELS.update(MODELS)
    preds = {name: B.predict(df, name, seasons)[0] for name in MODELS}
    ref = preds[args.reference]
    out_rows = []
    print(f"{args.split}: seasons {lo}-{hi}; {int(sel.sum())} forecasts of {df.loc[sel, 'game_id'].nunique()} games. Differences are log loss vs '{args.reference}', 95% intervals from resampling game-weeks.")
    for label, a, b in BUCKETS:
        m0 = sel & (df["weeks_ahead"] >= a).to_numpy() & (df["weeks_ahead"] <= b).to_numpy()
        print(f"-- {label}: {int(m0.sum())} forecasts")
        for name, (_, _, indep) in MODELS.items():
            p = preds[name]
            m = m0 & ~np.isnan(p) & ~np.isnan(ref)
            s = E.summary(p[m], y[m])
            d, dlo, dhi = E.cluster_bootstrap(E.log_loss(p[m], y[m]) - E.log_loss(ref[m], y[m]), cluster[m])
            out_rows.append({"horizon": label, "model": name, "independent": indep, **s, "vsReference": [d, dlo, dhi]})
            print(f"   {('  ' if indep else 'M ') + name:64s} {s['logLoss']:.4f}  brier {s['brier']:.4f}  acc {s['accuracy']:.3f}  ece {s['ece']:.3f}  slope {s['calSlope']:.2f}   {d:+.4f} [{dlo:+.4f},{dhi:+.4f}]")
    if args.out:
        Path(args.out).write_text(json.dumps({"split": args.split, "seasons": [lo, hi], "reference": args.reference, "rows": out_rows}, indent=1) + "\n")
        print("wrote", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
