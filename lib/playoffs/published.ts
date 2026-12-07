// One forecast, one number. The Rooting Guide's file holds the operational model's odds for every team from 60,000 simulated seasons.
// The Playoff Machine and its share card run a smaller simulation of their own so they can answer a reader's picks at once; with no
// picks made, that smaller run is an estimate of the very same forecast and would differ from the guide by a point or so of
// sampling noise. So with no picks, and only when the guide was built from the same results, they show the guide's numbers.
// As soon as a game is picked it is a different question and the local simulation answers it. Pure.

import { scheduleFingerprint } from "../forecast/contract"
import type { OddsResult } from "./odds"
import type { Game, Predictions } from "./types"

/** The published chance of each team making the playoffs, winning its division and taking the top seed, 0 to 1. */
export type Published = { snapshot: string; generatedAt: string; teams: Record<string, { playoffs: number; division: number; bye: number }> }

type GuideFile = { teams: string[]; baseline: number[]; generatedAt: string; contract?: { scheduleSnapshot: string } | null }

/** The guide's baseline as a small table, or null when the guide was not built from these results (or has no contract). */
export function publishedFrom(guide: GuideFile | null, games: readonly Game[], goalsPerTeam: number, scale: number): Published | null {
	if (!guide || !guide.contract || guide.contract.scheduleSnapshot !== scheduleFingerprint(games)) return null
	const teams: Published["teams"] = {}
	guide.teams.forEach((t, i) => {
		teams[t] = { playoffs: guide.baseline[i * goalsPerTeam] / scale, division: guide.baseline[i * goalsPerTeam + 1] / scale, bye: guide.baseline[i * goalsPerTeam + 2] / scale }
	})
	return { snapshot: guide.contract.scheduleSnapshot, generatedAt: guide.generatedAt, teams }
}

/** The local result with the published headline odds in place of its own, when no game has been picked. Seed-by-seed chances stay local. */
export function withPublished(result: OddsResult, picks: Predictions, published: Published | null | undefined): OddsResult {
	if (!published || Object.keys(picks).length > 0 || result.exact) return result
	const teams = { ...result.teams }
	for (const [id, p] of Object.entries(published.teams)) if (teams[id]) teams[id] = { ...teams[id], playoffs: p.playoffs, division: p.division, bye: p.bye }
	return { ...result, teams }
}
