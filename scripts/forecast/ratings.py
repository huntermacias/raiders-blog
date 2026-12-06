"""Team-strength estimators, all strictly point-in-time.

Every estimator walks the games in time order, one "step" (a season-week) at a time. Before a step's games are used, the state is
saved; that saved state is all a forecast of that step (or of any later one) is allowed to read. Nothing here looks at a result
before the step it happened in.

  Elo            the classic rating, with a choice of margin-of-victory rule
  KalmanRatings  a Bayesian state-space rating (team strength drifts week to week and regresses between seasons; home field is a
                 slowly drifting state of its own). Fitted by maximum likelihood, and it reports how uncertain each rating is.
  OffDefRidge    opponent-adjusted offense and defense per play, by ridge regression with exponentially decaying weights
  QbTracker      a shrunken, decayed EPA-per-dropback value for every quarterback, and each team's recent quarterback mix
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

from common import TEAMS

T = len(TEAMS)
TEAM_INDEX = {t: i for i, t in enumerate(TEAMS)}


def add_steps(games: pd.DataFrame) -> pd.DataFrame:
    """Adds a dense time index: games sharing a (season, week) share a step. Postseason weeks continue the season's numbering."""
    g = games.copy()
    key = g["season"] * 100 + g["week"]
    order = {k: i for i, k in enumerate(sorted(key.unique()))}
    g["step"] = key.map(order).astype(int)
    g["h"] = g["home_team"].map(TEAM_INDEX)
    g["a"] = g["away_team"].map(TEAM_INDEX)
    g["margin"] = g["home_score"] - g["away_score"]
    return g


def step_table(g: pd.DataFrame) -> pd.DataFrame:
    return g.groupby("step").agg(season=("season", "first"), week=("week", "first")).reset_index()


# ------------------------------------------------------------------------------------------------ Elo
def mov_multiplier(kind: str, margin: float, winner_edge: float) -> float:
    m = abs(margin)
    if kind == "none":
        return 1.0
    if kind == "nba":  # the rule the site shipped with: FiveThirtyEight's basketball multiplier
        return ((m + 3.0) ** 0.8) / (7.5 + 0.006 * winner_edge)
    if kind == "log":  # FiveThirtyEight's NFL multiplier
        return math.log(m + 1.0) * 2.2 / (winner_edge * 0.001 + 2.2)
    raise ValueError(kind)


def run_elo(g: pd.DataFrame, k: float, hfa: float, carry: float, mov: str = "log", restart: bool = False, reg_only: bool = False) -> dict[int, np.ndarray]:
    """Ratings before each step. `restart` starts every season level at 1500 (what the first version of the site did);
    `reg_only` ignores postseason games."""
    r = np.full(T, 1500.0)
    snaps: dict[int, np.ndarray] = {}
    prev_season = None
    played = g[g["played"] & (g["reg"] | (not reg_only))]
    by_step = {s: d for s, d in played.groupby("step")}
    for step, season in zip(*[step_table(g)[c].to_numpy() for c in ("step", "season")]):
        if prev_season is not None and season != prev_season:
            r = np.full(T, 1500.0) if restart else 1500.0 + carry * (r - 1500.0)
        prev_season = season
        snaps[int(step)] = r.copy()
        d = by_step.get(step)
        if d is None:
            continue
        upd = np.zeros(T)
        for h, a, m, neu in zip(d["h"].to_numpy(), d["a"].to_numpy(), d["margin"].to_numpy(), d["neutral"].to_numpy()):
            edge = r[h] + (0.0 if neu else hfa) - r[a]
            p = 1.0 / (1.0 + 10.0 ** (-edge / 400.0))
            act = 1.0 if m > 0 else 0.0 if m < 0 else 0.5
            sh = k * mov_multiplier(mov, m, edge if m >= 0 else -edge) * (act - p)
            upd[h] += sh
            upd[a] -= sh
        r = r + upd
    snaps[-1] = r.copy()
    return snaps


# ------------------------------------------------------------------------------------------------ Kalman
@dataclass
class KalmanParams:
    obs_sd: float      # noise of one game's observation around the rating difference
    drift_sd: float    # how far a team's true strength wanders per week
    carry: float       # share of a rating kept from one season to the next
    season_sd: float   # fresh uncertainty added to every team between seasons
    hfa0: float        # home field at the start of the data
    hfa_drift_sd: float  # how far home field wanders per season
    init_sd: float = 6.0

    def vector(self) -> np.ndarray:
        return np.array([math.log(self.obs_sd), math.log(self.drift_sd), self.carry, math.log(self.season_sd), self.hfa0, math.log(self.hfa_drift_sd)])

    @staticmethod
    def from_vector(v) -> "KalmanParams":
        return KalmanParams(math.exp(v[0]), math.exp(v[1]), float(min(max(v[2], 0.0), 1.0)), math.exp(v[3]), float(v[4]), math.exp(v[5]))


