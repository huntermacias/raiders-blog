"use client"

import { useId, useState } from "react"

import Link from "@/components/SiteLink"
import { trackRooting } from "@/lib/analytics"
import { teamByAbbr } from "@/lib/nfl"
import type { GameFacts } from "@/lib/rooting/facts"
import { IMPACT_LABEL, type Recommendation, pctText, pointsText } from "@/lib/rooting/guide"
import type { InPlay } from "@/lib/rooting/live"
import { TeamBadge } from "./parts"

type Props = {
	rec: Recommendation
	rank: number
	team: string
	color: string
	facts: GameFacts
	/** Where the bar ends: the same for every game on the list, so bars can be compared down the list. Defaults to the game's own best case. */
	scale?: number
	/** The score right now, when the game is under way. Its numbers are still the ones from before kickoff. */
	live?: InPlay | null
	/** The Playoff Machine with this game's helpful result set. */
	playHref?: string
}

const pc = (v: number, top: number) => `${Math.max(0, Math.min(100, (v / top) * 100)).toFixed(2)}%`

/**
 * One game on the list. Closed, it answers the three questions a fan has: who to root for, how much it is worth, and where that leaves
 * the team either way. Open, it shows every ending, the reason, and how sure the number is. The whole row is one button with a short
 * name, so a screen reader hears "Root for the Steelers…" and not every number on the row.
 */
