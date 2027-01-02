// The redesigned page shows the forecast's numbers; it must not make any. Every figure in the findings, the charts' series and
// the two-game grid is checked here against the stored value it came from.

import { describe, expect, it, vi } from "vitest"

// A fixed point in the season (results through December 13), so these tests do not change as games are played. See tests/fixtures/midseason.
vi.mock("@/data/lab/schedule.json", async () => await import("../../fixtures/midseason/schedule.json"))
vi.mock("@/data/lab/rooting.json", async () => await import("../../fixtures/midseason/rooting.json"))

import { getAvailability, teamAbsences } from "@/lib/availability/data"
import { explainChange } from "@/lib/forecast/explain"
import { getIndependentModel, getIndependentOdds } from "@/lib/independent/data"
import { homeChance, latestWeek, stateAfter } from "@/lib/independent/model"
import { scheduleRanks } from "@/lib/independent/schedule"
import { getGames } from "@/lib/playoffs/data"
import { INDEPENDENT_KEY, MODEL_GAP, REALISTIC, bestHelp, findings, historySeries, ownSchedule, pairTables } from "@/lib/rooting/brief"
import { getRooting } from "@/lib/rooting/data"
import { GOAL_INFO, actionable, baselineOf, combosFor, pctText, rankGames } from "@/lib/rooting/guide"
import { GOALS, type Goal, type RootingData, SCALE } from "@/lib/rooting/types"
import { ownNextGame } from "@/lib/rooting/view"

const data = getRooting() as RootingData
const games = getGames()
const odds = getIndependentOdds()!
const model = getIndependentModel()

function briefFor(team: string, goal: Goal) {
	const baseline = baselineOf(data, team, goal) as number
	const own = ownSchedule(data, games, team, model)
	const rank = scheduleRanks(odds).find((r) => r.team === team) ?? null
	const t = odds.weeks[String(odds.throughWeek)].teams[team]
	const input = {
		team,
		goal,
		goalPhrase: GOAL_INFO[goal].phrase,
		baseline,
		live: true,
		games: actionable(rankGames(data, team, goal)),
		pairs: combosFor(data, team, goal).best,
		change: explainChange(data, team, goal),
		rank,
		own,
		absences: teamAbsences(getAvailability(), team),
		independent: t[INDEPENDENT_KEY[goal]],
		record: t.record,
	}
	return { input, out: findings(input) }
}

describe("the team's remaining games", () => {
	it("quotes the guide's own win chance for each game, turned to the team's side, and the independent model's beside it", () => {
		const s = stateAfter(model, latestWeek(model))!
		for (const team of ["LV", "KC", "DAL"]) {
			const rows = ownSchedule(data, games, team, model)
			const open = games.filter((g) => g.status !== "final" && (g.homeTeam === team || g.awayTeam === team))
			expect(rows.map((r) => r.gameId)).toEqual(open.sort((a, b) => a.week - b.week).map((g) => g.id))
			for (const r of rows) {
				const g = data.games.find((x) => x.id === r.gameId)!
				const home = g.home === team
				expect(r.chance).toBeCloseTo(home ? g.pHome / SCALE : 1 - g.pHome / SCALE, 12)
				expect(r.line).toBe(g.line)
				const ph = homeChance(model, s, { home: g.home, away: g.away, neutral: games.find((x) => x.id === g.id)!.neutral })
				expect(r.independent).toBeCloseTo(home ? ph : 1 - ph, 12)
				expect(r.opp).toBe(home ? g.away : g.home)
			}
		}
		expect(ownSchedule(data, games, "LV", null).every((r) => r.independent === null && r.oppRating === null)).toBe(true)
	})
})

describe("the season line", () => {
	it("ends on the number the page leads with, and takes every earlier point from a stored snapshot", () => {
		for (const goal of GOALS) {
			const { headline, independent } = historySeries(data, "LV", goal, odds)
			expect(headline[headline.length - 1].p).toBe(baselineOf(data, "LV", goal))
			const idx = data.teams.indexOf("LV") * GOALS.length + GOALS.indexOf(goal)
			for (const h of data.history) {
				const pt = headline.find((p) => p.week === h.week)!
				if (h.week < data.throughWeek) expect(pt.p).toBe(h.p[idx] / SCALE)
			}
			for (const p of independent) expect(p.p).toBe(odds.weeks[String(p.week)].teams.LV[INDEPENDENT_KEY[goal]])
			expect(independent.map((p) => p.week)).toEqual([...independent.map((p) => p.week)].sort((a, b) => a - b))
		}
		expect(historySeries(data, "LV", "playoffs", null).independent).toEqual([])
	})
})

