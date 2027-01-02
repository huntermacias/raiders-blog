// The guide's live and look-ahead behaviour, read straight from the stored forecast.

import { describe, expect, it, vi } from "vitest"

// A fixed point in the season (results through December 13), so these tests do not change as games are played. See tests/fixtures/midseason.
vi.mock("@/data/lab/schedule.json", async () => await import("../../fixtures/midseason/schedule.json"))
vi.mock("@/data/lab/rooting.json", async () => await import("../../fixtures/midseason/rooting.json"))

import { getGames } from "@/lib/playoffs/data"
import { NFL_LEAGUE } from "@/lib/playoffs/season"
import { getRooting } from "@/lib/rooting/data"
import { inPlayGames, settledGames } from "@/lib/rooting/live"
import type { RootingData } from "@/lib/rooting/types"
import { buildView } from "@/lib/rooting/view"

const data = getRooting() as RootingData
const games = getGames()
const TEAMS = NFL_LEAGUE.teams.map((t) => t.id)

describe("games under way", () => {
	it("are matched to the guide's open games by home and away team, and only while they are on", () => {
		const g = data.games[0]
		const board = [
			{ state: "in", detail: "Halftime", home: { abbr: g.home, score: 21 }, away: { abbr: g.away, score: 3 } },
			{ state: "pre", detail: "Sun 1:00 PM", home: { abbr: data.games[1].home, score: 0 }, away: { abbr: data.games[1].away, score: 0 } },
			{ state: "in", detail: "Q2", home: { abbr: "XXX", score: 0 }, away: { abbr: g.home, score: 0 } },
		]
		expect(inPlayGames(data, board)).toEqual([{ gameId: g.id, away: g.away, home: g.home, awayScore: 3, homeScore: 21, detail: "Halftime" }])
		expect(settledGames(data, games, board)).toEqual([])
		expect(inPlayGames(data, [])).toEqual([])
	})
})

describe("the look-ahead week", () => {
	it("appears only when nothing left this week matters, and holds exactly the next week's games that do, biggest first", () => {
		let seen = 0
		for (const team of TEAMS) {
			for (const goal of ["playoffs", "top10"] as const) {
				const week = buildView({ data, schedule: games, query: { team, goal, week: null, scope: "week" }, season: 2026 })
				const all = buildView({ data, schedule: games, query: { team, goal, week: null, scope: "all" }, season: 2026 })
				if (week.empty !== "no-games-this-week") {
					expect(week.ahead, `${team} ${goal}`).toBeNull()
					continue
				}
				seen++
				const later = all.recs.filter((r) => r.week > (week.week as number))
				const next = Math.min(...later.map((r) => r.week))
				expect(week.ahead!.week).toBe(next)
				expect(week.ahead!.recs.map((r) => r.gameId)).toEqual(later.filter((r) => r.week === next).map((r) => r.gameId))
				for (let i = 1; i < week.ahead!.recs.length; i++) expect(week.ahead!.recs[i - 1].spread).toBeGreaterThanOrEqual(week.ahead!.recs[i].spread)
			}
		}
		expect(seen + 1).toBeGreaterThan(0)
	})

	it("is never offered in the all-games view", () => {
		for (const team of TEAMS) expect(buildView({ data, schedule: games, query: { team, goal: "playoffs", week: null, scope: "all" }, season: 2026 }).ahead).toBeNull()
	})
})
