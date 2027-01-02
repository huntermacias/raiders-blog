// The market log, the change explanation, the schedule-strength ranks and first-round pick ownership.

import { describe, expect, it } from "vitest"

import { getAvailability, teamAbsences } from "@/lib/availability/data"
import { explainChange, previousPublished } from "@/lib/forecast/explain"
import { getForecastLog, getMarketLog } from "@/lib/forecast/logs"
import { type MarketLog, appendMarket, latestLines, lineHistory, movesSince } from "@/lib/forecast/marketLog"
import { getIndependentModel, getIndependentOdds } from "@/lib/independent/data"
import { remainingTrend, scheduleRanks } from "@/lib/independent/schedule"
import { TEAMS } from "@/lib/nfl"
import { getGames } from "@/lib/playoffs/data"
import { getDraftPicks, pickHolding } from "@/lib/playoffs/draftPicks"
import { getRooting } from "@/lib/rooting/data"
import { baselineOf } from "@/lib/rooting/guide"
import { scheduleFingerprint } from "@/lib/forecast/contract"
import { appendForecast, entryOf } from "@/lib/rooting/log"
import { GOALS, type RootingData, SCALE } from "@/lib/rooting/types"

const g = (id: string, spread: number | null, status = "scheduled") => ({ id, week: 14, homeTeam: "LV", awayTeam: "DEN", status: status as "scheduled", spread })

describe("the market log", () => {
	it("records a line the first time it is seen and again only when it changes", () => {
		let log = appendMarket(null, 2026, [g("a", -3), g("b", null)], "2026-12-01T00:00:00Z")
		expect(log.entries).toHaveLength(1)
		const same = appendMarket(log, 2026, [g("a", -3), g("b", null)], "2026-12-02T00:00:00Z")
		expect(same).toBe(log)
		log = appendMarket(log, 2026, [g("a", -4.5), g("b", 2)], "2026-12-03T00:00:00Z")
		expect(log.entries.map((e) => [e.game, e.spread, e.at.slice(8, 10)])).toEqual([["a", -3, "01"], ["a", -4.5, "03"], ["b", 2, "03"]])
		expect(lineHistory(log, "a").map((e) => e.spread)).toEqual([-3, -4.5])
		expect(latestLines(log).get("a")?.spread).toBe(-4.5)
	})

	it("never rewrites an earlier entry, leaves finished games alone, and notes a line that disappears", () => {
		const first = appendMarket(null, 2026, [g("a", -3)], "2026-12-01T00:00:00Z")
		const frozen = JSON.stringify(first.entries)
		const later = appendMarket(first, 2026, [g("a", -7, "final")], "2026-12-08T00:00:00Z")
		expect(later).toBe(first)
		const gone = appendMarket(first, 2026, [g("a", null)], "2026-12-05T00:00:00Z")
		expect(JSON.stringify(gone.entries.slice(0, 1))).toBe(frozen)
		expect(gone.entries[1].spread).toBeNull()
	})

	it("starts again for a new season or an unreadable log, and reports moves since a time", () => {
		const old: MarketLog = { version: 1, season: 2025, entries: [{ at: "2025-12-01T00:00:00Z", game: "x", week: 1, home: "LV", away: "KC", spread: 1 }] }
		expect(appendMarket(old, 2026, [g("a", -3)], "2026-12-01T00:00:00Z").entries.map((e) => e.game)).toEqual(["a"])
		expect(appendMarket({ version: 99, season: 2026, entries: [] } as MarketLog, 2026, [], "x").entries).toEqual([])
		let log = appendMarket(null, 2026, [g("a", -3)], "2026-12-01T00:00:00Z")
		log = appendMarket(log, 2026, [g("a", -5), g("b", 1)], "2026-12-04T00:00:00Z")
		const moves = movesSince(log, "2026-12-02T00:00:00Z")
		expect(moves).toEqual([
			{ game: "a", week: 14, home: "LV", away: "DEN", from: -3, to: -5, at: "2026-12-04T00:00:00Z" },
			{ game: "b", week: 14, home: "LV", away: "DEN", from: null, to: 1, at: "2026-12-04T00:00:00Z" },
		])
		expect(movesSince(log, "2026-12-05T00:00:00Z")).toEqual([])
	})

	it("ships as a readable log that holds only what the site has really seen", () => {
		const log = getMarketLog()
		expect(log).not.toBeNull()
		const ids = new Set(getGames().map((x) => x.id))
		for (const e of log!.entries) {
			expect(ids.has(e.game)).toBe(true)
			expect(Number.isNaN(Date.parse(e.at))).toBe(false)
		}
		const sorted = [...log!.entries].sort((a, b) => a.at.localeCompare(b.at))
		expect(log!.entries.map((e) => e.at)).toEqual(sorted.map((e) => e.at))
	})
})

