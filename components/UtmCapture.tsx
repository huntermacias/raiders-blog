"use client"

import { useEffect } from "react"

import { HUMAN_COOKIE, HUMAN_COOKIE_DAYS, humanCookieValue } from "@/lib/og/guard"
import { captureUtm } from "@/lib/utm"

const SIGNS = ["pointerdown", "pointermove", "touchstart", "keydown", "wheel"] as const

/**
 * Mounted once in the root layout. On a visitor's landing it remembers the UTM
 * tags in the URL (first touch, 30 days) so a later newsletter or league
 * sign-up can say which campaign brought them. On the first sign of a person (a tap, a key, the pointer moving) it also leaves a week-long
 * cookie, which is what lets a reader's click on a player comparison go straight to the page (see lib/og/guard.ts). Loading the page is not enough:
 * crawlers that run JavaScript do that too. Renders nothing.
 */
export default function UtmCapture() {
	useEffect(() => {
		captureUtm(window.location.search)
		let rest: [number, number] | null = null
		const mark = (e: Event) => {
			if (!e.isTrusted) return
			if (e.type === "pointermove") {
				// Chrome sends one of these by itself when a page appears under a resting pointer, so wait for the pointer to be somewhere else.
				const { clientX: x, clientY: y } = e as PointerEvent
				if (!rest) {
					rest = [x, y]
					return
				}
				if (Math.abs(x - rest[0]) + Math.abs(y - rest[1]) < 4) return
			}
			stop()
			try {
				document.cookie = `${HUMAN_COOKIE}=${humanCookieValue()};path=/;max-age=${HUMAN_COOKIE_DAYS * 86400};samesite=lax${window.location.protocol === "https:" ? ";secure" : ""}`
			} catch {
				// cookies off: the comparison page asks again, and says so if it still cannot
			}
		}
		// Capture phase, and pointerdown comes before click, so the cookie is there by the time a link is followed.
		const stop = () => SIGNS.forEach((k) => window.removeEventListener(k, mark, true))
		SIGNS.forEach((k) => window.addEventListener(k, mark, true))
		return stop
	}, [])
	return null
}
