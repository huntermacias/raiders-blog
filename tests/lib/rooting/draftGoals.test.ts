// The draft-slot goals and the stored pick distribution, on the guide in the repo.

import { describe, expect, it } from "vitest"

import { getGames } from "@/lib/playoffs/data"
import { getTieModel, tieChance } from "@/lib/ratings/ties"
import { getModel } from "@/lib/ratings/data"
import { getRooting } from "@/lib/rooting/data"
import { GOAL_INFO, baselineOf, draftOutlook, goalStatus, isDraftGoal, isGoal } from "@/lib/rooting/guide"
import { DRAFT_SLOTS, GOALS, type RootingData, SCALE } from "@/lib/rooting/types"
import { buildView, ownNextGame } from "@/lib/rooting/view"

const data = getRooting() as RootingData
const TEAMS = data.teams
// Each stored number is rounded to the nearest 1/SCALE, so a sum of 32 of them can be off by 16/SCALE.
const ROUND = TEAMS.length / 2 / SCALE

describe("draft-slot goals", () => {
	it("are goals like any other: named, linkable and described", () => {
		for (const g of GOALS) {
			expect(isGoal(g)).toBe(true)
			expect(GOAL_INFO[g].label.length).toBeGreaterThan(3)
		}
		expect(isGoal("top3")).toBe(false)
		expect(isDraftGoal("top5")).toBe(true)
		expect(isDraftGoal("playoffs")).toBe(false)
	})

	it("hand out exactly five top-5 picks and ten top-10 picks in every simulated season", () => {
		const sum = (goal: "top5" | "top10") => TEAMS.reduce((s, t) => s + (baselineOf(data, t, goal) as number), 0)
		expect(Math.abs(sum("top5") - 5)).toBeLessThanOrEqual(ROUND)
		expect(Math.abs(sum("top10") - 10)).toBeLessThanOrEqual(ROUND)
	})

	it("give every slot to exactly one team, and a team a slot exactly when it misses the playoffs", () => {
		expect(data.draft.slots).toBe(DRAFT_SLOTS)
		for (let k = 0; k < DRAFT_SLOTS; k++) {
			const col = TEAMS.reduce((s, _, t) => s + data.draft.dist[t * DRAFT_SLOTS + k] / SCALE, 0)
			expect(Math.abs(col - 1), `pick ${k + 1}`).toBeLessThanOrEqual(ROUND)
		}
		for (const t of TEAMS) {
			const o = draftOutlook(data, t)
			expect(o).not.toBeNull()
			const playoffs = baselineOf(data, t, "playoffs") as number
			// 18 numbers each rounded to 1/SCALE
			expect(Math.abs((o?.miss ?? 0) + playoffs - 1), t).toBeLessThanOrEqual(10 / SCALE)
			const top5 = (o?.slots ?? []).slice(0, 5).reduce((s, x) => s + x.p, 0)
			expect(Math.abs(top5 - (baselineOf(data, t, "top5") as number)), t).toBeLessThanOrEqual(4 / SCALE)
			if (o && o.likeliest !== null) {
				expect(o.low as number).toBeLessThanOrEqual(o.high as number)
				expect(o.likeliest).toBeGreaterThanOrEqual(1)
				expect(o.likeliest).toBeLessThanOrEqual(DRAFT_SLOTS)
			}
		}
	})

	it("never call a draft goal clinched, and call it out of reach only for a team that has clinched the playoffs", () => {
		const open = { clinchedPlayoff: false, clinchedDivision: false, clinchedTopSeed: false, eliminated: true, cannotWinDivision: true, cannotTakeTopSeed: true }
		expect(goalStatus(open, "top5")).toBe("live")
		expect(goalStatus({ ...open, eliminated: false, clinchedPlayoff: true }, "top10")).toBe("out")
	})

	it("show a swing as a size and say which result helps: a loss helps a team's own draft slot", () => {
		for (const t of TEAMS) {
			for (const goal of GOALS) {
				const own = ownNextGame(data, t, goal)
				if (!own) continue
				expect(own.swing).toBeGreaterThanOrEqual(0)
				expect(own.swing).toBeCloseTo(Math.abs(own.win.p - own.loss.p), 10)
				expect(own.helps).toBe(own.win.p >= own.loss.p ? "win" : "loss")
				if (own.range) expect(own.range[0]).toBeLessThanOrEqual(own.range[1])
				if (isDraftGoal(goal) && own.swing > 0.02) expect(own.helps, `${t} ${goal}`).toBe("loss")
			}
		}
	})

	it("build a page for every team on a draft goal", () => {
		const schedule = getGames()
		for (const t of TEAMS) {
			const v = buildView({ data, schedule, query: { team: t, goal: "top10", week: null, scope: "all" } })
			expect(v.goals.map((g) => g.goal)).toEqual([...GOALS])
			expect(v.goal).toBe("top10")
		}
	})
})

describe("ties in the simulation", () => {
	it("come up at the rate the tie model says, within simulation error", () => {
		const m = getTieModel()
		const model = getModel()
		// every game's tie chance lies between a 20-point mismatch and a pick'em
		const lo = tieChance(2.85, model.line.slope, m)
		const hi = tieChance(0, model.line.slope, m)
		expect(lo).toBeLessThan(hi)
		expect(hi).toBeLessThan(0.01)
		if (!data.exact) {
			expect(data.tieRate).toBeGreaterThan(lo * 0.9)
			expect(data.tieRate).toBeLessThan(hi * 1.1)
		}
	})

	it("are counted on neither side of a game", () => {
		if (data.exact) return
		for (const g of data.games) {
			expect(g.n[0] + g.n[1]).toBeLessThanOrEqual(data.sims)
			expect(g.n[0] + g.n[1]).toBeGreaterThan(data.sims * 0.98)
		}
	})
})
