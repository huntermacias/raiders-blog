import { describe, expect, it, vi } from "vitest"

// A fixed point in the season (results through December 13), so these tests do not change as games are played. See tests/fixtures/midseason.
vi.mock("@/data/lab/schedule.json", async () => await import("../../fixtures/midseason/schedule.json"))
vi.mock("@/data/lab/rooting.json", async () => await import("../../fixtures/midseason/rooting.json"))

import { getGames } from "@/lib/playoffs/data"
import { NFL_LEAGUE } from "@/lib/playoffs/season"
import { buildRootingSpec, renderRootingCard, rootingCardSize } from "@/lib/og/rootingCard"
import { rootingSpec } from "@/lib/og/rootingSpec"
import { insightSpec } from "@/lib/og/insightSpecs"
import { renderCard, cardSize } from "@/lib/og/cards"
import { getRooting } from "@/lib/rooting/data"
import { buildRooting } from "@/lib/rooting/build"
import { pctText, pointsText } from "@/lib/rooting/guide"
import { GOALS } from "@/lib/rooting/types"
import { buildView, topThree } from "@/lib/rooting/view"
import { lateSeason } from "./helpers"

const data = getRooting()!
const games = getGames()
const TEAMS = NFL_LEAGUE.teams.map((t) => t.id)
const viewFor = (team: string, goal: (typeof GOALS)[number]) => buildView({ data, schedule: games, query: { team, goal, week: null, scope: "week" }, season: 2026 })

