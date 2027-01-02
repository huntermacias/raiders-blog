import { NextResponse, type NextRequest } from "next/server"

import { HUMAN_COOKIE, checkCompare, checkLab, checkOg, isConfiguredCompare, type Verdict } from "./lib/og/guard"
import { proofPage } from "./lib/og/proofPage"

// Runs on the Edge in front of the share-card renderer and the Player Lab (see lib/og/guard.ts). Every other request on the site skips it.
// It reads the user agent, one request header and one cookie; it never touches the data files.
export function middleware(req: NextRequest) {
	const { pathname, search } = req.nextUrl
	if (pathname === "/lab/players/compare/view" || pathname === "/lab/players/compare/preview") {
		// Where this file sends a comparison once it is let through. Nobody has a link to either, and asking for one by name would skip the check below.
		const url = req.nextUrl.clone()
		url.pathname = "/lab/players/compare"
		return NextResponse.redirect(url, 308)
	}
	const ua = req.headers.get("user-agent")
	const verdict: Verdict =
		pathname === "/api/og"
			? checkOg(search, ua, req.headers.get("sec-fetch-mode"))
			: (() => {
					// Anything under /lab must first look like a reader, a search engine or a link preview; the comparison tool is stricter still.
					const lab = checkLab(ua, req.headers.get("sec-fetch-mode"))
					if (lab.action !== "allow") return lab
					return pathname === "/lab/players/compare" ? checkCompare(search, ua, req.cookies.get(HUMAN_COOKIE)?.value) : lab
				})()

	if (verdict.action === "deny") {
		return new NextResponse(verdict.status === 414 ? "Request too long" : "Automated access to this page is not allowed. Use the public site.", {
			status: verdict.status,
			headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
		})
	}
	if (verdict.action === "default-image") {
		// Not a card anyone could have a link to, or a script asking for one: the same picture the card route falls back to, served as a file.
		const res = NextResponse.rewrite(new URL("/og-default-v2.png", req.url))
		res.headers.set("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
		return res
	}
	if (verdict.action === "preview") {
		// A link-preview bot reads the tags in the head and nothing else: the comparison's own title, description and card, in a page with no body to render.
		const url = req.nextUrl.clone()
		url.pathname = "/lab/players/compare/preview"
		return NextResponse.rewrite(url)
	}
	if (verdict.action === "proof") {
		// A reader cannot be told from a crawler by the request alone: ask for a tap, from the edge, so no function runs for a client that never gives one.
		return new NextResponse(proofPage(search), {
			status: 200,
			headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
		})
	}
	if (pathname === "/lab/players/compare" && isConfiguredCompare(search)) {
		// The bare tool is a file; only a comparison someone asked for is rendered.
		const url = req.nextUrl.clone()
		url.pathname = "/lab/players/compare/view"
		return NextResponse.rewrite(url)
	}
	return NextResponse.next()
}

export const config = { matcher: ["/api/og", "/lab", "/lab/:path*"] }
