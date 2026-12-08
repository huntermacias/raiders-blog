# Rooting Guide: product design overhaul (December 2026)

Branch `feat/rooting-design`, one commit on top of `feat/forecast-intel`. Not pushed, not deployed. No forecast number, data file,
engine, model or build script was changed (`git diff feat/forecast-intel..feat/rooting-design -- data lib/rooting/engine.ts
lib/rooting/build.ts lib/playoffs lib/ratings lib/independent lib/forecast scripts` is empty).

## 1. What was wrong with the page

Audited as rendered, at 375 and 1440 pixels wide.

| Area | Finding |
|---|---|
| Hierarchy | The page's job is "who do I root for". The first recommendation sat 5,099 px down on a phone and 2,665 px down on a desktop, under six research panels. |
| Repetition | The headline number appeared three times before any analysis (goal tile, team card, second-opinion panel). |
| Density | Every panel was the same rounded card with an all-caps eyebrow, a serif heading and a paragraph. Nothing said which mattered more. |
| Prose for numbers | Schedule strength, model disagreement, the record distribution and what changed were paragraphs with numbers in them. The only charts were a row of unlabelled bars and the swing line on each game. |
| No summary | A reader had to assemble the story (easy schedule, long odds) from four panels. |
| Freshness | A stale forecast said "they are being recalculated". Nothing is recalculating on a page view; a job rebuilds on its own timetable and holds publishes to about one in three hours. The cutoff, the live scores and the standings were not told apart. |
| Scenarios | Pairs of results were a fixed table of four rows. The other 36 stored cells could not be seen, and none could be opened in the Playoff Machine. |
| Phone | Desktop panels stacked in source order: 12,298 px of scroll, with roster and methodology above the fold line of nothing in particular. |

## 2. Directions considered

- **A. Dashboard grid.** Tiles for every metric, charts in cards. Rejected: it is the generic analytics look the brief rules out, and it
  ranks nothing.
- **B. Long-read article.** One column, prose with inline charts. Reads well once, but a returning fan wants this week's answer, not an essay.
- **C. Briefing with a margin (built).** A short "read" first, then the next game, then the list, then the evidence, each section with its
  name and one line in the left margin and the content beside it. Rules, not cards. Secondary evidence folds on a phone.

C was chosen because it orders the page by the reader's questions and leaves the serif headings and the ink-on-paper palette to carry the brand.

## 3. The new order, and why

1. **Masthead and cutoff.** One line says what the forecast counts through. If the scoreboard is ahead, an inverted bar says so and by how
   many games. It never says a recalculation is running.
2. **Team and goal.** Unchanged controls, flattened; on a phone the five goals are one swipeable row instead of three rows of tiles.
3. **The read.** The number, and up to seven findings worked out by fixed rules from the stored forecast: biggest game left, best realistic
   pair, change since last week, the road left (with the easy-road, long-odds tension when both are true), hardest game left, who is missing,
   and whether the two models disagree. Three show on a phone; the rest fold.
4. **The next game**, as a tree: now, then each result with its likelihood and what it leaves, then the best company for the helpful result.
5. **Who to root for.** The ranked list, with the race beside it. First recommendation now at 2,567 px on a phone (was 5,099) and 2,040 px on a desktop (was 2,665).
6. **Two results at once.** Any stored pair, as a two-by-two grid, with a link that opens each cell in the Playoff Machine.
7. **The road left.** Game by game, against the league, where the season lands.
8. **What changed.** Both models week by week, then the results that moved the number.
9. **Who is missing.** A table, labelled context.
10. **About these forecasts**, then method, accuracy and limits.

## 4. Charts, and what each is made from

| Chart | Question | Source |
|---|---|---|
| Next-game tree | What does a win or a loss leave us with? | `ownNextGame`; second level from the stored two-game tables |
| Swing line on each game | How much is this game worth? | unchanged |
| Two-by-two grid | What if both of these happen? | `data.combos`, every cell |
| Game-by-game table | How hard is each game left? | guide's own win chance; independent model's chance and opponent rating |
| League strip | Where does the schedule rank? | `scheduleRanks`; shaded stretch is the stored rating uncertainty |
| Record bars | Where does the season land? | independent model's `winsDist` |
| Two-model rows | Do the models agree, goal by goal? | guide baseline and independent odds |
| Season line | How did we get here? | guide's weekly snapshots and the independent model's weekly simulation |
| Result bars | Which results moved it? | `data.completed` |
| Draft bars | Where would they pick? | `data.draft` |

Rules kept: one axis per chart; two models are two marks (solid and outline) with a key, never a band or an interval; captions say
"not a margin of error" wherever two models share an axis; the only shaded range drawn is one the model computes; text is never in a team
color; every chart has the same numbers as text or a table for a screen reader. `tests/lib/rooting/brief.test.ts` checks every figure in
the findings, the series and the grid against the stored value.

## 5. Checks

- **Widths:** 320, 375, 390, 430, 768, 1024 (in frames of those widths) and 1440: no sideways overflow at any. Folds are closed below 1024 and open from 1024.
- **Accessibility:** one h1, no skipped heading levels, every chart labelled, every control labelled, six tables all with captions and scoped
  headers. 459 text runs checked in each theme: none under WCAG AA contrast. Controls are native (select, links, summary), so the keyboard
  works without extra code. Not done: a screen-reader pass, and reduced-motion (the page has no motion of its own).
