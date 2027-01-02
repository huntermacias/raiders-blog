// Scenario mathematics: the two-game tables obey the law of total probability, agree with the single-game numbers, and conditioning
// on a result updates what the simulation believes about a team's strength exactly as Bayes' rule says, while forcing a result does not.

import { describe, expect, it } from "vitest"

import { TIE } from "@/lib/playoffs/odds"
import { NFL_LEAGUE } from "@/lib/playoffs/season"
import { stretch, logistic } from "@/lib/ratings/model"
import { getRooting } from "@/lib/rooting/data"
import { makeContext, simulateConditional, simulatePairs } from "@/lib/rooting/engine"
import { actionable, baselineOf, combosFor, rankGames } from "@/lib/rooting/guide"
import { GOALS, type RootingData, SCALE } from "@/lib/rooting/types"

import { lateSeason } from "./helpers"

describe("two games at once", () => {
	const games = lateSeason(40)
	const ctx = makeContext(games, NFL_LEAGUE)
	const sims = 6000
	const cond = simulateConditional(ctx, { sims, exactMax: 0 })
	const lv = (ctx.teamIndex.get("LV") as number) * GOALS.length
	const targets = [0, 1, 2, 3].flatMap((i) => [4, 5].map((j) => ({ f: lv, i, j })))
	const pairs = simulatePairs(ctx, targets, { sims, exactMax: 0 })

	it("obeys the law of total probability: the four cells, weighted by how often each happens, give back the baseline", () => {
		pairs.forEach((r) => {
			const n = r.n.reduce((a, b) => a + b, 0)
			const mix = r.hits.reduce((a, b) => a + b, 0) / n
			// Seasons with a tie in either game sit in no cell, so the cells can miss the baseline by at most their share.
			const tied = 1 - n / r.total
			expect(Math.abs(mix - cond.baseline[lv])).toBeLessThanOrEqual(tied + 1e-9)
			expect(r.total).toBe(sims)
		})
	})

	it("collapses to the single-game numbers when the second game is summed out", () => {
		targets.forEach((t, k) => {
			const r = pairs[k]
			const homeN = r.n[0] + r.n[1]
			const homeP = (r.hits[0] + r.hits[1]) / homeN
			// The single-game number also counts seasons where the other game was tied; that is the only difference.
			const extra = cond.games[t.i].n[0] - homeN
			expect(extra).toBeGreaterThanOrEqual(0)
			expect(Math.abs(homeP - cond.games[t.i].H[lv])).toBeLessThanOrEqual((extra + 1) / homeN)
		})
	})

	it("gives every cell a probability, and the cells of a pair no more than the whole", () => {
		for (const r of pairs) {
			for (let c = 0; c < 4; c++) {
				expect(r.hits[c]).toBeLessThanOrEqual(r.n[c])
				expect(r.n[c]).toBeGreaterThanOrEqual(0)
			}
			expect(r.n.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(r.total)
		}
	})
})

describe("conditioning on a result is Bayes' rule on team strength; forcing a result is not", () => {
	const games = lateSeason(40)
	const ctx = makeContext(games, NFL_LEAGUE)
	const N = 40_000
	const homeWon = new Uint8Array(ctx.open.length)
	const g = ctx.open.map((_, i) => i).sort((a, b) => Math.abs(ctx.chances[a] - 0.5) - Math.abs(ctx.chances[b] - 0.5))[0]
	const slot = ctx.roll.homeSlot[g]
	const away = ctx.roll.awaySlot[g]
	let all = 0
	let won = 0
	let wins = 0
	for (let s = 0; s < N; s++) {
		ctx.roll(s, homeWon)
		all += ctx.roll.zeta[slot]
		if (homeWon[g] === 1) {
			won += ctx.roll.zeta[slot]
			wins++
		}
	}

	// E[zeta_home | home wins], by direct numerical integration over the two teams' standard-normal strength draws.
	const k = stretch(ctx.sigma)
	const pdf = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)
	let num = 0
	let den = 0
	const step = 0.05
	for (let zh = -6; zh <= 6; zh += step) {
		for (let za = -6; za <= 6; za += step) {
			const w = pdf(zh) * pdf(za) * logistic(ctx.logits[g] * k + ctx.sigma * (zh - za))
			num += w * zh
			den += w
		}
	}
	const expected = num / den

	it("leaves a team's strength draw centred on zero across all simulated seasons (which is all a forced result ever sees)", () => {
		expect(Math.abs(all / N)).toBeLessThan(4 / Math.sqrt(N))
	})

	it("shifts the winner's strength draw up by exactly what Bayes' rule gives, among the seasons where it won", () => {
		expect(expected).toBeGreaterThan(0.05)
		expect(Math.abs(won / wins - expected)).toBeLessThan(4 / Math.sqrt(wins))
		expect(ctx.roll.homeSlot[g]).not.toBe(away)
		expect(homeWon.every((v) => v === 0 || v === 1 || v === TIE)).toBe(true)
	})
})

describe("the stored two-game tables", () => {
	const data = getRooting() as RootingData

	it("exist for every team with two games that matter, and stay inside the single-game numbers they are built from", () => {
		for (const team of data.teams) {
			for (const goal of ["playoffs", "top10"] as const) {
				const { best, worst } = combosFor(data, team, goal)
				const label = `${team} ${goal}`
				// A team that is out, or in, has no game left that moves its odds, so it has no pairs either.
				if (actionable(rankGames(data, team, goal)).length < 2) {
					expect(best, label).toEqual([])
					continue
				}
				const base = baselineOf(data, team, goal) as number
				expect(best.length, label).toBeGreaterThan(0)
				for (const c of [...best, ...worst]) {
					expect(c.p).toBeGreaterThanOrEqual(0)
					expect(c.p).toBeLessThanOrEqual(1)
					expect(c.chance).toBeGreaterThan(0)
					expect(c.chance).toBeLessThan(1)
					expect(c.interaction).toBeCloseTo(c.p - c.additive, 10)
				}
				expect(best[0].p, label).toBeGreaterThanOrEqual(base - 0.01)
				expect(worst[0].p, label).toBeLessThanOrEqual(base + 0.01)
			}
		}
	})

	it("each table's cells add up to (nearly) every simulated season, and average back to the baseline", () => {
		for (const [team, list] of Object.entries(data.combos ?? {})) {
			for (const c of list) {
				const share = c.share.reduce((a, b) => a + b, 0) / SCALE
				expect(share, `${team} ${c.a} ${c.b}`).toBeGreaterThan(0.97)
				expect(share).toBeLessThanOrEqual(1 + 4 / SCALE)
				const mix = c.share.reduce((a, s, k) => a + (s / SCALE) * (c.p[k] / SCALE), 0) / share
				const base = baselineOf(data, team, c.goal) as number
				// two-game tables use half as many simulated seasons as the baseline, and leave out tied seasons
				expect(Math.abs(mix - base), `${team} ${c.goal}`).toBeLessThan(0.03)
			}
		}
	})
})
