// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

// A fixed point in the season (results through December 13), so these tests do not change as games are played. See tests/fixtures/midseason.
vi.mock("@/data/lab/schedule.json", async () => await import("../fixtures/midseason/schedule.json"))
vi.mock("@/data/lab/rooting.json", async () => await import("../fixtures/midseason/rooting.json"))

vi.mock("../../lib/sanity.client", () => ({ readClient: { fetch: vi.fn(async () => null) }, client: { fetch: vi.fn() } }))

const board = vi.hoisted(() => ({ value: [] as unknown[], fail: false }))
vi.mock("../../lib/live/service", () => ({
	getScoreboard: vi.fn(async () => {
		if (board.fail) throw new Error("ESPN is down")
		return { value: board.value }
	}),
}))

import RootingGuidePage, { generateMetadata } from "../../app/(user)/lab/rooting-guide/page"
import { getGames } from "../../lib/playoffs/data"
import { NFL_LEAGUE } from "../../lib/playoffs/season"
import { teamByAbbr } from "../../lib/nfl"
import { getRooting } from "../../lib/rooting/data"
import { GOALS } from "../../lib/rooting/types"
import { buildView, ownGame, topThree } from "../../lib/rooting/view"

afterEach(() => {
	cleanup()
	board.value = []
	board.fail = false
})

const TEAMS = NFL_LEAGUE.teams.map((t) => t.id)
const props = (sp: Record<string, string>) => ({ searchParams: Promise.resolve(sp) })
const imageOf = (meta: Awaited<ReturnType<typeof generateMetadata>>) => ((meta.openGraph as { images: string[] }).images ?? [])[0]

describe("the page's metadata, for every team", () => {
	it("has its own title, description, canonical address and card, and the same card for X", async () => {
		const titles = new Set<string>()
		const descriptions = new Set<string>()
		for (const team of TEAMS) {
			const meta = await generateMetadata(props({ team }))
			const nick = teamByAbbr(team).nick
			expect(meta.title, team).toContain(`${nick} Sunday Rooting Guide`)
			expect(meta.title).toContain("Raiders Rundown")
			titles.add(String(meta.title))
			descriptions.add(String(meta.description))
			expect(meta.alternates?.canonical).toBe(team === "LV" ? "https://www.raidersrundown.com/lab/rooting-guide" : `https://www.raidersrundown.com/lab/rooting-guide?team=${team}`)
			const image = imageOf(meta)
			expect(image).toMatch(new RegExp(`^https://www\\.raidersrundown\\.com/api/og\\?type=rooting&team=${team}&goal=playoffs&week=\\d+&size=wide&v=\\d+$`))
			expect((meta.twitter as { card: string; images: string[] }).card).toBe("summary_large_image")
			expect((meta.twitter as { images: string[] }).images[0]).toBe(image)
			expect(String(meta.description).length).toBeGreaterThan(60)
		}
		expect(titles.size).toBe(32)
		expect(descriptions.size).toBe(32)
	})

	it("names the goal in the card and keeps the canonical page the same for every goal and week", async () => {
		for (const goal of GOALS) {
			const meta = await generateMetadata(props({ team: "KC", goal, week: "3" }))
			expect(imageOf(meta)).toContain(`goal=${goal}`)
			expect(meta.alternates?.canonical).toBe("https://www.raidersrundown.com/lab/rooting-guide?team=KC")
		}
	})

	it("says what matters most in the description, in points and not percent growth", async () => {
		// Which games are left depends on the day (on Monday night only one game of the week remains), so look for a team the data gives a pick to.
		const data = getRooting()!
		const games = getGames()
		const withPick = TEAMS.find((team) => {
			const view = buildView({ data, schedule: games, query: { team, goal: "playoffs", week: null, scope: "week" }, season: 2026 })
			return view.status === "live" && (topThree(view).length > 0 || ownGame(view) !== null)
		})
		const meta = await generateMetadata(props({ team: withPick ?? "LV", goal: "playoffs" }))
		if (!withPick) {
			expect(String(meta.description)).toContain("See which games still move your odds.")
			return
		}
		expect(String(meta.description)).toMatch(/chance to make the playoffs is \d+%|<1%|>99%/)
		expect(String(meta.description)).toMatch(/\d+-point swing/)
	})

	it("falls back to a true page for a bad team or goal", async () => {
		const meta = await generateMetadata(props({ team: "ZZZ", goal: "nope", week: "x" }))
		expect(meta.title).toContain("Raiders Sunday Rooting Guide")
		expect(imageOf(meta)).toContain("team=LV&goal=playoffs")
	})
})

