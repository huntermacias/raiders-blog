"""Point-in-time feature tables for the back-test and for the live forecast.

`Context` runs every estimator once over the whole history and keeps the state saved before each step. `table(pairs)` then builds
one row per (game, as-of step): everything in the row is read from the state saved before `asof`, so a row can only know what was
known when that step began. For a game-week forecast asof is the game's own step; for a season forecast it is an earlier step.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

import ratings as R
from common import CACHE
from ratings import T, TEAM_INDEX

EXPECTED_DROPBACKS = 38.0  # only sets the unit of the quarterback feature (EPA per game); its weight is fitted

# Settings of the rating systems. Chosen on 2002-2014 only (scripts/forecast/tune.py prints the search); see docs/forecasting.
DEFAULTS = {
    "elo_log": {"k": 20.0, "hfa": 48.0, "carry": 0.6, "mov": "log"},
    "elo_site_math": {"k": 20.0, "hfa": 48.0, "carry": 0.1, "mov": "nba"},       # lib/math/elo.ts as shipped
    "elo_site_ratings": {"k": 27.5, "hfa": 32.0, "carry": 0.35, "mov": "nba"},  # lib/ratings/model.ts as shipped
    "kf_margin": None,   # filled by maximum likelihood
    "kf_eff": None,
    "offdef_pass": {"half_life": 8.0, "season_keep": 0.5, "lam": 3.0},
    "offdef_rush": {"half_life": 8.0, "season_keep": 0.5, "lam": 3.0},
    "qb": {"decay": 0.97, "prior_db": 250.0, "novice_db": 200.0, "team_decay": 0.8},
    "market": {"lambda": 3.0, "carry": 0.3, "halfLife": 3.0},                    # scripts/ratings/fit.py as shipped
}


def load() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    g = R.add_steps(pd.read_parquet(CACHE / "games.parquet"))
    tg = pd.read_parquet(CACHE / "team_games.parquet")
    qg = pd.read_parquet(CACHE / "qb_games.parquet")
    return g, tg, qg


def efficiency_obs(g: pd.DataFrame, tg: pd.DataFrame) -> pd.DataFrame:
    """Per game, home minus away: net EPA from scrimmage plays that did not end in a turnover, the EPA of the turnover plays, and
    special-teams EPA. Their sum is close to the scoring margin (correlation 0.98)."""
    t = tg.copy()
    t["scrim"] = t["epa_db"] + t["epa_ru"] - t["epa_to"]
    piv = t.set_index(["game_id", "team"])[["scrim", "epa_to", "st_epa"]]
    rows = []
    for gid, h, a in zip(g["game_id"], g["home_team"], g["away_team"]):
        if (gid, h) in piv.index and (gid, a) in piv.index:
            d = piv.loc[(gid, h)] - piv.loc[(gid, a)]
            rows.append((d["scrim"], d["epa_to"], d["st_epa"]))
        else:
            rows.append((np.nan, np.nan, np.nan))
    return pd.DataFrame(rows, index=g.index, columns=["net_scrim", "net_to", "net_st"])


def market_snapshots(g: pd.DataFrame, lam: float, carry: float, half: float, include_upcoming: bool, priors: dict | None = None) -> dict[int, np.ndarray]:
    """The site's "market ratings" before each step: ridge ratings that explain the season's closing spreads, recent weeks counting
    more. include_upcoming=True also reads the lines of the step's own week (as the site does, where they are the lines currently
    posted); False reads only weeks already played, which is the strictly leak-free version for a back-test."""
    reg = g[g["reg"] & g["spread_line"].notna()]
    out: dict[int, np.ndarray] = {}
    prev = np.zeros(T)
    st = R.step_table(g)
    for season, steps in st.groupby("season"):
        prior = carry * prev
        if priors is not None:
            priors[int(season)] = prior.copy()
        rs = reg[reg["season"] == season]
        for step, week in zip(steps["step"], steps["week"]):
            upto = week if include_upcoming else week - 1
            d = rs[rs["week"] <= upto]
            if len(d) == 0:
                out[int(step)] = prior.copy()
                continue
            w = 0.5 ** ((upto - 1 - d["week"].to_numpy()) / half)  # the same weights as lib/ratings/model.ts
            out[int(step)] = _ridge(d["h"].to_numpy(), d["a"].to_numpy(), d["neutral"].to_numpy(), d["spread_line"].to_numpy(), w, prior, lam)
        if len(rs):
            prev = _ridge(rs["h"].to_numpy(), rs["a"].to_numpy(), rs["neutral"].to_numpy(), rs["spread_line"].to_numpy(), np.ones(len(rs)), prior, lam)
    return out


def _ridge(h, a, neu, y, w, prior, lam):
    n = T
    m = np.zeros((n + 1, n + 1))
    v = np.zeros(n + 1)
    for hi, ai, ni, yi, wi in zip(h, a, neu, y, w):
        x = np.zeros(n + 1)
        x[hi], x[ai] = 1.0, -1.0
        x[n] = 0.0 if ni else 1.0
        m += wi * np.outer(x, x)
        v += wi * yi * x
    m[np.arange(n), np.arange(n)] += lam
    v[:n] += lam * prior
    m[n, n] += 1e-9
    return np.linalg.solve(m, v)[:n]


@dataclass
class Context:
    g: pd.DataFrame
    snaps: dict = field(default_factory=dict)       # name -> {step: array}
    kf: dict = field(default_factory=dict)          # name -> KalmanRun
    qb_snap: dict = field(default_factory=dict)     # step -> QbSnapshot
    qb_known: pd.DataFrame | None = None            # per game: value of the actual starters and the incumbents, before the game
    record: dict = field(default_factory=dict)      # step -> (wins incl. half ties, games) this season
    week_of: dict = field(default_factory=dict)     # step -> week number
    market_priors: dict = field(default_factory=dict)  # season -> market ratings carried in from the season before
    params: dict = field(default_factory=dict)


def offdef_rows(g: pd.DataFrame, tg: pd.DataFrame) -> pd.DataFrame:
    t = tg.merge(g[["game_id", "step", "home_team", "neutral"]], on="game_id")
    t["t"] = t["team"].map(TEAM_INDEX)
    t["o"] = t["opp"].map(TEAM_INDEX)
    t["home"] = np.where(t["neutral"], 0.5, (t["team"] == t["home_team"]).astype(float))
    t["v_pass"] = t["epa_db"] / t["n_db"].clip(lower=1)
    t["v_rush"] = t["epa_ru"] / t["n_ru"].clip(lower=1)
    return t


def add_offdef(ctx: Context, rows: pd.DataFrame, unit: str, o: dict) -> None:
    v, w = ("v_pass", "n_db") if unit == "pass" else ("v_rush", "n_ru")
    od = R.run_offdef(ctx.g, rows, v, w, o["half_life"], o["season_keep"], o["lam"])
    ctx.snaps[f"offdef_{unit}_off"] = {k: x[0] for k, x in od.items()}
    ctx.snaps[f"offdef_{unit}_def"] = {k: x[1] for k, x in od.items()}


def add_qb(ctx: Context, qg: pd.DataFrame, q: dict) -> None:
    """Walks the games once, saving each team's quarterback picture and its record before every step."""
    g = ctx.g
    tr = R.QbTracker(q["decay"], q["prior_db"], q["novice_db"], q["team_decay"])
    passers: dict[tuple[str, str], list] = {}
    for gid, team, qb, db, epa in zip(qg["game_id"], qg["team"], qg["qb_id"], qg["dropbacks"], qg["epa"]):
        passers.setdefault((gid, team), []).append((qb, float(db), float(epa)))
    known = np.full((len(g), 4), np.nan)
    pos = {i: k for k, i in enumerate(g.index)}
    wins, gp = np.zeros(T), np.zeros(T)
    prev_season = None
    for step, d in g.groupby("step"):
        season = int(d["season"].iloc[0])
        if season != prev_season:
            wins, gp = np.zeros(T), np.zeros(T)
            prev_season = season
        ctx.qb_snap[int(step)] = tr.snapshot()
        ctx.record[int(step)] = (wins.copy(), gp.copy())
        for i, h, a, hq, aq in zip(d.index, d["h"], d["a"], d["home_qb_id"], d["away_qb_id"]):
            known[pos[i]] = (tr.value(hq), tr.value(aq), tr.incumbent(h), tr.incumbent(a))
        for gid, ht, at, h, a, hq, aq, pl, m, reg in zip(d["game_id"], d["home_team"], d["away_team"], d["h"], d["a"], d["home_qb_id"], d["away_qb_id"], d["played"], d["margin"], d["reg"]):
            if not pl:
                continue
            tr.update_game(h, hq, passers.get((gid, ht), []))
            tr.update_game(a, aq, passers.get((gid, at), []))
            if reg:
                gp[h] += 1
                gp[a] += 1
                wins[h] += 1.0 if m > 0 else 0.5 if m == 0 else 0.0
                wins[a] += 1.0 if m < 0 else 0.5 if m == 0 else 0.0
    ctx.qb_snap[-1] = tr.snapshot()
    ctx.record[-1] = (wins.copy(), gp.copy())
    ctx.qb_known = pd.DataFrame(known, index=g.index, columns=["qv_h", "qv_a", "qi_h", "qi_a"])


