"use client"

import { useEffect, useRef, useState } from "react"

/**
 * The page's own contents line. It sticks under the site header while the page scrolls and marks the section being read, so on a
 * phone a reader can jump between "who to root for" and the evidence without a long scroll back up. Plain anchor links: no request,
 * no change to the address beyond the fragment, and it works without script (only the marking and the stickiness need it).
 */
export default function SectionNav({ items }: { items: [string, string][] }) {
	const [active, setActive] = useState(items[0]?.[0] ?? "")
	const [top, setTop] = useState(0)
	const list = useRef<HTMLUListElement>(null)

	useEffect(() => {
		const header = document.querySelector("header")
		// The site header sticks at the top, so this sticks just under it: its height, not where it sits on load.
		const measure = () => setTop(header ? header.offsetHeight : 0)
		measure()
		window.addEventListener("resize", measure)
		const ids = items.map(([href]) => href.slice(1))
		const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e)
		// Older browsers (and test environments) have no IntersectionObserver: the links still work, only the marking is skipped.
		if (typeof IntersectionObserver === "undefined") return () => window.removeEventListener("resize", measure)
		const seen = new Map<string, number>()
		const io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Infinity)
				// The section whose top is nearest above the reading line wins; failing that, the first one in view.
				const line = window.innerHeight * 0.3
				let best = ""
				let bestTop = -Infinity
				for (const el of els) {
					const t = el.getBoundingClientRect().top
					if (t <= line && t > bestTop) {
						best = el.id
						bestTop = t
					}
				}
				if (best) setActive(`#${best}`)
			},
			{ rootMargin: "0px 0px -60% 0px", threshold: [0, 1] },
		)
		els.forEach((el) => io.observe(el))
		return () => {
			io.disconnect()
			window.removeEventListener("resize", measure)
		}
	}, [items])

	// Keep the marked link in view inside the scrolling list on a phone.
	useEffect(() => {
		const a = list.current?.querySelector<HTMLAnchorElement>(`a[href="${active}"]`)
		const ul = list.current
		if (!a || !ul || typeof ul.scrollTo !== "function") return
		const left = a.offsetLeft - 16
		const right = a.offsetLeft + a.offsetWidth + 16
		if (left < ul.scrollLeft) ul.scrollTo({ left, behavior: "smooth" })
		else if (right > ul.scrollLeft + ul.clientWidth) ul.scrollTo({ left: right - ul.clientWidth, behavior: "smooth" })
	}, [active])

	return (
		<nav aria-label="On this page" className="sticky z-30 border-y border-lab-line bg-lab-page/95 backdrop-blur supports-[backdrop-filter]:bg-lab-page/85" style={{ top }}>
			<div className="container">
				<ul ref={list} className="m-0 -mx-1 flex list-none gap-x-1 overflow-x-auto p-0 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
					{items.map(([href, label]) => {
						const on = href === active
						return (
							<li key={href} className="shrink-0">
								<a
									href={href}
									aria-current={on ? "location" : undefined}
									className={`relative inline-flex min-h-[44px] items-center px-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lab-ink ${on ? "font-semibold text-lab-ink" : "text-lab-muted hover:text-lab-ink"}`}
								>
									{label}
									<span aria-hidden="true" className={`absolute inset-x-2 bottom-0 h-0.5 ${on ? "bg-lab-ink" : "bg-transparent"}`} />
								</a>
							</li>
						)
					})}
				</ul>
			</div>
		</nav>
	)
}