- **Tests:** 3,409 pass, 0 fail (118 skipped, 1 todo), run in parts. Type check clean.
- **Weight (development server, so indicative only):** elements 1,102 to 1,808; page markup about 129 KB; the development build's embedded
  data roughly doubled (314 KB to about 650 KB total). A production build was not measured. Two small client components were added
  (the pair picker and the fold); no new requests, no new query parameters.

## 6. Limits

- Production page weight and Core Web Vitals are unmeasured; check a preview deploy before release.
- 1440 was checked in the browser pane; phone widths were checked in frames, not on a device.
- Two-game grids exist for the playoff and top-10 goals only (what the build stores).
- The season line's solid series is today's model replayed, not what was published; it says so. The published record starts at release.
- The race panel and each game's expanded detail keep their previous design.
- The long method text is unchanged in content; it folds on a phone.

## 7. Refinement pass (December 7, 2026)

Same direction; no forecast number, data file, engine or build script changed. Checked on a local production build (`next build`,
Next 15.5.28) with a saved snapshot of ESPN's real scoreboard from Monday night (12 finals the forecast had not counted, the Monday game
at halftime), in headless Chrome at 320, 375, 390, 430, 768, 1024 and 1440 pixels.

### What the audit found

| Area | Finding |
|---|---|
| Freshness | The page said the numbers "are being recalculated". Nothing recalculates on a page view. Git history on `main` shows why results can lag for hours: `scripts/ci/push-data.sh` holds a data commit until three hours after the bot's last data commit of *any* kind, so grade, flag and injury commits push the guide's results back. Sunday night's final (HOU 10, PIT 13) was still missing from the published guide about 22 hours later. |
| Dead end | With the week's last game under way, the list said "Nothing this week moves the needle" and showed nothing. |
| Phone | The race panel was `hidden lg:block`, so its "Show" control on a phone opened nothing. The five goals scrolled sideways. The headline number sat below the first screen. Folds closed after load, moving the page. |
| Screen readers | Each game row was a button whose name was about 200 characters of every number on the row. Four "Play it out" links had the same name. |
| Repetition | Nine of twelve "Just finished" rows said "Did not move this goal". Each row repeated a paragraph explaining what a swing is. The weekly change appeared twice, rounded differently. |
| Charts | Static; values were only in `title` attributes, which keyboards and touch screens cannot reach. |

### What changed

- **Status line**: what the forecast counts (through which day and week), when it was built, and what the live scoreboard says at the time
  the page was served, including games under way. No promised timing; a "How updates work" note describes the actual mechanism.
- **Look-ahead**: when nothing left this week matters, the list shows next week's games and the week tab is named for it.
- **Game rows**: one short button name ("Root for the Vikings. Vikings at Patriots, Week 14. Worth 4 points."); bars on one shared scale
  with a drawn key instead of a paragraph; live score on a game under way; details (all endings, reason, sampling and refit ranges) built
  only when opened; a "Play it out" link with the helpful result set.
- **Just finished**: games that mattered first, with whether they went your way; the rest on one line.
- **Race panel**: restyled to match (underline tabs, no card), labelled with the forecast's cutoff, beside the list from 1280 pixels and
  folded below it on smaller screens, including phones.
- **Sticky contents line** under the site header, marking the section being read; anchors and keyboard focus stop below it.
- **Explorable charts**: the season line (both models, with the team's result that week), the league's schedules, and the final-record
  chart (with "or better") each keep a cursor that follows hover, touch and the arrow keys, and write the value out in a line a screen
  reader hears.
- **Pairs of results**: the chosen pair goes in the address after `#pair=` (never sent to the server), with a copy-link button.
- **Margin figures**: each section's key number sits in the left margin on wide screens.
- **Folds** are decided by CSS at each width, so nothing moves when script loads.

### Measurements (local production build)

| | Before this pass | After |
|---|---|---|
| Route JS | 6.9 KB | 11 KB |
| First-load JS | 130 KB | 135 KB |
| HTML, default view | 308 KB (48.2 KB gzipped), showing 0 games | 308 KB (48.4 KB gzipped), showing 5 games |
| HTML, all 25 games | | 384 KB (54.1 KB gzipped) |
| Elements, default view | 1,605 | about 1,760 |
| Script time at load (390 px) | | 95 to 116 ms |
| Headline number, 390 px | below the first screen | 675 px down |
| First game, 390 px | none shown | 2,131 px down |
| Requests | 22 | 22 (no new requests; all links still skip prefetching) |

### Checks

- axe-core: no violations at any of the seven widths, in the all-games view, or with a draft goal (the one contrast failure found during
  the pass, the build stamp inside the alert bar, was fixed).
- Keyboard: every control in order with a visible outline; charts move with arrow keys, Home and End; folds and rows open with Enter.
- Accessibility tree read for the next-game tree and the list rows.
- Tests: 3,420 passed, 0 failed (118 skipped, 1 todo). New tests cover live games, the look-ahead week, the explorable charts (keyboard
  and "or better" sums), folds, and the short row names.

### Not done

- No real screen reader (VoiceOver, NVDA) was used; the checks above are the accessibility tree and keyboard.
- The production numbers are from a local build with fonts served from npm instead of Google, not from Vercel.
- The publish hold in `push-data.sh` is unchanged. Exempting the Rooting Guide's results from it would get Sunday night's results onto the
  page within the hour, at the cost of more Vercel builds on game days; that is a cost decision.
