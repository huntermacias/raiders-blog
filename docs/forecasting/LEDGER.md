# Forecast engine: implementation ledger

Branch `feat/forecast-engine`, started 2026-12-06 from main `041c9fb`. Newest entries at the bottom. Result files named here are in
this folder; raw logs are in `logs/`.

## Ground rules used

- Three periods, never mixed: settings chosen on 2002-2014, models compared on 2015-2020, 2021-2025 scored once after the choice.
- A forecast for season S uses a model fitted on seasons before S and ratings that had seen only earlier weeks.
- Independent models never read a betting line. Anything that does is labelled market-informed.
- Intervals resample whole weeks (game-level tables) or whole seasons (season replay).
- A new model replaces production only if it is measurably better out of sample.

## Decisions

| # | Decision | Why | Evidence |
|---|---|---|---|
| D1 | Keep the production win-chance model (spread where posted; Elo + market ratings elsewhere) | No candidate beat it for games beyond the coming week | `horizon-validation.json`, `horizon-test.json`: best independent +0.0074 (0.0032 to 0.0116) worse on validation; best market-informed combination +0.0023 (0.0000 to 0.0046) |
| D2 | Keep the team-strength spread at 0.4853 | Switching it off is worse; 0.25-1.0 are within noise of each other | `season-replay.json` |
| D3 | Select "Bayesian margin rating + quarterback" as the independent benchmark | Best independent model on validation among near-equals, and the simplest of them | `backtest-validation.json` (0.6263); confirmed on test (0.6366) |
| D4 | Simulate ties from P(overtime) x P(tie given overtime) | Nine ties since 2017 cannot support a direct model; 227 overtime games can | `data/lab/tie-model.json` |
| D5 | Fair per-season draw for ties the standings cannot settle | Alphabetical order is a systematic bias; points steps are unknowable in a projection | AUDIT finding 5 |
| D6 | Add top-5 and top-10 pick goals and the pick distribution; do not simulate playoff-team picks | Picks 1-18 depend only on the regular season; 19-32 need a playoff simulation not built here | `lib/playoffs/draft.ts`, test against the published 2025 order |
| D7 | Python for research and fitting, TypeScript for everything that runs on the site; artifacts are small JSON files | Matches what the repo already does (`scripts/ratings/fit.py` -> `ratings-model.json`); no new production service | — |
| D8 | Raw nflverse files are cached outside the repo; only result summaries are committed | 570 MB of parquet does not belong in git | `scripts/forecast/common.py` |
| D9 | Do not ship an injury model | See E7 and DATA-SOURCES | — |
| D10 | Do not rebuild `/rankings/math` in this pass | It is a separate product with its own data path (ESPN, Sanity); the audit quantifies the problem and the fix is a project of its own | AUDIT findings 1-2 |
| D11 | The forecast log starts empty | A forecast built on a branch was never published, so seeding the log with it would be a false record | `lib/rooting/log.ts` |

## Experiments (all walk-forward; log loss at game-week range unless noted; validation / test)

| # | Experiment | Result | Verdict |
|---|---|---|---|
| E1 | Elo settings and margin rule (72-point grid, training seasons) | K 26, home 65, carry 0.55, log margin rule. Surface is flat: the top five settings are within 0.00005. 0.6317 / 0.6425 | Kept as a benchmark |
| E2 | Kalman rating of scoring margin, variances by maximum likelihood | Game noise 12.9 pts, weekly drift 0.55, season carry 0.64. 0.6335 / 0.6435. The filter's own probability, with nothing fitted on outcomes, scores the same (0.6336) | Kept; part of D3 |
| E3 | Kalman rating of play-by-play efficiency (net EPA) instead of points | 0.6399 alone; 0.6340 with the margin rating (no gain) | Rejected |
| E4 | Opponent-adjusted offense/defense EPA per play, pass and rush separately (ridge, decayed) | 0.6360 alone; no gain added to ratings (0.6343). Best half-life hit the edge of the grid (32 weeks) | Rejected |
| E5 | Rest difference, bye, division game | 0.6336 and 0.6334 vs 0.6340 for the same model without them (validation) | Rejected |
| E6 | Quarterback adjustment, starter known | 0.6263 / 0.6366 against 0.6335 / 0.6435 without | Adopted in D3 |
| E7 | Quarterback adjustment, last week's starter assumed | 0.6326 / 0.6425 at game week; nothing at 2+ weeks ahead (0.6488 vs 0.6493 validation) | No value for the simulation |
| E8 | Gradient boosting on all features | 0.6333 / 0.6376 | Rejected (worse on validation) |
| E9 | Everything in one linear model | 0.6261 / 0.6376 | No better than E6 with six more inputs |
| E10 | Recent seasons weighted more (half-life 6) | 0.6266 / 0.6363 | No gain |
| E11 | Our features on top of the closing spread | +0.0006 / +0.0007 vs the spread alone | Rejected: the line contains them |
| E12 | Replace production ratings for later games (independent, and market-informed variants) | See D1 | Rejected |
| E13 | Season simulation with independent probabilities | Playoff Brier 0.1235 / 0.1369 vs production 0.1196 / 0.1382 | Mixed; not better |
| E14 | Team-strength spread 0, 0.25, 0.4853, 0.7, 1.0 | Playoff Brier validation 0.1203, 0.1198, 0.1196, 0.1198, 0.1206; test 0.1414, 0.1404, 0.1382, 0.1373, 0.1372 | D2 |
| E15 | Horizon-dependent shrinkage of ratings | 0.6483 vs 0.6488 validation; calibration slope fell to 0.81 at 9+ weeks in the test seasons but was 0.98 in validation | Not adopted: not supported by validation |

## Assumptions

- Closing spreads stand in for the lines available at forecast time (AUDIT finding 8).
- The starting quarterback in `games.csv` is treated as known at the start of the game's week.
- EPA is not strictly point-in-time (the expected-points model was fitted across seasons). Production does not use it.
- The team-strength spread used in the season replay was estimated on seasons that overlap the replay.
- 14-team playoffs from 2020, 12 before; 17 games from 2021. Divisions as since 2002.

## Open questions

1. Is the 2021-2025 over-confidence in mid-range playoff odds the model or the seasons? Five seasons cannot say. Revisit after 2026 and 2027; do not tune to it now.
2. Would opening or mid-week lines change D1? Needs a paid odds history.
3. Would a per-position availability model beat the line for the coming week? Unlikely on E6-E11; untested.
4. Should the Playoff Machine panel run more than 2,000 seasons, or read the guide's 60,000-season file for the no-picks case?
5. `/rankings/math`: recalibrate in place (closes 41% of its gap) or move onto the shared engine with the D3 model?

## Blockers hit

- ESPN is not reachable from the build sandbox, so the ESPN merge path was not exercised end to end here (unit-tested only).
- The repo's `node_modules` are built for macOS; tests were run in a Linux copy of the repo with the same lockfile.
