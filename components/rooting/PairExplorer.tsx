"use client"

import { useEffect, useId, useState } from "react"

import Link from "@/components/SiteLink"
import { pctText } from "@/lib/rooting/guide"

// Two games at once. The reader picks a pair of games; the grid shows the team's chance at its goal under each of the four joint
// results and how often each happens. Every number was stored by the build (see lib/rooting/guide.ts, combosFor): nothing is
// worked out in the browser, and nothing is fetched. The chosen pair goes in the address after "#pair=", so a link to it opens on
// the same pair (a fragment never reaches the server, so it adds no page to crawl).

export type PairCell = { p: number; share: number; enough: boolean; href: string }
export type PairView = {
	id: string
	label: string
	/** Row and column headings: what happens in each game. */
	a: [string, string]
	b: [string, string]
	/** Cells in the order [a0 & b0, a0 & b1, a1 & b0, a1 & b1]. */
	cells: [PairCell, PairCell, PairCell, PairCell]
}

export default function PairExplorer({ pairs, start, baseline, goalPhrase }: { pairs: PairView[]; start: number; baseline: number; goalPhrase: string }) {
	const [at, setAt] = useState(Math.min(Math.max(start, 0), pairs.length - 1))
	const [copied, setCopied] = useState(false)
	const id = useId()
	const pair = pairs[at]

	// Open on the pair named in the address, if there is one.
	useEffect(() => {
		const m = /^#pair=(.+)$/.exec(window.location.hash)
		if (!m) return
		const i = pairs.findIndex((p) => p.id === decodeURIComponent(m[1]))
		if (i >= 0) {
			setAt(i)
			document.getElementById("scenarios")?.scrollIntoView()
		}
	}, [pairs])

	const choose = (i: number) => {
		setAt(i)
		setCopied(false)
		window.history.replaceState(null, "", `#pair=${encodeURIComponent(pairs[i].id)}`)
	}
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}${window.location.search}#pair=${encodeURIComponent(pairs[at].id)}`)
			setCopied(true)
		} catch {
			setCopied(false)
		}
	}
	if (!pair) return null
	const usable = pair.cells.filter((c) => c.enough)
	const top = Math.max(...usable.map((c) => c.p), baseline, 0.0001)
	const best = usable.reduce<PairCell | null>((a, c) => (!a || c.p > a.p ? c : a), null)
	return (
		<div>
			<label htmlFor={id} className="block text-sm font-semibold">
				Pair of games <span className="font-normal text-lab-muted">({at + 1} of {pairs.length}, biggest first)</span>
			</label>
			<div className="mt-1 flex max-w-2xl flex-wrap items-center gap-2">
			<select id={id} value={at} onChange={(e) => choose(Number(e.target.value))} className="min-h-[44px] min-w-0 flex-1 border border-lab-line-strong bg-lab-page px-3 py-2 text-sm text-lab-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lab-ink">
				{pairs.map((p, i) => (
					<option key={p.id} value={i}>
						{p.label}
					</option>
				))}
			</select>
			<button type="button" onClick={copy} className="min-h-[44px] border border-lab-line-strong px-3 text-sm hover:border-lab-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lab-ink">
				{copied ? "Link copied" : "Copy link"}
			</button>
			</div>
			<p className="sr-only" aria-live="polite">
				{copied ? "Link to this pair copied." : ""}
			</p>

			<table className="mt-4 w-full max-w-2xl table-fixed border-collapse text-sm" aria-live="polite">
				<caption className="sr-only">Chance to {goalPhrase} under each pair of results</caption>
				<thead>
					<tr>
						<td className="w-[30%]" />
						{pair.b.map((h) => (
							<th key={h} scope="col" className="border-b-2 border-lab-ink px-2 pb-2 text-left align-bottom text-sm font-semibold leading-snug">
								{h}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{[0, 1].map((r) => (
						<tr key={r}>
							<th scope="row" className="border-b border-lab-line py-3 pr-3 text-left align-top text-sm font-semibold leading-snug">
								{pair.a[r]}
							</th>
							{[0, 1].map((c) => {
								const cell = pair.cells[r * 2 + c]
								const shade = cell.enough ? 0.05 + 0.2 * (cell.p / top) : 0
								return (
									<td key={c} className={`relative border-b border-l border-lab-line p-0 align-top ${cell === best ? "outline outline-2 -outline-offset-2 outline-lab-ink" : ""}`}>
										<span className="absolute inset-0 bg-lab-ink" style={{ opacity: shade }} aria-hidden="true" />
										<span className="relative block px-2.5 py-3">
											{cell.enough ? (
												<>
													<span className="block font-serif text-2xl font-bold leading-none tabular-nums sm:text-3xl">{pctText(cell.p)}</span>
													<span className="mt-1 block text-xs text-lab-soft">happens {pctText(cell.share)} of the time</span>
													{cell === best ? <span className="mt-1 block text-xs font-semibold">Best of the four</span> : null}
													<Link href={cell.href} aria-label={`Play it out: ${pair.a[r]} and ${pair.b[c]}`} className="mt-2 inline-block text-xs underline underline-offset-4">
														Play it out
													</Link>
												</>
											) : (
												<span className="block text-xs text-lab-muted">Too rare to measure ({pctText(cell.share)} of the time)</span>
											)}
										</span>
									</td>
								)
							})}
						</tr>
					))}
				</tbody>
			</table>
			<p className="m-0 mt-3 max-w-2xl text-xs leading-relaxed text-lab-muted">
				Now {pctText(baseline)}. Each cell counts only the played-out seasons where both results happened; darker is a higher chance. &ldquo;Play it out&rdquo; sets both results by hand in the Playoff Machine, which learns nothing about the teams from them, so
				its number can differ a little.
			</p>
		</div>
	)
}
