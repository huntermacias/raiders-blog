#!/usr/bin/env python3
"""Fits how often an NFL game ends in a tie, for the season simulation (data/lab/tie-model.json, read by lib/ratings/ties.ts).

Ties are too rare to model directly (nine since 2017), so the chance is split into two parts that each have enough data:

  chance of overtime   a logistic regression on the size of the closing spread, regular-season games since 2012 (the first season of
                       the modified sudden-death rules); close matchups reach overtime slightly more often
  chance an overtime game ends level   the plain share since 2017, when the overtime period was cut from fifteen minutes to ten.
                       The 2025 change (both teams get a possession) is too recent to estimate on its own and is pooled in.

Source: nflverse nfldata games.csv (CC BY 4.0).   Run:  python scripts/forecast/tie_model.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

import evaluate as E
from common import REPO, games_file

OT_FROM, TIE_FROM = 2012, 2017


def main() -> int:
    g = pd.read_csv(games_file(), low_memory=False)
    r = g[(g["game_type"] == "REG") & g["home_score"].notna() & g["spread_line"].notna() & (g["season"] >= OT_FROM)]
    ot = r["overtime"].to_numpy(float)
    b = E.logit_fit(np.column_stack([np.ones(len(r)), r["spread_line"].abs().to_numpy()]), ot, l2=1e-9)
    t = r[(r["season"] >= TIE_FROM) & (r["overtime"] == 1)]
    ties = int((t["home_score"] == t["away_score"]).sum())
    out = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "nflverse nfldata games file, CC BY 4.0. Fitted by scripts/forecast/tie_model.py.",
        "overtime": {"intercept": round(float(b[0]), 4), "perPointOfSpread": round(float(b[1]), 5), "seasons": [OT_FROM, int(r["season"].max())], "games": int(len(r)), "overtimeGames": int(ot.sum())},
        "tieGivenOvertime": {"rate": round(ties / len(t), 4), "ties": ties, "overtimeGames": int(len(t)), "seasons": [TIE_FROM, int(t["season"].max())]},
    }
    path = REPO / "data" / "lab" / "tie-model.json"
    path.write_text(json.dumps(out, indent=1) + "\n")
    p0 = 1 / (1 + np.exp(-b[0])) * out["tieGivenOvertime"]["rate"]
    print(json.dumps(out, indent=1))
    print(f"a pick'em game ties {p0:.3%} of the time; wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