@dataclass
class KalmanRun:
    mean: dict[int, np.ndarray]   # state mean before each step: 32 team ratings, then home field
    cov: dict[int, np.ndarray]    # state covariance before each step
    loglik: pd.Series             # one-step-ahead log likelihood of each observed game, indexed like the games
    mu: pd.Series                 # one-step-ahead expected observation (home minus away, home field included)


def run_kalman(g: pd.DataFrame, obs: pd.Series, p: KalmanParams, last_step: int | None = None, keep: bool = True) -> KalmanRun:
    """Filters `obs` (a home-minus-away number per game, NaN where there is none). All of a step's games are forecast from the state
    saved before the step, then applied one by one. `last_step` stops early; keep=False skips saving the states (for fitting)."""
    n = T + 1
    x = np.zeros(n)
    x[T] = p.hfa0
    P = np.eye(n) * p.init_sd**2
    P[T, T] = 1.0
    means, covs = {}, {}
    N = len(g)
    ll = np.full(N, np.nan)
    mu = np.full(N, np.nan)
    order = np.argsort(g["step"].to_numpy(), kind="stable")
    steps = g["step"].to_numpy()[order]
    seasons = g["season"].to_numpy()[order]
    weeks = g["week"].to_numpy()[order]
    H_, A_ = g["h"].to_numpy()[order], g["a"].to_numpy()[order]
    NEU = g["neutral"].to_numpy()[order]
    Y = obs.to_numpy(float)[order]
    bounds = np.flatnonzero(np.r_[True, steps[1:] != steps[:-1], True])
    prev_season, prev_week = None, None
    r2 = p.obs_sd**2
    diag = np.arange(T)
    for b0, b1 in zip(bounds[:-1], bounds[1:]):
        step, season, week = int(steps[b0]), seasons[b0], weeks[b0]
        if last_step is not None and step > last_step:
            break
        if prev_season is not None:
            if season != prev_season:
                x[:T] *= p.carry
                P[:T, :] *= p.carry
                P[:, :T] *= p.carry
                P[diag, diag] += p.season_sd**2
                P[T, T] += p.hfa_drift_sd**2
            else:
                P[diag, diag] += p.drift_sd**2 * max(1, week - prev_week)
        prev_season, prev_week = season, week
        if keep:
            means[step] = x.copy()
            covs[step] = P.copy()
        for j in range(b0, b1):  # forecast every game of the step from the pre-step state
            h, a = H_[j], A_[j]
            hf = 0.0 if NEU[j] else 1.0
            m = x[h] - x[a] + hf * x[T]
            s = P[h, h] + P[a, a] - 2 * P[h, a] + hf * (P[T, T] + 2 * (P[h, T] - P[a, T])) + r2
            mu[j] = m
            if not np.isnan(Y[j]):
                ll[j] = -0.5 * (math.log(2 * math.pi * s) + (Y[j] - m) ** 2 / s)
        for j in range(b0, b1):
            y = Y[j]
            if np.isnan(y):
                continue
            h, a = H_[j], A_[j]
            hf = 0.0 if NEU[j] else 1.0
            PH = P[:, h] - P[:, a] + hf * P[:, T]
            s = PH[h] - PH[a] + hf * PH[T] + r2
            K = PH / s
            x = x + K * (y - (x[h] - x[a] + hf * x[T]))
            P = P - np.outer(K, PH)
    if keep:
        means[-1], covs[-1] = x.copy(), P.copy()
    inv = np.empty(N, int)
    inv[order] = np.arange(N)
    return KalmanRun(means, covs, pd.Series(ll[inv], index=g.index), pd.Series(mu[inv], index=g.index))


def fit_kalman(g: pd.DataFrame, obs: pd.Series, train_mask: pd.Series, start: KalmanParams) -> tuple[KalmanParams, float]:
    """Maximum likelihood on the games in train_mask (earlier games still run through the filter as burn-in)."""
    from scipy.optimize import minimize

    last = int(g.loc[train_mask, "step"].max())
    tm = train_mask.to_numpy()

    def nll(v):
        run = run_kalman(g, obs, KalmanParams.from_vector(v), last_step=last, keep=False)
        val = -float(np.nansum(run.loglik.to_numpy()[tm]))
        return val if np.isfinite(val) else 1e12

    res = minimize(nll, start.vector(), method="Nelder-Mead", options={"xatol": 2e-3, "fatol": 5e-2, "maxiter": 400})
    return KalmanParams.from_vector(res.x), float(res.fun)