describe("two games at once", () => {
	it("passes the stored tables through untouched, cell for cell", () => {
		const tables = pairTables(data, "LV", "playoffs")
		const stored = (data.combos?.LV ?? []).filter((c) => c.goal === "playoffs")
		expect(tables).toHaveLength(stored.length)
		tables.forEach((t, i) => {
			t.cells.forEach((c, k) => {
				expect(c.p).toBe(stored[i].p[k] / SCALE)
				expect(c.share).toBe(stored[i].share[k] / SCALE)
				expect(c.picks[t.a.gameId]).toBe(k < 2 ? "H" : "A")
				expect(c.picks[t.b.gameId]).toBe(k % 2 === 0 ? "H" : "A")
			})
		})
		expect(pairTables(data, "LV", "division")).toEqual([])
	})

	it("finds the best company for the team's own result among those tables, and only where the team's game goes the helpful way", () => {
		const own = ownNextGame(data, "LV", "playoffs")!
		const tables = pairTables(data, "LV", "playoffs")
		const help = bestHelp(tables, own.gameId, "LV", own.helps)
		if (!tables.some((t) => t.a.gameId === own.gameId || t.b.gameId === own.gameId)) {
			expect(help).toBeNull()
			return
		}
		expect(help).not.toBeNull()
		const all = tables.flatMap((t) => t.cells.filter((c) => c.enough && c.picks[own.gameId] !== undefined && (c.picks[own.gameId] === "H") === ((data.games.find((g) => g.id === own.gameId)!.home === "LV") === (own.helps === "win"))))
		expect(help!.p).toBe(Math.max(...all.map((c) => c.p)))
		expect(bestHelp(tables, "no-such-game", "LV", "win")).toBeNull()
	})
})

describe("the read", () => {
	it("says only what the numbers say, for every team and goal", () => {
		for (const team of data.teams) {
			for (const goal of ["playoffs", "top10"] as const) {
				const { input, out } = briefFor(team, goal)
				expect(new Set(out.map((f) => f.key)).size, team).toBe(out.length)
				for (const f of out) {
					expect(f.text, `${team} ${f.key}`).not.toMatch(/undefined|NaN|null/)
					expect(f.href).toMatch(/^#(root|scenarios|changes|road|roster)$/)
				}
				const game = out.find((f) => f.key === "game")
				const top = input.games.find((g) => g.best !== null)
				if (top) {
					expect(game!.text).toContain(pctText(top.bestP as number))
					expect(game!.text).toContain(pctText(top.worstP as number))
				} else expect(game).toBeUndefined()
				const pair = out.find((f) => f.key === "pair")
				const want = input.pairs.find((p) => p.chance >= REALISTIC && p.p > input.baseline)
				if (want) expect(pair!.text).toContain(pctText(want.p))
				else expect(pair).toBeUndefined()
				const models = out.find((f) => f.key === "models")
				expect(Boolean(models)).toBe(Math.abs((input.independent as number) - input.baseline) >= MODEL_GAP)
				if (models) expect(models.text).toMatch(/not a margin of error/)
				const road = out.find((f) => f.key === "schedule")
				if (input.rank && input.rank.rank !== null) expect(road!.text).toContain(pctText(input.rank.remaining.refWinPct as number))
				const roster = out.find((f) => f.key === "roster")
				if (roster) expect(roster.text).toMatch(/does not change these numbers/)
			}
		}
	})

	it("names the tension between an easy road and long odds only when both are true, and never for a draft goal", () => {
		const { input, out } = briefFor("LV", "playoffs")
		const road = out.find((f) => f.key === "schedule")!
		const easy = input.rank!.of + 1 - (input.rank!.rank as number)
		expect(/An easy road, and long odds anyway/.test(road.text)).toBe(easy <= 8 && input.baseline < 0.2)
		expect(briefFor("LV", "top10").out.find((f) => f.key === "schedule")!.text).not.toMatch(/long odds|Good odds/)
	})

	it("goes quiet about games and pairs once the goal is settled", () => {
		const { input } = briefFor("LV", "playoffs")
		const out = findings({ ...input, live: false })
		expect(out.find((f) => f.key === "game")).toBeUndefined()
		expect(out.find((f) => f.key === "pair")).toBeUndefined()
	})
})
