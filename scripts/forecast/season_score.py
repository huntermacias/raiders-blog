#!/usr/bin/env python3
"""Scores the season replays written by season-replay.ts: were the playoff, division and bye odds any good?

One row per team per replayed week. A team's 17 or 18 weekly forecasts are forecasts of one outcome, and the teams of a season
share one playoff field, so intervals come from resampling whole seasons.

Run:  python scripts/forecast/season_score.py <replay.json> [<replay.json> ...] [--reference <replay.json>] [--out docs/forecasting/season-replay.json]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

import evaluate as E
from backtest import SPLITS

GOALS = ["playoffs", "division", "bye"]
PERIODS = {"validation": SPLITS["validation"], "test": SPLITS["test"], "2006-2014 (overlaps the training seasons)": (2006, 2014)}
STAGES = [("before week 1", 0, 0), ("after weeks 1-4", 1, 4), ("after weeks 5-9", 5, 9), ("after weeks 10-13", 10, 13), ("after week 14 on", 14, 99)]


def rows(path: str):
    d = json.loads(Path(path).read_text())
    out = []
    for year, s in d["seasons"].items():
        truth = [set(s["made"]), set(s["won"]), set(s["bye"])]
        for c in s["cuts"]:
            stride = len(c["p"]) // len(s["teams"])  # goals per team in the engine that wrote the file; the first three are scored here
            for ti, team in enumerate(s["teams"]):
                for gi in range(3):
                    out.append((int(year), c["cut"], ti, gi, c["p"][ti * stride + gi], 1.0 if team in truth[gi] else 0.0))
    return d, np.array(out, float)


def calibration(p, y, edges=(0, 0.02, 0.1, 0.25, 0.4, 0.6, 0.75, 0.9, 0.98, 1.0001)):
    tab = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (p >= lo) & (p < hi)
        if m.sum():
            tab.append({"lo": lo, "hi": min(hi, 1.0), "n": int(m.sum()), "forecast": round(float(p[m].mean()), 4), "happened": round(float(y[m].mean()), 4)})
    return tab


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--reference")
    ap.add_argument("--out")
    args = ap.parse_args()
    ref = rows(args.reference)[1] if args.reference else None
    report = {"runs": []}
    for f in args.files:
        d, R = rows(f)
        label = f"{d['mode']} sigma={d['sigma']}"
        entry = {"file": Path(f).name, "mode": d["mode"], "sigma": d["sigma"], "sims": d["sims"], "periods": {}}
        for pname, (lo, hi) in PERIODS.items():
            per = (R[:, 0] >= lo) & (R[:, 0] <= hi)
            entry["periods"][pname] = {}
            for gi, goal in enumerate(GOALS):
                m = per & (R[:, 3] == gi)
                p, y = R[m, 4], R[m, 5]
                b = E.brier(p, y)
                res = {"n": int(m.sum()), "brier": round(float(b.mean()), 5), "logLoss": round(float(E.log_loss(np.clip(p, 0.001, 0.999), y).mean()), 5)}
                if ref is not None and len(ref) == len(R):
                    dd, dlo, dhi = E.cluster_bootstrap(b - E.brier(ref[m, 4], ref[m, 5]), R[m, 0])
                    res["brierVsReference"] = [round(dd, 5), round(dlo, 5), round(dhi, 5)]
                if goal == "playoffs":
                    res["calibration"] = calibration(p, y)
                    res["byStage"] = {s: round(float(b[(R[m, 1] >= a) & (R[m, 1] <= z)].mean()), 5) for s, a, z in STAGES}
                entry["periods"][pname][goal] = res
            pl = entry["periods"][pname]
            vs = pl["playoffs"].get("brierVsReference")
            print(f"{label:28s} {pname[:10]:10s} playoffs Brier {pl['playoffs']['brier']:.4f}  division {pl['division']['brier']:.4f}  bye {pl['bye']['brier']:.4f}" + (f"   playoffs vs reference {vs[0]:+.4f} [{vs[1]:+.4f},{vs[2]:+.4f}]" if vs else ""))
        report["runs"].append(entry)
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=1) + "\n")
        print("wrote", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
