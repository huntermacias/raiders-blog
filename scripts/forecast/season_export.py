#!/usr/bin/env python3
"""Exports every finished season since 2002 for the season-simulation back-test (scripts/forecast/season-replay.ts).

For each season S the file holds the schedule with scores and closing spreads, the playoff field that actually happened, and what
each forecasting model would have been at the time:

  site          the production ratings model (lib/ratings): starting Elo and market ratings carried in from S-1, and the weights
                of its two formulas fitted only on seasons before S
  independent   for every "weeks played so far" cut, the walk-forward win chance of every later game from the selected independent
                model (Kalman margin rating + quarterback), also fitted only on seasons before S

Written to the cache folder, not the repository: it is large and can be rebuilt at any time.

Run:  python scripts/forecast/season_export.py [--out <cache>/season-replay.json]
"""

from __future__ import annotations

import argparse
import json

import numpy as np

import features as F
import walk as W
from backtest import PARAMS
from common import CACHE, TEAMS

FIRST = 2006  # the first season with at least four earlier seasons (2002-2005) to fit on


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(CACHE / "season-replay.json"))
    args = ap.parse_args()
    g, tg, qg = F.load()
    params = {k: v for k, v in json.loads(PARAMS.read_text()).items() if not k.startswith("_")}
    ctx = F.build_context(g, tg, qg, params)

    done = [int(s) for s, d in g[g["reg"]].groupby("season") if d["played"].all() and (g[(g["season"] == s) & ~g["reg"]]["played"].sum() > 0)]
    seasons = [s for s in done if s >= FIRST]

    # game-week rows: the line formula
    idx, asof = F.game_week_pairs(g)
    h1 = F.table(ctx, idx, asof)
    h1["spread10"] = h1["spread"] / 10.0
    _, _, line_coefs = W.walk_forward(h1, ["spread10"], seasons, l2=1e-6, standardize=False)

    # horizon rows: the later-games formula and the independent model
    idx, asof = F.horizon_pairs(g)
    hz = F.table(ctx, idx, asof, known_qb=False)
    hz["elo100"] = hz["elo_site_ratings"] / 100.0
    hz["market10"] = hz["market"] / 10.0
    later = hz[hz["weeks_ahead"] >= 1].reset_index(drop=True)
    _, _, far_coefs = W.walk_forward(later, ["home", "elo100", "market10"], seasons, l2=1e-6, standardize=False)
    p_ind, _, _ = W.walk_forward(hz, ["home", "kf_margin", "qb_adj"], seasons, l2=1.0)
    hz["p_ind"] = p_ind
    hz["cut"] = hz["asof"].map(ctx.week_of) - 1

    out = {}
    for s in seasons:
        reg = g[(g["season"] == s) & g["reg"]]
        post = g[(g["season"] == s) & ~g["reg"] & g["played"]]
        wc = post[post["game_type"] == "WC"]
        div = post[post["game_type"] == "DIV"]
        field = sorted(set(post["home_team"]) | set(post["away_team"]))
        bye = sorted((set(div["home_team"]) | set(div["away_team"])) - (set(wc["home_team"]) | set(wc["away_team"])))
        first_step = int(reg["step"].min())
        rows = hz[hz["season"] == s]
        ind = {}
        for cut, d in rows.groupby("cut"):
            ind[str(int(cut))] = {gid: round(float(p), 5) for gid, p in zip(d["game_id"], d["p_ind"]) if not np.isnan(p)}
        out[str(s)] = {
            "format": {"wildCards": 3 if s >= 2020 else 2, "byes": 1 if s >= 2020 else 2},
            "games": [
                {"id": r.game_id, "week": int(r.week), "home": r.home_team, "away": r.away_team, "homeScore": int(r.home_score), "awayScore": int(r.away_score),
                 **({"spread": float(r.spread_line)} if not np.isnan(r.spread_line) else {}), **({"neutral": True} if r.neutral else {})}
                for r in reg.sort_values(["week", "gameday", "game_id"]).itertuples()
            ],
            "playoffTeams": field,
            "byeTeams": bye,
            "site": {
                "teams": TEAMS,
                "elo": [round(float(v), 4) for v in ctx.snaps["elo_site_ratings"][first_step]],
                "market": [round(float(v), 4) for v in ctx.market_priors[s]],
                "far": {"home": float(far_coefs[s]["win"]["home"]), "elo": float(far_coefs[s]["win"]["elo100"]), "market": float(far_coefs[s]["win"]["market10"])},
                "line": float(line_coefs[s]["win"]["spread10"]),
            },
            "independent": ind,
        }
        print(s, len(reg), "games; field", len(field), "byes", bye, "far", out[str(s)]["site"]["far"], "line", round(out[str(s)]["site"]["line"], 4))
    with open(args.out, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print("wrote", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
