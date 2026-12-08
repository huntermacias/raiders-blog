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

---

# Phase II (branch `feat/forecast-intel`, from December 6 2026)

Entries above are Phase I and are left as written. Corrections to them are R-entries here; see `REVIEW-PHASE-1.md` for the reasoning.

## Corrections to Phase I

| # | Entry | Correction |
|---|---|---|
| R1 | D1 | Production's margin over the independent model for later games was partly next week's closing lines. With lines from weeks already played only: 0.6438 / 0.6530 (was 0.6413 / 0.6510) against the independent model's 0.6488 / 0.6549. D1 stands on validation; on the test seasons the two are within noise |
| R2 | E13, E14 | Not a like-for-like pair: E14 varies the team-strength spread with production probabilities; E13 varies the probabilities at the production spread. Full two-by-two in the review. E13 does not show the independent model is better |
| R3 | D2, E14 | The season replay was read with validation and test side by side. No blind step existed. It is a sensitivity check throughout |
| R4 | Ground rules | Production's own Elo settings were chosen on 2006-2019, so the validation seasons are not clean for production. 2021-2025 is |
| R5 | Ground rules | 2021-2025 has been read repeatedly since. It is a development set from now on; untouched evaluation is prospective (forecast log) |
| R6 | E6, D3 | The selected independent row uses the actual starter: kickoff information. Start-of-week is the "last week's starter" row |
| R7 | Game-week table title | "At the start of its week" was wrong for rows that use the actual starter or the closing line. Now "at kickoff" |

## Decisions

| # | Decision | Why | Evidence |
|---|---|---|---|
| D12 | Two named products on one engine: `rr-operational` (reads lines; Rooting Guide, Playoff Machine) and `rr-independent` (never does; `/rankings/math`) | They answer different questions; each is the best of its kind found; hiding either would hide information | `lib/forecast/contract.ts` |
| D13 | `/rankings/math` moves from its own Elo and simulator to the independent model on the shared engine | The old Elo was miscalibrated (slope 1.88) and its simulator used simplified tiebreakers | AUDIT findings 1-2; `lib/math/model.ts` |
| D14 | The old Elo stays in the code as a labelled, retired view and as the fallback | History and migration: every number the page used to show can be reproduced | `?model=season` |
| D15 | With no picks, the Playoff Machine and its card show the guide's published odds | Same model and snapshot must give the same number; 2,000 local seasons differ from 60,000 by sampling noise | `lib/playoffs/published.ts` |
| D16 | No availability adjustment in either model | A1-A3 below | `availability.json` |
| D17 | Availability is published as context with historical rates, and marked as not changing any forecast | The user's rule for an unvalidated adjustment | `data/lab/availability.json` |
| D18 | Return-timing tables use 2022 on | Injured-reserve rules changed; earlier seasons overstate quick returns | A3 |
| D19 | A sampled probability is never printed as 0% or 100% anywhere | Zero observed is not proof | `lib/math/format.ts` |

## Experiments

| # | Experiment | Result | Verdict |
|---|---|---|---|
| A1 | Identity layer: snap counts (PFR ids) to league ids | Roster file lacks PFR ids for 39% of rows (2024). Via the nflverse players file plus a name/team/week fallback: all but 0-19 of ~25,000 snap rows per season matched | Adopted |
| A2 | P(plays) for a lineup regular by final status, estimated on earlier seasons, scored on later | Out 0.0%, Doubtful 1.3%, Questionable 47.5% / 74.7% / 90.4% after no / limited / full practice, not listed 98.0%, reserve 0.0%. Forecast vs outcome within 5 points in every cell with at least 500 cases | Adopted for context |
| A3 | Position-group availability added to the independent model, walk-forward 2019-2025 (1,647 games, weeks 3 on) | As it turned out (kickoff knowledge), offense + defense: -0.0043 (-0.0083 to -0.0002). By group: -0.0036 (-0.0079 to +0.0008). From the final injury report: -0.0014 (-0.0055 to +0.0029); by group +0.0016. On top of the closing spread: +0.0004 | Not adopted: what is knowable before kickoff does not clear noise, and the line already has it. A missing non-QB starter has been worth about 0.11-0.16 log-odds (about a point) |
| A4 | Return timing after a missed game (empirical hazard by roster status and games missed), fit 2016-2021, checked 2022-2025 | Active roster: 44-48% play the next game, 79-84% within three, stable. Reserve list: not stable across the 2022 rule change. Brier for "plays next game" 0.1519 vs 0.1879 for a flat rate | Adopted for context (D18) |
| A5 | Team-strength spread for the independent model, seasons before the current one only | 0.501 | Used by `rr-independent` |
| A6 | Weeks-ahead back-test with market ratings from past weeks only | R1 | Recorded |
| A7 | Season replay, independent probabilities at spread 0 | 0.1252 / 0.1397 | Completes the two-by-two (R2) |

## Open questions added

