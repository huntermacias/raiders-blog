#!/usr/bin/env python3
"""Collects the back-test results the public methodology page shows into one small file, data/lab/forecast-validation.json.

It only copies numbers the other scripts wrote (docs/forecasting/*.json); nothing is computed or rounded up here beyond the
display precision, so every figure on the page can be traced to the run that produced it.

Run:  python scripts/forecast/publish.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

from common import REPO

DOCS = REPO / "docs" / "forecasting"

GAME_WEEK = [
    ("coin flip", "A coin flip", "independent"),
    ("home field only", "Home field only", "independent"),
    ("win percentage", "Win percentage so far", "independent"),
    ("site Elo, flat start each season, as shipped before Oct 2026", "The site's first Elo (flat start every season)", "independent"),
    ("site Elo 'The Math', as shipped", "\"The Math\" Elo, as it runs on the rankings page", "independent"),
    ("site Elo 'The Math', recalibrated", "\"The Math\" Elo, recalibrated", "independent"),
    ("Elo, tuned (log margin)", "Elo, tuned", "independent"),
    ("Kalman margin rating", "Bayesian margin rating", "independent"),
    ("offense/defense per play", "Opponent-adjusted offense and defense per play", "independent"),
    ("Kalman + quarterback (starter not known ahead)", "Bayesian rating + quarterback (last week's starter assumed)", "independent"),
    ("Kalman margin + quarterback (no efficiency rating)", "Bayesian rating + quarterback (selected independent model)", "independent"),
    ("full independent", "Everything: ratings, per-play efficiency, quarterback, rest, division", "independent"),
    ("gradient boosting on the full set", "Gradient boosting on everything", "independent"),
    ("site ratings model for later games (Elo + market ratings)", "The production model's ratings formula", "market"),
    ("closing spread (market)", "The closing point spread", "market"),
    ("closing spread + full independent", "The closing spread plus everything above", "market"),
]
HORIZON = [
    ("coin flip", "A coin flip", "independent"),
    ("win percentage", "Win percentage so far", "independent"),
    ("site Elo 'The Math', as shipped", "\"The Math\" Elo, as it runs on the rankings page", "independent"),
    ("Elo, tuned (log margin)", "Elo, tuned", "independent"),
    ("Kalman margin rating", "Bayesian margin rating", "independent"),
    ("Kalman margin + quarterback", "Bayesian rating + quarterback", "independent"),
    ("market ratings only", "Ratings backed out of the spreads only", "market"),
    ("Kalman margin + quarterback + market ratings", "Bayesian rating + quarterback + spread ratings", "market"),
    ("production formula, market ratings from weeks already played only", "The production model, without the coming week's closing lines", "market"),
    ("site ratings model (Elo + market ratings), in production", "The production model (Elo + spread ratings)", "market"),
]


def r(x, n=4):
    return None if x is None else round(float(x), n)


def main() -> int:
    out = {"generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "periods": {"training": [2002, 2014], "validation": [2015, 2020], "test": [2021, 2025]}}

    gw = {}
    for split in ("validation", "test", "live"):
        d = json.loads((DOCS / f"backtest-{split}.json").read_text())
        by = {m["model"]: m for m in d["models"]}
        gw[split] = {"seasons": d["seasons"], "games": d["games"], "rows": [
            {"label": label, "kind": kind, "logLoss": r(by[k]["logLoss"]), "brier": r(by[k]["brier"]), "accuracy": r(by[k]["accuracy"], 3), "calSlope": r(by[k]["calSlope"], 2),
             "marginMAE": r(by[k].get("marginMAE"), 2), "vsMarket": [r(v) for v in by[k]["vsMarket"]], "selected": k == "Kalman margin + quarterback (no efficiency rating)"}
            for k, label, kind in GAME_WEEK]}
    out["gameWeek"] = gw

    hz = {}
    for split in ("validation", "test"):
        d = json.loads((DOCS / f"horizon-{split}.json").read_text())
        rows = []
        for k, label, kind in HORIZON:
            cells = {x["horizon"]: x for x in d["rows"] if x["model"] == k}
            rows.append({"label": label, "kind": kind, "production": k.endswith("in production"),
                         "logLoss": {h: r(c["logLoss"]) for h, c in cells.items()}, "calSlope": {h: r(c["calSlope"], 2) for h, c in cells.items()},
                         "vsProduction": [r(v) for v in cells["all later weeks"]["vsReference"]], "n": cells["all later weeks"]["n"]})
        hz[split] = {"seasons": d["seasons"], "rows": rows}
    out["weeksAhead"] = hz

    av = DOCS / "availability.json"
    if av.exists():
        out["availability"] = json.loads(av.read_text())

    d = json.loads((DOCS / "season-replay.json").read_text())
    season = {"runs": []}
    for run in d["runs"]:
        entry = {"mode": run["mode"], "sigma": run["sigma"], "sims": run["sims"], "periods": {}}
        for per in ("validation", "test"):
            p = run["periods"][per]
            entry["periods"][per] = {g: {"brier": r(p[g]["brier"]), "vsProduction": [r(v) for v in p[g].get("brierVsReference", [0, 0, 0])]} for g in ("playoffs", "division", "bye")}
            entry["periods"][per]["teamWeeks"] = p["playoffs"]["n"]
            if run["mode"] == "site" and abs(run["sigma"] - 0.4853) < 1e-9:
                entry["periods"][per]["calibration"] = p["playoffs"]["calibration"]
                entry["periods"][per]["byStage"] = p["playoffs"]["byStage"]
        season["runs"].append(entry)
    out["seasonReplay"] = season

    conv = json.loads((DOCS / "convergence.json").read_text())
    out["convergence"] = [{"sims": x["sims"], "observed": r(x["rmsErrorObserved"], 5), "theory": r(x["rmsErrorTheory"], 5), "worstCase": r(x["worstCaseStandardError"], 5)} for x in conv["rows"]]

    path = REPO / "data" / "lab" / "forecast-validation.json"
    path.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"wrote {path} ({path.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
