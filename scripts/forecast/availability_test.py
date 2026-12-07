#!/usr/bin/env python3
"""What player availability is worth to a forecast, and when players come back.

Three things, all from <cache>/player_weeks.parquet (scripts/forecast/availability.py):

1. Play probabilities by final game status and last practice, estimated only from earlier seasons.
2. Position-group availability as a forecasting input. For each team and game: how much of the recent lineup is missing, by
   position group, two ways: as it turned out (who did not play: only knowable at kickoff) and as the final injury report implied
   (each regular's recent share x his chance of sitting, from 1). Tested by adding them to the independent model's forecast and to
   the closing spread, walk-forward. The quarterback is left out of the groups: the independent model already prices him.
3. Return timing. When a lineup regular misses a game, how often he plays in the team's next game, within two, within three, or
   not again that season, by roster status and by how many games he has already missed: an empirical discrete-time hazard,
   checked out of sample.

Writes docs/forecasting/availability.json (results) and data/lab/availability.json (the current picture for the site: who is out or
limited on every team, with those probabilities; context, not a model input).

The seasons 2021-2025 were already read in Phase I, so nothing here is an untouched test. Prospective scoring starts with the forecast log.

Run:  python scripts/forecast/availability_test.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd

import evaluate as E
import features as F
import walk as W
from availability import ORDER, REGULAR
from backtest import PARAMS
from common import CACHE, REPO, TEAMS

GROUPS = [g for g in ORDER if g != "QB"]
OFF = ["OT", "IOL", "WR", "TE", "RB"]
DEF = ["EDGE", "IDL", "LB", "CB", "S"]
EVAL = list(range(2019, 2026))


def play_table(reg: pd.DataFrame, before: int) -> dict:
    """P(played) for a lineup regular by report category, from seasons before `before`."""
    d = reg[reg["season"] < before]
    return d.groupby("cat")["played"].agg(["mean", "size"]).rename(columns={"mean": "p", "size": "n"}).to_dict("index")


def category(d: pd.DataFrame) -> pd.Series:
    prac = d["practice_status"].fillna("").str.strip()
    short = np.select([prac.str.startswith("Did Not"), prac.str.startswith("Limited"), prac.str.startswith("Full")], ["no practice", "limited", "full"], "unknown")
    rep = d["report_status"].fillna("")
    return pd.Series(np.select([d["status"].eq("RES") & rep.eq(""), rep.eq("Out"), rep.eq("Doubtful"), rep.eq("Questionable")],
                               ["Reserve list", "Out", "Doubtful", pd.Series("Questionable, ", index=d.index) + short], "Not listed"), index=d.index)


def main() -> int:
    pw = pd.read_parquet(CACHE / "player_weeks.parquet")
    pw = pw[pw["group"].isin(ORDER)].copy()
    pw["cat"] = category(pw)
    # a team's bye week has no snaps for anyone: drop those rows from "did he play"
    team_played = pw.groupby(["season", "team", "week"])["played"].transform("any")
    everything = pw.copy()
    pw = pw[team_played].copy()
    reg = pw[pw["expected"] >= REGULAR].copy()
    last = int(pw["season"].max())

    # ---- 1. play probabilities, walk-forward
    reg["p_play"] = np.nan
    for s in sorted(reg["season"].unique()):
        tab = play_table(reg, s) if s > reg["season"].min() else play_table(reg, s + 1)
        base = tab.get("Not listed", {"p": 0.975})["p"]
        reg.loc[reg["season"] == s, "p_play"] = reg.loc[reg["season"] == s, "cat"].map(lambda c: tab.get(c, {"p": base})["p"]).to_numpy()
    full = play_table(reg, last + 1)
    not_listed = full["Not listed"]["p"]
    # calibration of those probabilities on seasons they were not estimated from
    oos = reg[reg["season"] > reg["season"].min()]
    cal = oos.groupby("cat").agg(forecast=("p_play", "mean"), played=("played", "mean"), n=("played", "size")).round(4)
    print("1. play probability by final status (estimated from earlier seasons, scored on later ones)\n", cal.to_string())

    # ---- 2. position-group availability
    reg["miss_actual"] = reg["expected"] * (~reg["played"]).astype(float)
    reg["miss_expected"] = reg["expected"] * np.clip(not_listed - reg["p_play"], 0, 1) / not_listed
    feats = {}
    for kind in ("actual", "expected"):
        t = reg.pivot_table(index=["season", "week", "team"], columns="group", values=f"miss_{kind}", aggfunc="sum").reindex(columns=GROUPS).fillna(0.0)
        t["OFF"] = t[OFF].sum(axis=1)
        t["DEF"] = t[DEF].sum(axis=1)
        feats[kind] = t
    g, tg, qg = F.load()
    params = {k: v for k, v in json.loads(PARAMS.read_text()).items() if not k.startswith("_")}
    ctx = F.build_context(g, tg, qg, params)
    idx, asof = F.game_week_pairs(g)
    h1 = F.table(ctx, idx, asof)
    h1["home_team"] = g.loc[idx, "home_team"].to_numpy()
    h1["away_team"] = g.loc[idx, "away_team"].to_numpy()
    base_p, _, _ = W.walk_forward(h1, ["home", "kf_margin", "qb_adj"], list(range(2006, last + 1)), l2=1.0)
    h1["base_logit"] = np.log(base_p / (1 - base_p))
    h1["spread10"] = h1["spread"] / 10.0
    side_cols = {}
    for kind, t in feats.items():
        for side, col in (("home_team", "h"), ("away_team", "a")):
            j = h1[["season", "week", side]].merge(t.reset_index(), left_on=["season", "week", side], right_on=["season", "week", "team"], how="left")
            side_cols[(kind, col)] = j[GROUPS + ["OFF", "DEF"]].fillna(0.0).to_numpy()
        # positive = the away team is missing more, which should help the home team
        diff = pd.DataFrame(side_cols[(kind, "a")] - side_cols[(kind, "h")], columns=[f"{kind}_{c}" for c in GROUPS + ["OFF", "DEF"]], index=h1.index)
        h1 = pd.concat([h1, diff], axis=1)
    d = h1[(h1["season"] >= 2016) & (h1["week"] >= 3) & ~h1["base_logit"].isna()].reset_index(drop=True)
    y = d["y"].to_numpy()
    cluster = (d["season"] * 100 + d["week"]).to_numpy()
    sel = d["season"].isin(EVAL).to_numpy() & ~np.isnan(y)
    models = {
        "independent model": ["base_logit"],
        "+ lineup missing, offense and defense, as it turned out": ["base_logit", "actual_OFF", "actual_DEF"],
        "+ lineup missing, by position group, as it turned out": ["base_logit"] + [f"actual_{c}" for c in GROUPS],
        "+ lineup missing, offense and defense, from the final injury report": ["base_logit", "expected_OFF", "expected_DEF"],
        "+ lineup missing, by position group, from the final injury report": ["base_logit"] + [f"expected_{c}" for c in GROUPS],
        "closing spread": ["spread10"],
        "closing spread + lineup missing, offense and defense, as it turned out": ["spread10", "actual_OFF", "actual_DEF"],
    }
    preds, coefs = {}, {}
    for name, cols in models.items():
        orig = W.FIRST_TRAIN
        W.FIRST_TRAIN = 2016
        try:
            preds[name], _, coefs[name] = W.walk_forward(d, cols, EVAL, l2=1.0, min_train_seasons=3, standardize=False)
        finally:
            W.FIRST_TRAIN = orig
    rows = []
    print(f"\n2. position-group availability, walk-forward on {EVAL[0]}-{EVAL[-1]} (weeks 3 on, {int(sel.sum())} games); differences in log loss with 95% intervals from resampling weeks")
    for name in models:
        ref = "closing spread" if name.startswith("closing spread") else "independent model"
        p, r = preds[name], preds[ref]
        m = sel & ~np.isnan(p) & ~np.isnan(r)
        s = E.summary(p[m], y[m])
        dd, lo, hi = E.cluster_bootstrap(E.log_loss(p[m], y[m]) - E.log_loss(r[m], y[m]), cluster[m])
        rows.append({"model": name, "n": s["n"], "logLoss": round(s["logLoss"], 4), "accuracy": round(s["accuracy"], 4), "vsBase": [round(dd, 4), round(lo, 4), round(hi, 4)], "base": ref})
        print(f"   {name:76s} {s['logLoss']:.4f}  acc {s['accuracy']:.3f}   {dd:+.4f} [{lo:+.4f},{hi:+.4f}] vs {ref}")
    last_coef = {n: c[max(c)]["win"] for n, c in coefs.items() if c}
    print("   weights in the last fit (log-odds per starter-equivalent missing, away minus home):")
    for n in ("+ lineup missing, offense and defense, as it turned out", "+ lineup missing, by position group, as it turned out", "+ lineup missing, offense and defense, from the final injury report"):
        print("    ", n, {k: round(float(v), 3) for k, v in last_coef[n].items()})
    sd = {c: round(float(d.loc[sel, f"actual_{c}"].std()), 3) for c in ("OFF", "DEF")}
    print("   spread of the inputs across games (starter-equivalents):", sd)

    # ---- 3. return timing
    seq = reg.sort_values(["season", "gsis_id", "team", "week"])
    spells = []
    for (season, pid, team), p in pw[pw["gsis_id"].isin(reg["gsis_id"].unique())].sort_values("week").groupby(["season", "gsis_id", "team"]):
        played = p["played"].to_numpy()
        exp = p["expected"].to_numpy()
        status = p["status"].to_numpy()
        grp = p["group"].iloc[0]
        missed = 0
        was_regular = False
        for i in range(len(p)):
            if played[i]:
                missed = 0
                was_regular = exp[i] >= REGULAR or was_regular
                continue
            if missed == 0 and exp[i] < REGULAR:
                continue  # not part of the lineup when the absence began
            missed += 1
            later = played[i + 1 :]
            nxt = int(np.argmax(later)) + 1 if later.any() else 0
            spells.append((season, grp, "reserve" if status[i] == "RES" else "active roster", min(missed, 5), nxt, len(later)))
    sp = pd.DataFrame(spells, columns=["season", "group", "roster", "missed", "back_in", "games_left"])
    sp = sp[sp["games_left"] >= 1]
    for k in (1, 2, 3):
        sp[f"in{k}"] = ((sp["back_in"] >= 1) & (sp["back_in"] <= k)).astype(float)
        sp.loc[sp["games_left"] < k, f"in{k}"] = np.where(sp.loc[sp["games_left"] < k, "back_in"] >= 1, 1.0, np.nan)  # cannot observe k games ahead
    sp["never"] = (sp["back_in"] == 0).astype(float)
    def table(x):
        return x.groupby(["roster", "missed"]).agg(n=("in1", "size"), next_game=("in1", "mean"), within_2=("in2", "mean"), within_3=("in3", "mean"), not_again=("never", "mean")).round(3)
    fit, chk = sp[sp["season"] <= 2021], sp[(sp["season"] >= 2022) & (sp["season"] < last)]
    tf, tc = table(fit), table(chk)
    both = tf.join(tc, lsuffix="_fit", rsuffix="_check")
    print(f"\n3. return timing for lineup regulars who missed a game (fit {int(fit['season'].min())}-2021, checked on 2022-{last - 1})")
    print(both[["n_fit", "next_game_fit", "next_game_check", "within_3_fit", "within_3_check", "not_again_fit", "not_again_check", "n_check"]].to_string())
    j = chk.merge(tf.reset_index()[["roster", "missed", "next_game"]], on=["roster", "missed"], how="left")
    ok = ~j["in1"].isna() & ~j["next_game"].isna()
    brier = float(((j.loc[ok, "next_game"] - j.loc[ok, "in1"]) ** 2).mean())
    flat = float(((fit["in1"].mean() - j.loc[ok, "in1"]) ** 2).mean())
    print(f"   'plays the next game', checked out of sample: Brier {brier:.4f} with the table, {flat:.4f} with one overall rate ({int(ok.sum())} absences)")
    # For the site: only seasons under the current injured-reserve rules (a four-game minimum since 2022). The check above shows why:
    # in 2020-2021 a reserve-list player could return after three games (and the COVID list emptied in days), so earlier seasons
    # overstate how soon a reserve-list player is back.
    tall = table(sp[(sp["season"] >= 2022) & (sp["season"] < last)])

    out = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seasons": [int(pw["season"].min()), last],
        "regularShare": REGULAR,
        "playByStatus": {c: {"forecast": float(r.forecast), "played": float(r.played), "n": int(r.n)} for c, r in cal.iterrows()},
        "ablation": {"seasons": [EVAL[0], EVAL[-1]], "games": int(sel.sum()), "rows": rows, "weights": {k: {a: round(float(b), 4) for a, b in v.items()} for k, v in last_coef.items()}, "inputSpread": sd},
        "returnTiming": {"fit": [int(fit["season"].min()), 2021], "check": [2022, last - 1], "brierTable": round(brier, 4), "brierFlat": round(flat, 4), "absences": int(ok.sum()),
                         "rows": [{"roster": r[0], "missed": int(r[1]), **{k: (None if pd.isna(v) else float(v)) for k, v in row.items()}} for r, row in both.iterrows()]},
    }
    (REPO / "docs" / "forecasting" / "availability.json").write_text(json.dumps(out, indent=1) + "\n")

    # ---- the current picture, for context on the site
    cur = everything[everything["season"] == last]
    teams = {}
    lookup = {(r[0], int(r[1])): row for r, row in tall.iterrows()}
    playp = {c: v["p"] for c, v in full.items()}
    weeks_used = {}
    for team in TEAMS:
        ct = cur[cur["team"] == team]
        # the team's latest week with an injury report or a game
        wk_t = int(ct.loc[ct["report_status"].notna() | ct["played"], "week"].max())
        weeks_used[team] = wk_t
        now = ct[ct["week"] == wk_t]
        game_played = bool(now["played"].any())
        before = ct[(ct["week"] < wk_t)]
        game_weeks = sorted(before.loc[before["played"], "week"].unique())
        rows_t = []
        for r in now[now["expected"] >= REGULAR].itertuples():
            listed = r.cat != "Not listed"
            sat = game_played and not r.played
            if not listed and not sat:
                continue
            mine = before[(before["gsis_id"] == r.gsis_id) & before["week"].isin(game_weeks)].set_index("week")["played"]
            missed = 1 if sat else 0
            for w in game_weeks[::-1]:
                if bool(mine.get(w, False)):
                    break
                missed += 1
            out_now = sat or r.cat in ("Out", "Reserve list", "Doubtful")
            key = ("reserve" if r.status == "RES" else "active roster", min(max(missed, 1), 5))
            ret = lookup.get(key) if out_now else None
            inj = r.report_primary_injury if isinstance(r.report_primary_injury, str) and r.report_primary_injury.strip() else r.practice_primary_injury if isinstance(r.practice_primary_injury, str) and r.practice_primary_injury.strip() else None
            rows_t.append({
                "name": r.full_name, "group": r.group, "share": round(float(r.expected), 2), "status": r.cat, "injury": inj,
                "roster": "reserve" if r.status == "RES" else "active", "week": wk_t, "gamePlayed": game_played, "played": bool(r.played) if game_played else None, "missed": int(missed),
                "pPlay": None if game_played else round(float(playp.get(r.cat, not_listed)), 2),
                "back": None if ret is None else {"next": float(ret["next_game"]), "within2": float(ret["within_2"]), "within3": float(ret["within_3"]), "notAgain": float(ret["not_again"]), "n": int(ret["n"])},
            })
        rows_t.sort(key=lambda x: -x["share"])
        teams[team] = rows_t
    wk = max(weeks_used.values())
    site = {"generatedAt": out["generatedAt"], "season": last, "week": wk,
            "source": "nflverse-data weekly rosters, snap counts (Pro Football Reference) and injury reports, CC BY 4.0. Probabilities are historical rates for players in the same situation, estimated by Raiders Rundown.",
            "note": "Context only: these do not change any forecast on the site.",
            "history": {"playSeasons": [int(pw["season"].min()), last], "returnSeasons": [2022, last - 1]}, "teams": teams}
    (REPO / "data" / "lab" / "availability.json").write_text(json.dumps(site, separators=(",", ":")) + "\n")
    lv = teams["LV"]
    print(f"\ncurrent picture: season {last} week {wk}; LV listed/absent regulars: {len(lv)}")
    for x in lv[:8]:
        print("   ", x["name"], x["group"], x["share"], x["status"], x["injury"], "missed", x["missed"], "pPlay", x["pPlay"], "back", x["back"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
