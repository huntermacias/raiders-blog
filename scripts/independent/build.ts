// Builds data/lab/independent-odds.json: the independent model's season simulation for every week so far (see lib/independent).
//
//   npx esbuild scripts/independent/build.ts --bundle --platform=node --format=cjs --alias:@=. --outfile=/tmp/independent.cjs
//   node /tmp/independent.cjs [--schedule data/lab/schedule.json] [--model data/lab/independent-model.json] [--out data/lab/independent-odds.json]
//
// Deterministic: the same schedule and model state always give the same file apart from its timestamp.

import { readFileSync, writeFileSync } from "node:fs"

import { buildIndependentOdds } from "../../lib/independent/build"
import type { IndependentModel } from "../../lib/independent/model"
import { type RawSchedule, scheduleGames } from "../../lib/playoffs/schedule"

function arg(name: string, fallback: string): string {
	const i = process.argv.indexOf(`--${name}`)
	return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const raw = JSON.parse(readFileSync(arg("schedule", "data/lab/schedule.json"), "utf8")) as RawSchedule
const model = JSON.parse(readFileSync(arg("model", "data/lab/independent-model.json"), "utf8")) as IndependentModel
if (raw.season !== model.season) {
	console.error(`the schedule is for ${raw.season} and the independent model for ${model.season}; not writing`)
	process.exit(1)
}
const started = Date.now()
const out = buildIndependentOdds(scheduleGames(raw), model, { generatedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"), log: (l) => console.log(l) })
const path = arg("out", "data/lab/independent-odds.json")
writeFileSync(path, JSON.stringify(out) + "\n")
const lv = out.weeks[String(out.throughWeek)]?.teams.LV
console.log(`wrote ${path}: ${Object.keys(out.weeks).length} weeks, ${Math.round(readFileSync(path).length / 1024)} KB, ${Math.round((Date.now() - started) / 1000)} s; ratings lag the schedule by ${out.lagging} final(s); LV playoffs ${lv ? (100 * lv.playoffs).toFixed(1) : "?"}%`)