describe("the share card's spec", () => {
	it("is built for every team and goal from the same view as the page, top three first, in whole points", () => {
		for (const team of TEAMS) {
			for (const goal of GOALS) {
				const view = viewFor(team, goal)
				const spec = buildRootingSpec(view, { season: 2026, size: "wide" })
				expect(spec.type).toBe("rooting")
				expect(spec.team).toBe(team)
				expect(spec.goal).toBe(goal)
				expect(spec.week).toBe(view.week)
				expect(spec.picks.length).toBeLessThanOrEqual(3)
				expect(spec.picks.map((p) => p.abbr)).toEqual(topThree(view).map((r) => r.rootFor))
				spec.picks.forEach((p, i) => {
					expect(p.rank).toBe(i + 1)
					expect(p.big).toMatch(/^\d+$/)
					expect(p.then).toBeGreaterThanOrEqual(0)
					expect(p.then).toBeLessThanOrEqual(100)
					expect(["vs", "at"]).toContain(p.venue)
					expect(p.opp).not.toBe(p.abbr)
				})
				// The hero number is the same as the goal tile on the page.
				if (view.status === "live") expect(spec.hero.small).toBe("%")
			}
		}
	})

	it("never lists the team's own game as a game to root for; it is shown as the team's own stakes instead", () => {
		for (const team of TEAMS) {
			for (const goal of GOALS) {
				const view = viewFor(team, goal)
				const spec = buildRootingSpec(view, { season: 2026, size: "wide" })
				for (const p of spec.picks) {
					expect([p.abbr, p.opp], `${team} ${goal}`).not.toContain(team)
					expect(p.yours).toBe(false)
				}
				// The team's own game is its next game, whether or not it is the one that matters most, and only while the race is live.
				expect(spec.own !== null, `${team} ${goal}`).toBe(view.status === "live" && view.own !== null)
				if (spec.own && view.own) {
					expect(spec.own.opp).toBe(view.own.opp)
					expect(spec.own.venue).toBe(view.own.venue)
					expect(spec.own.week).toBe(view.own.week)
				}
			}
		}
	})

	it("says what a win and a loss are each worth to the team in its own next game, from its side", () => {
		const view = viewFor("LV", "playoffs")
		const own = view.own
		const spec = buildRootingSpec(view, { season: 2026, size: "wide" })
		// The team has no game of its own to show once it has played its last one.
		if (!own) {
			expect(spec.own).toBeNull()
			return
		}
		expect(spec.own!.win).toEqual({ text: pctText(own.win.p), delta: pointsText(own.win.delta) })
		expect(spec.own!.loss).toEqual({ text: pctText(own.loss.p), delta: pointsText(own.loss.delta) })
		expect(spec.own!.swing).toBe(Math.round(own.swing * 100))
		// A win is never worse than a loss for the team that wins it.
		expect(own.win.p).toBeGreaterThanOrEqual(own.loss.p)
	})

	it("shows the same chance the page shows for the goal, and each game's swing in points", () => {
		// On a day when only one game of the week is left (Monday night) a team can have no game that moves it, so pick a team that does.
		const team = TEAMS.find((t) => topThree(viewFor(t, "playoffs")).length > 0)
		if (!team) return
		const view = viewFor(team, "playoffs")
		const spec = buildRootingSpec(view, { season: 2026, size: "tall" })
		const g = view.goals.find((x) => x.goal === "playoffs")!
		expect(spec.hero.big + spec.hero.small).toBe(g.text)
		const first = topThree(view)[0]
		expect(spec.picks[0].big).toBe(String(Math.max(1, Math.round(first.spread * 100))))
		expect(spec.picks[0].unit).toBe("pt swing")
		expect(spec.picks[0].nowText).toBe(g.text)
	})

	it("says a team that has clinched or is out has nothing to root for, rather than showing odds", () => {
		const late = lateSeason(6)
		const built = buildRooting(late, { season: 2026, generatedAt: "2026-12-30T12:00:00Z", source: "test", tieSims: 100, swingSims: 100, historySims: 100, completedWeeks: 1 })
		let clinched = false
		let out = false
		for (const team of TEAMS) {
			const view = buildView({ data: built, schedule: late, query: { team, goal: "playoffs", week: null, scope: "week" }, season: 2026 })
			const spec = buildRootingSpec(view, { season: 2026, size: "wide" })
			if (view.status === "clinched") {
				clinched = true
				expect(spec.hero.big).toBe("IN")
				expect(spec.picks).toHaveLength(0)
				expect(spec.message).toMatch(/clinched/)
			}
			if (view.status === "out") {
				out = true
				expect(spec.hero.big).toBe("OUT")
				expect(spec.hero.muted).toBe(true)
				expect(spec.message).toMatch(/eliminated/)
			}
		}
		expect(clinched && out).toBe(true)
	}, 60_000)

	it("sizes the card for the link preview and for the picture", () => {
		const view = viewFor("LV", "playoffs")
		expect(rootingCardSize({ size: "wide" })).toEqual({ width: 1200, height: 630 })
		expect(rootingCardSize({ size: "tall" })).toEqual({ width: 1080, height: 1350 })
		const tall = buildRootingSpec(view, { season: 2026, size: "tall" })
		expect(cardSize(tall)).toEqual({ width: 1080, height: 1350 })
		expect(renderCard(tall)).toBeTruthy()
		expect(renderRootingCard(buildRootingSpec(view, { season: 2026, size: "wide" }))).toBeTruthy()
	})
})

describe("the card request", () => {
	it("reads team, goal, week and size from the query, and falls back to something true", () => {
		const spec = rootingSpec({ team: "kc", goal: "bye", week: "5", size: "tall" })
		expect(spec).toMatchObject({ type: "rooting", team: "KC", goal: "bye", size: "tall" })
		expect(rootingSpec({ team: "ZZZ", goal: "?", size: "huge" })).toMatchObject({ team: "LV", goal: "playoffs", size: "wide" })
	})

	it("is chosen for type=rooting by the same router as the other insight cards", () => {
		const q = { type: "rooting", slug: "", view: "", rank: "", opp: "", week: "", team: "DEN", goal: "division" }
		expect(insightSpec(q)).toMatchObject({ type: "rooting", team: "DEN", goal: "division" })
	})
})
