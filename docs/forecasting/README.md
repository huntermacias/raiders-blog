# Forecasting: research, validation and how to rerun it

| File | What it is |
|---|---|
| `AUDIT.md` | The audit of the forecasting code as it stood on 2026-12-06, with evidence and severities |
| `DATA-SOURCES.md` | Every data source considered, what was verified, and why it is or is not used |
| `LEDGER.md` | Decisions, experiments (including the ones that failed), assumptions and open questions |
| `REVIEW-PHASE-1.md` | The independent review of Phase I: seven questions, the E13/E14 reconciliation, every correction |
| `PHASE-2.md` | What Phase II did, with the evidence for each of its thirteen deliverables |
| `availability.json` | The player-availability study: who plays by status, the forecast ablation, return timing |
| `backtest-*.json`, `horizon-*.json`, `season-replay.json`, `convergence.json` | Result files, written by the scripts below |
| `logs/` | The scripts' printed output, including the full settings searches |

The public version is the page `/lab/methodology`, which reads `data/lab/forecast-validation.json`.

## Rerunning everything

Needs Python 3.10+ with `numpy pandas scipy pyarrow scikit-learn`, and the site's Node packages. Raw data (about 570 MB) is cached in
`~/.cache/raiders-rundown/nflverse` (set `FORECAST_CACHE` to move it).

```bash
python scripts/forecast/prep.py --refresh-hours 6        # download nflverse files, build the point-in-time tables
python scripts/forecast/tune.py                          # settings search on 2002-2014 only -> scripts/forecast/params.json
python scripts/forecast/backtest.py --split validation --out docs/forecasting/backtest-validation.json
python scripts/forecast/backtest.py --split test       --out docs/forecasting/backtest-test.json
python scripts/forecast/backtest.py --split live       --out docs/forecasting/backtest-live.json
python scripts/forecast/horizon.py  --split validation --out docs/forecasting/horizon-validation.json
python scripts/forecast/horizon.py  --split test       --out docs/forecasting/horizon-test.json

# season replay through the site's own simulation
python scripts/forecast/season_export.py
npx esbuild scripts/forecast/season-replay.ts --bundle --platform=node --format=cjs --alias:@=. --outfile=/tmp/season-replay.cjs
C=~/.cache/raiders-rundown/nflverse
for s in 0 0.25 0.4853 0.7 1.0; do node /tmp/season-replay.cjs --in $C/season-replay.json --out /tmp/site-$s.json --mode site --sigma $s; done
node /tmp/season-replay.cjs --in $C/season-replay.json --out /tmp/coin-0.json --mode coin --sigma 0
node /tmp/season-replay.cjs --in $C/season-replay.json --out /tmp/independent-0.4853.json --mode independent --sigma 0.4853
python scripts/forecast/season_score.py /tmp/coin-0.json /tmp/site-*.json /tmp/independent-0.4853.json --reference /tmp/site-0.4853.json --out docs/forecasting/season-replay.json

# sampling error, tie model, and the summary the methodology page reads
npx esbuild scripts/forecast/convergence.ts --bundle --platform=node --format=cjs --alias:@=. --outfile=/tmp/convergence.cjs && node /tmp/convergence.cjs --out docs/forecasting/convergence.json
python scripts/forecast/tie_model.py
python scripts/forecast/publish.py
```

The test seasons are meant to be looked at once. If a model or a setting is changed after reading `backtest-test.json`, say so in
the ledger: from then on that table is no longer an untouched test.

## When to rerun

- After each season: `prep`, both back-tests, the season replay and `publish`, so the page includes the new season. Refit the production model (`scripts/ratings/fit.py`) at the same time; that is also when its home-field weight updates.
- `tie_model.py` once a season (the both-teams-possess overtime rule has two seasons of data so far).
- `tune.py` only when the training period is deliberately moved, and then the validation and test periods must move with it.
