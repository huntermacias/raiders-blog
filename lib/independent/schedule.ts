// How hard is what is left? Several answers, because "strength of schedule" is not one thing:
//
//   - refWinPct: the win percentage an average team would post against these opponents at these venues. About the schedule alone,
//     so it can be ranked across the league. This is the headline.
//   - neutralWinPct: the same with home field taken out, i.e. opponent quality only.
//   - oppRating: the opponents' average rating in points. The easiest to read, the least exact (a win chance is not a straight line in points).
//   - ownWins: what this team is expected to add. About the team as much as the schedule, so it is never ranked as "schedule strength".
//
// All of it comes from the independent model's ratings (results and quarterbacks, no betting lines). Pure.

import type { Game } from "../playoffs/types"
import type { IndependentOdds, ScheduleStrength, TeamOutlook } from "./build"
import { type IndependentModel, power, stateAfter } from "./model"

export type ScheduleRank = {
	team: string
	remaining: ScheduleStrength
	played: ScheduleStrength
	/** 1 = the hardest remaining schedule in the league by refWinPct; null when the team has no games left. */
	rank: number | null
	of: number
	/** Teams whose refWinPct is within one standard deviation of this team's: the rank could be any of these places. */
	tiedWith: number
}

export function scheduleRanks(odds: IndependentOdds, week: number = odds.throughWeek): ScheduleRank[] {
	const teams = odds.weeks[String(week)]?.teams ?? {}
	const rows = Object.entries(teams) as [string, TeamOutlook][]
	const live = rows.filter(([, t]) => t.remaining.games > 0 && t.remaining.refWinPct !== null).sort((a, b) => (a[1].remaining.refWinPct as number) - (b[1].remaining.refWinPct as number))
	const place = new Map(live.map(([team], i) => [team, i + 1]))
	return rows.map(([team, t]) => {
		const mine = t.remaining.refWinPct
		const sd = t.remaining.refWinSd ?? 0
		const tiedWith = mine === null ? 0 : live.filter(([o, x]) => o !== team && Math.abs((x.remaining.refWinPct as number) - mine) <= sd).length
		return { team, remaining: t.remaining, played: t.played, rank: place.get(team) ?? null, of: live.length, tiedWith }
	})
}

export type TrendPoint = { week: number; oppRating: number }

/**
 * How the opponents a team still has to play have been rated over the season: the same set of games (the ones still open now),
 * rated as of each earlier week. A falling line means the remaining opponents have turned out weaker than they looked.
 */
export function remainingTrend(model: IndependentModel, schedule: readonly Game[], team: string): TrendPoint[] {
	const left = schedule.filter((g) => g.status !== "final" && (g.homeTeam === team || g.awayTeam === team))
	if (!left.length) return []
	const out: TrendPoint[] = []
	for (const key of Object.keys(model.weeks).map(Number).sort((a, b) => a - b)) {
		const s = stateAfter(model, key)
		if (!s) continue
		const sum = left.reduce((acc, g) => acc + power(model, s, g.homeTeam === team ? g.awayTeam : g.homeTeam), 0)
		out.push({ week: key, oppRating: sum / left.length })
	}
	return out
}