describe("why a forecast changed", () => {
	const data = getRooting() as RootingData

	it("compares like with like and lists only results that are in the guide", () => {
		const ids = new Set(data.completed.map((c) => c.id))
		for (const team of data.teams) {
			const x = explainChange(data, team, "playoffs")!
			expect(x.now).toBe(baselineOf(data, team, "playoffs"))
			expect(x.replayed, team).not.toBeNull()
			expect(x.replayed!.change).toBeCloseTo(x.now - x.replayed!.before, 12)
			// A chance of exactly 0 or 1 (out, or in) has no sampling error, so only a number still in between must quote some.
			const open = (p: number) => p > 0 && p < 1
			if (open(x.replayed!.before) || (open(x.now) && !data.exact)) expect(x.replayed!.noise, team).toBeGreaterThan(0)
			else expect(x.replayed!.noise, team).toBeGreaterThanOrEqual(0)
			for (const r of x.results) {
				expect(ids.has(r.gameId)).toBe(true)
				expect(r.week).toBeGreaterThan(x.replayed!.week)
				expect(r.effect).not.toBe("neutral")
			}
			expect(x.published).toBeNull()
		}
		expect(explainChange(data, "XXX", "playoffs")).toBeNull()
	})

	it("quotes the published number exactly once the log holds an earlier forecast, and says when the model changed", () => {
		const idx = data.teams.indexOf("LV") * GOALS.length
		const earlier = { ...entryOf(data), at: "2026-11-30T12:00:00Z", key: "older", finals: data.finals - 3, throughWeek: data.throughWeek - 1 }
		earlier.p = [...earlier.p]
		earlier.p[idx] = 1234
		const log = { version: 1, entries: [earlier, entryOf(data)] }
		expect(previousPublished(log, data)?.key).toBe("older")
		const market = appendMarket(appendMarket(null, data.season, [g("m", -3)], "2026-11-29T00:00:00Z"), data.season, [g("m", -6)], "2026-12-02T00:00:00Z")
		const x = explainChange(data, "LV", "playoffs", { forecasts: log, market })!
		expect(x.published).toEqual({ at: earlier.at, throughWeek: data.throughWeek - 1, before: 1234 / SCALE, change: x.now - 1234 / SCALE, newFinals: 3, modelChanged: false })
		expect(x.lineMoves).toEqual([{ game: "m", week: 14, home: "LV", away: "DEN", from: -3, to: -6, at: "2026-12-02T00:00:00Z" }])
		const changed = explainChange(data, "LV", "playoffs", { forecasts: { version: 1, entries: [{ ...earlier, engine: data.version - 1 }] } })!
		expect(changed.published!.modelChanged).toBe(true)
		// the guide's own entry is never its own "previous" forecast
		expect(previousPublished(appendForecast(null, data), data)).toBeNull()
	})

	it("ships with a forecast log that is readable", () => {
		expect(getForecastLog()).not.toBeNull()
	})
})

