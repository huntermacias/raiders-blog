# Review of Phase I, December 6-7 2026

A critical re-read of the Phase I work (`AUDIT.md`, `LEDGER.md`, the back-tests and `/lab/methodology`) before building on it.
Nothing in the earlier documents has been edited to hide a change: each correction below says what was written, what is right and
where the fix was made. Earlier ledger entries stand as written; corrections are appended to the ledger as R-entries.

## 1. The seven questions

### 1.1 Closing spreads standing in for forecast-time spreads

True, and it matters more than Phase I said. The games file has one line per game: the close. Three places use it:

| Where | What the back-test read | What the site reads when it forecasts | Effect |
|---|---|---|---|
| Game-week pricing | Closing line | Line posted at build time (hours to days before the close) | Site accuracy on the coming week is somewhat below the 0.6109 reported for the close. Not measurable without line history |
| Market ratings for later games | Lines through the week about to start, at the close | The same weeks, at build time | Measured two ways below |
| Season replay | Closing line for the next week | As above | Production's replay scores are flattered by up to a week of news |

New measurement (R1): the weeks-ahead back-test rerun with market ratings from weeks already played only (no line from the week
about to start). Log loss, all later weeks:

| | Validation 2015-2020 | Test 2021-2025 |
|---|---|---|
| Production formula, as back-tested in Phase I (closing lines through the coming week) | 0.6413 | 0.6510 |
| Production formula, lines from weeks already played only | 0.6438 | 0.6530 |
| Independent model | 0.6488 | 0.6549 |

So a third (validation) to a half (test) of production's Phase I margin over the independent model came from next week's closing
lines. On the site, production sees those lines before they close, so its real edge lies between the first two rows. Decision D1
(keep production for later games) still holds on validation by either row; on the test seasons the strictly comparable gap is 0.0019
and inside the noise. **Correction to the Phase I summary**: "none beat it" is right; "the production model is clearly better for
later games" is only supported on validation.

### 1.2 Actual starting quarterbacks treated as known at the start of the week

True for the row Phase I called the selected independent model. It reads who actually started, which is kickoff information. Its
fair comparison is the closing spread, also kickoff information, and that is how the game-week table was laid out. But the
methodology page headed that table "Forecasting a game at the start of its week". **Corrected** on the page: the table is "at
kickoff", and the row that assumes last week's starter (0.6326 / 0.6425) is named as the start-of-week version. The gap between the
two rows (0.006 in both periods) is the value of knowing the starter, i.e. of exactly the news a line moves on.

For the product: the independent model on `/rankings/math` assumes each team's most recent starter. An announced change can be
entered in `data/lab/qb-overrides.json` with its source and time; nothing guesses one.

### 1.3 Retrospectively fitted EPA

Confirmed and unchanged: nflfastR's expected-points model was fitted on many seasons at once. It touches only the quarterback term
of the independent model and the rejected efficiency experiments; the production model and the Bayesian margin rating use scores
only. The size of the leak could not be measured (it would need an expected-points model refitted season by season). The rating
without the quarterback term (0.6335 / 0.6435) is the fully point-in-time independent number.

### 1.4 Team-strength spread fitted on seasons that overlap the replays

Confirmed: production's 0.4853 was estimated on 2008-2025 and the replay covers 2006-2025. Phase I labelled the spread rows a
sensitivity check, which is the right label, but the same caveat applies to the production row itself. What the replay does
support, because it holds at every value tried from 0.25 to 1.0: some shared team-strength uncertainty is better than none on the
test seasons. What it does not support: that 0.4853 is the best value. New in Phase II: the independent model's own spread (0.501)
is estimated only from seasons before the current one.

### 1.5 Do the comparisons use the same information?

Not always. In full:

