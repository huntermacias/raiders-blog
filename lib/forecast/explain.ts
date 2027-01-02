// Why a forecast moved. Everything here is read off numbers the forecast itself is made from: the guide's own snapshots, the
// results that came in, the site's record of what it published and the lines it saw. Nothing is a narrative guess. Pure.

import { type MarketLog, type LineMove, movesSince } from "./marketLog"
import type { ForecastLog, ForecastEntry } from "../rooting/log"
import { type CompletedEntry, baselineOf, completedFor, sinceLastWeek, teamIndex } from "../rooting/guide"
import { HISTORY_SIMS } from "../rooting/engine"
import { GOALS, type Goal, type RootingData, SCALE } from "../rooting/types"

export type ChangeExplanation = {
	team: string
	goal: Goal
	now: number
	/** Against the same model run on the results through the end of an earlier week: a like-for-like comparison, so the whole change is results (plus sampling). */
	replayed: { week: number; before: number; change: number; noise: number; withinNoise: boolean } | null
	/** The finished games since that week that mattered most to this team and goal, biggest first. Each `swing` is this result against the opposite result, not a share of the change. */
	results: CompletedEntry[]
	/** Against the number the site actually published last time the results were different. Null until the log holds an earlier forecast. */
	published: { at: string; throughWeek: number; before: number; change: number; newFinals: number; modelChanged: boolean } | null
	/** Lines for this team's games that moved after that earlier forecast was published. */
	lineMoves: LineMove[]
}

const se = (p: number, n: number) => (n > 0 ? Math.sqrt(Math.max(p * (1 - p), 0) / n) : 0)

/** The most recent logged forecast made from different results or a different model than the current one. */
export function previousPublished(log: ForecastLog | null | undefined, data: RootingData): ForecastEntry | null {
	const entries = log?.entries ?? []
	for (let i = entries.length - 1; i >= 0; i--) {
		const e = entries[i]
		if (e.season === data.season && e.key !== data.resultsKey && e.at < data.generatedAt) return e
	}
	return null
}

export function explainChange(data: RootingData, team: string, goal: Goal, logs: { forecasts?: ForecastLog | null; market?: MarketLog | null } = {}): ChangeExplanation | null {
	const now = baselineOf(data, team, goal)
	if (now === null) return null
	const since = sinceLastWeek(data, team, goal)
	let replayed: ChangeExplanation["replayed"] = null
	if (since) {
		// Two independent samples: the current pass (no error once every ending is counted exactly) and the smaller snapshot pass, which
		// is still a sample then: at the end of any week but the last, a whole week of games is left, too many to count.
		const noise = Math.sqrt(se(now, data.sims) ** 2 + se(since.before, HISTORY_SIMS) ** 2)
		replayed = { week: since.week, before: since.before, change: since.change, noise, withinNoise: Math.abs(since.change) <= 2 * noise }
	}
	const results = completedFor(data, team, goal)
		.filter((c) => c.effect !== "neutral" && (!since || c.week > since.week))
		.slice(0, 4)

	const prev = previousPublished(logs.forecasts, data)
	let published: ChangeExplanation["published"] = null
	let lineMoves: LineMove[] = []
	if (prev) {
		const t = prev.teams.indexOf(team)
		const g = prev.goals.indexOf(goal)
		if (t >= 0 && g >= 0) {
			const before = prev.p[t * prev.goals.length + g] / SCALE
			const modelChanged = prev.engine !== data.version || prev.modelFitted !== data.model.fitted || (prev.contract?.modelVersion ?? data.contract.modelVersion) !== data.contract.modelVersion
			published = { at: prev.at, throughWeek: prev.throughWeek, before, change: now - before, newFinals: data.finals - prev.finals, modelChanged }
		}
		lineMoves = movesSince(logs.market, prev.at).filter((m) => m.home === team || m.away === team)
	}
	return { team, goal, now, replayed, results, published, lineMoves }
}

/** Sanity for callers and tests: the index a (team, goal) pair has in a guide's arrays. */
export const slotOf = (data: RootingData, team: string, goal: Goal): number => teamIndex(data, team) * GOALS.length + GOALS.indexOf(goal)
