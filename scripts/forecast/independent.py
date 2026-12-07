#!/usr/bin/env python3
"""Builds the independent model's current-season state: data/lab/independent-model.json.

The independent model is the best forecast found in the back-tests that never reads a betting line (docs/forecasting): a Bayesian
(Kalman) rating of scoring margin plus a quarterback adjustment. This script runs it over the whole history and stores, for the
season in progress, what it knew after each week: every team's rating and its uncertainty, home field, the most recent starting
quarterback and his value against the team's recent quarterback play, and the weights that turn those into a win chance and an
expected margin. The weights are fitted only on seasons before the current one.

lib/independent reads the file; "The Math" on the rankings page and the independent season simulation are built from it.

An announced quarterback change can be entered in data/lab/qb-overrides.json ({"LV": {"qb": "<gsis id>", "name": "...", "source":
"...", "at": "..."}}); the named passer's value is then used for that team's coming games. Without an entry, a team's most recent
starter is assumed, which is a statement of ignorance, not a prediction that he plays.

Run:  python scripts/forecast/independent.py [--refresh-hours 3]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd

import features as F
import ratings as R
import walk as W
from backtest import PARAMS
from common import CACHE, REPO, TEAMS

MODEL_ID = "rr-independent"
MODEL_VERSION = "1.0"
COLS = ["home", "kf_margin", "qb_adj"]


def strength_spread(hz: pd.DataFrame, p: np.ndarray, seasons: list[int]) -> float:
    """How much more teams' remaining win totals vary than independent games at these chances would allow, as the spread of one
    shared shock per team on the log-odds scale (the same estimator scripts/ratings/fit.py uses for the production model)."""
    num = den = 0.0
    ok = ~np.isnan(p) & ~hz["y"].isna().to_numpy() & hz["season"].isin(seasons).to_numpy() & (hz["weeks_ahead"] >= 0).to_numpy()
    d = hz[ok].assign(p=p[ok])
    for (_, _), grp in d.groupby(["season", "asof"]):
        for t in range(len(TEAMS)):
            mh, ma = grp["h"].to_numpy() == t, grp["a"].to_numpy() == t
            if not (mh.any() or ma.any()):
                continue
            pw = np.concatenate([grp["p"].to_numpy()[mh], 1 - grp["p"].to_numpy()[ma]])
            wins = np.concatenate([grp["y"].to_numpy()[mh], 1 - grp["y"].to_numpy()[ma]])
            w = pw * (1 - pw)
            num += (wins.sum() - pw.sum()) ** 2 - w.sum()
            den += w.sum() ** 2 + (w**2).sum()
    return math.sqrt(max(num, 0.0) / den)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(REPO / "data" / "lab" / "independent-model.json"))
    args = ap.parse_args()

    g, tg, qg = F.load()
    params = {k: v for k, v in json.loads(PARAMS.read_text()).items() if not k.startswith("_")}
    ctx = F.build_context(g, tg, qg, params)
    season = int(g.loc[g["played"], "season"].max())
    reg = g[(g["season"] == season) & g["reg"]]

    # weights: fitted on every season before this one
    idx, asof = F.game_week_pairs(g)
    h1 = F.table(ctx, idx, asof)
    _, _, coefs = W.walk_forward(h1, COLS, [season], l2=1.0)
    win, mar = coefs[season]["win"], coefs[season]["margin"]
    hidx, hasof = F.horizon_pairs(g)
    hz = F.table(ctx, hidx, hasof, known_qb=False)
    prior = [s for s in range(2006, season)]
    p_hz, _, _ = W.walk_forward(hz, COLS, prior, l2=1.0)
    sigma = strength_spread(hz, p_hz, prior)

    names = dict(zip(pd.concat([g["home_qb_id"], g["away_qb_id"]]), pd.concat([g["home_qb_name"], g["away_qb_name"]])))
    overrides_path = REPO / "data" / "lab" / "qb-overrides.json"
    overrides = json.loads(overrides_path.read_text()) if overrides_path.exists() else {}

    st = R.step_table(g)
    steps = st[st["season"] == season].sort_values("week")
    kf = ctx.kf["kf_margin"]
    weeks = {}
    played_by_week = reg.groupby("week")["played"].agg(["sum", "count"])
    last_started = int(reg.loc[reg["played"], "week"].max())
    # state after week w = the state saved before week w+1's games; after the last scheduled week, the final state
    week_steps = dict(zip(steps["week"].astype(int), steps["step"].astype(int)))
    reg_weeks = sorted(int(w) for w in reg["week"].unique())
    for w in [0] + [x for x in reg_weeks if x <= last_started]:
        nxt = w + 1
        key = week_steps.get(nxt, -1) if nxt in week_steps else -1
        mean, cov = kf.mean[key], kf.cov[key]
        qs = ctx.qb_snap[key]
        rec = ctx.record[key]
        weeks[str(w)] = {
            "complete": bool(w == 0 or played_by_week.loc[w, "sum"] == played_by_week.loc[w, "count"]),
            "rating": [round(float(v), 3) for v in mean[: len(TEAMS)]],
            "sd": [round(float(math.sqrt(cov[i, i])), 3) for i in range(len(TEAMS))],
            "homeField": round(float(mean[len(TEAMS)]), 3),
            "qbStarter": [None if q is None else names.get(q, str(q)) for q in qs.starter_id],
            "qbValue": [round(float(v), 4) for v in qs.starter_value],
            "qbTeam": [round(float(v), 4) for v in qs.incumbent],
            "wins": [float(v) for v in rec[0]],
            "games": [int(v) for v in rec[1]],
        }

    # announced starters for the coming games (applied on top of the latest week only)
    applied = {}
    if overrides:
        tr_vals = {}
        # value of any passer as of now, from the final tracker state
        final = ctx.qb_snap[-1]
        known = {q: v for q, v in zip(final.starter_id, final.starter_value)}
        latest = weeks[str(max(int(k) for k in weeks))]
        for team, o in overrides.items():
            if team not in TEAMS or not isinstance(o, dict) or "qb" not in o:
                continue
            i = TEAMS.index(team)
            val = known.get(o["qb"])
            if val is None:
                # a passer who has not started for anyone this season: priced as a newcomer unless he has history in the tracker
                val = float(np.nan)
            applied[team] = {**o, "value": None if val is None or np.isnan(val) else round(float(val), 4)}
            if applied[team]["value"] is not None:
                latest["qbStarter"][i] = o.get("name", o["qb"])
                latest["qbValue"][i] = applied[team]["value"]

    played = reg[reg["played"]]
    cutoff = None if played.empty else str(played["gameday"].max().date())
    snap = hashlib.sha256(json.dumps(weeks, sort_keys=True).encode()).hexdigest()[:12]
    sched = hashlib.sha256("|".join(f"{r.game_id}:{'' if pd.isna(r.home_score) else int(r.home_score)}-{'' if pd.isna(r.away_score) else int(r.away_score)}" for r in reg.sort_values("game_id").itertuples()).encode()).hexdigest()[:12]
    out = {
        "contract": {
            "model": MODEL_ID,
            "modelVersion": MODEL_VERSION,
            "purpose": "independent",
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "dataCutoff": cutoff,
            "scheduleSnapshot": sched,
            "ratingSnapshot": snap,
            "availabilitySnapshot": None if not applied else hashlib.sha256(json.dumps(applied, sort_keys=True).encode()).hexdigest()[:12],
            "sources": ["nflverse nfldata games.csv (scores, schedule, starting quarterbacks), CC BY 4.0", "nflverse-data play-by-play (expected points added per dropback), CC BY 4.0"],
            "method": "Kalman-filter rating of scoring margin (variances by maximum likelihood on 2002-2014) plus a quarterback adjustment; weights fitted on seasons before this one. See /lab/methodology.",
            "limits": ["Reads no betting line, injury report or depth chart.", "Assumes each team's most recent starting quarterback unless an announced change is entered by hand.", "Expected points added comes from a model fitted across seasons."],
        },
        "season": season,
        "throughWeek": last_started,
        "teams": TEAMS,
        "win": {k: float(v) for k, v in win.items()},
        "margin": {k: float(v) for k, v in mar.items()},
        "dropbacksPerGame": F.EXPECTED_DROPBACKS,
        "sigma": round(sigma, 4),
        "fitSeasons": [W.FIRST_TRAIN, season - 1],
        "kalman": params["kf_margin"],
        "qbOverrides": applied,
        "weeks": weeks,
    }
    with open(args.out, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    lv = TEAMS.index("LV")
    lw = weeks[str(last_started)]
    print(f"season {season} through week {last_started}; weights win {win} margin {mar}; strength spread {sigma:.3f}")
    print(f"LV rating {lw['rating'][lv]} +/- {lw['sd'][lv]}, QB {lw['qbStarter'][lv]} value {lw['qbValue'][lv]} vs team {lw['qbTeam'][lv]}; home field {lw['homeField']}")
    order = np.argsort(-np.array(lw["rating"]))
    print("top 5:", [(TEAMS[i], lw["rating"][i]) for i in order[:5]], "bottom 3:", [(TEAMS[i], lw["rating"][i]) for i in order[-3:]])
    print("wrote", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
