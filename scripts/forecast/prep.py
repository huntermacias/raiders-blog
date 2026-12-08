#!/usr/bin/env python3
"""Builds the point-in-time research tables from nflverse data.

  games.parquet        one row per game, 1999 onward: teams, scores, kickoff date, site, rest, closing spread/total/moneylines, starting QBs
  team_games.parquet   one row per team per game: offensive plays, EPA and success by dropback/designed run, turnovers, special-teams EPA
  qb_games.parquet     one row per passer per game: dropbacks and EPA on them

Sources: nflverse nfldata games.csv and nflverse-data play-by-play releases (nflfastR), CC BY 4.0.

A note on leakage that cannot be removed here: EPA comes from nflfastR's expected-points model, which was itself fitted on plays from
many seasons, including ones later than some of the games it describes. It describes league-average field position value, not any
team, so the effect on a forecast is small, but a back-test that uses EPA is not perfectly "as known at the time". Scores-only models
in this package do not have this caveat.

Run:  python scripts/forecast/prep.py [--first 1999] [--refresh-hours 6]
"""

from __future__ import annotations

import argparse

import numpy as np
import pandas as pd

from common import CACHE, abbr, games_file, release_file

PBP_COLS = ["game_id", "season", "week", "season_type", "posteam", "defteam", "epa", "success", "pass", "rush", "play", "special",
            "qb_kneel", "qb_spike", "two_point_attempt", "interception", "fumble_lost", "id", "name", "qb_epa", "wp"]


def load_games(max_age_hours: float | None) -> pd.DataFrame:
    g = pd.read_csv(games_file(max_age_hours), low_memory=False)
    g = g[g["season"] >= 1999].copy()
    for c in ("home_team", "away_team"):
        g[c] = g[c].map(abbr)
    g["neutral"] = g["location"] == "Neutral"
    g["played"] = g["home_score"].notna() & g["away_score"].notna()
    g["reg"] = g["game_type"] == "REG"
    g["gameday"] = pd.to_datetime(g["gameday"])
    keep = ["game_id", "season", "game_type", "reg", "week", "gameday", "weekday", "gametime", "home_team", "away_team", "home_score", "away_score",
            "played", "neutral", "overtime", "home_rest", "away_rest", "spread_line", "total_line", "home_moneyline", "away_moneyline",
            "div_game", "roof", "surface", "temp", "wind", "home_qb_id", "away_qb_id", "home_qb_name", "away_qb_name", "home_coach", "away_coach"]
    return g[keep].sort_values(["season", "week", "gameday", "game_id"]).reset_index(drop=True)