| Comparison | Information each side had | Fair? |
|---|---|---|
| Independent (actual starter) vs closing spread, game week | Both kickoff-time | Yes |
| Independent (last week's starter) vs closing spread | Week start vs kickoff | No: the spread knows a week more. Reported as the start-of-week number, not as a contest |
| Production formula vs independent, weeks ahead | Production had the coming week's closing lines | No. See 1.1 for the strict version |
| "The Math" Elo vs independent | Same (scores only), but the Elo was never refit | Fair as "what the page showed"; the recalibrated row is the fair model-to-model comparison |
| Production's settings vs the candidates' settings | Production's Elo settings were chosen on 2006-2019 (`fit.py`); candidates' on 2002-2014 | **No on validation**: production had already seen 2015-2019 when its settings were chosen. Clean on 2021-2025 |
| Season replay, production vs independent | As rows 3 and 5, plus the overlapping spread | No; see 2 |

The fifth row was missed in Phase I. It means the validation seasons favor production slightly, and the test seasons are the
cleaner comparison between the two, which is the period where they are indistinguishable.

### 1.6 Are the data snapshots point-in-time?

At weekly resolution, for most things:

| Input | Point-in-time? |
|---|---|
| Scores, schedule, rest days | Yes (they do not change) |
| Ratings built from them | Yes: every estimator saves its state before each week and forecasts read only saved states |
| Spreads | No: closing lines only (1.1) |
| Starting quarterbacks | No: the actual starter (1.2) |
| EPA | No (1.3) |
| Injury reports | Weekly: one row per player per week, the final report. No timestamps, no day-by-day practice log |
| Rosters, snap counts | Weekly, after the fact (game-day inactives appear once the week is over) |
| The files themselves | Current downloads, not archives. A past correction to a score or a line by nflverse would silently change a rerun |

The last row is a real gap for reproducibility. From Phase II the site's own forecasts are logged as they are published
(`data/lab/forecast-log.json`) and the lines it saw are logged too (`data/lab/market-log.json`), so prospective evaluation does not
depend on anyone's archive.

### 1.7 Was any model choice influenced by the test period?

Decision by decision, from the session order:

| Decision | Made on | After reading test results? |
|---|---|---|
| D3 independent model = Bayesian rating + quarterback | Validation game-week table | No. Test was run after and confirmed it |
| D1 keep production for later games | Validation weeks-ahead table | No. Test run after |
| E15 no horizon shrinkage | Validation showed no need | The test slope (0.81) was read and deliberately not acted on |
| D2 keep the team-strength spread | Season replay | **Yes.** The replay printed validation and test together; there was no blind step. No setting was changed as a result |
| Replication fixes to the benchmark (market weights, regular-season-only Elo) | Made after the first test run | **Yes, in time.** They changed how faithfully the scripts copy the production model, not which model is chosen; production's rows moved by at most 0.0005. The published tables are the second run |
| Phase II availability experiments | 2019-2025 | Yes. Not presented as untouched anywhere |

So 2021-2025 has now been read several times. It is called "the test seasons" for continuity, but from here on it is a
development set. The untouched evaluation is prospective: every forecast from the rest of 2026 on is logged before the games.

## 2. E13 and E14 reconciled

The two entries change different things and were never a like-for-like pair.

| | What varied | What was held fixed |
|---|---|---|
| E14 | The team-strength spread: 0, 0.25, 0.4853, 0.7, 1.0 | Game probabilities: production's (closing line for the coming week; Elo + market ratings after that) |
| E13 | Game probabilities: the independent model's for every remaining game, with last week's quarterback | The spread: 0.4853, borrowed from production |

Same in both: seasons 2006-2025, one forecast before every week, 2,000 simulated seasons each, the same dice, the same engine and
tiebreakers, playoff Brier averaged over every team-week.

The full two-by-two, which Phase I never printed (playoff Brier, lower is better; engine 3):

| | Spread 0 (independent games) | Spread 0.4853 |
|---|---|---|
| **Validation 2015-2020** production probabilities | 0.1203 | 0.1196 |
| independent probabilities | 0.1252 | 0.1235 |
| **Test 2021-2025** production probabilities | 0.1414 | 0.1382 |
| independent probabilities | 0.1397 | 0.1369 |

Read across a row for the effect of the spread, down a column for the effect of the probabilities. The 0.1369 of E13 and the 0.1414
of E14 sit in opposite corners, so their difference mixes both effects.

What is justified:

- Shared team-strength uncertainty helps: it lowers the Brier score in all four rows, by 0.003 on the test seasons (95% interval
  0.0006 to 0.0057 for production) and by less than its noise on validation.
- On the test seasons the two sets of probabilities cannot be told apart for playoff odds (independent minus production, same
  spread: -0.0013, interval -0.0049 to +0.0026). On validation production is better (+0.0039, +0.0001 to +0.0083).
- Neither supports "the independent model produces better playoff odds", and E13's "0.1369 against 0.1382" should not be quoted
  as if it did.

What is not justified, in either direction, because of section 1: production had next week's closing lines and settings chosen on
part of the validation period; the spread was fitted on overlapping seasons; and 2,000 simulated seasons add Monte Carlo noise of
about 0.0003 to each Brier score, which is small beside the intervals but not zero.

## 3. Four kinds of uncertainty

Phase I's public pages used "range", "error" and "doubt" loosely. From Phase II each number on a page is one of these and says which:

| Term | What it is | Shrinks with more simulated seasons? | Where it appears |
|---|---|---|---|
| **Monte Carlo standard error** | How much a share counted from N simulated seasons wobbles from run to run: sqrt(p(1-p)/N). At most 0.2 points at 60,000 | Yes | Per-game margins in the guide; the convergence table |
| **Confidence interval** | The range for a back-test average (a log loss, a Brier score), from resampling weeks or seasons. A statement about how well a score is known from the seasons we have | No. Only more seasons | Every back-test table |
| **Predictive uncertainty** | The forecast itself: "31%" means it should happen 31 times in 100. Includes luck in the games and the team-strength spread | No | Every probability |
| **Model uncertainty** | How wrong the probabilities may be because the model is: refit ranges (weights only, too narrow), rating standard deviations, and the calibration tables (the honest measure) | No | "If the model were refit"; calibration tables; rating +/- on the independent model |

## 4. Other corrections

| # | Phase I said | Correct | Fixed in |
|---|---|---|---|
| X1 | `/rankings/math` printed a sampled 0% (a test enforced "0% only when no simulated season disagreed") | Zero successes in a sample is not proof | `lib/math/format.ts`: sampled chances never print as 0% or 100% |
| X2 | Guide for rollback: "the bot's next run rewrites the file" | True, but the page shows "not available" until then | The rollback steps now rebuild the data files with the reverted code in the same commit as the revert, so no deployed commit ever pairs code with a file it cannot read |
| X3 | Return timing would use all seasons | Reserve-list returns changed with the 2022 injured-reserve rule (next-game return 19% in 2016-2021, 1% in 2022-2025) | Site tables use 2022 on |
| X4 | Methodology: "it lost to the production model" | On validation; indistinguishable on test | Methodology page |
| X5 | Ledger E13 verdict "Mixed; not better" | Stands, with the two-by-two above | Ledger R2 |