describe("remaining schedule strength", () => {
	const odds = getIndependentOdds()!
	const ranks = scheduleRanks(odds)

	it("ranks every team with games left, hardest first, on a number that is about the schedule alone", () => {
		const live = ranks.filter((r) => r.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number))
		expect(live.length).toBeGreaterThan(0)
		expect(live.map((r) => r.rank)).toEqual(live.map((_, i) => i + 1))
		for (let i = 1; i < live.length; i++) expect(live[i].remaining.refWinPct as number).toBeGreaterThanOrEqual(live[i - 1].remaining.refWinPct as number)
		for (const r of live) {
			expect(r.of).toBe(live.length)
			expect(r.tiedWith).toBeGreaterThanOrEqual(0)
			expect(r.remaining.refWinPct as number).toBeGreaterThan(0.2)
			expect(r.remaining.refWinPct as number).toBeLessThan(0.8)
		}
	})

	it("is zero-sum in spirit: opponents' average rating across the league stays near zero", () => {
		const weighted = ranks.reduce((a, r) => a + (r.remaining.oppRating ?? 0) * r.remaining.games, 0) / ranks.reduce((a, r) => a + r.remaining.games, 0)
		expect(Math.abs(weighted)).toBeLessThan(1.5)
	})

	it("traces the same remaining opponents back through the season", () => {
		const trend = remainingTrend(getIndependentModel(), getGames(), "LV")
		const lv = ranks.find((r) => r.team === "LV")!
		const left = getGames().filter((x) => x.status !== "final" && (x.homeTeam === "LV" || x.awayTeam === "LV"))
		if (left.length) expect(trend.length).toBeGreaterThan(1)
		else expect(trend).toEqual([])
		expect(trend.map((t) => t.week)).toEqual([...trend.map((t) => t.week)].sort((a, b) => a - b))
		// The two averages are over the same games only when both were made from the same results. rooting.yml rebuilds the independent
		// season whenever the schedule changes; a schedule file updated some other way can be ahead of it until then.
		const sameResults = odds.contract.scheduleSnapshot === scheduleFingerprint(getGames())
		if (sameResults && left.length) expect(trend[trend.length - 1].oppRating).toBeCloseTo(lv.remaining.oppRating as number, 1)
	})
})

describe("first-round pick ownership", () => {
	const picks = getDraftPicks()
	const abbrs = new Set(TEAMS.map((t) => t.abbr))

	it("names real teams, moves each pick at most once, and keeps 32 picks in the league", () => {
		const from = picks.moved.map((m) => m.from)
		expect(new Set(from).size).toBe(from.length)
		for (const m of picks.moved) {
			expect(abbrs.has(m.from), m.from).toBe(true)
			expect(abbrs.has(m.to), m.to).toBe(true)
			if (m.either) expect(picks.conditions[m.either]).toBeDefined()
		}
		const all = TEAMS.map((t) => t.abbr).map((t) => pickHolding(t, picks))
		const firm = all.reduce((a, h) => a + h.controls.firm, 0)
		const possible = all.reduce((a, h) => a + h.controls.possible, 0)
		expect(firm).toBe(32)
		expect(possible).toBe(0)
		expect(picks.sources.length).toBeGreaterThan(0)
		expect(Date.parse(picks.checked)).toBeGreaterThanOrEqual(Date.parse(picks.asOf))
	})

	it("separates the slot a team earns from who uses it", () => {
		expect(pickHolding("LV", picks).own).toEqual({ status: "keeps" })
		expect(pickHolding("IND", picks).own).toEqual({ status: "traded", to: "NYJ" })
		expect(pickHolding("NYJ", picks).extra).toEqual(["IND"])
		expect(pickHolding("NYJ", picks).controls).toEqual({ firm: 3, possible: 0 })
		expect(pickHolding("DAL", picks).own.status).toBe("conditional")
		expect(pickHolding("GB", picks).own.status).toBe("conditional")
		expect(pickHolding("GB", picks).controls.firm).toBe(0)
		expect(pickHolding("DAL", picks).controls.firm).toBe(1)
	})
})

describe("availability context", () => {
	it("lists a team's missing regulars biggest role first, each on a side of the ball, and never as a forecast input", () => {
		const a = getAvailability()
		expect(a).not.toBeNull()
		expect(a!.note).toMatch(/context only/i)
		const lv = teamAbsences(a, "LV")
		for (let i = 1; i < lv.length; i++) expect(lv[i].share).toBeLessThanOrEqual(lv[i - 1].share)
		for (const p of lv) {
			expect(["offense", "defense", "special"]).toContain(p.side)
			if (p.back) expect(p.back.next).toBeLessThanOrEqual(p.back.within3 + 1e-9)
		}
		expect(getRooting()!.contract.availabilitySnapshot).toBeNull()
	})
})
