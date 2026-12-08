# Forecasting audit, December 6 2026

Scope: every probability the site shows about games and seasons, traced from the data it starts with to the page it ends on.
Audited at commit `041c9fb` (main, 2026 season through Week 13, Raiders 5-7). Everything below was reproduced; the command or
file is given so it can be reproduced again. Severity: **High** = a reader can be shown a materially wrong or unsupported number;
**Medium** = a real defect with a bounded effect; **Low** = small or cosmetic; **Pass** = checked and sound.

An earlier, narrower audit (October 19, project note `rooting-guide-audit-2026-10.md`) led to the October overhaul. This one starts
from the code that overhaul left.

## 1. What produces probabilities

| # | System | Code | Pages | Inputs |
|---|---|---|---|---|
| A | Ratings model + season simulation | `lib/ratings`, `lib/playoffs`, `lib/rooting`, fitted by `scripts/ratings/fit.py` | Rooting Guide, Playoff Machine, homepage Lab band, their share cards | nflverse games file (scores, closing spreads), ESPN finals |
| B | "The Math" Elo + its own simulation | `lib/math` | `/rankings/math`, team compare | ESPN scoreboard and box scores |
| C | In-game win probability | `lib/live/winprob.ts` | Live page, game reports, replays | Score, clock, field position, pregame spread |
| D | Reader and author picks | `lib/predictions.ts`, `lib/vegas.ts` | Predictions scoreboard | Entered by hand; graded against results |

A and B both publish playoff odds for all 32 teams. They share no code.

## 2. Answers to the audit questions

