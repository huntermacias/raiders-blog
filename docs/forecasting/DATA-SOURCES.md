# Data sources evaluated, December 6 2026

Availability was checked on the day, not assumed: every nflverse row below is the GitHub release asset's own `updated_at`.
"PIT" = whether the source can be used point-in-time in a back-test (what was known when).

## In use

| Data | Source | Coverage | Updated (checked 2026-12-06) | Licence / cost | PIT | Risk |
|---|---|---|---|---|---|---|
| Schedule, scores, closing spread, total, moneylines, rest days, roof/surface, starting QBs, coaches | nflverse `nfldata` `games.csv` | 1999- (spreads complete 1999-; moneylines 2006-) | 2026-12-06 20:06Z | CC BY 4.0, free | Scores yes; lines are closing only | One maintainer; no opening lines; current-season future weeks have no spread until posted (79 games missing on the day) |
| Final scores before nflverse has them | ESPN public scoreboard JSON | current season | live | Undocumented public endpoint, free | n/a | No contract; can change or block without notice. Never overrides nflverse. Not reachable from the build sandbox used here, so its parser is covered by fixtures only |
| Play-by-play with EPA, success, WP | nflverse-data `pbp` (nflfastR) | 1999- (3 games missing in 1999-2000) | 2026 file 2026-12-06 17:47Z | CC BY 4.0, free | Mostly: EPA model was fitted across seasons | Research only today. ~15-22 MB per season |

## Verified available, evaluated, not used in production

| Data | Source | Coverage | Updated | Why not (yet) |
|---|---|---|---|---|
| Weekly injury reports (status, practice participation) | nflverse-data `injuries` | 2009-2026 (all 18 files downloaded) | 2026 file 2026-12-06 07:01Z | Gives a weekly status, not a return date. The largest single-player effect (QB) helped only when the starter was known (see LEDGER E7). A per-position model needs player value by position, which was not validated here |
| Depth charts | nflverse-data `depth_charts` | 2024-2026 downloaded; earlier seasons listed but not examined | 2026-12-06 07:01Z | Not parsed. The 2026 file is already half again the size of the full 2025 file (3.85 vs 2.58 MB), so its layout should be checked before use |
| Snap counts | nflverse-data `snap_counts` (PFR) | 2012-2026 (downloaded) | 2026-12-04 12:01Z | Needed for participation-weighted player value; not built |
| Weekly rosters (IR, status, transactions implied) | nflverse-data `weekly_rosters` | 2016-2026 downloaded; earlier not checked | 2026-12-06 07:02Z | IR designation is there; return eligibility would have to be derived from rule (4 games) and is not a return date |
| Player and team weekly stats | nflverse-data `stats_player`, `stats_team` | 1999- | 2026-12-06 17:48Z | Redundant with play-by-play for what was tested. Note: the old `player_stats` release tag returns 404 for 2026; the maintained tag is `stats_player` |
| QBR | nflverse-data `espn_data` | 2006- | 2026-12-06 17:52Z | ESPN's model, not reproducible; EPA per dropback used instead |
| Next Gen Stats, PFR advanced, FTN charting | nflverse-data | 2016- / 2018- / 2022- | current | Too short a history to validate a feature walk-forward |
| Contracts | nflverse-data `contracts` (OverTheCap) | current | 2026-12-06 | Already used by the Player Lab; not a forecasting input |

## Not available or not suitable

| Need | Finding |
|---|---|
| Opening lines / line history | Not in nflverse. Paid odds feeds exist; none was priced or purchased here. One would remove audit finding 8 and allow "relevant market movement" triggers |
| Expected return dates | No public structured source. Team and beat reports only |
| Game-day inactives as structured data | Published about 90 minutes before kickoff; reflected in nflverse injuries/rosters only after the fact. ESPN's endpoint has them live but is undocumented |
| Weather | `games.csv` has temperature and wind for finished games (observed, so not usable as a forecast input without leakage); forecasts would need a weather API. Not tested: published research finds small effects on win probability, larger on totals |
| Travel / time zones | No stadium coordinates in nflverse games; `lib/math/situation.ts` has a hand-entered table. Rest-day effects tested and found nil (LEDGER E5), so travel was not pursued |
| Coaching / coordinator changes | Head coach is in `games.csv`; coordinators are not in any maintained public dataset |

## Methods drawn on

- FiveThirtyEight's published NFL Elo methodology: the NFL margin-of-victory rule, and the idea of valuing the starting quarterback against the team's recent quarterback play. (Its basketball methodology is where the site's current margin rule comes from; see audit finding 6.)
- State-space ratings for NFL scores in the manner of Glickman and Stern (1998, JASA): team strength as a random walk within a season with regression between seasons, filtered game by game. The "Bayesian margin rating" here is that model with its variances fitted by maximum likelihood.
- nflfastR expected points added, as published by nflverse. Measured here: home-minus-away net EPA averages close to zero once filtered, so EPA already removes most of home field; the back-tests add home field back as its own term.
- Proper scoring rules (log loss, Brier score) and calibration slope for judging probabilities; cluster bootstrap for intervals.
- NFL Football Operations: tiebreaking procedures and the rules of the draft (read 2026-12-06).