def season_tables(season: int, max_age_hours: float | None) -> tuple[pd.DataFrame, pd.DataFrame]:
    path = release_file("pbp", f"play_by_play_{season}.parquet", max_age_hours)
    d = pd.read_parquet(path, columns=PBP_COLS)
    d = d[d["posteam"].notna() & d["epa"].notna()].copy()
    d["posteam"] = d["posteam"].map(abbr)
    d["defteam"] = d["defteam"].map(abbr)
    scrim = d[(d["play"] == 1) & ((d["pass"] == 1) | (d["rush"] == 1)) & (d["qb_kneel"] != 1) & (d["qb_spike"] != 1) & (d["two_point_attempt"] != 1)].copy()
    scrim["db"] = (scrim["pass"] == 1).astype(float)
    scrim["ru"] = 1.0 - scrim["db"]
    scrim["epa_db"] = scrim["epa"] * scrim["db"]
    scrim["epa_ru"] = scrim["epa"] * scrim["ru"]
    scrim["suc_db"] = scrim["success"].fillna(0) * scrim["db"]
    scrim["suc_ru"] = scrim["success"].fillna(0) * scrim["ru"]
    scrim["to"] = scrim["interception"].fillna(0) + scrim["fumble_lost"].fillna(0)
    # EPA on the plays that ended in a turnover, kept apart so a model can ask how much of it carries forward.
    scrim["epa_to"] = scrim["epa"] * (scrim["to"] > 0)
    off = scrim.groupby(["game_id", "posteam", "defteam"], as_index=False).agg(
        n_db=("db", "sum"), n_ru=("ru", "sum"), epa_db=("epa_db", "sum"), epa_ru=("epa_ru", "sum"), suc_db=("suc_db", "sum"), suc_ru=("suc_ru", "sum"), turnovers=("to", "sum"), epa_to=("epa_to", "sum"))
    st = d[(d["special"] == 1)].groupby(["game_id", "posteam"], as_index=False).agg(st_epa=("epa", "sum"))
    off = off.merge(st, on=["game_id", "posteam"], how="left").fillna({"st_epa": 0.0})
    off = off.rename(columns={"posteam": "team", "defteam": "opp"})
    off["season"] = season

    qb = scrim[(scrim["db"] == 1) & scrim["id"].notna()].groupby(["game_id", "posteam", "id"], as_index=False).agg(
        name=("name", "first"), dropbacks=("db", "sum"), epa=("qb_epa", "sum"))
    qb = qb.rename(columns={"posteam": "team", "id": "qb_id"})
    qb["season"] = season
    return off, qb


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--first", type=int, default=1999)
    ap.add_argument("--refresh-hours", type=float, default=None, help="re-download a cached file older than this (default: never)")
    args = ap.parse_args()

    games = load_games(args.refresh_hours)
    last = int(games.loc[games["played"], "season"].max())
    offs, qbs = [], []
    for season in range(args.first, last + 1):
        # only the current season's play-by-play ever changes
        off, qb = season_tables(season, args.refresh_hours if season == last else None)
        offs.append(off)
        qbs.append(qb)
        print(f"{season}: {len(off)} team-games, {len(qb)} passer-games")
    tg = pd.concat(offs, ignore_index=True)
    qg = pd.concat(qbs, ignore_index=True)

    # Validation: every played game since `first` must have exactly two team rows, and the two teams must be the game's teams.
    played = games[games["played"] & (games["season"] >= args.first)]
    counts = tg.groupby("game_id").size()
    missing = sorted(set(played["game_id"]) - set(counts.index))
    bad = counts[counts != 2]
    if len(bad):
        raise SystemExit(f"team rows per game should be 2: {bad.head().to_dict()}")
    if missing:
        recent = [m for m in missing if m.startswith(str(last))]
        # nflfastR has no play-by-play for a handful of 1999-2000 games; those seasons are only rating burn-in.
        burn_in = [m for m in missing if int(m[:4]) < 2002]
        older = [m for m in missing if m not in recent and m not in burn_in]
        if older:
            raise SystemExit(f"play-by-play missing for finished games: {older[:8]}")
        if burn_in:
            print(f"note: no play-by-play exists for {len(burn_in)} game(s) before 2002: {burn_in}")
        if recent:
            print(f"note: play-by-play not yet published for {len(recent)} finished {last} game(s): {recent}")
    tg = tg.merge(games[["game_id", "week", "gameday", "game_type"]], on="game_id", how="left")
    if tg["week"].isna().any():
        raise SystemExit("play-by-play has games the schedule file does not")

    CACHE.mkdir(parents=True, exist_ok=True)
    games.to_parquet(CACHE / "games.parquet", index=False)
    tg.to_parquet(CACHE / "team_games.parquet", index=False)
    qg.to_parquet(CACHE / "qb_games.parquet", index=False)
    lg = tg.groupby("season").apply(lambda x: pd.Series({"epa_per_db": x["epa_db"].sum() / x["n_db"].sum(), "epa_per_ru": x["epa_ru"].sum() / x["n_ru"].sum()}), include_groups=False)
    print(lg.round(3).tail(5).to_string())
    print(f"wrote {CACHE}/games.parquet ({len(games)}), team_games.parquet ({len(tg)}), qb_games.parquet ({len(qg)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
