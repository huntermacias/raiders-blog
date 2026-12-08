"use client"

import { useId, useState } from "react"

import Link from "@/components/SiteLink"
import { TeamBadge } from "@/components/rooting/parts"
import { pctText } from "@/lib/rooting/guide"
import { guidePath } from "@/lib/rooting/share"
import { EXTRAS, type Extra, type Scope, type TableRow, extraText, rowsFor } from "@/lib/rooting/table"
import type { Goal } from "@/lib/rooting/types"

type Props = {
	rows: TableRow[]
	team: string
	goal: Goal
	goalShort: string
	week: number | null
	color: string
	/** The forecast's cutoff in words ("Thu, Dec 3"), so the table says which results its records include. */
	asOf?: string | null
}

const SCOPES: { key: Scope; label: string }[] = [
	{ key: "division", label: "Division" },
	{ key: "conference", label: "Conference" },
	{ key: "league", label: "League" },
]

/**
 * The table beside the games on a wide screen: where the followed team sits in its division, its conference or the league, each team's
 * chance at the chosen goal, and one more number from the Lab to compare them on. Tabs and the column choice are plain buttons, nothing
 * is fetched, and every team in it links to its own guide. On a phone it sits in a folded section under the list.
 */
export default function StandingsPanel({ rows, team, goal, goalShort, week, color, asOf }: Props) {
	const [scope, setScope] = useState<Scope>("conference")
	const [extra, setExtra] = useState<Extra>("wins")
	const id = useId()
	const shown = rowsFor(rows, team, scope)
	const extraInfo = EXTRAS.find((e) => e.key === extra) ?? EXTRAS[0]
	const rankKey = scope === "division" ? "divRank" : scope === "conference" ? "confRank" : "leagueRank"
	const me = rows.find((r) => r.team === team)

	const moveTab = (e: React.KeyboardEvent, i: number) => {
		if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
		e.preventDefault()
		const next = SCOPES[(i + (e.key === "ArrowRight" ? 1 : SCOPES.length - 1)) % SCOPES.length]
		setScope(next.key)
		document.getElementById(`${id}-tab-${next.key}`)?.focus()
	}

	return (
		<aside aria-labelledby={`${id}-h`} className="self-start xl:sticky xl:top-40">
			<div>
				<h3 id={`${id}-h`} className="sr-only">
					The race{week ? `, Week ${week}` : ""}
				</h3>
				<p className="m-0 text-xs text-lab-muted">Records as of the forecast{asOf ? `, ${asOf}` : ""}. {goalShort} is the model&rsquo;s chance.</p>
				<div role="tablist" aria-label="Which teams to compare" className="mt-2 grid grid-cols-3 border-b border-lab-line-strong">
					{SCOPES.map((s, i) => {
						const on = s.key === scope
						return (
							<button
								key={s.key}
								id={`${id}-tab-${s.key}`}
								role="tab"
								type="button"
								aria-selected={on}
								aria-controls={`${id}-panel`}
								tabIndex={on ? 0 : -1}
								onClick={() => setScope(s.key)}
								onKeyDown={(e) => moveTab(e, i)}
								className={`-mb-px min-h-[40px] border-b-2 px-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lab-ink ${on ? "border-lab-ink font-semibold text-lab-ink" : "border-transparent text-lab-muted hover:text-lab-ink"}`}
							>
								{s.label}
							</button>
						)
					})}
				</div>
			</div>

			<div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${scope}`}>
				<table className="w-full border-collapse text-sm">
					<caption className="sr-only">
						{scope === "division" ? `${me?.division ?? "Division"}` : scope === "conference" ? `${me?.conference ?? ""} standings` : "League standings"}, with each team&rsquo;s chance to {goalShort.toLowerCase()} and {extraInfo.label.toLowerCase()}
					</caption>
					<thead>
						<tr className="text-left text-xs text-lab-muted">
							<th scope="col" className="w-7 py-2 font-normal">
								<span className="sr-only">Rank</span>
								<span aria-hidden="true">#</span>
							</th>
							<th scope="col" className="py-2 font-normal">
								Team
							</th>
							<th scope="col" className="py-2 text-right font-normal">
								W-L
							</th>
							<th scope="col" className="py-2 pl-3 text-right font-normal">
								{goalShort}
							</th>
							<th scope="col" className="py-2 pl-3 text-right font-normal">
								<span className="sr-only">{extraInfo.label}</span>
								<span aria-hidden="true">{extraInfo.label === "Projected wins" ? "Proj. W" : extraInfo.label === "Point diff" ? "Diff" : extraInfo.label === "Offense" ? "Off." : "Def."}</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{shown.map((r, i) => {
							const mine = r.team === team
							const cut = scope === "conference" && r.confRank === 7
							return (
								<tr key={r.team} className={`${mine ? "bg-lab-tint" : ""} ${cut ? "border-b-2 border-dashed border-lab-line-strong" : "border-b border-lab-line"}`} style={mine ? { boxShadow: `inset 4px 0 0 ${color}` } : undefined}>
									<td className="py-1.5 align-middle text-xs tabular-nums text-lab-muted">{r[rankKey]}</td>
									<td className="py-1 align-middle">
										<Link href={guidePath({ team: r.team, goal })} scroll={false} aria-current={mine ? "true" : undefined} className={`flex min-h-[32px] items-center gap-2 text-lab-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-lab-ink ${mine ? "font-semibold" : ""}`}>
											<TeamBadge abbr={r.team} size={22} />
											<span className="min-w-0 leading-tight">
												{r.nick}
												{scope === "conference" && r.seed ? <span className="ml-1 text-[11px] tabular-nums text-lab-muted"> {r.seed} seed</span> : null}
												{scope === "division" && r.divRank === 1 ? <span className="ml-1.5 text-[11px] text-lab-muted">leads</span> : null}
												{scope === "league" ? <span className="ml-1.5 text-[11px] text-lab-muted">{r.conference}</span> : null}
											</span>
										</Link>
									</td>
									<td className="py-1.5 text-right align-middle text-xs tabular-nums text-lab-soft">{r.record}</td>
									<td className="py-1.5 pl-3 text-right align-middle">
										<span className={`tabular-nums ${mine ? "font-bold" : "font-semibold"}`} title={r.oddsRange ? `${pctText(r.oddsRange[0])} to ${pctText(r.oddsRange[1])} if the model were refit` : undefined}>
											{pctText(r.odds)}
										</span>
										<span aria-hidden="true" className="mt-1 block h-[3px] w-full min-w-[44px] overflow-hidden bg-lab-line">
											<span className={`block h-full ${mine ? "" : "bg-lab-ink opacity-50"}`} style={{ width: `${Math.max(r.odds > 0 ? 3 : 0, Math.min(100, r.odds * 100))}%`, ...(mine ? { background: color } : {}) }} />
										</span>
									</td>
									<td className="py-1.5 pl-3 text-right align-middle text-xs tabular-nums text-lab-soft">{extraText(r, extra)}</td>
								</tr>
							)
						})}
					</tbody>
				</table>

				<div className="pt-3">
					<div role="group" aria-label="Number to compare on" className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs">
						<span className="mr-1 text-lab-muted">Last column:</span>
						{EXTRAS.map((e) => (
							<button
								key={e.key}
								type="button"
								aria-pressed={e.key === extra}
								onClick={() => setExtra(e.key)}
								title={e.hint}
								className={`min-h-[32px] px-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-lab-ink ${e.key === extra ? "font-semibold text-lab-ink underline decoration-2 underline-offset-4" : "text-lab-muted hover:text-lab-ink"}`}
							>
								{e.label}
							</button>
						))}
					</div>
					<p className="m-0 mt-1 text-xs leading-snug text-lab-muted">
						{extraInfo.hint}.{scope === "conference" ? " The dashed line is the playoff cut." : ""}
					</p>
				</div>
			</div>
		</aside>
	)
}
