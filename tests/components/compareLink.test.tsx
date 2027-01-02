// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }) }))

import CompareLink from "../../components/lab/players/CompareLink"

const FULL = "/lab/players/compare?a=x&b=y"
const link = () => screen.getByRole("link")

beforeEach(() => push.mockClear())
afterEach(cleanup)

describe("a link to a comparison", () => {
	it("does not print the address in the page a crawler reads", () => {
		const html = renderToString(<CompareLink query="a=x&b=y">Compare</CompareLink>)
		expect(html).toContain('href="/lab/players/compare"')
		expect(html).not.toContain("a=x")
	})

	it.each(["pointerEnter", "pointerDown", "touchStart", "focus"] as const)("has the full address after %s, so a new tab and copy link work", (kind) => {
		render(<CompareLink query="a=x&b=y">Compare</CompareLink>)
		expect(link().getAttribute("href")).toBe("/lab/players/compare")
		fireEvent[kind](link())
		expect(link().getAttribute("href")).toBe(FULL)
	})

	it("opens the comparison on a plain click even if nothing came before it, and runs the caller's handler", () => {
		const hit = vi.fn()
		render(<CompareLink query="a=x&b=y" onClick={hit}>Compare</CompareLink>)
		fireEvent.click(link())
		expect(hit).toHaveBeenCalledTimes(1)
		expect(push).toHaveBeenCalledTimes(1)
		expect(push).toHaveBeenCalledWith(FULL)
	})

	it("leaves a modified click to the browser", () => {
		render(<CompareLink query="a=x&b=y">Compare</CompareLink>)
		const e = createEvent.click(link(), { ctrlKey: true })
		fireEvent(link(), e)
		expect(push).not.toHaveBeenCalled()
	})
})

describe("the source", () => {
	const root = resolve(__dirname, "../..")
	const files = (dir: string): string[] => readdirSync(join(root, dir)).flatMap((n) => (statSync(join(root, dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx$/.test(n) ? [join(dir, n)] : []))

	it("never puts a comparison's address in an ordinary link", () => {
		const bad = [...files("app"), ...files("components")].filter((f) => /href=\{?["'`]\/lab\/players\/compare\?|href=\{compare(Url|Href)\(/.test(readFileSync(join(root, f), "utf8")))
		expect(bad).toEqual([])
	})
})
