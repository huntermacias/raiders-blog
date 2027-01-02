// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import UtmCapture from "../../components/UtmCapture"
import { humanCookieOk } from "../../lib/og/guard"

beforeEach(() => {
	vi.spyOn(window, "addEventListener")
})
afterEach(() => {
	vi.restoreAllMocks()
	cleanup()
	document.cookie = "rr_h=; max-age=0; path=/"
})

// jsdom marks every dispatched event untrusted, as a browser does for a script's, and the flag cannot be overridden, so a real one is stood in for by
// calling the page's own listener with it.
const trusted = (type: string, x = 0) => {
	const call = vi.mocked(window.addEventListener).mock.calls.find(([k]) => k === type)
	;(call![1] as (e: unknown) => void)({ type, isTrusted: true, clientX: x, clientY: 0 })
}

describe("the cookie that lets a reader's comparison links skip the check", () => {
	it("is not left by loading a page, which a crawler that runs JavaScript does too, or by an event a script made up", () => {
		render(<UtmCapture />)
		expect(document.cookie).not.toContain("rr_h=")
		window.dispatchEvent(new Event("pointerdown"))
		expect(document.cookie).not.toContain("rr_h=")
	})

	it("is left by the first tap, key or pointer movement, and is one the middleware accepts", () => {
		for (const type of ["pointerdown", "pointermove", "touchstart", "keydown", "wheel"]) {
			document.cookie = "rr_h=; max-age=0; path=/"
			vi.mocked(window.addEventListener).mockClear()
			const { unmount } = render(<UtmCapture />)
			trusted(type)
			if (type === "pointermove") {
				// The one a browser sends by itself when the page appears: not a person.
				trusted(type)
				expect(document.cookie).not.toContain("rr_h=")
				trusted(type, 40)
			}
			const m = document.cookie.match(/rr_h=(\d+)/)
			expect(m, type).toBeTruthy()
			expect(humanCookieOk(m![1])).toBe(true)
			unmount()
		}
	})
})
