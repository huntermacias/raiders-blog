import type { AbsentPlayer } from "@/lib/availability/data"
import type { ScheduleRank } from "@/lib/independent/schedule"
import { teamByAbbr } from "@/lib/nfl"
import type { OwnRow, SeriesPoint } from "@/lib/rooting/brief"
import { pctText, pointsText } from "@/lib/rooting/guide"
import type { OwnGame } from "@/lib/rooting/view"

// The guide's charts. Each one draws numbers the forecast already holds, says in its caption what they are, and carries the same
// numbers as text for a screen reader. Built from plain boxes so the type stays the page's own size at every width; only the
// season line is an SVG. One hue: ink for the model that reads lines, an outline for the one that does not, the team's color for
// the team's own mark. Text is never set in a team color.

const nick = (abbr: string) => teamByAbbr(abbr).nick
const pc = (v: number) => `${Math.max(0, Math.min(100, v * 100)).toFixed(2)}%`
const signed = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`
const cap = "m-0 mt-3 max-w-2xl text-xs leading-relaxed text-lab-muted"
const colHead = "border-b border-lab-line-strong py-1.5 text-left text-[11px] font-semibold tracking-wide text-lab-muted"

/** A round number at or above v to end an axis on. */
const axisPct = (v: number) => `${Math.round(v * 100)}%`

export function axisTop(v: number): number {
	for (const t of [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1]) if (v <= t) return t
	return 1
}

/** The two marks used everywhere two models share an axis. */
export function ModelKey({ className = "" }: { className?: string }) {
	return (
		<p className={`m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-lab-soft ${className}`}>
			<span className="inline-flex items-center gap-1.5">
				<span className="inline-block h-2.5 w-2.5 rounded-full bg-lab-ink" aria-hidden="true" /> Headline model (reads betting lines)
			</span>
			<span className="inline-flex items-center gap-1.5">
				<span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-lab-ink bg-lab-page" aria-hidden="true" /> Independent model (never does)
			</span>
		</p>
	)
}

function Track({ top, children, label }: { top: number; children: React.ReactNode; label: string }) {
	return (
		<div role="img" aria-label={label} className="relative h-5 w-full">
			<div className="absolute inset-x-0 top-1/2 h-px bg-lab-line-strong" />
			{children}
			<span className="sr-only">Scale 0 to {axisPct(top)}.</span>
		</div>
	)
}

const Dot = ({ at, top, hollow, title }: { at: number; top: number; hollow?: boolean; title: string }) => (
	<span title={title} className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${hollow ? "border-2 border-lab-ink bg-lab-page" : "bg-lab-ink ring-2 ring-lab-page"}`} style={{ left: pc(at / top) }} />
)

// ---------------------------------------------------------------------------------------------- the next game, as a tree

export type Help = { text: string; p: number; chance: number }

