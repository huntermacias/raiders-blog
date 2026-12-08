// @vitest-environment jsdom
// The guide's explorable charts and folds: what a reader can do with a keyboard, and that every number shown comes from what was handed in.

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import Fold from "../../components/rooting/Fold"
import { RecordChart, ScheduleStrip, SeasonLine } from "../../components/rooting/interactive"

afterEach(cleanup)

const live = () => document.querySelector("[aria-live]")?.textContent?.replace(/\s+/g, " ").trim() ?? ""

describe("the season line", () => {
	const weeks = [
		{ week: 0, headline: null, independent: 0.12, result: null },
		{ week: 1, headline: 0.2, independent: 0.15, result: "W 20–17 vs. Broncos" },
		{ week: 2, headline: 0.1, independent: 0.11, result: "L 3–30 at Chiefs" },
	]

	it("starts on the latest week and moves with the arrow keys, Home and End", () => {
		render(<SeasonLine weeks={weeks} goalShort="Playoffs" nick="Raiders" />)
		expect(live()).toMatch(/After Week 2 .*10%.*−10\.0 pts.*11%.*Raiders: L 3–30 at Chiefs/)
		const chart = screen.getByRole("group", { name: /chance by week/ })
		fireEvent.keyDown(chart, { key: "ArrowLeft" })
		expect(live()).toMatch(/After Week 1 .*20%.*15%.*W 20–17/)
		fireEvent.keyDown(chart, { key: "Home" })
		expect(live()).toMatch(/Before Week 1 .*n\/a.*12%/)
		fireEvent.keyDown(chart, { key: "ArrowLeft" })
		expect(live()).toMatch(/Before Week 1/)
		fireEvent.keyDown(chart, { key: "End" })
		expect(live()).toMatch(/After Week 2/)
	})

	it("carries every point as a table for a screen reader", () => {
		render(<SeasonLine weeks={weeks} goalShort="Playoffs" nick="Raiders" />)
		expect(screen.getAllByRole("row")).toHaveLength(weeks.length + 1)
	})
})

describe("the final-record chart", () => {
	it("says the chance of a record and of that record or better, adding up only what it was given", () => {
		const dist = [0, 0, 0, 0, 0, 0.1, 0.25, 0.35, 0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0]
		render(<RecordChart dist={dist} ties={0} color="#000" nick="Raiders" />)
		expect(live()).toMatch(/^7-10 35% exactly; 7-10 or better 65%$/)
		fireEvent.keyDown(screen.getByRole("group"), { key: "ArrowRight" })
		expect(live()).toMatch(/^8-9 20% exactly; 8-9 or better 30%$/)
	})
})

describe("the league's schedules", () => {
	it("starts on the followed team and names the hardest and easiest plainly", () => {
		const teams = [
			{ team: "DAL", nick: "Cowboys", value: 0.39, sd: 0.04, rank: 1, of: 3, games: 5 },
			{ team: "LV", nick: "Raiders", value: 0.59, sd: 0.04, rank: 2, of: 3, games: 5 },
			{ team: "ARI", nick: "Cardinals", value: 0.64, sd: 0.04, rank: 3, of: 3, games: 5 },
		]
		render(<ScheduleStrip teams={teams} team="LV" color="#000" />)
		expect(live()).toMatch(/^Raiders 59%/)
		const strip = screen.getByRole("group")
		fireEvent.keyDown(strip, { key: "Home" })
		expect(live()).toMatch(/Cowboys 39% over 5 games, the hardest of 3\. Raiders: 59%/)
		fireEvent.keyDown(strip, { key: "End" })
		expect(live()).toMatch(/Cardinals 64% over 5 games, the easiest of 3/)
	})
})

describe("a folded section", () => {
	it("is in the page from the start, folded below its width by a class and opened by its button, with no change once script runs", () => {
		render(
			<Fold title="Where the season lands" note="7.0 projected wins" from="lg">
				<p>inside</p>
			</Fold>,
		)
		const button = screen.getByRole("button", { name: /Where the season lands/ })
		const panel = document.getElementById(button.getAttribute("aria-controls") as string) as HTMLElement
		expect(screen.getByText("inside")).toBeTruthy()
		expect(panel.className).toMatch(/\bhidden\b/)
		expect(panel.className).toMatch(/\blg:block\b/)
		expect(button.className).toMatch(/\blg:hidden\b/)
		fireEvent.click(button)
		expect(button.getAttribute("aria-expanded")).toBe("true")
		expect(panel.className).toMatch(/\bblock\b/)
	})
})
