# Phase II: what was done and the evidence for it

Branch `feat/forecast-intel`, on top of `feat/forecast-engine`. December 6, 2026. Nothing pushed, nothing deployed.
Each section says where to check the claim. Decisions and experiments are numbered in `LEDGER.md`.

## 1. Corrections to Phase I

`REVIEW-PHASE-1.md` answers the seven review questions and lists every correction (R1 to R7, X1 to X5). The ones that change a
conclusion:

- The production model's lead over the independent model for later games was partly next week's closing lines. Without them it
  scores 0.6438 / 0.6530 (validation / test) against 0.6413 / 0.6510 with them and 0.6488 / 0.6549 for the independent model. It
  still leads on validation; on the test seasons the strict gap is inside the noise. The row is now in the public table.
- E13 and E14 were not a like-for-like pair. The completed two-by-two (playoff Brier, spread 0 / shipped spread): production
  0.1203 / 0.1196 validation and 0.1414 / 0.1382 test; independent 0.1252 / 0.1235 and 0.1397 / 0.1369.
- The "game-week" table was kickoff information, not start-of-week. Retitled on the page, with a dated correction note.
- 2021 to 2025 is now called a development set. Untouched evidence from here on is the forecast log.
- The methodology page separates simulation error, confidence intervals, predictive uncertainty and model uncertainty.

## 2. Unified architecture

- One contract (`lib/forecast/contract.ts`) on every forecast: model id and version, build time, data cutoff, schedule / rating /
  availability snapshot ids, simulation settings and seed rule, sources, method, limits. Shown as "About this forecast" on the
  Rooting Guide, the Playoff Machine and The Math.
- Two named products on one engine: `rr-operational` (reads lines) and `rr-independent` (never does).
- `/rankings/math` runs on the independent model and the shared simulation. The old Elo is kept as a labelled, retired view.
- Same model and snapshot give the same number everywhere: with no picks the Playoff Machine shows the guide's published odds.
- Checks: `tests/lib/independent/model.test.ts` (contract, snapshot match, places add to 14 / 8 / 2 / 5 / 10, cross-page
  equality for all 32 teams), `tests/lib/playoffs/playoffsCard.test.tsx`.

## 3. Availability model and its validation

`scripts/forecast/availability.py`, `availability_test.py`; results in `availability.json` and on `/lab/methodology#availability`.

- Identity and participation table: 476,550 player-weeks, 2016 to 2026, joining rosters, snaps and injury reports.
- Plays or not, out of sample: Out 0.0%, Doubtful 1.3%, Questionable 47.5% (no practice) / 74.7% (limited) / 90.4% (full), not
  listed 98.0%.
- Does it help the forecast (1,647 games, 2019 to 2025)? Actual absences: -0.0043 log loss [-0.0083, -0.0002]. From the final
  injury report, which is what a forecast can have: -0.0014 [-0.0055, +0.0029]. On top of the closing spread: +0.0004.
- Return timing: empirical rates by games missed and roster status; Brier 0.1519 against 0.1879 for a flat rate (fit 2016 to 2021,
  checked 2022 to 2025). No return dates are invented.
- Decision: no adjustment in either model. Shown as context on the guide, labelled as not changing any number.

## 4. Independent against market-informed

| | Validation 2015-2020 | Test 2021-2025 |
|---|---|---|
| At kickoff, closing spread | 0.6133 | 0.6109 |
| At kickoff, independent model (actual starter) | 0.6263 | 0.6366 |
| Later weeks, production | 0.6413 | 0.6510 |
| Later weeks, production without the coming week's closing lines | 0.6438 | 0.6530 |
| Later weeks, independent | 0.6488 | 0.6549 |
| Playoff odds (Brier), production | 0.1196 | 0.1382 |
| Playoff odds (Brier), independent | 0.1235 | 0.1369 |

Today, for the Raiders: playoffs 6% (operational) and 3% (independent). The guide shows both and calls the gap model uncertainty.
Odds-history providers were researched and nothing was bought (`DATA-SOURCES.md`); the site now logs the lines it sees.

## 5. Data freshness

- Results: unchanged 30-minute game-day checks; the page's live notice was checked against ESPN from the owner's machine (12 Week
  13 finals at ESPN, the 11 not yet in the file listed on the page with the same scores).
- Lines: `data/lab/market-log.json`, append-only, written on every guide build.
- Ratings and availability: new workflow `forecast-intel.yml` (Tue, Wed, Fri, Sat). Not yet run on GitHub.
- Why a number changed: `lib/forecast/explain.ts`, shown as "Why it moved".
- Safe degradation: a failed check commits nothing; the guide hides the second opinion when ratings and schedule do not match.

## 6. Remaining schedule

`lib/independent/schedule.ts`, `/lab/methodology#schedule-strength`. Four numbers, one ranked: an average team's expected win rate
against the remaining opponents at the actual venues, with a give-or-take from rating uncertainty and a note when the rank is
inside it. Also the same without home field, opponents' average rating, and the team's own expected wins (never called schedule
strength). The same opponents are re-rated as of every earlier week. Raiders: 2nd-easiest of 32, 59% give or take 4.

## 7. Conditional and multi-game simulation

`simulatePairs` in `lib/rooting/engine.ts`; 429 stored tables. `tests/lib/rooting/scenarios.test.ts`:

- Law of total probability holds for every table (up to the share of tied seasons).
- Summing out one game returns the single-game conditional.
- Conditioning moves the winner's strength draw by the Bayes value (checked against numerical integration); forcing does not.

## 8. Draft

Earned slot (forecast) is separated from who uses the pick (`lib/playoffs/draftPicks.ts`, `data/lab/draft-picks.json`). Six 2027
first-round moves are recorded with sources and an as-of date; the Dallas / Green Bay pick owed to the Jets is shown as unsettled
because two reports disagree. The free trade feed is eight months stale and is not used. Not covered: rounds 2 to 7, compensatory
picks, picks 19 to 32.

## 9. Screenshots

Sent with the report: the live site before, the branch after, and the branch at a narrow width.

## 10. Tests

3,402 passed, 0 failed, 118 skipped, 1 todo (run in four parts). Before Phase II: 14 failing on the Phase I branch, 16 on main.
The 14 were tests pinned to one week's data or comparing files from different builds; see D31 to D33. Type check clean.

## 11. Performance (4-core Linux VM)

| | Time | Memory | File |
|---|---|---|---|
| Rooting Guide build (60,000 seasons, 91 tie runs, 429 pair tables, 12 snapshots) | 62 s | 109 MB | 342 KB, 113 KB gzipped |
| Independent simulation (14 weeks) | 8 s | 103 MB | 208 KB |
| Tests | 95 s lib, about 165 s components, 42 s the rest | | |

No page view runs a simulation; every panel reads a stored file.

## 12. Outstanding limits

See "Not done, and why" in `LEDGER.md` and "Known limits" on the methodology page. The main ones: no prospective track record yet;
availability is context only; one consensus line with no history before today; pair tables for two goals only; pick ownership is
hand-kept and first round only; phone layout checked at 530 px, not 390; the new workflow is untested on GitHub; the contracts file
is two months old (89 of 1,306 graded players unmatched).

## 13. Deploy and roll back

`guides/forecasting.md` (not committed). Rollback is one commit: revert without committing, rebuild the guide's data with the old
code now in the tree, commit both together.
