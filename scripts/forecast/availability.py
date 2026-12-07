#!/usr/bin/env python3
"""Player availability: one identity and participation table across rosters, snap counts and injury reports, and what can be
learned from it without inventing anything.

Builds <cache>/player_weeks.parquet (2016 on, regular season): one row per player per team per week with
  who he is          gsis id, PFR id, name, position, position group
  roster status      active, game-day inactive, reserve (IR and other reserve lists), practice squad
  participation      offensive / defensive / special-teams snaps and his share of the unit's snaps
  injury report      final game status (Out, Doubtful, Questionable) and last practice participation, when he was listed
  expected share     his share of the unit's snaps over the team's previous four games (a game he missed counts as zero), i.e. how
                     much of the lineup he has been. Known before the game. A player out for a month has an expected share near
                     zero, which is right: the team's rating has already been earned without him, so he is not counted twice.

Sources: nflverse-data weekly_rosters, snap_counts (Pro Football Reference) and injuries, CC BY 4.0.

What "point in time" means here: the injury file holds one row per player per week, the final report of the week (published two
days before most games). It has no timestamp and no day-by-day practice log, so a mid-week forecast cannot use it honestly; a
forecast made after the final report can. Game-day inactives are in the roster file only after the fact.

Run:  python scripts/forecast/availability.py            (writes the table and prints the summaries)
"""

from __future__ import annotations

import re
import sys

import numpy as np
import pandas as pd

from common import CACHE, abbr, release_file

FIRST = 2016
GROUPS = {
    "QB": "QB", "RB": "RB", "FB": "RB", "HB": "RB", "WR": "WR", "TE": "TE", "T": "OT", "OT": "OT", "G": "IOL", "C": "IOL", "OG": "IOL", "OL": "IOL",
    "DE": "EDGE", "OLB": "EDGE", "EDGE": "EDGE", "DT": "IDL", "NT": "IDL", "DL": "IDL", "LB": "LB", "ILB": "LB", "MLB": "LB",
    "CB": "CB", "S": "S", "SS": "S", "FS": "S", "DB": "S", "SAF": "S", "K": "ST", "P": "ST", "LS": "ST",
}
OFFENSE = {"QB", "RB", "WR", "TE", "OT", "IOL"}
ORDER = ["QB", "OT", "IOL", "WR", "TE", "RB", "EDGE", "IDL", "LB", "CB", "S"]
LOOKBACK = 4
REGULAR = 0.25  # a player who has taken at least a quarter of his unit's snaps lately counts as part of the lineup


def norm(name) -> str:
    return re.sub(r"[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv|v)\b", "", str(name).lower()))


_players = pd.read_parquet(release_file("players", "players.parquet", 24.0))
PFR_TO_GSIS = dict(zip(_players["pfr_id"].dropna(), _players.loc[_players["pfr_id"].notna(), "gsis_id"]))


def load(season: int, last: int) -> tuple[pd.DataFrame, int, int]:
    fresh = 6.0 if season == last else None
    ro = pd.read_parquet(release_file("weekly_rosters", f"roster_weekly_{season}.parquet", fresh))
    ro = ro[(ro["game_type"] == "REG") & ro["gsis_id"].notna()].copy()
    ro["team"] = ro["team"].map(abbr)
    ro = ro.sort_values(["gsis_id", "week"]).drop_duplicates(["gsis_id", "week", "team"], keep="last")
    sn = pd.read_parquet(release_file("snap_counts", f"snap_counts_{season}.parquet", fresh))
    sn = sn[sn["game_type"] == "REG"].copy()
    sn["team"] = sn["team"].map(abbr)
    # Identity. Snap counts carry Pro Football Reference ids and the roster file often lacks them (39% missing in 2024), so the
    # nflverse players file is the bridge to the league's own id; a name + team + week match catches the few it does not know.
    sn["gsis_id"] = sn["pfr_player_id"].map(PFR_TO_GSIS)
    by_name = dict(zip(ro["full_name"].map(norm) + "|" + ro["team"] + "|" + ro["week"].astype(str), ro["gsis_id"]))
    miss = sn["gsis_id"].isna()
    sn.loc[miss, "gsis_id"] = (sn.loc[miss, "player"].map(norm) + "|" + sn.loc[miss, "team"] + "|" + sn.loc[miss, "week"].astype(str)).map(by_name)
    unmatched = int(sn["gsis_id"].isna().sum())
    rows = int(len(sn))
    sn = sn[sn["gsis_id"].notna()].drop_duplicates(["week", "team", "gsis_id"])
    sn = sn.rename(columns={"position": "snap_pos", "player": "snap_name"})[["week", "team", "gsis_id", "snap_name", "snap_pos", "offense_snaps", "offense_pct", "defense_snaps", "defense_pct", "st_snaps", "st_pct"]]
    inj = pd.read_parquet(release_file("injuries", f"injuries_{season}.parquet", fresh))
    inj = inj[(inj["game_type"] == "REG") & inj["gsis_id"].notna()].copy()
    inj["team"] = inj["team"].map(abbr)
    inj = inj.drop_duplicates(["gsis_id", "week", "team"], keep="last")[["gsis_id", "week", "team", "report_status", "practice_status", "report_primary_injury", "practice_primary_injury"]]

    # a player with snaps but no roster row that week is kept (he plainly was active)
    d = ro[["season", "week", "team", "gsis_id", "full_name", "position", "status", "status_description_abbr"]].merge(sn, on=["week", "team", "gsis_id"], how="outer")
    d["season"] = season
    d["full_name"] = d["full_name"].fillna(d["snap_name"])
    d["status"] = d["status"].fillna("ACT")
    d = d.merge(inj, on=["gsis_id", "week", "team"], how="left")
    for c in ("offense_snaps", "defense_snaps", "st_snaps", "offense_pct", "defense_pct", "st_pct"):
        d[c] = d[c].fillna(0.0)
    d["group"] = d["snap_pos"].map(GROUPS).fillna(d["position"].map(GROUPS))
    d["unit_share"] = np.where(d["group"].isin(OFFENSE), d["offense_pct"], d["defense_pct"])
    d["played"] = (d["offense_snaps"] + d["defense_snaps"] + d["st_snaps"]) > 0
    return d, unmatched, rows


