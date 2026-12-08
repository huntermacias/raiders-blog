// The public methodology page: it must exist, be reachable, and only state numbers that come from the stored back-test results.

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { getModel } from "@/lib/ratings/data"
import { getValidation, productionReplay } from "@/lib/ratings/validation"

const root = join(__dirname, "..", "..")
const read = (p: string) => readFileSync(join(root, p), "utf8")

describe("the methodology page", () => {
	it("exists, is in the sitemap and is linked from the Rooting Guide", () => {
		expect(existsSync(join(root, "app/(user)/lab/methodology/page.tsx"))).toBe(true)
		expect(read("pages/sitemap.xml.tsx")).toContain("/lab/methodology")
		expect(read("app/(user)/lab/rooting-guide/page.tsx")).toContain("/lab/methodology")
	})

	it("gives every section a stable address", () => {
		const page = read("app/(user)/lab/methodology/page.tsx")
		for (const id of ["summary", "data", "game-probabilities", "simulation", "tiebreakers", "rooting-guide", "validation", "experiments", "limitations", "versions", "cite"]) {
			expect(page, id).toContain(`id="${id}"`)
			expect(page, id).toContain(`["${id}",`)
		}
	})
})

describe("the stored back-test results", () => {
	const v = getValidation()

	it("keep the three periods apart and in order", () => {
		expect(v.periods.training[1]).toBeLessThan(v.periods.validation[0])
		expect(v.periods.validation[1]).toBeLessThan(v.periods.test[0])
		expect(v.gameWeek.validation.seasons).toEqual(v.periods.validation)
		expect(v.gameWeek.test.seasons).toEqual(v.periods.test)
	})

	it("score a coin flip as a coin flip, and label every forecast that reads betting lines", () => {
		for (const split of ["validation", "test"] as const) {
			const coin = v.gameWeek[split].rows.find((r) => r.label === "A coin flip")
			expect(coin?.logLoss).toBeCloseTo(Math.log(2), 3)
			const spread = v.gameWeek[split].rows.find((r) => r.label === "The closing point spread")
			expect(spread?.kind).toBe("market")
			for (const r of v.gameWeek[split].rows) if (/spread|production/i.test(r.label)) expect(r.kind, r.label).toBe("market")
		}
	})

	it("never show an independent forecast beating the closing spread, so the page cannot imply the site out-forecasts the market", () => {
		for (const split of ["validation", "test"] as const) {
			const spread = v.gameWeek[split].rows.find((r) => r.label === "The closing point spread") as { logLoss: number }
			for (const r of v.gameWeek[split].rows.filter((x) => x.kind === "independent")) expect(r.logLoss, `${split}: ${r.label}`).toBeGreaterThan(spread.logLoss)
		}
	})

	it("have exactly one selected independent model and one production model per table", () => {
		for (const split of ["validation", "test", "live"] as const) expect(v.gameWeek[split].rows.filter((r) => r.selected)).toHaveLength(1)
		for (const split of ["validation", "test"] as const) expect(v.weeksAhead[split].rows.filter((r) => r.production)).toHaveLength(1)
	})

	it("include a season replay at the team-strength spread the site actually runs", () => {
		const run = productionReplay(v, getModel().sigma)
		expect(run).toBeDefined()
		for (const per of ["validation", "test"] as const) {
			const cal = run?.periods[per].calibration ?? []
			expect(cal.length).toBeGreaterThan(5)
			for (const b of cal) {
				expect(b.forecast).toBeGreaterThanOrEqual(b.lo - 1e-9)
				expect(b.forecast).toBeLessThanOrEqual(b.hi + 1e-9)
				expect(b.happened).toBeGreaterThanOrEqual(0)
				expect(b.happened).toBeLessThanOrEqual(1)
			}
		}
	})

	it("show sampling error falling with the square root of the number of simulated seasons", () => {
		for (const c of v.convergence) {
			expect(c.worstCase).toBeCloseTo(0.5 / Math.sqrt(c.sims), 4)
			expect(c.observed / c.theory).toBeGreaterThan(0.7)
			expect(c.observed / c.theory).toBeLessThan(1.3)
		}
	})
})
