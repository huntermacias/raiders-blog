// The record of what the guide has said. Every time the guide is rebuilt from new results, the odds it published for every team
// and goal are added to data/lab/forecast-log.json, with what they were made from. Nothing in the log is ever recomputed or
// rewritten, so a forecast can be checked against what happened later without trusting a reconstruction.
//
// (The weekly snapshots inside rooting.json are a different thing: they are worked out again from the results, with today's model,
// so they answer "what would the current model have said then", not "what did the site say then".) Pure.

import type { ForecastContract } from "../forecast/contract"
import { GOALS, type RootingData } from "./types"

export const LOG_VERSION = 1

export type ForecastEntry = {
	/** When the guide was built. */
	at: string
	/** Identifies the results, the model and the settings it was built from. */
	key: string
	season: number
	throughWeek: number
	finals: number
	/** The date of the latest final score included, or null before the first game. */
	lastFinal: string | null
	/** Engine version, the fitted ratings model's timestamp, and how many seasons were simulated (0 = every ending counted). */
	engine: number
	modelFitted: string
	sims: number
	goals: string[]
	teams: string[]
	/** Each (team, goal)'s chance out of 10,000, index teamIndex * goals.length + goalIndex. */
	p: number[]
	/** The forecast's full contract (model, snapshots, simulation settings). Absent on entries written before contracts existed. */
	contract?: ForecastContract
}

export type ForecastLog = { version: number; entries: ForecastEntry[] }

export function entryOf(data: RootingData): ForecastEntry {
	return {
		at: data.generatedAt,
		key: data.resultsKey,
		season: data.season,
		throughWeek: data.throughWeek,
		finals: data.finals,
		lastFinal: data.lastFinal,
		engine: data.version,
		modelFitted: data.model.fitted,
		sims: data.sims,
		goals: [...GOALS],
		teams: [...data.teams],
		p: [...data.baseline],
		...(data.contract ? { contract: data.contract } : {}),
	}
}

/**
 * The log with this guide's forecast added at the end. A guide already in the log (same key and season) is not added twice, and
 * earlier entries are returned untouched. A missing or unreadable log starts a new one.
 */
export function appendForecast(log: ForecastLog | null | undefined, data: RootingData): ForecastLog {
	const entries = log && log.version === LOG_VERSION && Array.isArray(log.entries) ? log.entries : []
	if (entries.some((e) => e.key === data.resultsKey && e.season === data.season)) return { version: LOG_VERSION, entries }
	return { version: LOG_VERSION, entries: [...entries, entryOf(data)] }
}