def add_expected(d: pd.DataFrame) -> pd.DataFrame:
    """Expected share: mean unit share over the team's previous LOOKBACK game weeks (bye weeks skipped), missed games as zero."""
    out = []
    for (season, team), t in d.groupby(["season", "team"]):
        weeks = sorted(w for w in t["week"].unique() if (t.loc[t["week"] == w, "offense_snaps"].sum() + t.loc[t["week"] == w, "defense_snaps"].sum()) > 0)
        share = t.pivot_table(index="gsis_id", columns="week", values="unit_share", aggfunc="max").reindex(columns=weeks).fillna(0.0)
        exp = {}
        for w in sorted(t["week"].unique()):
            prev = [x for x in weeks if x < w][-LOOKBACK:]
            exp[w] = share[prev].mean(axis=1) if prev else pd.Series(0.0, index=share.index)
        e = pd.DataFrame(exp).stack().rename("expected").reset_index().rename(columns={"level_1": "week"})
        e["season"], e["team"] = season, team
        out.append(e)
    return d.merge(pd.concat(out), on=["season", "team", "gsis_id", "week"], how="left").fillna({"expected": 0.0})


def main() -> int:
    from common import games_file

    games = pd.read_csv(games_file(), low_memory=False)
    last = int(games.loc[games["home_score"].notna(), "season"].max())
    parts, gaps = [], []
    for season in range(FIRST, last + 1):
        d, unmatched, rows = load(season, last)
        gaps.append((season, unmatched, rows))
        parts.append(add_expected(d))
        print(f"{season}: {len(d)} player-weeks, snap rows without a player id {unmatched} of {rows}", file=sys.stderr)
    pw = pd.concat(parts, ignore_index=True)
    pw.to_parquet(CACHE / "player_weeks.parquet", index=False)

    reg = pw[(pw["expected"] >= REGULAR) & pw["group"].isin(ORDER)]
    print(f"\nplayer-weeks {len(pw):,}; lineup regulars (expected share >= {REGULAR}) {len(reg):,}")
    print("identity: snap rows that could not be tied to a player id, by season:", {s: f"{u}/{n}" for s, u, n in gaps})
    lab = reg.assign(report=reg["report_status"].where(reg["report_status"].notna(), pd.Series(np.where(reg["status"] == "RES", "Reserve list", "Not listed"), index=reg.index)))
    t = lab.groupby("report")["played"].agg(["mean", "size"]).rename(columns={"mean": "played", "size": "n"})
    print("\nlineup regulars: share who played, by final game status (all seasons)\n", t.round(3).to_string())
    q = lab[lab["report"] == "Questionable"].assign(practice=lambda x: x["practice_status"].fillna("none"))
    print("\nQuestionable, by last practice\n", q.groupby("practice")["played"].agg(["mean", "size"]).round(3).to_string())
    print("\nQuestionable, by season\n", q.groupby("season")["played"].agg(["mean", "size"]).round(3).T.to_string())
    print("wrote", CACHE / "player_weeks.parquet")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
