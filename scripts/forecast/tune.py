#!/usr/bin/env python3
"""Chooses the settings of the rating systems on the training seasons only (2002-2014).

Nothing after 2014 is read when a setting is chosen, so the validation seasons (2015-2020) can be used to pick between models and
the test seasons (2021-2025) stay untouched until the end. Each family is searched on a small grid and scored by a walk-forward
forecast inside the training seasons (the forecast for a season is fitted on the seasons before it). The whole search is printed,
so a setting that looks arbitrary can be traced to the number that chose it. Results go to scripts/forecast/params.json.

Run:  python scripts/forecast/tune.py [--part elo|kalman|offdef|qb|all]
"""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path

import numpy as np

import evaluate as E
import features as F
import ratings as R
import walk as W

TRAIN = (2002, 2014)
SCORED = list(range(2007, 2015))  # seasons inside the training window that get a walk-forward forecast
OUT = Path(__file__).with_name("params.json")


def score(df, cols, kind="logloss"):
    p, m, _ = W.walk_forward(df, cols, SCORED, l2=1.0)
    ok = ~np.isnan(p)
    if kind == "logloss":
        return float(E.log_loss(p[ok], df["y"].to_numpy()[ok]).mean())
    return float(np.sqrt(((m[ok] - df["margin"].to_numpy()[ok]) ** 2).mean()))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--part", default="all")
    args = ap.parse_args()
    g, tg, qg = F.load()
    params = json.loads(OUT.read_text()) if OUT.exists() else {}
    idx, asof = F.game_week_pairs(g)
    keep = (g.loc[idx, "season"] <= TRAIN[1]).to_numpy()
    idx, asof = idx[keep], asof[keep]
    base = F.Context(g=g)
    d0 = g.loc[idx]
    frame = lambda: __import__("pandas").DataFrame({"season": d0["season"].to_numpy(), "margin": d0["margin"].to_numpy(), "home": np.where(d0["neutral"], 0.0, 1.0),
                                                    "y": np.where(d0["margin"] > 0, 1.0, np.where(d0["margin"] < 0, 0.0, 0.5))})
    h, a = d0["h"].to_numpy(), d0["a"].to_numpy()

    if args.part in ("elo", "all"):
        print("== Elo (log margin multiplier): walk-forward log loss on", SCORED[0], "-", SCORED[-1])
        best = None
        for k, hfa, carry in itertools.product([10, 14, 18, 22, 26, 30], [25, 45, 65], [0.4, 0.55, 0.7, 0.85]):
            s = R.run_elo(g[g["season"] <= TRAIN[1]], k, hfa, carry, "log")
            df = frame()
            df["elo"] = np.array([s[int(t)][i] - s[int(t)][j] for t, i, j in zip(asof, h, a)]) / 100
            v = score(df, ["home", "elo"])
            print(f"  k={k:>2} hfa={hfa:>2} carry={carry:.2f}  {v:.5f}")
            if best is None or v < best[0]:
                best = (v, k, hfa, carry)
        print("  chosen:", best)
        params["elo_log"] = {"k": float(best[1]), "hfa": float(best[2]), "carry": float(best[3]), "mov": "log"}

    if args.part in ("kalman", "all"):
        obs = F.kalman_obs(g, tg)
        train = (g["season"] >= TRAIN[0]) & (g["season"] <= TRAIN[1]) & g["played"]
        starts = {"kf_margin": R.KalmanParams(13.0, 0.6, 0.6, 2.5, 2.5, 0.3), "kf_eff": R.KalmanParams(11.0, 0.6, 0.6, 2.5, 2.0, 0.3)}
        for name in ("kf_margin", "kf_eff"):
            p, nll = R.fit_kalman(g, obs[name], train & obs[name].notna(), starts[name])
            print(f"== {name}: maximum likelihood on {TRAIN[0]}-{TRAIN[1]}: {p}  (negative log likelihood {nll:.1f})")
            params[name] = p.__dict__

    if args.part in ("offdef", "all"):
        rows = F.offdef_rows(g[g["season"] <= TRAIN[1]], tg)
        gt = g[g["season"] <= TRAIN[1]]
        for unit in ("pass", "rush"):
            print(f"== offense/defense per play, {unit}: walk-forward margin RMSE")
            best = None
            for hl, keep_, lam in itertools.product([4, 8, 16, 32], [0.3, 0.5, 0.7], [1, 3, 6, 12]):
                ctx = F.Context(g=gt)
                F.add_offdef(ctx, rows, unit, {"half_life": hl, "season_keep": keep_, "lam": lam})
                o, dd = ctx.snaps[f"offdef_{unit}_off"], ctx.snaps[f"offdef_{unit}_def"]
                df = frame()
                df["x"] = np.array([(o[int(t)][i] - dd[int(t)][j]) - (o[int(t)][j] - dd[int(t)][i]) for t, i, j in zip(asof, h, a)])
                v = score(df, ["home", "x"], "rmse")
                print(f"  half_life={hl:>2} season_keep={keep_:.1f} lam={lam:>2}  {v:.4f}")
                if best is None or v < best[0]:
                    best = (v, hl, keep_, lam)
            print("  chosen:", best)
            params[f"offdef_{unit}"] = {"half_life": float(best[1]), "season_keep": float(best[2]), "lam": float(best[3])}

    if args.part in ("qb", "all"):
        print("== quarterback value: walk-forward margin RMSE of [home, kalman margin rating, quarterback adjustment]")
        gt = g[g["season"] <= TRAIN[1]]
        kp = R.KalmanParams(**params["kf_margin"])
        run = R.run_kalman(gt, F.kalman_obs(gt, tg)["kf_margin"], kp)
        kfd = np.array([run.mean[int(t)][i] - run.mean[int(t)][j] for t, i, j in zip(asof, h, a)])
        df0 = frame()
        df0["kf"] = kfd
        print(f"  without a quarterback adjustment: {score(df0, ['home', 'kf'], 'rmse'):.4f}")
        best = None
        for decay, prior, team_decay in itertools.product([0.94, 0.97, 0.985], [100, 250, 500], [0.6, 0.8, 0.9]):
            ctx = F.Context(g=gt)
            F.add_qb(ctx, qg[qg["season"] <= TRAIN[1]], {"decay": decay, "prior_db": prior, "novice_db": 200.0, "team_decay": team_decay})
            kq = ctx.qb_known.loc[idx]
            df = df0.copy()
            df["qb"] = ((kq["qv_h"] - kq["qi_h"]) - (kq["qv_a"] - kq["qi_a"])).to_numpy() * F.EXPECTED_DROPBACKS
            v = score(df, ["home", "kf", "qb"], "rmse")
            print(f"  decay={decay} prior_db={prior:>3} team_decay={team_decay}  {v:.4f}")
            if best is None or v < best[0]:
                best = (v, decay, prior, team_decay)
        print("  chosen:", best)
        params["qb"] = {"decay": best[1], "prior_db": float(best[2]), "novice_db": 200.0, "team_decay": best[3]}

    params["_chosenOn"] = f"{TRAIN[0]}-{TRAIN[1]}"
    OUT.write_text(json.dumps(params, indent=1) + "\n")
    print("wrote", OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
