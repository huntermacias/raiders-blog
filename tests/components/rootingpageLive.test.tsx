// @vitest-environment jsdom
// The Rooting Guide page on the results the site has right now. The other page tests use a fixed point in the season; this one only
// asks that every team and goal renders, whatever state the real season is in (out, clinched, or over).
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("../../lib/sanity.client", () => ({ readClient: { fetch: vi.fn(async () => null) }, client: { fetch: vi.fn() } }))
vi.mock("../../lib/live/service", () => ({ getScoreboard: vi.fn(async () => ({ value: [] })) }))

import RootingGuidePage from "../../app/(user)/lab/rooting-guide/page"
import { NFL_LEAGUE } from "../../lib/playoffs/season"
import { GOALS } from "../../lib/rooting/types"

afterEach(cleanup)

it("renders every team and goal on the current data", async () => {
	for (const team of NFL_LEAGUE.teams.map((t) => t.id)) {
		for (const goal of GOALS) {
			const { unmount } = render(await RootingGuidePage({ searchParams: Promise.resolve({ team, goal }) }))
			expect(screen.getByRole("heading", { level: 1, name: "Sunday Rooting Guide" })).toBeTruthy()
			unmount()
		}
	}
}, 60_000)
