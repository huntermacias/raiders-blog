// Builds data/lab/rooting.json for the Sunday Rooting Guide from the schedule file (bundled with esbuild, run under Node):
//
//   npx esbuild scripts/rooting/build.ts --bundle --platform=node --format=cjs --alias:@=. --outfile=/tmp/rooting.cjs
//   node /tmp/rooting.cjs [--schedule data/lab/schedule.json] [--out data/lab/rooting.json] [--log data/lab/forecast-log.json] [--market data/lab/market-log.json] [--force]
//
// The simulation is the slow part (a minute or two), so it only runs when the results have changed: the file records a key made
// from the model version, the fitted ratings model, the settings, every final score and every posted spread, and an unchanged key means there is nothing to do. The run is
// deterministic, so the same schedule always gives the same file.

import { existsSync, readFileSync, writeFileSync } from "node:fs"

import { type RawSchedule, scheduleGames } from "../../lib/playoffs/schedule"
import { buildRooting } from "../../lib/rooting/build"
import { ROOTING_SIMS, TIE_SIMS, resultsKey } from "../../lib/rooting/engine"
import { type MarketLog, appendMarket } from "../../lib/forecast/marketLog"
import { type ForecastLog, appendForecast } from "../../lib/rooting/log"
import type { RootingData } from "../../lib/rooting/types"

function arg(name: string, fallback: string): string {
	const i = process.argv.indexOf(`--${name}`)
	return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const schedulePath = arg("schedule", "data/lab/schedule.json")
const outPath = arg("out", "data/lab/rooting.json")
const logPath = arg("log", "data/lab/forecast-log.json")
const marketPath = arg("market", "data/lab/market-log.json")
const force = process.argv.includes("--force")

/** Adds the guide's published odds to the forecast log (see lib/rooting/log.ts). The log only ever grows. */
function record(data: RootingData): void {
	let log: ForecastLog | null = null
	if (existsSync(logPath)) {
		try {
			log = JSON.parse(readFileSync(logPath, "utf8")) as ForecastLog
		} catch {
			// An unreadable log is kept aside, never overwritten.
			writeFileSync(`${logPath}.unreadable-${Date.now()}`, readFileSync(logPath, "utf8"))
		}
	}
	const next = appendForecast(log, data)
	if (!log || next.entries.length !== log.entries.length) writeFileSync(logPath, JSON.stringify(next) + "\n")
	console.log(`forecast log: ${next.entries.length} published forecast(s)`)
}

const raw = JSON.parse(readFileSync(schedulePath, "utf8")) as RawSchedule
const games = scheduleGames(raw)

// The point spreads as the site sees them right now, added to its own record of them (lib/forecast/marketLog.ts). Runs on every
// build, whether or not the guide needs rebuilding, because a line can move without a final score changing.
{
	let market: MarketLog | null = null
	if (existsSync(marketPath)) {
		try {
			market = JSON.parse(readFileSync(marketPath, "utf8")) as MarketLog
		} catch {
			writeFileSync(`${marketPath}.unreadable-${Date.now()}`, readFileSync(marketPath, "utf8"))
		}
	}
	const next = appendMarket(market, raw.season, games, new Date().toISOString().replace(/\.\d+Z$/, "Z"))
	if (next !== market) writeFileSync(marketPath, JSON.stringify(next) + "\n")
	console.log(`market log: ${next.entries.length} line(s) recorded, ${next.entries.length - (market?.entries.length ?? 0)} new`)
}
const key = resultsKey(games, { sims: ROOTING_SIMS, tieSims: TIE_SIMS })

let previous: RootingData | null = null
if (existsSync(outPath)) {
	try {
		previous = JSON.parse(readFileSync(outPath, "utf8")) as RootingData
	} catch {
		previous = null
	}
}

if (!force && previous && previous.resultsKey === key && previous.season === raw.season) {
	console.log(`rooting guide unchanged (${key})`)
	record(previous)
} else {
	const started = Date.now()
	const data = buildRooting(games, {
		season: raw.season,
		generatedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
		source: "Win chances from the posted spreads and a back-tested team-strength model (data/lab/ratings-model.json), simulated with the Playoff Machine's engine and tiebreakers. Calculations by Raiders Rundown.",
		previous: previous && previous.season === raw.season ? previous : null,
		log: (line) => console.log(line),
	})
	writeFileSync(outPath, JSON.stringify(data) + "\n")
	record(data)
	const kb = Math.round(readFileSync(outPath).length / 1024)
	console.log(`wrote ${outPath}: ${data.games.length} open games, ${data.sims || "exact"} simulated seasons, ${Object.keys(data.ties).length} tie runs, ${data.completed.length} completed, ${data.history.length} snapshots, ${kb} KB, ${Math.round((Date.now() - started) / 1000)} s`)
}
