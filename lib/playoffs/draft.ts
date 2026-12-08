// The order of the first picks of the next draft, as the regular-season standings set it: the teams that miss the playoffs, worst
// record first. Pure, like the rest of the engine.
//
// The NFL's rule (operations.nfl.com, "The Rules of the Draft"): clubs that miss the playoffs pick in reverse order of record; clubs
// level on record are separated by strength of schedule, the easier schedule picking first; clubs still level are separated by the
// division or conference tiebreakers, the club that loses the tiebreaker picking first.
//
// What is and is not reproduced:
//  - Record and strength of schedule are exact.
//  - Clubs level on both, from one division or one conference, go through the same division and wild-card procedures the standings
//    use, in reverse.
//  - Clubs level on both from different conferences are rare; the NFL has a further procedure for them that ends in a coin toss, and
//    this file goes straight to the toss (a fair draw in a simulated season, alphabetical order otherwise).
//  - Picks owed to another club through a trade are not tracked: this is the slot a team's record earns, wherever the pick ends up.
//  - Playoff teams pick after everyone else, in an order set by how far they go, which is not simulated here.

import { tossOrder } from "./dice"
import { type Season, gamesPlayed, pct, recordOf } from "./season"
import type { ConferenceSeeding } from "./standings"
import { breakDivisionTie, breakWildCardTie } from "./tiebreakers"

/** Combined record of every opponent on a team's schedule, a division rival counted once for each meeting. */
export function strengthOfSchedule(season: Season, team: string): number {
	let wins = 0
	let games = 0
	for (const g of season.byTeam.get(team) ?? []) {
		const r = recordOf(season, g.opp).overall
		wins += r.w + r.t / 2
		games += gamesPlayed(r)
	}
	return games === 0 ? 0 : wins / games
}

function settle(season: Season, tier: string[]): string[] {
	if (tier.length === 1) return tier
	const teams = tier.map((t) => season.teamById.get(t))
	const sameDivision = teams.every((t) => t && t.division === teams[0]?.division)
	const sameConference = teams.every((t) => t && t.conference === teams[0]?.conference)
	// The standings procedures put the best team first; the draft wants the team that loses the tiebreaker first.
	if (sameDivision) return breakDivisionTie(season, tier).reverse()
	if (sameConference) return breakWildCardTie(season, tier).reverse()
	return season.toss === undefined ? [...tier].sort() : tossOrder(season.toss + 0x5bd1, tier)
}

/** The non-playoff teams in draft order, first pick first. `seedings` are the season's two conference seedings. */
export function draftOrder(season: Season, seedings: readonly ConferenceSeeding[]): string[] {
	const inPlayoffs = new Set(seedings.flatMap((s) => s.seeds))
	const rest = season.league.teams.map((t) => t.id).filter((id) => !inPlayoffs.has(id))
	const key = new Map(rest.map((t) => [t, { pct: pct(recordOf(season, t).overall), sos: strengthOfSchedule(season, t) }]))
	const sorted = [...rest].sort((a, b) => {
		const x = key.get(a) as { pct: number; sos: number }
		const y = key.get(b) as { pct: number; sos: number }
		return x.pct - y.pct || x.sos - y.sos || (a < b ? -1 : 1)
	})
	const out: string[] = []
	let i = 0
	while (i < sorted.length) {
		const a = key.get(sorted[i]) as { pct: number; sos: number }
		let j = i + 1
		while (j < sorted.length) {
			const b = key.get(sorted[j]) as { pct: number; sos: number }
			if (b.pct !== a.pct || b.sos !== a.sos) break
			j++
		}
		out.push(...settle(season, sorted.slice(i, j)))
		i = j
	}
	return out
}
