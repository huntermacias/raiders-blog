// The independent model's stored files, the forecast contract, and the rule that two pages showing the same model show the same numbers.

import { describe, expect, it } from "vitest"

import { isContract, sameForecast, scheduleFingerprint } from "@/lib/forecast/contract"
import { getIndependentModel, getIndependentOdds } from "@/lib/independent/data"
import { gameTerms, homeChance, latestWeek, power, referenceChance, stateAfter } from "@/lib/independent/model"
import { TEAMS } from "@/lib/nfl"
import { getGames } from "@/lib/playoffs/data"
import { publishedFrom } from "@/lib/playoffs/published"
import { getRooting } from "@/lib/rooting/data"
import { baselineOf } from "@/lib/rooting/guide"
import { GOALS, type RootingData, SCALE } from "@/lib/rooting/types"

const model = getIndependentModel()
const odds = getIndependentOdds()
const guide = getRooting() as RootingData
const games = getGames()

describe("the forecast contract", () => {
	it("is carried by both products, with different model ids and the same schedule", () => {
		expect(isContract(guide.contract)).toBe(true)
		expect(odds).not.toBeNull()
		expect(isContract(odds!.contract)).toBe(true)
		expect(guide.contract.model).toBe("rr-operational")
		expect(odds!.contract.model).toBe("rr-independent")
		expect(guide.contract.purpose).toBe("market-informed")
		expect(odds!.contract.purpose).toBe("independent")
		expect(sameForecast(guide.contract, odds!.contract)).toBe(false)
		for (const c of [guide.contract, odds!.contract]) {
			expect(c.limits.length).toBeGreaterThan(0)
			expect(c.sources.length).toBeGreaterThan(0)
			expect(Number.isNaN(Date.parse(c.generatedAt))).toBe(false)
		}
	})

	it("fingerprints the schedule the forecast was made from, and nothing else", () => {
		expect(guide.contract.scheduleSnapshot).toBe(scheduleFingerprint(games))
		// One game with a different result: the last of the season, whether or not it has been played.
		const last = games[games.length - 1]
		const changed = games.map((g) => (g.id === last.id ? { ...g, status: "final" as const, homeScore: (g.homeScore ?? 20) + 1, awayScore: g.awayScore ?? 20, winner: g.homeTeam } : g))
		expect(scheduleFingerprint(changed)).not.toBe(guide.contract.scheduleSnapshot)
		expect(scheduleFingerprint([...games].reverse())).toBe(scheduleFingerprint(games))
	})

	it("says plainly that neither product takes player availability as an input", () => {
		expect(guide.contract.availabilitySnapshot).toBeNull()
		expect(odds!.contract.availabilitySnapshot).toBeNull()
	})
})

describe("the independent model's ratings", () => {
	const week = latestWeek(model)
	const s = stateAfter(model, week)!

	it("has a state for every week so far, for all 32 teams", () => {
		expect(model.teams).toHaveLength(32)
		expect(new Set(model.teams)).toEqual(new Set(TEAMS.map((t) => t.abbr)))
		for (let w = 0; w <= week; w++) {
			const st = stateAfter(model, w)
			expect(st, `week ${w}`).not.toBeNull()
			expect(st!.rating).toHaveLength(32)
			expect(st!.sd.every((v) => v > 0)).toBe(true)
		}
	})

	it("explains a game as the sum of its parts", () => {
		const g = { home: "LV", away: "DEN" }
		const t = gameTerms(model, s, g)
		expect(t.total).toBeCloseTo(t.homeField + t.rating + t.quarterback, 12)
		expect(homeChance(model, s, g)).toBeCloseTo(1 / (1 + Math.exp(-t.total)), 12)
		// On a neutral field the two teams' chances are mirror images.
		expect(homeChance(model, s, { home: "DEN", away: "LV", neutral: true })).toBeCloseTo(1 - homeChance(model, s, { ...g, neutral: true }), 12)
		expect(gameTerms(model, s, { ...g, neutral: true }).homeField).toBe(0)
	})

	it("rates a better team as harder to beat, and home as easier than away", () => {
		const ranked = [...model.teams].sort((a, b) => power(model, s, b) - power(model, s, a))
		const best = ranked[0]
		const worst = ranked[31]
		expect(referenceChance(model, s, best, "neutral")).toBeLessThan(referenceChance(model, s, worst, "neutral"))
		expect(referenceChance(model, s, best, "home")).toBeGreaterThan(referenceChance(model, s, best, "away"))
	})
})

describe("the independent model's season simulation", () => {
	const w = odds!.weeks[String(odds!.throughWeek)]
	const teams = Object.values(w.teams)
	const sum = (k: "playoffs" | "division" | "topSeed" | "top5" | "top10") => teams.reduce((a, t) => a + t[k], 0)

	it("hands out exactly the places there are", () => {
		expect(sum("playoffs")).toBeCloseTo(14, 1)
		expect(sum("division")).toBeCloseTo(8, 1)
		expect(sum("topSeed")).toBeCloseTo(2, 1)
		expect(sum("top5")).toBeCloseTo(5, 1)
		expect(sum("top10")).toBeCloseTo(10, 1)
	})

	it("gives every team a win distribution that adds to one and agrees with its projected wins", () => {
		for (const [abbr, t] of Object.entries(w.teams)) {
			expect(t.winsDist.reduce((a, b) => a + b, 0), abbr).toBeCloseTo(1, 2)
			const mean = t.winsDist.reduce((a, p, k) => a + p * k, 0)
			expect(Math.abs(mean - t.projWins), abbr).toBeLessThan(0.6)
			expect(t.projWins).toBeCloseTo(t.record.w + 0.5 * t.record.t + t.remaining.ownWins, 1)
			expect(t.played.games + t.remaining.games).toBe(17)
		}
	})

	it("was built from the ratings file that is in the repo (otherwise the pages hide it)", () => {
		expect(odds!.contract.ratingSnapshot).toBe(model.contract.ratingSnapshot)
		expect(odds!.season).toBe(model.season)
	})
})

describe("one model, one answer, on every page", () => {
	it("the Playoff Machine with no picks shows the guide's published odds for every team and goal", () => {
		const published = publishedFrom(guide, games, GOALS.length, SCALE)
		expect(published).not.toBeNull()
		for (const team of guide.teams) {
			const row = published!.teams[team]
			expect(row.playoffs, team).toBe(baselineOf(guide, team, "playoffs"))
			expect(row.division, team).toBe(baselineOf(guide, team, "division"))
		}
	})
})
