"use client"

import { useEffect, useId, useState } from "react"

/** Below this width the section starts folded; at and above it the section is always open and has no toggle. */
type From = "sm" | "md" | "lg" | "xl"

// Written out in full so Tailwind sees every class.
const SHOW: Record<From, string> = { sm: "sm:block", md: "md:block", lg: "lg:block", xl: "xl:block" }
const HIDE_TOGGLE: Record<From, string> = { sm: "sm:hidden", md: "md:hidden", lg: "lg:hidden", xl: "xl:hidden" }
const SHOW_TITLE: Record<From, string> = { sm: "sm:flex", md: "md:flex", lg: "lg:flex", xl: "xl:flex" }

/**
 * A section that is open on a wide screen and folded on a narrow one. Which one is decided by CSS, so the page is sent and drawn the
 * same way at every width: nothing moves once the script loads, and the content is in the page for readers without script and for
 * search engines. On a narrow screen a button opens it; a link to the section, or to anything inside it, opens it too.
 */
export default function Fold({ id, title, note, children, from = "lg", bare = false }: { id?: string; title: React.ReactNode; note?: React.ReactNode; children: React.ReactNode; from?: From; /** No heading on a wide screen, where the content simply follows what came before. */ bare?: boolean }) {
	const [open, setOpen] = useState(false)
	const auto = useId()
	const panel = `${id ?? auto}-panel`

	useEffect(() => {
		const check = () => {
			const hash = decodeURIComponent(window.location.hash.slice(1))
			if (!hash) return
			const el = document.getElementById(panel)
			const target = document.getElementById(hash)
			if (el && target && (el === target || el.contains(target) || target.contains(el))) setOpen(true)
		}
		check()
		window.addEventListener("hashchange", check)
		return () => window.removeEventListener("hashchange", check)
	}, [panel])

	const heading = (
		<>
			<span className="font-serif text-lg font-bold leading-tight">{title}</span>
			{note ? <span className="text-sm text-lab-muted">{note}</span> : null}
		</>
	)
	return (
		<div id={id} className={`scroll-mt-32 lg:scroll-mt-40 ${bare ? "" : "border-t border-lab-line first:border-t-0"}`}>
			<button
				type="button"
				aria-expanded={open}
				aria-controls={panel}
				onClick={() => setOpen((v) => !v)}
				className={`flex min-h-[48px] w-full items-center justify-between gap-4 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lab-ink ${HIDE_TOGGLE[from]}`}
			>
				<span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">{heading}</span>
				<span aria-hidden="true" className={`grid h-7 w-7 shrink-0 place-items-center border border-lab-line-strong text-base leading-none transition-transform ${open ? "rotate-45" : ""}`}>
					+
				</span>
			</button>
			{bare ? null : <div className={`hidden flex-wrap items-baseline gap-x-2 gap-y-0.5 pb-1 pt-4 ${SHOW_TITLE[from]}`}>{heading}</div>}
			<div id={panel} className={`${open ? "block" : "hidden"} ${SHOW[from]} ${bare ? "" : "pb-5 pt-1"}`}>
				{children}
			</div>
		</div>
	)
}
