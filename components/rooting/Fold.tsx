"use client"

import { useEffect, useRef } from "react"

/**
 * A section that is open on a wide screen and folded on a phone, where the page would otherwise be a very long scroll. It is
 * sent open, so nothing is hidden from a reader without script or from a search engine; on a narrow screen it folds once the
 * page has loaded. A link to something inside it opens it (the browser does that for a folded section).
 */
export default function Fold({ title, note, children, openFrom = 1024 }: { title: React.ReactNode; note?: React.ReactNode; children: React.ReactNode; openFrom?: number }) {
	const ref = useRef<HTMLDetailsElement>(null)
	useEffect(() => {
		const el = ref.current
		if (el && window.innerWidth < openFrom && !el.querySelector(":target") && !el.matches(":target")) el.open = false
	}, [openFrom])
	return (
		<details ref={ref} open className="group border-t border-lab-line first:border-t-0">
			<summary className="flex cursor-pointer list-none items-baseline justify-between gap-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lab-ink [&::-webkit-details-marker]:hidden">
				<span>
					<span className="font-serif text-lg font-bold">{title}</span>
					{note ? <span className="ml-2 text-sm text-lab-muted">{note}</span> : null}
				</span>
				<span className="text-sm text-lab-muted group-open:hidden">Show</span>
				<span className="hidden text-sm text-lab-muted group-open:inline">Hide</span>
			</summary>
			<div className="pb-4 pt-1">{children}</div>
		</details>
	)
}