export default function RootingGame({ rec, rank, team, color, facts, scale, live, playHref }: Props) {
	const [open, setOpen] = useState(false)
	const panel = useId()
	const away = teamByAbbr(rec.away)
	const home = teamByAbbr(rec.home)
	const rootFor = rec.rootFor as string
	const forInfo = teamByAbbr(rootFor)
	const against = rec.rootAgainst as string
	const againstNick = teamByAbbr(against).nick
	const best = rec.bestP as number
	const worst = rec.worstP as number
	const swing = Math.round(rec.spread * 100)
	const own = rec.yours
	const top = Math.max(scale ?? 0, best, rec.baseline, 0.0001)
	const model = rec.range ? `${Math.round(rec.range[0] * 100)} to ${Math.round(rec.range[1] * 100)}` : null
	const sampling = rec.se > 0 ? Math.max(1, Math.round(rec.se * 196)) : 0
	// For the followed team's own game, "root for the Raiders" says nothing; name the result instead.
	const call = own ? (rootFor === team ? `${forInfo.nick} beat the ${againstNick}` : `${forInfo.nick} beat the ${teamByAbbr(team).nick}`) : `Root for the ${forInfo.nick}`
	const name = `${call}. ${away.nick} at ${home.nick}, Week ${rec.week}. Worth ${swing} ${swing === 1 ? "point" : "points"}.`

	return (
		<li id={`game-${rec.gameId}`} className="scroll-mt-32 lg:scroll-mt-40 border-b border-lab-line">
			<div className="relative grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3.5 sm:grid-cols-[1.75rem_minmax(0,15rem)_minmax(0,1fr)_5.5rem] sm:gap-x-5">
				<button
					type="button"
					aria-expanded={open}
					aria-controls={panel}
					aria-label={name}
					onClick={() => {
						setOpen(!open)
						if (!open) trackRooting("rooting_game_expanded", { week: rec.week, rank })
					}}
					className="absolute inset-0 w-full cursor-pointer transition-colors hover:bg-lab-tint/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lab-ink"
				/>
				<span aria-hidden="true" className="pointer-events-none relative self-start pt-1 text-right text-sm tabular-nums text-lab-muted">
					{rank}
				</span>

				<span className="pointer-events-none relative flex min-w-0 items-center gap-2.5" aria-hidden="true">
					<TeamBadge abbr={rootFor} size={34} />
					<span className="min-w-0">
						<span className="block text-[11px] leading-tight text-lab-muted">{own ? `${teamByAbbr(team).nick} game` : "Root for"}</span>
						<span className="block truncate font-serif text-lg font-bold leading-tight sm:text-xl">{own ? (rootFor === team ? `Beat the ${againstNick}` : `Lose to the ${forInfo.nick}`) : forInfo.nick}</span>
						<span className="block text-xs leading-snug text-lab-soft">
							{away.nick} at {home.nick}
							<span className="text-lab-muted">, {facts.when ? facts.when.replace(/^[A-Za-z]{3}, /, "") : `Week ${rec.week}`}</span>
						</span>
					</span>
				</span>

				{/* Swing: on a phone it sits at the end of the first line; on a wider screen it is the last column. */}
				<span aria-hidden="true" className="pointer-events-none relative text-right sm:order-last">
					<span className="block font-serif text-2xl font-bold leading-none tabular-nums">
						{swing}
						<span className="ml-0.5 font-sans text-xs font-normal text-lab-muted">pts</span>
					</span>
					<span className={`mt-1 block text-[11px] ${rec.impact === "major" ? "font-semibold text-lab-ink" : "text-lab-muted"}`}>{IMPACT_LABEL[rec.impact]}</span>
				</span>

				<span aria-hidden="true" className="pointer-events-none relative col-span-3 col-start-1 pl-[2.25rem] sm:col-span-1 sm:col-start-auto sm:pl-0">
					{live ? (
						<span className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-xs">
							<span className="inline-flex items-center gap-1.5 font-semibold">
								<span className="inline-block h-1.5 w-1.5 rounded-full bg-lab-ink motion-safe:animate-pulse" />
								Live
							</span>
							<span className="tabular-nums">
								{live.away} {live.awayScore}, {live.home} {live.homeScore}
							</span>
							<span className="text-lab-muted">{live.detail}. Numbers are from before kickoff.</span>
						</span>
					) : null}
					<span className="relative block h-4">
						<span className="absolute inset-x-0 top-1/2 h-px bg-lab-line-strong" />
						<span className="absolute top-1/2 h-1.5 -translate-y-1/2" style={{ left: pc(worst, top), width: `calc(${pc(best, top)} - ${pc(worst, top)})`, background: color }} />
						<span className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-lab-ink" style={{ left: pc(rec.baseline, top) }} />
					</span>
					<span className="relative mt-0.5 block h-4 text-[11px] tabular-nums text-lab-muted">
						<span className="absolute -translate-x-full pr-1" style={{ left: pc(worst, top) }}>
							{pctText(worst)}
						</span>
						<span className="absolute pl-1 font-semibold text-lab-ink" style={{ left: pc(best, top) }}>
							{pctText(best)}
						</span>
					</span>
				</span>
			</div>

			{/* The details are built only when opened: a long list stays light, and the numbers in them are already on the row. */}
			<div id={panel} hidden={!open} className="pb-5 pl-[2.25rem] sm:pl-[3rem]">
				{open ? (
					<>
				<table className="w-full max-w-xl border-collapse text-sm">
					<caption className="sr-only">
						Chance to {facts.goalPhrase} after each ending of {away.nick} at {home.nick}
					</caption>
					<thead>
						<tr className="text-left text-xs text-lab-muted">
							<th scope="col" className="pb-1 font-normal">
								If
							</th>
							<th scope="col" className="pb-1 text-right font-normal">
								Likely
							</th>
							<th scope="col" className="pb-1 pl-4 text-right font-normal">
								Chance then
							</th>
							<th scope="col" className="pb-1 pl-3 text-right font-normal">
								From now
							</th>
						</tr>
					</thead>
					<tbody className="tabular-nums">
						<Outcome label={`the ${forInfo.nick} win (your best case)`} likely={rec.pBest} p={best} base={rec.baseline} strong />
						<Outcome label={`the ${againstNick} win`} likely={rec.pBest === null ? null : 1 - rec.pBest} p={worst} base={rec.baseline} />
						<Outcome label="it ends in a tie" likely={null} p={rec.pTie} base={rec.baseline} dim />
						<tr className="border-t border-lab-line text-lab-muted">
							<th scope="row" className="py-1.5 text-left font-normal">
								Where you stand now
							</th>
							<td />
							<td className="py-1.5 pl-4 text-right">{pctText(rec.baseline)}</td>
							<td />
						</tr>
					</tbody>
				</table>
				<p className="m-0 mt-3 max-w-2xl text-sm leading-relaxed text-lab-soft">{facts.why}</p>
				<p className="m-0 mt-2 max-w-2xl text-xs leading-relaxed text-lab-muted">
					{away.nick} {facts.awayRecord}, {home.nick} {facts.homeRecord}. The {rec.line ? "betting line" : "team ratings"} give the {home.nick} {pctText(rec.modelHome)} to win.
					{facts.context.length ? ` ${facts.context.join("; ")}.` : ""}{" "}
					{sampling ? `The swing is good to about ${sampling} ${sampling === 1 ? "point" : "points"} either way from the simulation.` : "Every ending was counted, so there is no simulation error."}{" "}
					{model ? `Refitting the model would put it between ${model} percentage points${rec.robust ? ", with the same team to root for every time." : "; in some refits the other team becomes the better result, so treat this as a close call."}` : ""}
				</p>
				{playHref ? (
					<Link href={playHref} className="mt-3 inline-block text-sm font-semibold underline underline-offset-4">
						Play it out with the {forInfo.nick} winning
					</Link>
				) : null}
					</>
				) : null}
			</div>
		</li>
	)
}

function Outcome({ label, likely, p, base, dim, strong }: { label: string; likely: number | null; p: number | null; base: number; dim?: boolean; strong?: boolean }) {
	return (
		<tr className={`border-t border-lab-line ${dim ? "text-lab-soft" : ""}`}>
			<th scope="row" className={`py-1.5 text-left ${strong ? "font-semibold" : "font-normal"}`}>
				If {label}
			</th>
			<td className="py-1.5 text-right text-lab-muted">{likely === null ? "" : pctText(likely)}</td>
			{p === null ? (
				<td colSpan={2} className="py-1.5 pl-4 text-right text-lab-muted">
					not worked out
				</td>
			) : (
				<>
					<td className={`py-1.5 pl-4 text-right ${strong ? "font-semibold" : ""}`}>{pctText(p)}</td>
					<td className="py-1.5 pl-3 text-right text-lab-muted">{pointsText(p - base)}</td>
				</>
			)}
		</tr>
	)
}
