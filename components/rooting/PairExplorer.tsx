"use client"

import { useId, useState } from "react"

import Link from "@/components/SiteLink"
import { pctText } from "@/lib/rooting/guide"

// Two games at once. The reader picks a pair of games; the grid shows the team's chance at its goal under each of the four joint
// results and how often each happens. Every number was stored by the build (see lib/rooting/guide.ts, combosFor): nothing is
// worked out in the browser, and nothing is fetched.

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
	const id = useId()
	const pair = pairs[at]
	if (!pair) return null
	const usable = pair.cells.filter((c) => c.enough)
	const top = Math.max(...usable.map((c) => c.p), baseline, 0.0001)
	const best = usable.reduce<PairCell | null>((a, c) => (!a || c.p > a.p ? c : a), null)
	return (
		<div>
			<label htmlFor={id} className="block text-sm font-semibold">
				Pair of games
			</label>
			<select id={id} value={at} onChange={(e) => setAt(Number(e.target.value))} className="mt-1 w-full max-w-xl border border-lab-line-strong bg-lab-page px-3 py-2.5 text-sm text-lab-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lab-ink">
				{pairs.map((p, i) => (
					<option key={p.id} value={i}>
						{p.label}
					</option>
				))}
			</select>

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
													<Link href={cell.href} className="mt-2 inline-block text-xs underline underline-offset-4">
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
				Now: {pctText(baseline)}. Each cell is counted from the played-out seasons where both results happened; darker means a higher chance. &ldquo;Play it out&rdquo; opens the Playoff Machine with both results set by hand, which
				answers a slightly different question (it does not learn anything about the teams from the results), so its number can differ a little.
			</p>
		</div>
	)
}