describe("the page, rendered on the server", () => {
	it("explains itself in the HTML, with links to the Playoff Machine and the team page", async () => {
		render(await RootingGuidePage(props({ team: "LV" })))
		expect(screen.getByRole("heading", { level: 1, name: "Sunday Rooting Guide" })).toBeTruthy()
		expect(screen.getByRole("heading", { name: /How the Sunday Rooting Guide works/ })).toBeTruthy()
		expect(screen.getByRole("heading", { name: /What it does not know/ })).toBeTruthy()
		const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"))
		expect(hrefs.some((h) => h?.startsWith("/lab/playoff-machine"))).toBe(true)
		expect(hrefs).toContain("/lab/teams?team=LV")
		expect(document.querySelector('script[type="application/ld+json"]')?.textContent).toContain("Sunday Rooting Guide")
	})

	it("lists the ranked games with a root-for call for any team", async () => {
		render(await RootingGuidePage(props({ team: "KC", goal: "bye", scope: "all" })))
		expect(screen.getByRole("heading", { level: 2, name: /All remaining games: who to root for/ })).toBeTruthy()
		expect(screen.getAllByLabelText(/^Root for the /).length).toBeGreaterThan(0)
		expect(screen.getByLabelText("Team to follow")).toHaveProperty("value", "KC")
	})

	it("renders every team and goal without throwing", async () => {
		for (const team of TEAMS) {
			for (const goal of GOALS) {
				const { unmount } = render(await RootingGuidePage(props({ team, goal })))
				expect(screen.getByRole("heading", { level: 1 })).toBeTruthy()
				unmount()
			}
		}
	}, 60_000)

	it("takes a game off the list when ESPN says it has ended, and says so", async () => {
		const data = getRooting()!
		const open = data.games[0]
		board.value = [{ state: "post", home: { abbr: open.home, score: 30, name: "" }, away: { abbr: open.away, score: 13, name: "" } }]
		render(await RootingGuidePage(props({ team: open.home, scope: "all" })))
		expect(screen.getByRole("heading", { name: "Just finished" })).toBeTruthy()
		expect(screen.getByText(new RegExp(`${open.away} 13, ${open.home} 30`))).toBeTruthy()
		expect(screen.getAllByRole("status").some((n) => /ended since these numbers were worked out/.test(n.textContent ?? ""))).toBe(true)
	})

	it("still works when ESPN does not answer", async () => {
		board.fail = true
		render(await RootingGuidePage(props({ team: "LV" })))
		expect(screen.getByRole("heading", { level: 1 })).toBeTruthy()
		expect(screen.queryByRole("heading", { name: "Just finished" })).toBeNull()
	})

	it("tells the reader when the link was made for another week", async () => {
		render(await RootingGuidePage(props({ team: "LV", week: "2" })))
		expect(screen.getAllByRole("status").some((n) => /made for Week 2/.test(n.textContent ?? ""))).toBe(true)
	})

	it("shows a game that is under way with its live score, and says the numbers are from before kickoff", async () => {
		const data = getRooting()!
		const view = buildView({ data, schedule: getGames(), query: { team: "LV", goal: "playoffs", week: null, scope: "all" }, season: 2026 })
		const rec = view.recs.find((r) => !r.yours) ?? view.recs[0]
		board.value = [{ state: "in", shortDetail: "Q3 4:12", home: { abbr: rec.home, score: 17, name: "" }, away: { abbr: rec.away, score: 10, name: "" } }]
		render(await RootingGuidePage(props({ team: "LV", scope: "all" })))
		expect(document.body.textContent).toMatch(new RegExp(`${rec.away} 10, ${rec.home} 17`))
		expect(document.body.textContent).toMatch(/Numbers are from before kickoff/)
		expect(document.body.textContent).toMatch(/1 game is under way/)
	})

	it("says plainly when the live scoreboard does not answer, and never that anything is being recalculated", async () => {
		board.fail = true
		render(await RootingGuidePage(props({ team: "LV" })))
		expect(document.body.textContent).toMatch(/Live scoreboard:\s*not answering right now/)
		expect(document.body.textContent).not.toMatch(/being recalculated|recalculating/i)
		expect(document.querySelector("#updates")?.textContent).toMatch(/no set time/)
	})

	it("points to the next week, with its games, when nothing left this week matters", async () => {
		const data = getRooting()!
		const games = getGames()
		const team = TEAMS.find((t) => buildView({ data, schedule: games, query: { team: t, goal: "playoffs", week: null, scope: "week" }, season: 2026 }).ahead)
		if (!team) return
		const view = buildView({ data, schedule: games, query: { team, goal: "playoffs", week: null, scope: "week" }, season: 2026 })
		render(await RootingGuidePage(props({ team })))
		expect(screen.getByTestId("look-ahead").textContent).toContain(`Week ${view.ahead!.week}`)
		expect(screen.getByRole("heading", { level: 2, name: `Week ${view.ahead!.week}: who to root for` })).toBeTruthy()
		expect(screen.getAllByRole("button", { name: /Worth \d+ points?\./ }).length).toBe(view.ahead!.recs.length)
	})

	it("uses the schedule the Playoff Machine uses", () => {
		expect(getGames().length).toBe(getRooting()!.finals + getRooting()!.open)
	})
})