def kalman_obs(g: pd.DataFrame, tg: pd.DataFrame) -> dict[str, pd.Series]:
    eff = efficiency_obs(g, tg)
    played = g["played"]
    return {"kf_margin": g["margin"].where(played), "kf_eff": (eff["net_scrim"] + eff["net_st"]).where(played)}


def build_context(g: pd.DataFrame, tg: pd.DataFrame, qg: pd.DataFrame, params: dict | None = None) -> Context:
    P = {**DEFAULTS, **(params or {})}
    ctx = Context(g=g, params=P)
    st = R.step_table(g)
    ctx.week_of = dict(zip(st["step"].astype(int), st["week"].astype(int)))
    e = P["elo_log"]
    ctx.snaps["elo_log"] = R.run_elo(g, e["k"], e["hfa"], e["carry"], e["mov"])
    # the site's own Elo ratings only ever saw regular-season games
    for name in ("elo_site_math", "elo_site_ratings"):
        e = P[name]
        ctx.snaps[name] = R.run_elo(g, e["k"], e["hfa"], e["carry"], e["mov"], reg_only=True)
    ctx.snaps["elo_restart"] = R.run_elo(g, 20.0, 48.0, 0.0, "nba", restart=True, reg_only=True)
    obs = kalman_obs(g, tg)
    for name in ("kf_margin", "kf_eff"):
        if P[name] is None:
            raise ValueError(f"{name}: parameters are not set (fit them with tune.py)")
        ctx.kf[name] = R.run_kalman(g, obs[name], R.KalmanParams(**P[name]))
    rows = offdef_rows(g, tg)
    add_offdef(ctx, rows, "pass", P["offdef_pass"])
    add_offdef(ctx, rows, "rush", P["offdef_rush"])
    add_qb(ctx, qg, P["qb"])
    mk = P["market"]
    ctx.market_priors = {}
    ctx.snaps["market"] = market_snapshots(g, mk["lambda"], mk["carry"], mk["halfLife"], include_upcoming=True, priors=ctx.market_priors)
    ctx.snaps["market_strict"] = market_snapshots(g, mk["lambda"], mk["carry"], mk["halfLife"], include_upcoming=False)
    return ctx


