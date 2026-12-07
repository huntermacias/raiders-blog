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
