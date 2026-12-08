// The draft order the standings set: worst record first, then the easier schedule, then the standings tiebreakers in reverse.

import { describe, expect, it } from "vitest"

import { tossOrder } from "@/lib/playoffs/dice"
import { draftOrder, strengthOfSchedule } from "@/lib/playoffs/draft"
import { NFL_LEAGUE, buildSeason, pct, recordOf } from "@/lib/playoffs/season"
import { seedConference } from "@/lib/playoffs/standings"
import type { Game } from "@/lib/playoffs/types"

import fixture from "../../fixtures/seasons.json"

type Row = { id: string; week: number; home: string; away: string; homeScore: number; awayScore: number }
const seasons = fixture as unknown as Record<string, { games: Row[] }>

function toGames(rows: Row[]): Game[] {
	return rows.map((r) => {
		const tie = r.homeScore === r.awayScore
		return { id: r.id, week: r.week, homeTeam: r.home, awayTeam: r.away, homeScore: r.homeScore, awayScore: r.awayScore, status: "final" as const, winner: tie ? null : r.homeScore > r.awayScore ? r.home : r.away, tie }
	})
}

// The first picks the NFL published for these seasons, before any trade (operations.nfl.com first-round order tables; the record and
// strength of schedule decide them). 2024: TEN, CLE and NYG were all 3-14 and separated by strength of schedule.
const PUBLISHED: Record<string, string[]> = {
	"2024": ["TEN", "CLE", "NYG", "NE", "JAX", "LV", "NYJ", "CAR", "NO", "CHI"],
}

describe("draft order", () => {
	for (const year of Object.keys(seasons)) {
		const season = buildSeason(NFL_LEAGUE, toGames(seasons[year].games), {})
		const seedings = (["AFC", "NFC"] as const).map((c) => seedConference(season, c))
		const order = draftOrder(season, seedings)

		it(`${year}: lists exactly the teams that missed the playoffs, each once`, () => {
			const inPlayoffs = new Set(seedings.flatMap((s) => s.seeds))
			expect(order).toHaveLength(NFL_LEAGUE.teams.length - inPlayoffs.size)
			expect(new Set(order).size).toBe(order.length)
			for (const t of order) expect(inPlayoffs.has(t)).toBe(false)
		})

		it(`${year}: never puts a better record ahead of a worse one, or a harder schedule ahead of an easier one at the same record`, () => {
			for (let i = 1; i < order.length; i++) {
				const a = pct(recordOf(season, order[i - 1]).overall)
				const b = pct(recordOf(season, order[i]).overall)
				expect(a).toBeLessThanOrEqual(b)
				if (a === b) expect(strengthOfSchedule(season, order[i - 1])).toBeLessThanOrEqual(strengthOfSchedule(season, order[i]))
			}
		})

		if (PUBLISHED[year]) {
			it(`${year}: matches the first ten picks the NFL published`, () => {
				expect(order.slice(0, 10)).toEqual(PUBLISHED[year])
			})
		}
	}
})

describe("the fair draw for ties the standings cannot settle", () => {
	it("is repeatable and does not favor a team by its name", () => {
		expect(tossOrder(7, ["LV", "LAC", "KC"])).toEqual(tossOrder(7, ["KC", "LV", "LAC"]))
		let first = 0
		const n = 20000
		for (let s = 0; s < n; s++) if (tossOrder(s, ["LAC", "LV"])[0] === "LAC") first++
		// alphabetical order would give LAC every one of these
		expect(Math.abs(first / n - 0.5)).toBeLessThan(0.015)
	})
})