def table(ctx: Context, idx: np.ndarray, asof: np.ndarray, known_qb: bool = True) -> pd.DataFrame:
    """One row per (game idx[i], as-of step asof[i])."""
    g = ctx.g
    d = g.loc[idx]
    h, a = d["h"].to_numpy(), d["a"].to_numpy()
    out = pd.DataFrame({
        "game_id": d["game_id"].to_numpy(), "season": d["season"].to_numpy(), "week": d["week"].to_numpy(), "step": d["step"].to_numpy(), "asof": asof,
        "h": h, "a": a, "home": np.where(d["neutral"].to_numpy(), 0.0, 1.0),
        "margin": d["margin"].to_numpy(), "spread": d["spread_line"].to_numpy(),
        "div": d["div_game"].fillna(0).to_numpy(float),
    })
    m = out["margin"].to_numpy()
    out["y"] = np.where(np.isnan(m), np.nan, np.where(m > 0, 1.0, np.where(m < 0, 0.0, 0.5)))
    hr, ar = d["home_rest"].to_numpy(float), d["away_rest"].to_numpy(float)
    same = asof == d["step"].to_numpy()
    # rest is a property of the schedule, known in advance
    out["rest_diff"] = np.clip(hr, 4, 14) - np.clip(ar, 4, 14)
    out["bye_diff"] = (hr >= 13).astype(float) - (ar >= 13).astype(float)
    out["short_diff"] = (hr <= 5).astype(float) - (ar <= 5).astype(float)

    def diff(name):
        s = ctx.snaps[name]
        return np.array([s[int(k)][i] - s[int(k)][j] for k, i, j in zip(asof, h, a)])

    for name in ("elo_log", "elo_site_math", "elo_site_ratings", "elo_restart", "market", "market_strict"):
        out[name] = diff(name)
    for name in ("kf_margin", "kf_eff"):
        run = ctx.kf[name]
        out[name] = np.array([run.mean[int(k)][i] - run.mean[int(k)][j] for k, i, j in zip(asof, h, a)])
        out[name + "_hfa"] = np.array([run.mean[int(k)][T] for k in asof]) * out["home"].to_numpy()
        out[name + "_obs_sd"] = ctx.params[name]["obs_sd"]
        out[name + "_drift_sd"] = ctx.params[name]["drift_sd"]
        out[name + "_var"] = np.array([run.cov[int(k)][i, i] + run.cov[int(k)][j, j] - 2 * run.cov[int(k)][i, j] for k, i, j in zip(asof, h, a)])
    for unit in ("pass", "rush"):
        o, df = ctx.snaps[f"offdef_{unit}_off"], ctx.snaps[f"offdef_{unit}_def"]
        # home offense against away defense, minus away offense against home defense
        out[f"{unit}_net"] = np.array([(o[int(k)][i] - df[int(k)][j]) - (o[int(k)][j] - df[int(k)][i]) for k, i, j in zip(asof, h, a)])
    # quarterback: the starter against the team's recent mix. With known_qb the actual starter is used for game-week rows
    # (as-of the game's own step); every other row uses the most recent starter, which needs no knowledge of the future.
    exp = np.array([(ctx.qb_snap[int(k)].starter_value[i] - ctx.qb_snap[int(k)].incumbent[i]) - (ctx.qb_snap[int(k)].starter_value[j] - ctx.qb_snap[int(k)].incumbent[j]) for k, i, j in zip(asof, h, a)])
    kq = ctx.qb_known.loc[idx]
    kn = ((kq["qv_h"] - kq["qi_h"]) - (kq["qv_a"] - kq["qi_a"])).to_numpy()
    out["qb_adj_expected"] = exp * EXPECTED_DROPBACKS
    # the quarterbacks' own levels, starter against starter (most recent starters; the actual ones for game-week rows)
    lvl_exp = np.array([ctx.qb_snap[int(k)].starter_value[i] - ctx.qb_snap[int(k)].starter_value[j] for k, i, j in zip(asof, h, a)])
    lvl_kn = (kq["qv_h"] - kq["qv_a"]).to_numpy()
    out["qb_level"] = np.where(same & known_qb & ~np.isnan(lvl_kn), lvl_kn, lvl_exp) * EXPECTED_DROPBACKS
    out["weeks_ahead"] = d["week"].to_numpy() - np.array([ctx.week_of[int(k)] for k in asof])
    out["qb_adj"] = np.where(same & known_qb & ~np.isnan(kn), kn, exp) * EXPECTED_DROPBACKS
    rec = [ctx.record[int(k)] for k in asof]
    out["winpct"] = np.array([(r[0][i] + 1) / (r[1][i] + 2) - (r[0][j] + 1) / (r[1][j] + 2) for r, i, j in zip(rec, h, a)])
    out["played_h"] = np.array([r[1][i] for r, i in zip(rec, h)])
    return out


def game_week_pairs(g: pd.DataFrame, first_season: int = 2002) -> tuple[np.ndarray, np.ndarray]:
    d = g[g["reg"] & (g["season"] >= first_season)]
    return d.index.to_numpy(), d["step"].to_numpy()


def horizon_pairs(g: pd.DataFrame, first_season: int = 2002) -> tuple[np.ndarray, np.ndarray]:
    """Every regular-season game paired with every earlier step of its own season (the forecast made before each earlier week)."""
    idx, asof = [], []
    for _, d in g[g["reg"] & (g["season"] >= first_season)].groupby("season"):
        steps = np.sort(d["step"].unique())
        for s in steps:
            later = d[d["step"] >= s]
            idx.append(later.index.to_numpy())
            asof.append(np.full(len(later), s))
    return np.concatenate(idx), np.concatenate(asof)