6. Does a mid-week line beat the independent model plus the Friday report? Needs line history (prospective logging started).
7. Is the small "actual absences" gain (A3) real? Seven seasons, already-read period. Revisit on logged forecasts.

## Phase II, second half (December 6, 2026)

### Decisions

| # | Decision | Why | Evidence |
|---|---|---|---|
| D20 | Two-game scenarios are computed by conditioning (splitting simulated seasons four ways), not by forcing results | Consistent with the single-game numbers; the cells must average back to the baseline, and they do | `tests/lib/rooting/scenarios.test.ts` |
| D21 | Pairs are stored for two goals only (playoffs, top-10 pick) and each team's five biggest games | 429 tables add 55 KB and about 8 s; all five goals and all pairs would triple the file for little use | build log |
| D22 | A pair seen in fewer than 120 simulated seasons is not quoted | Same floor as the single-game numbers (`MIN_BUCKET`) | `lib/rooting/guide.ts` |
| D23 | First-round pick ownership comes from a short hand-kept file with sources and dates, not from an automatic feed | The only free feed (nflverse `trades.csv`) stopped on 2026-04-17 and misses three 2027 first-round trades; using it would publish wrong owners | `data/lab/draft-picks.json`, `DATA-SOURCES.md` |
| D24 | Where two reports disagree about a traded pick (Dallas / Green Bay to the Jets), the page says so and names both possibilities | Not ours to settle | `lib/playoffs/draftPicks.ts` |
| D25 | Picks 19 to 32 are still not forecast | They depend on playoff results; the engine does not play the playoffs. Stated on the page | methodology, "Known limits" |
| D26 | The site keeps its own log of the point spreads it sees, starting empty | No free source has line history; nothing earlier is reconstructed | `lib/forecast/marketLog.ts` |
| D27 | No odds-history subscription | Needs the owner's approval; options and prices recorded | `DATA-SOURCES.md` |
| D28 | "Why it moved" compares the same model on last week's results with now, and quotes the published number only when the log has one | A like-for-like comparison attributes the change to results; mixing in a model change would not | `lib/forecast/explain.ts` |
| D29 | Each result in "why it moved" is labelled a size, not a share of the change | Swings against the opposite result do not add up to a difference between two dates | `components/rooting/Intel.tsx` |
| D30 | Schedule strength is reported four ways and ranked on one (an average team's expected win rate at the actual venues) | The other three answer different questions; the team's own expected wins is never called schedule strength | `lib/independent/schedule.ts` |
| D31 | Tests that pinned this week's data (a name, a count) now derive the expected value from the data | They failed on every data refresh without any code changing | `tests/lib/v2Kit.test.ts` and others |
| D32 | Tests that compare two data files run only when both come from the same build, and say so in their name when skipped | A game-day gap between two jobs is not a defect; the check returns by itself when the older file is refreshed | `tests/helpers/paired.ts` |
| D33 | The contracts-coverage test keeps a loose bound that always runs (under 15% unmatched, no team over 20%) and its tight bound (3%) only for a contracts file under three weeks old | The file is hand-refreshed (as of 2026-10-12) and 89 of 1,306 graded players have signed or moved since. A broken matcher still fails | `tests/lib/contractsKit.test.ts` |

### Checks run

| # | Check | Result |
|---|---|---|
| C1 | Law of total probability, two-game tables (6,000 seasons, 8 pairs, plus every stored table) | Cells weighted by frequency equal the baseline up to the share of tied seasons; stored tables within 3 points of the 60,000-season baseline (they use 30,000) |
| C2 | Summing out the second game gives the single-game conditional | Equal up to seasons where the other game was tied |
| C3 | Conditioning shifts the winner's strength draw by the Bayes value | Mean of the home team's draw among its wins matches direct numerical integration within 4 standard errors (40,000 seasons); unconditioned mean is zero |
| C4 | ESPN integration, from the owner's machine (the build VM cannot reach ESPN) | ESPN's scoreboard listed 12 Week 13 finals on Dec 6; the guide's live notice counted the 11 not yet in its file and listed the same 11 scores, including the WSH to WAS mapping |
| C5 | Cross-page consistency | Playoff Machine with no picks equals the guide's published odds for all 32 teams (test); The Math equals the stored independent simulation (same file) |
| C6 | Full test suite, run in four parts (the VM stops a command at 180 s) | 3,402 passed, 0 failed, 118 skipped, 1 todo. Before: 14 failing on this branch, 16 on main |
| C7 | Type check | Clean |

### Not done, and why

- The new workflow (`forecast-intel.yml`) has not run on GitHub: nothing has been pushed. Its steps are the commands run by hand here.
- Phone layout was checked at 530 px wide, the narrowest the built-in browser would emulate, not at 390 px.
- No two-game tables for the division, No. 1 seed or top-5 goals (D21).
- Traded picks beyond the first round, playoff-round draft slots, depth charts and a transaction feed.
- A prospective evaluation needs forecasts published before games. The logs are in place and empty; the first entries are written by the first rebuild after release.