| Question | Answer | Evidence |
|---|---|---|
| What data sources are used? | A: nflverse `nfldata` games.csv (CC BY 4.0) for schedule, scores, closing spreads, neutral sites; ESPN scoreboard to fill finals nflverse has not posted. B: ESPN only. | `scripts/lab/build_schedule.py`, `lib/live/service.ts` |
| How fresh is each? | games.csv updated 2026-12-06 20:06Z on the day of the audit. The schedule job runs every 30 min on game days; a data commit is held when the previous one is under 180 min old, so the published odds can trail a final by up to about 3.5 hours. The page says so. | GitHub release timestamps (`docs/forecasting/DATA-SOURCES.md`), `.github/workflows/rooting.yml`, `scripts/ci/push-data.sh` |
| How are team ratings calculated? | A: Elo (K 27.5, home 32, 35% carry) from scores, plus ridge "market ratings" from the season's spreads. B: Elo (K 20, home 48, 10% carry) plus a box-score nudge. | `lib/ratings/model.ts`, `lib/math/elo.ts` |
| How are game probabilities calculated? | A: logistic in the spread where one is posted; logistic in the two ratings otherwise. B: normal CDF of rating gap / 25 over a 13.5-point SD. | same |
| Evidence or assumption? | A: every weight is fitted and back-tested, with exceptions listed in findings 6 and 7. B: mostly hand-set, and by its own comments set against its own back-test (finding 2). | `scripts/ratings/fit.py`, comments in `lib/math/*.ts` |
| Injuries and roster availability? | Not in A, B or C, except through a betting line. | grep; page copy says so |
| Opponent quality? | Yes in both (Elo's expected score; spreads). | — |
| Recent performance? | A: Elo updates weekly; market ratings halve a game's weight every 3 weeks. | `fit.py` `MARKET` |
| All 32 teams simulated? Remaining games consistent? | A: yes; finished games are locked, every open game is simulated in every season. Sum of playoff odds is 14.0001, division 8.0004, bye 2.0. | `data/lab/rooting.json` at `98eeebe` |
| NFL tiebreakers correct? | A: record-based steps are right: the engine reproduces the real playoff field and byes in all 20 seasons 2006-2025 (it had only been checked on 2020-2025). Points-based steps are unavailable in a projection (finding 5). B: no; win% then point differential. | `scripts/forecast/season-replay.ts` log: "field matches, byes match" x20 |
| Outcomes independent? | A: no, by design: one strength draw per team per simulated season correlates its games (sigma 0.485). Dice themselves are independent (Oct audit). B: independent. | `lib/playoffs/odds.ts` |
| Reproducible? | A: yes. Rebuilding `rooting.json` from the committed schedule gives a byte-identical file apart from the timestamp (54 s). B: seeded, but its inputs are fetched live, so a past number cannot be rebuilt. | finding P1 |
| Consistent across pages? | Within A, yes. Between A and B, no (finding 1). | finding 1 |
| Cached results stale? | A shows how old it is and removes finished games at request time. B is pinned to the last published rankings week (finding 1). | page text read on 2026-12-06 |
| Decimal places justified? | Yes: whole percentages, "<1%" and ">99%" instead of 0 and 100. Sampling error at 60,000 seasons is at most 0.2 points; model error is several points (finding 8). | `pctText`, `docs/forecasting/convergence.json` |

## 3. Findings

### High

**1. Two models publish different playoff odds for the same team, and one of them is weeks old.**
On December 6 `/rankings/math` read "2026 season, through week 11", listed the Raiders at 4-7 and gave them a 4% chance of the
playoffs. The Rooting Guide the same minute had them 5-7 at 6%; its own week-11 snapshot was 2.4%. So the two models disagreed by a
factor of about 1.7 at the same point in the season, and the rankings page was two results behind because it follows the week of the
latest published rankings post. System B also breaks standings ties by win percentage and point differential, not the NFL rules.
*Not fixed in this pass* (it means rebuilding `lib/math` on the shared engine); documented on the methodology page.

**2. "The Math" Elo is badly miscalibrated, and its settings were chosen against its own back-test.**
`lib/math/elo.ts` keeps 10% of last season "by choice" while its comment records that the back-test preferred 50-67%. Scored
walk-forward on 2021-2025 (1,359 games) it has a log loss of 0.6577 and a calibration slope of 1.88: its forecasts sit about half as
far from 50% as results justify. Simply recalibrating it gives 0.6490; the best independent model found here gives 0.6366.
It picked 58.7% of winners against 64.0%. The rest/travel constants in `lib/math/situation.ts` and the 30% efficiency nudge are
hand-set ("judgment calls"). Reproduce: `python scripts/forecast/backtest.py --split test`.

**3. The published back-test counted each game up to fourteen times and called the rows "games".**
`scripts/ratings/fit.py` scores one row per (season, weeks played, later game). Its hold-out "n = 11,823" (quoted in the October
notes as "11,823 games") covers 1,632 distinct games. The averages are valid; any impression of precision from that n is not, and no
interval was reported. The new back-tests resample whole weeks or seasons.

**4. Nothing checked whether the playoff odds themselves were right.**
The game model was back-tested; the simulation built on it never was. This audit replayed 2006-2025 through the site's own
simulation (`docs/forecasting/season-replay.json`): well calibrated in 2015-2020; in 2021-2025 too confident in the middle (teams
given 10-25% made the playoffs 24.9% of the time, n = 378 team-weeks; teams given 75-90% made it 75.0%, n = 260). The page's
"range if the model were refit" (6% to 7% for the Raiders) covers only refits of three weights and is much narrower than this.

### Medium

**5. Ties the standings could not settle went to the alphabetically first team.**
`lib/playoffs/tiebreakers.ts` `unresolved()` sorted by abbreviation when a tie reached a points step. With ties also not simulated,
replacing both moved the most-affected team (NE) by 0.45 points of playoff odds on the December 6 schedule and the average team by
0.07. *Fixed*: a per-season fair draw; simulated ties.

**6. The margin-of-victory rule is FiveThirtyEight's basketball formula, labelled as its NFL one.**
`(|margin| + 3)^0.8 / (7.5 + 0.006 x edge)` is from 538's NBA/WNBA methodology; its NFL rule is `ln(|margin| + 1) x 2.2 / (edge x 0.001 + 2.2)`.
Tested: a tuned Elo with the NFL rule beats the "Math" Elo on its own (0.6425 vs 0.6490 recalibrated, test seasons). Inside the
production formula, replacing the Elo with a better rating (the Bayesian one) made no measurable difference for later games
(0.6507 vs 0.6510 on the test seasons), so production was left alone.

**7. Three settings of the production model have no recorded search.**
`MARKET = {lambda 3, carry 0.3, halfLife 3}` in `fit.py`: `--tune` only searches the Elo settings. They may well be reasonable (the
model wins every comparison below) but "nothing was set by hand" on the page is not supported for these three.

**8. The back-test priced "next week" with closing lines.**
A forecast made after week N used week N+1's closing spreads. On the site the lines are whatever is posted at build time, earlier
and slightly less informed. The effect is confined to the coming week's games and to the market ratings: with market ratings
restricted to past weeks, the ratings formula scores 0.6388 instead of 0.6244 on 2021-2025 at game-week range.

**9. Tests that depend on the live data file had been failing unnoticed.**
On main, 16 tests fail with `NEXT_PUBLIC_LAB_METHOD=v2`. Two were in the forecasting engine (they assumed the Raiders had more than
five games left and that winning out meant a 90% playoff chance). CI skips pushes that only touch `data/**`, so a data-coupled test
that breaks as the season moves is never run. *The two are fixed*; the other fourteen (Player Lab, contracts, Lab hub and
"Will it last" tests) are outside forecasting and were left alone.

**10. Home field is worth less than the model's fitted average.**
Home teams won 57.4% of non-neutral games in 2010-2018 and 53.2% in 2019-2025 (51.8% so far in 2026). The production weight is one
average over 2008-2025. Weighting recent seasons more (half-life six seasons) was tested on the independent models and did not
improve them (0.6266 vs 0.6268 validation, 0.6363 vs 0.6370 test), so nothing was changed; it is listed as a known limit.

**11. "History" in the guide is a reconstruction, not a record.**
`data.history` snapshots are recomputed with the current model and closing lines. "Up 1 pt since Week 12" compares today's model
with itself. *Fixed going forward*: every published forecast is now appended to `data/lab/forecast-log.json`, which is never rewritten.

### Low

12. The in-game model (C) uses a hand-entered expected-points table and constants. It is labelled an estimate. Out of scope here.
13. The Playoff Machine panel runs 2,000 seasons (standard error up to 1.1 points) and the guide 60,000, so the two can differ by a point or two for the same team.
14. `scripts/lab/__pycache__` files are committed.
15. No draft-order objective existed, though the Raiders' season makes it the relevant one. *Added.*

### Pass

- P1. Determinism: rebuild of `rooting.json` identical to the committed file except `generatedAt`.
- P2. The logistic-normal "stretch" that keeps each game's average chance at its forecast is accurate to 0.25 points (checked by 400,000 draws at sigma 0.4853).
- P3. Site ratings model replicated independently in Python (`scripts/forecast/features.py`): walk-forward weights home 0.28, Elo 0.40, market 1.21 against the shipped 0.251, 0.4055, 1.1236.
- P4. Monte Carlo error follows binomial theory (observed/theory 0.95-0.98 at four batch sizes).
- P5. Team-strength uncertainty earns its place: with it off, playoff Brier on 2021-2025 is worse by 0.0032 (95% 0.0006 to 0.0057).
- P6. Display: no estimate shown as 0% or 100%; proof (clinched/eliminated) is computed separately from simulation.
- P7. Freshness: the page removed three just-finished games and said the odds did not yet include them.

## 4. The benchmark

The model as it stood is preserved: `main` at `041c9fb`, `data/lab/ratings-model.json` (fitted 2026-10-19) and its replication in
`scripts/forecast` under the names "site ratings model" and "site Elo". Every table compares against it.
