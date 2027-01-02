"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import Link from "@/components/SiteLink"

const TOOL = "/lab/players/compare"

/**
 * A link to one comparison that does not publish its address. Any two of 1,500 players can be compared, over several seasons and stretches, so plain links hand a
 * crawler millions of addresses to walk, and in December 2026 that is what they did. The HTML therefore says only /lab/players/compare. The full address is put
 * in the moment someone points at, touches or tabs to the link, so a click, "open in new tab" and "copy link" all behave like any other link.
 * Pass the query alone ("a=...&b=..."), never a whole address: props are written into the page's HTML too.
 */
export default function CompareLink({
	query,
	scroll = true,
	onClick,
	...props
}: Omit<React.ComponentProps<typeof Link>, "href" | "prefetch" | "replace" | "target" | "rel"> & { query: string; scroll?: boolean }) {
	const router = useRouter()
	const [near, setNear] = React.useState(false)
	const arm = () => setNear(true)
	const to = `${TOOL}?${query}`
	return (
		<Link
			{...props}
			href={near ? to : TOOL}
			scroll={scroll}
			onPointerEnter={arm}
			onPointerDown={arm}
			onTouchStart={arm}
			onFocus={arm}
			onClick={(e) => {
				onClick?.(e)
				if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
				e.preventDefault()
				if (scroll) router.push(to)
				else router.push(to, { scroll: false })
			}}
		/>
	)
}
