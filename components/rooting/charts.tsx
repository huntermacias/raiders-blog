import type { AbsentPlayer } from "@/lib/availability/data"
import { teamByAbbr } from "@/lib/nfl"
import type { OwnRow } from "@/lib/rooting/brief"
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
				Bars run to {axisPct(top)}; the tick is now. Win chance from the {own.line ? "betting line" : "team ratings"}. Each result&rsquo;s number counts only the played-out seasons where it happened.
			</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- distributions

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
			<figcaption className={cap}>Two separate estimates. Where the marks sit apart the methods disagree; that distance is not a confidence range, and the truth need not lie between them.</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- the schedule left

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
									{v === null ? null : <span className="ml-1.5 whitespace-nowrap text-xs tabular-nums text-lab-muted">{signed(v)}</span>}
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
				Opponent: the independent model&rsquo;s rating in points against an average team, with the current quarterback. To win: headline model{rows.some((r) => r.line) ? " (the betting line where one is posted)" : ""}, then the independent model.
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