# ------------------------------------------------------------------------------------------------ offense / defense per play
def run_offdef(g: pd.DataFrame, rows: pd.DataFrame, value: str, weight: str, half_life: float, season_keep: float, lam: float) -> dict[int, tuple[np.ndarray, np.ndarray]]:
    """Opponent-adjusted offense and defense for one per-play metric.

    rows: one per team per game with columns step, t (offense), o (defense), home (1, 0 or 0.5 at a neutral site), `value` (the
    metric per play) and `weight` (plays). Solves, before every step, the ridge problem value ~ mean + off[t] - def[o] + home,
    where a game's weight halves every `half_life` weeks, everything from earlier seasons is multiplied by `season_keep` at each
    new season, and `lam` (in units of plays per game, relative to an average game) pulls every rating toward zero.
    Returns {step: (offense, defense)}; higher offense is better, higher defense is better (it allows less).
    """
    n = 2 * T + 2
    A = np.zeros((n, n))
    b = np.zeros(n)
    gamma = 0.5 ** (1.0 / half_life)
    st = step_table(g)
    by_step = {s: d for s, d in rows.groupby("step")}
    mean_w = float(rows[weight].mean())
    out = {}
    prev_season, prev_week = None, None
    reg = np.zeros(n)
    reg[: 2 * T] = lam
    for step, season, week in zip(st["step"].to_numpy(), st["season"].to_numpy(), st["week"].to_numpy()):
        if prev_season is not None:
            f = season_keep if season != prev_season else gamma ** max(1, week - prev_week)
            A *= f
            b *= f
        prev_season, prev_week = season, week
        sol = np.linalg.solve(A + np.diag(reg) + 1e-6 * np.eye(n), b)
        out[int(step)] = (sol[:T].copy(), sol[T : 2 * T].copy())
        d = by_step.get(step)
        if d is None:
            continue
        for t, o, home, v, w in zip(d["t"].to_numpy(), d["o"].to_numpy(), d["home"].to_numpy(), d[value].to_numpy(), d[weight].to_numpy()):
            if np.isnan(v) or w <= 0:
                continue
            xrow = np.zeros(n)
            xrow[t] = 1.0
            xrow[T + o] = -1.0
            xrow[2 * T] = 1.0
            xrow[2 * T + 1] = home - 0.5
            ww = w / mean_w
            A += ww * np.outer(xrow, xrow)
            b += ww * v * xrow
    sol = np.linalg.solve(A + np.diag(reg) + 1e-6 * np.eye(n), b)
    out[-1] = (sol[:T].copy(), sol[T : 2 * T].copy())
    return out


# ------------------------------------------------------------------------------------------------ quarterbacks
@dataclass
class QbSnapshot:
    starter_value: np.ndarray   # value of each team's most recent starter
    incumbent: np.ndarray       # each team's recent quarterback mix, valued at the passers' current values
    starter_id: list


class QbTracker:
    """EPA per dropback for every passer, decayed by the passer's own games and shrunk toward what inexperienced passers have done.

    value = (decayed EPA + prior_db * novice_mean) / (decayed dropbacks + prior_db)
    novice_mean is the running EPA per dropback of passers with fewer than `novice_db` career dropbacks at the time, so an unknown
    quarterback is priced as a typical newcomer, not as an average starter. A team's "incumbent" level is its passers' current
    values weighted by their decayed share of the team's dropbacks.
    """

    def __init__(self, decay: float = 0.97, prior_db: float = 250.0, novice_db: float = 200.0, team_decay: float = 0.8):
        self.decay, self.prior_db, self.novice_db, self.team_decay = decay, prior_db, novice_db, team_decay
        self.epa: dict[str, float] = {}
        self.db: dict[str, float] = {}
        self.career: dict[str, float] = {}
        self.nov_epa, self.nov_db = -0.08 * 2000.0, 2000.0  # weak starting guess, washed out within a season of data
        self.team_share: list[dict[str, float]] = [dict() for _ in range(T)]
        self.last_starter: list = [None] * T

    def novice_mean(self) -> float:
        return self.nov_epa / self.nov_db

    def value(self, qb) -> float:
        if qb is None or (isinstance(qb, float) and np.isnan(qb)):
            return self.novice_mean()
        return (self.epa.get(qb, 0.0) + self.prior_db * self.novice_mean()) / (self.db.get(qb, 0.0) + self.prior_db)

    def incumbent(self, team: int) -> float:
        share = self.team_share[team]
        tot = sum(share.values())
        if tot <= 0:
            return self.novice_mean()
        return sum(w * self.value(q) for q, w in share.items()) / tot

    def snapshot(self) -> QbSnapshot:
        return QbSnapshot(np.array([self.value(q) for q in self.last_starter]), np.array([self.incumbent(t) for t in range(T)]), list(self.last_starter))

    def update_game(self, team: int, starter, passers: list[tuple[str, float, float]]) -> None:
        """passers: (qb id, dropbacks, EPA) for everyone who dropped back for `team` in the game."""
        share = self.team_share[team]
        for q in list(share):
            share[q] *= self.team_decay
            if share[q] < 0.5:
                del share[q]
        for q, db, epa in passers:
            c = self.career.get(q, 0.0)
            if c < self.novice_db:
                self.nov_epa = self.nov_epa * 0.9995 + epa
                self.nov_db = self.nov_db * 0.9995 + db
            self.epa[q] = self.epa.get(q, 0.0) * self.decay + epa
            self.db[q] = self.db.get(q, 0.0) * self.decay + db
            self.career[q] = c + db
            share[q] = share.get(q, 0.0) + db
        if starter is not None and not (isinstance(starter, float) and np.isnan(starter)):
            self.last_starter[team] = starter