export function OutcomeTree({ own, team, goalShort, baseline, color, help }: { own: OwnGame; team: string; goalShort: string; baseline: number; color: string; help: Help | null }) {
	const top = axisTop(Math.max(own.win.p, own.loss.p, baseline) * 1.05)
	const opp = nick(own.opp)
	const branches = [
		{ key: "win", label: `Beat the ${opp}`, chance: own.pWin, out: own.win, good: own.helps === "win" },
		{ key: "loss", label: `Lose to the ${opp}`, chance: 1 - own.pWin, out: own.loss, good: own.helps === "loss" },
	]
	return (
		<figure className="m-0">
			<div className="grid gap-x-6 gap-y-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-center">
				<div className="flex items-baseline gap-3 sm:block">
					<p className="m-0 text-sm text-lab-soft">Now</p>
					<p className="m-0 font-serif text-4xl font-bold leading-none tabular-nums sm:mt-1 sm:text-5xl">{pctText(baseline)}</p>
					<p className="m-0 text-xs text-lab-muted sm:mt-1">{goalShort}</p>
				</div>
				<ul className="m-0 grid list-none gap-0 border-l-2 border-lab-ink p-0">
					{branches.map((b) => (
						<li key={b.key} className="relative py-3 pl-5 before:absolute before:left-0 before:top-7 before:h-0.5 before:w-3.5 before:bg-lab-ink">
							<div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
								<p className="m-0 text-[15px] font-semibold leading-tight">
									{b.label} <span className="whitespace-nowrap text-sm font-normal text-lab-soft">{pctText(b.chance)} likely</span>
								</p>
								<p className="m-0 whitespace-nowrap text-right">
									<span className="font-serif text-2xl font-bold tabular-nums">{pctText(b.out.p)}</span> <span className="text-xs text-lab-muted">{pointsText(b.out.delta)}</span>
								</p>
							</div>
							<div className="relative mt-1.5 h-2.5 w-full bg-lab-tint" role="img" aria-label={`${b.label}: ${goalShort} ${pctText(b.out.p)}, from ${pctText(baseline)} now. Axis ends at ${axisPct(top)}.`}>
								<div className="absolute inset-y-0 left-0" style={{ width: pc(b.out.p / top), background: b.good ? color : "var(--lab-line-strong)" }} />
								<div className="absolute -inset-y-1 w-0.5 bg-lab-ink" style={{ left: pc(baseline / top) }} title={`Now ${pctText(baseline)}`} />
							</div>
							{b.good && help ? (
								<p className="m-0 mt-2 border-l border-lab-line-strong pl-3 text-sm text-lab-soft">
									and {help.text}: <strong className="font-semibold text-lab-ink">{pctText(help.p)}</strong> <span className="text-xs text-lab-muted">(both happen {pctText(help.chance)} of the time)</span>
								</p>
							) : null}
						</li>
					))}
				</ul>
			</div>
			<figcaption className={cap}>
				Bars run from 0 to {axisPct(top)}; the tick is where the {nick(team)} stand now. The chance to win comes from the {own.line ? "betting line" : "team ratings"}. The numbers after each result come from the
				played-out seasons where it happened, so they include what that result says about the team.
			</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- the season so far

export function HistoryChart({ headline, independent, goalShort, team }: { headline: SeriesPoint[]; independent: SeriesPoint[]; goalShort: string; team: string }) {
	const all = [...headline, ...independent]
	if (all.length < 2) return null
	const w0 = Math.min(...all.map((p) => p.week))
	const w1 = Math.max(...all.map((p) => p.week))
	const top = axisTop(Math.max(...all.map((p) => p.p)) * 1.05)
	const x = (w: number) => (w1 === w0 ? 50 : ((w - w0) / (w1 - w0)) * 100)
	const y = (p: number) => 100 - (p / top) * 100
	const path = (s: SeriesPoint[]) => s.map((p, i) => `${i ? "L" : "M"}${x(p.week).toFixed(2)} ${y(p.p).toFixed(2)}`).join(" ")
	const lastH = headline[headline.length - 1]
	const lastI = independent[independent.length - 1]
	const ticks = Array.from(new Set([w0, ...[4, 8, 12, 16].filter((w) => w > w0 + 1 && w < w1 - 2), w1]))
	const weeks = Array.from(new Set(all.map((p) => p.week))).sort((a, b) => a - b)
	return (
		<figure className="m-0">
			<ModelKey className="mb-3" />
			<div className="relative ml-9 mr-12 h-44 sm:h-52" aria-hidden="true">
				{[0, 0.5, 1].map((f) => (
					<div key={f} className="absolute inset-x-0 border-t border-lab-line" style={{ top: `${100 - f * 100}%` }}>
						<span className="absolute -left-9 -top-2 w-8 text-right text-[11px] tabular-nums text-lab-muted">{axisPct(f * top)}</span>
					</div>
				))}
				<svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
					{independent.length > 1 ? <path d={path(independent)} fill="none" stroke="var(--lab-ink)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" opacity="0.7" /> : null}
					{headline.length > 1 ? <path d={path(headline)} fill="none" stroke="var(--lab-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" /> : null}
				</svg>
				{independent.map((p) => (
					<span key={`i${p.week}`} title={`Independent model, ${p.week === 0 ? "before Week 1" : `after Week ${p.week}`}: ${pctText(p.p)}`} className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-lab-ink bg-lab-page" style={{ left: `${x(p.week)}%`, top: `${y(p.p)}%` }} />
				))}
				{headline.map((p) => (
					<span key={`h${p.week}`} title={`Headline model, after Week ${p.week}: ${pctText(p.p)}`} className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lab-ink ring-2 ring-lab-page" style={{ left: `${x(p.week)}%`, top: `${y(p.p)}%` }} />
				))}
				{lastH ? <span className="absolute left-full ml-2 -translate-y-1/2 text-sm font-semibold tabular-nums" style={{ top: `${y(lastH.p) - (lastI && Math.abs(y(lastH.p) - y(lastI.p)) < 9 && lastH.p >= lastI.p ? 5 : 0) + (lastI && Math.abs(y(lastH.p) - y(lastI.p)) < 9 && lastH.p < lastI.p ? 5 : 0)}%` }}>{pctText(lastH.p)}</span> : null}
				{lastI ? <span className="absolute left-full ml-2 -translate-y-1/2 text-sm tabular-nums text-lab-soft" style={{ top: `${y(lastI.p) + (lastH && Math.abs(y(lastH.p) - y(lastI.p)) < 9 && lastH.p >= lastI.p ? 5 : 0) - (lastH && Math.abs(y(lastH.p) - y(lastI.p)) < 9 && lastH.p < lastI.p ? 5 : 0)}%` }}>{pctText(lastI.p)}</span> : null}
				{ticks.map((w) => (
					<span key={w} className="absolute top-full mt-1.5 -translate-x-1/2 whitespace-nowrap text-[11px] text-lab-muted" style={{ left: `${x(w)}%` }}>
						{w === 0 ? "Preseason" : `Wk ${w}`}
					</span>
				))}
			</div>
			<div className="sr-only">
			<table>
				<caption>{goalShort} chance for the {nick(team)} after each week, by model</caption>
				<thead>
					<tr>
						<th scope="col">Week</th>
						<th scope="col">Headline model</th>
						<th scope="col">Independent model</th>
					</tr>
				</thead>
				<tbody>
					{weeks.map((w) => (
						<tr key={w}>
							<th scope="row">{w === 0 ? "Preseason" : w}</th>
							<td>{headline.find((p) => p.week === w) ? pctText(headline.find((p) => p.week === w)!.p) : "n/a"}</td>
							<td>{independent.find((p) => p.week === w) ? pctText(independent.find((p) => p.week === w)!.p) : "n/a"}</td>
						</tr>
					))}
				</tbody>
			</table>
			</div>
			<figcaption className={`${cap} !mt-8`}>
				The solid line is today&rsquo;s headline model run again on each week&rsquo;s results: what it would have said then, not what the site published. The dashed line is the independent model. Two methods, one axis; the space
				between them is not a margin of error.
			</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- distributions

export function RecordBars({ dist, color, ties = 0 }: { dist: number[]; color: string; ties?: number }) {
	const shown = dist.map((p, k) => ({ p, k })).filter((x) => x.p >= 0.005)
	if (!shown.length) return null
	const max = Math.max(...shown.map((x) => x.p))
	const mode = shown.reduce((a, b) => (b.p > a.p ? b : a))
	return (
		<figure className="m-0">
			<div className="flex h-36 items-end gap-1.5" role="img" aria-label={`Chance of each final record: ${shown.map((x) => `${x.k}-${17 - ties - x.k} ${pctText(x.p)}`).join(", ")}`}>
				{shown.map((x) => (
					<div key={x.k} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${x.k}-${17 - ties - x.k}: ${pctText(x.p)}`}>
						<span className={`mb-1 text-xs tabular-nums ${x.k === mode.k ? "font-semibold text-lab-ink" : "text-lab-muted"}`}>{x.p >= 0.1 || x.k === mode.k ? pctText(x.p) : ""}</span>
						<div className="w-full rounded-t-[3px]" style={{ height: `${Math.max(2, (x.p / max) * 78)}%`, background: x.k === mode.k ? color : "var(--lab-line-strong)" }} />
						<span className="mt-1.5 whitespace-nowrap text-[11px] tabular-nums text-lab-soft">
							{x.k}-{17 - ties - x.k}
						</span>
					</div>
				))}
			</div>
			<figcaption className={cap}>Chance of each final record, from the independent model&rsquo;s played-out seasons. Records under half a percent are left off.</figcaption>
		</figure>
	)
}

export function DraftBars({ slots, miss, color, likeliest }: { slots: { pick: number; p: number }[]; miss: number; color: string; likeliest: number | null }) {
	const shown = slots.filter((x) => x.p >= 0.01)
	if (!shown.length) return null
	const max = Math.max(...shown.map((x) => x.p))
	return (
		<figure className="m-0">
			<table className="w-full max-w-xl border-collapse text-sm">
				<caption className="sr-only">Chance of each first-round slot</caption>
				<thead>
					<tr>
						<th scope="col" className={`${colHead} w-16`}>Slot</th>
						<th scope="col" className={colHead}>Chance the record earns it</th>
					</tr>
				</thead>
				<tbody>
					{shown.map((x) => (
						<tr key={x.pick}>
							<th scope="row" className="border-b border-lab-line py-1 text-left font-normal tabular-nums">No. {x.pick}</th>
							<td className="border-b border-lab-line py-1">
								<span className="flex items-center gap-2">
									<span className="h-2.5 rounded-r-[3px]" style={{ width: `${Math.max(1.5, (x.p / max) * 78)}%`, background: x.pick === likeliest ? color : "var(--lab-line-strong)" }} aria-hidden="true" />
									<span className={`tabular-nums ${x.pick === likeliest ? "font-semibold" : "text-lab-soft"}`}>{pctText(x.p)}</span>
								</span>
							</td>
						</tr>
					))}
					<tr>
						<th scope="row" className="py-1 text-left font-normal" colSpan={2}>
							Playoff team, picking 19th or later: <span className="tabular-nums">{pctText(1 - miss)}</span>
						</th>
					</tr>
				</tbody>
			</table>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- two models, five goals

export function ModelRows({ rows }: { rows: { label: string; headline: number; independent: number | null; selected: boolean }[] }) {
	return (
		<figure className="m-0">
			<ModelKey className="mb-2" />
			<table className="w-full border-collapse text-sm">
				<caption className="sr-only">Each goal&rsquo;s chance under the two models</caption>
				<thead>
					<tr>
						<th scope="col" className={colHead}>Goal</th>
						<th scope="col" className={`${colHead} hidden w-1/2 sm:table-cell`}>
							<span className="flex justify-between font-normal">
								<span>0%</span>
								<span>50%</span>
								<span>100%</span>
							</span>
						</th>
						<th scope="col" className={`${colHead} text-right`}>Headline</th>
						<th scope="col" className={`${colHead} text-right`}>Independent</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((r) => (
						<tr key={r.label}>
							<th scope="row" className={`border-b border-lab-line py-2 pr-3 text-left ${r.selected ? "font-semibold" : "font-normal text-lab-soft"}`}>{r.label}</th>
							<td className="hidden border-b border-lab-line px-1.5 py-2 sm:table-cell">
								<Track top={1} label={`${r.label}: headline ${pctText(r.headline)}${r.independent === null ? "" : `, independent ${pctText(r.independent)}`}`}>
									{r.independent === null ? null : <Dot at={r.independent} top={1} hollow title={`Independent model: ${pctText(r.independent)}`} />}
									<Dot at={r.headline} top={1} title={`Headline model: ${pctText(r.headline)}`} />
								</Track>
							</td>
							<td className="border-b border-lab-line py-2 text-right font-semibold tabular-nums">{pctText(r.headline)}</td>
							<td className="border-b border-lab-line py-2 text-right tabular-nums text-lab-soft">{r.independent === null ? "n/a" : pctText(r.independent)}</td>
						</tr>
					))}
				</tbody>
			</table>
			<figcaption className={cap}>Two separate estimates of the same thing. Where the marks sit apart, the methods disagree; that distance is not a confidence range, and the truth need not lie between them.</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- the schedule left

export function LeagueStrip({ ranks, team, color }: { ranks: ScheduleRank[]; team: string; color: string }) {
	const live = ranks.filter((r) => r.rank !== null && r.remaining.refWinPct !== null).sort((a, b) => (a.rank as number) - (b.rank as number))
	const me = live.find((r) => r.team === team)
	if (!me || live.length < 2) return null
	const lo = live[0].remaining.refWinPct as number
	const hi = live[live.length - 1].remaining.refWinPct as number
	const at = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100)
	const mine = me.remaining.refWinPct as number
	const sd = me.remaining.refWinSd ?? 0
	const left = Math.max(0, at(mine - sd))
	const right = Math.min(100, at(mine + sd))
	return (
		<figure className="m-0">
			<div className="relative mx-3 mt-7 h-9" role="img" aria-label={`Remaining schedule difficulty for all ${live.length} teams. ${nick(team)}: an average team would win ${pctText(mine)}, rank ${me.rank} hardest of ${me.of}.`}>
				<div className="absolute inset-x-0 top-1/2 h-px bg-lab-line-strong" />
				{live.map((r) =>
					r.team === team ? null : <span key={r.team} title={`${nick(r.team)}: ${pctText(r.remaining.refWinPct as number)} (${r.rank} of ${r.of})`} className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-lab-line-strong" style={{ left: `${at(r.remaining.refWinPct as number)}%` }} />,
				)}
				<span className="absolute top-1/2 h-1 -translate-y-1/2 opacity-40" style={{ left: `${left}%`, width: `${Math.max(0.5, right - left)}%`, background: "var(--lab-ink)" }} title={`Give or take ${Math.round(sd * 100)} points from rating uncertainty`} />
				<span className="absolute top-1/2 h-7 w-1 -translate-x-1/2 -translate-y-1/2 rounded-sm ring-2 ring-lab-page" style={{ left: `${at(mine)}%`, background: color }} />
				<span className="absolute -top-6 -translate-x-1/2 whitespace-nowrap text-sm font-semibold tabular-nums" style={{ left: `${Math.min(92, Math.max(8, at(mine)))}%` }}>
					{team} {pctText(mine)}
				</span>
			</div>
			<div className="mx-3 mt-1 flex justify-between text-[11px] text-lab-muted">
				<span>
					Hardest: {live[0].team} {pctText(lo)}
				</span>
				<span>
					Easiest: {live[live.length - 1].team} {pctText(hi)}
				</span>
			</div>
			<figcaption className={cap}>
				Each tick is a team: the share of its remaining games an average team would be expected to win, at the venues they will be played. The shaded stretch is the give or take on the {nick(team)}&rsquo; number from uncertainty in
				their opponents&rsquo; ratings{me.tiedWith ? `; ${me.tiedWith} other ${me.tiedWith === 1 ? "team sits" : "teams sit"} inside it, so the rank is approximate` : ""}.
			</figcaption>
		</figure>
	)
}

export function ScheduleRows({ rows, team }: { rows: OwnRow[]; team: string }) {
	if (!rows.length) return null
	const span = Math.max(4, ...rows.map((r) => Math.abs(r.oppRating ?? 0)))
	return (
		<figure className="m-0">
			<table className="w-full border-collapse text-sm">
				<caption className="sr-only">The {nick(team)}&rsquo; remaining games</caption>
				<thead>
					<tr>
						<th scope="col" className={`${colHead} w-12`}>Wk</th>
						<th scope="col" className={colHead}>Opponent</th>
						<th scope="col" className={`${colHead} hidden w-[28%] md:table-cell`}>
							<span className="flex justify-between font-normal">
								<span>weaker</span>
								<span>opponent</span>
								<span>stronger</span>
							</span>
						</th>
						<th scope="col" className={`${colHead} w-[30%] pl-5`}>
							<span className="hidden justify-between font-normal sm:flex">
								<span>0%</span>
								<span>chance to win</span>
								<span>100%</span>
							</span>
							<span className="sm:hidden">To win</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((r) => {
						const v = r.oppRating
						return (
							<tr key={r.gameId}>
								<td className="border-b border-lab-line py-2 tabular-nums text-lab-soft">{r.week}</td>
								<th scope="row" className="border-b border-lab-line py-2 pr-2 text-left font-normal">
									<span className="text-lab-muted">{r.venue === "at" ? "at" : r.venue === "vs" ? "vs." : "vs. (neutral)"}</span> <span className="font-semibold">{nick(r.opp)}</span>
									{v === null ? null : <span className="ml-1.5 whitespace-nowrap text-xs tabular-nums text-lab-muted md:hidden">{signed(v)}</span>}
								</th>
								<td className="hidden border-b border-lab-line px-1.5 py-2 md:table-cell">
									{v === null ? null : (
										<span className="relative block h-2.5 w-full" title={`${nick(r.opp)}: ${signed(v)} points against an average team`}>
											<span className="absolute inset-y-0 left-1/2 w-px bg-lab-ink" />
											<span className="absolute inset-y-0 bg-lab-line-strong" style={v >= 0 ? { left: "50%", width: `${(Math.abs(v) / span) * 50}%` } : { right: "50%", width: `${(Math.abs(v) / span) * 50}%` }} />
											<span className="sr-only">{signed(v)} points</span>
										</span>
									)}
								</td>
								<td className="border-b border-lab-line py-2 pl-5">
									<span className="flex items-center gap-2">
										<span className="hidden min-w-0 flex-1 sm:block">
											<Track top={1} label={`Chance to win: headline ${r.chance === null ? "n/a" : pctText(r.chance)}, independent ${r.independent === null ? "n/a" : pctText(r.independent)}`}>
												{r.independent === null ? null : <Dot at={r.independent} top={1} hollow title={`Independent model: ${pctText(r.independent)}`} />}
												{r.chance === null ? null : <Dot at={r.chance} top={1} title={`Headline model: ${pctText(r.chance)}${r.line ? " (from the betting line)" : ""}`} />}
											</Track>
										</span>
										<span className="w-10 text-right font-semibold tabular-nums">{r.chance === null ? "n/a" : pctText(r.chance)}</span>
										<span className="w-10 text-right tabular-nums text-lab-soft">{r.independent === null ? "" : pctText(r.independent)}</span>
									</span>
								</td>
							</tr>
						)
					})}
				</tbody>
			</table>
			<figcaption className={cap}>
				Opponent strength is the independent model&rsquo;s rating in points against an average team, with the current quarterback. Chance to win: the first number is the headline model&rsquo;s{rows.some((r) => r.line) ? " (from the betting line where one is posted)" : ""}, the second
				the independent model&rsquo;s.
			</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- who is missing

export function RosterTable({ rows, more }: { rows: (AbsentPlayer & { side: string })[]; more: number }) {
	if (!rows.length) return null
	return (
		<table className="w-full border-collapse text-sm">
			<caption className="sr-only">Regulars who are out or in doubt, with how players in the same situation have returned</caption>
			<thead>
				<tr>
					<th scope="col" className={colHead}>Player</th>
					<th scope="col" className={`${colHead} w-[22%]`}>Share of snaps</th>
					<th scope="col" className={`${colHead} hidden sm:table-cell`}>Status</th>
					<th scope="col" className={`${colHead} text-right`}>Out</th>
					<th scope="col" className={`${colHead} hidden text-right md:table-cell`}>Back next game</th>
					<th scope="col" className={`${colHead} text-right`}>Within 3</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((p) => (
					<tr key={`${p.name}-${p.group}`}>
						<th scope="row" className="border-b border-lab-line py-2 pr-2 text-left font-normal">
							<span className="font-semibold">{p.name}</span> <span className="text-xs text-lab-muted">{p.group}</span>
							<span className="block text-xs text-lab-muted sm:hidden">
								{p.status}
								{p.injury ? `, ${p.injury.toLowerCase()}` : ""}
							</span>
						</th>
						<td className="border-b border-lab-line py-2 pr-2">
							<span className="flex items-center gap-2">
								<span className="hidden h-2 flex-1 bg-lab-tint sm:block">
									<span className="block h-full bg-lab-ink" style={{ width: pc(p.share) }} />
								</span>
								<span className="tabular-nums">{Math.round(p.share * 100)}%</span>
							</span>
						</td>
						<td className="hidden border-b border-lab-line py-2 pr-2 text-lab-soft sm:table-cell">
							{p.roster !== "active" ? "Reserve list" : p.status}
							{p.injury ? <span className="text-lab-muted"> ({p.injury.toLowerCase()})</span> : null}
						</td>
						<td className="border-b border-lab-line py-2 text-right tabular-nums">{p.missed}</td>
						<td className="hidden border-b border-lab-line py-2 text-right tabular-nums text-lab-soft md:table-cell">{p.back ? pctText(p.back.next) : "n/a"}</td>
						<td className="border-b border-lab-line py-2 text-right tabular-nums">{p.back ? pctText(p.back.within3) : "n/a"}</td>
					</tr>
				))}
				{more > 0 ? (
					<tr>
						<td colSpan={6} className="py-2 text-xs text-lab-muted">
							{more} more with smaller roles.
						</td>
					</tr>
				) : null}
			</tbody>
		</table>
	)
}
