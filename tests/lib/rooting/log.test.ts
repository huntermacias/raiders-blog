// The forecast log only ever grows, and never rewrites what it already holds.

import { describe, expect, it } from "vitest"

import { getRooting } from "@/lib/rooting/data"
import { LOG_VERSION, appendForecast, entryOf } from "@/lib/rooting/log"
import { GOALS, type RootingData } from "@/lib/rooting/types"

const data = getRooting() as RootingData

describe("the forecast log", () => {
	it("records the published odds for every team and goal with what they were made from", () => {
		const e = entryOf(data)
		expect(e.p).toEqual(data.baseline)
		expect(e.p).toHaveLength(e.teams.length * GOALS.length)
		expect(e.key).toBe(data.resultsKey)
		expect(e.modelFitted).toBe(data.model.fitted)
	})

	it("adds a new guide at the end and leaves earlier entries exactly as they were", () => {
		const first = appendForecast(null, data)
		expect(first).toEqual({ version: LOG_VERSION, entries: [entryOf(data)] })
		const frozen = JSON.stringify(first.entries[0])
		const later = { ...data, resultsKey: "another", generatedAt: "2099-01-01T00:00:00Z", baseline: data.baseline.map(() => 1) }
		const second = appendForecast(first, later)
		expect(second.entries).toHaveLength(2)
		expect(JSON.stringify(second.entries[0])).toBe(frozen)
		expect(second.entries[1].at).toBe("2099-01-01T00:00:00Z")
	})

	it("does not record the same guide twice", () => {
		const once = appendForecast(null, data)
		expect(appendForecast(once, { ...data, generatedAt: "2099-01-01T00:00:00Z" }).entries).toHaveLength(1)
	})

	it("starts again from an unreadable or foreign log instead of trusting it", () => {
		expect(appendForecast({ version: 99, entries: [] }, data).entries).toHaveLength(1)
		expect(appendForecast(undefined, data).entries).toHaveLength(1)
	})
})
