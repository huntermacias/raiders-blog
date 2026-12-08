// How many simulated seasons are enough? Runs separate batches of the season simulation on the current schedule (different
// simulation numbers, so different dice) at several batch sizes and compares how much the answers differ between batches with what
// counting theory says they should: a share p estimated from N independent seasons has a standard error of sqrt(p(1-p)/N).
// The point is to choose N from an error tolerance, and to keep sampling error (which more seasons shrink) apart from model error
// (which they do not).
//
//   npx esbuild scripts/forecast/convergence.ts --bundle --platform=node --format=cjs --alias:@=. --outfile=/tmp/convergence.cjs
//   node /tmp/convergence.cjs [--out docs/forecasting/convergence.json]

import { writeFileSync } from "node:fs"

import { getGames } from "../../lib/playoffs/data"
import { makeContext, simulateBaseline } from "../../lib/rooting/engine"
import { GOALS } from "../../lib/rooting/types"

const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null
const ctx = makeContext(getGames())
const BATCHES = 12
const rows: unknown[] = []
for (const n of [250, 1000, 4000, 16000]) {
	const runs: number[][] = []
	for (let b = 0; b < BATCHES; b++) runs.push(simulateBaseline(ctx, { sims: n, first: 1_000_000 + b * n, exactMax: 0 }))
	// pooled over every team and goal: observed variance between batches against the binomial variance at the pooled mean
	let obs = 0
	let theory = 0
	let worst = 0
	const F = ctx.teams.length * GOALS.length
	for (let f = 0; f < F; f++) {
		const xs = runs.map((r) => r[f])
		const mean = xs.reduce((a, x) => a + x, 0) / BATCHES
		const v = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (BATCHES - 1)
		obs += v
		theory += (mean * (1 - mean)) / n
		worst = Math.max(worst, Math.max(...xs) - Math.min(...xs))
	}
	const lv = ctx.teamIndex.get("LV") as number
	const lvRuns = runs.map((r) => r[lv * GOALS.length])
	const row = {
		sims: n,
		batches: BATCHES,
		rmsErrorObserved: Math.sqrt(obs / F),
		rmsErrorTheory: Math.sqrt(theory / F),
		ratio: Math.sqrt(obs / theory),
		largestGapBetweenBatches: worst,
		worstCaseStandardError: 0.5 / Math.sqrt(n),
		raidersPlayoffs: { min: Math.min(...lvRuns), max: Math.max(...lvRuns) },
	}
	rows.push(row)
	console.log(`${String(n).padStart(6)} seasons: observed error ${(100 * row.rmsErrorObserved).toFixed(3)} pts, theory ${(100 * row.rmsErrorTheory).toFixed(3)} pts (ratio ${row.ratio.toFixed(2)}); largest gap between two batches ${(100 * worst).toFixed(2)} pts; worst-case standard error ${(100 * row.worstCaseStandardError).toFixed(2)} pts; Raiders playoffs ${(100 * row.raidersPlayoffs.min).toFixed(2)}-${(100 * row.raidersPlayoffs.max).toFixed(2)}%`)
}
if (out) writeFileSync(out, JSON.stringify({ openGames: ctx.open.length, sigma: ctx.sigma, rows }, null, 1) + "\n")
