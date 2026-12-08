"use client"

import { useCallback, useState } from "react"

import { pctText } from "@/lib/rooting/guide"

// The guide's explorable charts. Each one keeps a cursor on one item (a week, a team, a final record): hover or touch moves it, and
// so do the arrow keys once the chart has focus (Home and End jump to the ends). What the cursor is on is written out in a line
// above the chart, which a screen reader hears, so the chart never depends on seeing it. Every number here was handed in by the
// page from the stored forecast; nothing is worked out in the browser beyond adding up a distribution.

const axisPct = (v: number) => `${Math.round(v * 100)}%`

function useCursor(n: number, initial: number) {
	const [at, setAt] = useState(Math.max(0, Math.min(n - 1, initial)))
	const onKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]
			if (step !== undefined) {
				e.preventDefault()
				setAt((v) => Math.max(0, Math.min(n - 1, v + step)))
			} else if (e.key === "Home") {
				e.preventDefault()
				setAt(0)
			} else if (e.key === "End") {
				e.preventDefault()
				setAt(n - 1)
			}
		},
		[n],
	)
	/** Pointer position across the element, as an item index, given each item's horizontal centre (0 to 1). */
	const fromPointer = useCallback(
		(e: React.PointerEvent<HTMLElement>, centres: number[]) => {
			const r = e.currentTarget.getBoundingClientRect()
			const f = (e.clientX - r.left) / r.width
			let best = 0
			for (let i = 1; i < centres.length; i++) if (Math.abs(centres[i] - f) < Math.abs(centres[best] - f)) best = i
			setAt(best)
		},
		[],
	)
	return { at, setAt, onKeyDown, fromPointer }
}

const focusRing = "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lab-ink"
const hint = "m-0 mt-2 text-xs text-lab-muted"

// ---------------------------------------------------------------------------------------------- the season, week by week

export type SeasonWeek = { week: number; headline: number | null; independent: number | null; result: string | null }

export function SeasonLine({ weeks, goalShort, nick }: { weeks: SeasonWeek[]; goalShort: string; nick: string }) {
	const { at, onKeyDown, fromPointer } = useCursor(weeks.length, weeks.length - 1)
	if (weeks.length < 2) return null
	const w0 = weeks[0].week
	const w1 = weeks[weeks.length - 1].week
	const values = weeks.flatMap((w) => [w.headline, w.independent]).filter((v): v is number => v !== null)
	const top = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1].find((t) => Math.max(...values) * 1.08 <= t) ?? 1
	const x = (wk: number) => (w1 === w0 ? 50 : ((wk - w0) / (w1 - w0)) * 100)
	const y = (p: number) => 100 - (p / top) * 100
	const path = (key: "headline" | "independent") =>
		weeks
			.filter((w) => w[key] !== null)
			.map((w, i) => `${i ? "L" : "M"}${x(w.week).toFixed(2)} ${y(w[key] as number).toFixed(2)}`)
			.join(" ")
	const cur = weeks[at]
	const prev = weeks[at - 1]
	const delta = cur.headline !== null && prev?.headline != null ? cur.headline - prev.headline : null
	const label = cur.week === 0 ? "Before Week 1" : `After Week ${cur.week}`
	const ticks = Array.from(new Set([w0, ...[4, 8, 12, 16].filter((w) => w > w0 + 1 && w < w1 - 1), w1]))
	return (
		<figure className="m-0">
			<p className="m-0 flex min-h-[3rem] flex-wrap items-baseline gap-x-5 gap-y-1 border-b border-lab-line pb-2 text-sm" aria-live="polite">
				<span className="w-28 shrink-0 font-semibold">{label}</span>
				<span>
					<span className="inline-block h-2 w-2 rounded-full bg-lab-ink align-middle" aria-hidden="true" /> <span className="text-lab-muted">Headline</span>{" "}
					<strong className="font-serif text-lg tabular-nums">{cur.headline === null ? "n/a" : pctText(cur.headline)}</strong>
					{delta !== null && Math.abs(delta) >= 0.005 ? <span className="ml-1 text-xs tabular-nums text-lab-muted">({delta > 0 ? "+" : "−"}{Math.abs(delta * 100).toFixed(1)} pts)</span> : null}
				</span>
				<span>
					<span className="inline-block h-2 w-2 rounded-full border border-lab-ink align-middle" aria-hidden="true" /> <span className="text-lab-muted">Independent</span>{" "}
					<span className="font-serif text-lg tabular-nums">{cur.independent === null ? "n/a" : pctText(cur.independent)}</span>
				</span>
				{cur.result ? (
					<span className="text-lab-soft">
						{nick}: {cur.result}
					</span>
				) : null}
			</p>
			<div
				role="group"
				tabIndex={0}
				aria-label={`${goalShort} chance by week. Use the left and right arrow keys to move between weeks.`}
				onKeyDown={onKeyDown}
				onPointerMove={(e) => fromPointer(e, weeks.map((w) => x(w.week) / 100))}
				onPointerDown={(e) => fromPointer(e, weeks.map((w) => x(w.week) / 100))}
				className={`relative ml-9 mr-10 mt-4 h-44 touch-pan-y sm:h-52 ${focusRing}`}
			>
				{[0, 0.5, 1].map((f) => (
					<div key={f} className="absolute inset-x-0 border-t border-lab-line" style={{ top: `${100 - f * 100}%` }} aria-hidden="true">
						<span className="absolute -left-9 -top-2 w-8 text-right text-[11px] tabular-nums text-lab-muted">{axisPct(f * top)}</span>
					</div>
				))}
				<span className="absolute inset-y-0 w-px bg-lab-line-strong" style={{ left: `${x(cur.week)}%` }} aria-hidden="true" />
				<svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
					<path d={path("independent")} fill="none" stroke="var(--lab-ink)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" opacity="0.7" />
					<path d={path("headline")} fill="none" stroke="var(--lab-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
				</svg>
				{weeks.map((w, i) =>
					w.independent === null ? null : (
						<span key={`i${w.week}`} aria-hidden="true" className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-lab-ink bg-lab-page ${i === at ? "h-3 w-3 border-2" : "h-2 w-2"}`} style={{ left: `${x(w.week)}%`, top: `${y(w.independent)}%` }} />
					),
				)}
				{weeks.map((w, i) =>
					w.headline === null ? null : (
						<span key={`h${w.week}`} aria-hidden="true" className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-lab-ink ring-2 ring-lab-page ${i === at ? "h-3 w-3" : "h-2 w-2"}`} style={{ left: `${x(w.week)}%`, top: `${y(w.headline)}%` }} />
					),
				)}
				{ticks.map((wk) => (
					<span key={wk} aria-hidden="true" className="absolute top-full mt-1.5 -translate-x-1/2 whitespace-nowrap text-[11px] text-lab-muted" style={{ left: `${x(wk)}%` }}>
						{wk === 0 ? "Pre" : `Wk ${wk}`}
					</span>
				))}
			</div>
			<figcaption className={`${hint} mt-7`}>
				Solid: the headline model, today&rsquo;s version run on each week&rsquo;s results (what it would have said, not what the site published). Dashed: the independent model. Two methods on one axis, not a range.
			</figcaption>
			<div className="sr-only">
				<table>
					<caption>
						{goalShort} chance after each week, by model, with the {nick}&rsquo; result that week
					</caption>
					<thead>
						<tr>
							<th scope="col">Week</th>
							<th scope="col">Headline model</th>
							<th scope="col">Independent model</th>
							<th scope="col">Result</th>
						</tr>
					</thead>
					<tbody>
						{weeks.map((w) => (
							<tr key={w.week}>
								<th scope="row">{w.week === 0 ? "Preseason" : w.week}</th>
								<td>{w.headline === null ? "n/a" : pctText(w.headline)}</td>
								<td>{w.independent === null ? "n/a" : pctText(w.independent)}</td>
								<td>{w.result ?? ""}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- the league's remaining schedules

export type StripTeam = { team: string; nick: string; value: number; sd: number; rank: number; of: number; games: number }

export function ScheduleStrip({ teams, team, color }: { teams: StripTeam[]; team: string; color: string }) {
	const sorted = [...teams].sort((a, b) => a.value - b.value)
	const mineAt = Math.max(0, sorted.findIndex((t) => t.team === team))
	const { at, onKeyDown, fromPointer } = useCursor(sorted.length, mineAt)
	if (sorted.length < 2) return null
	const lo = sorted[0].value
	const hi = sorted[sorted.length - 1].value
	const pos = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100)
	const cur = sorted[at]
	const me = sorted[mineAt]
	const left = Math.max(0, pos(me.value - me.sd))
	const right = Math.min(100, pos(me.value + me.sd))
	const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`
	const place = (t: StripTeam) => {
		const easy = t.of + 1 - t.rank
		return t.rank === 1 ? "the hardest" : easy === 1 ? "the easiest" : t.rank <= t.of / 2 ? `${ord(t.rank)} hardest` : `${ord(easy)} easiest`
	}
	return (
		<figure className="m-0">
			<p className="m-0 min-h-[1.5rem] text-sm" aria-live="polite">
				<span className="font-semibold">{cur.nick}</span>{" "}
				<span className="tabular-nums">{pctText(cur.value)}</span> <span className="text-lab-muted">over {cur.games} {cur.games === 1 ? "game" : "games"}, {place(cur)} of {cur.of}</span>
				{cur.team !== team ? <span className="text-lab-muted">. {me.nick}: {pctText(me.value)}</span> : null}
			</p>
			<div
				role="group"
				tabIndex={0}
				aria-label="Remaining schedules, hardest on the left. Use the arrow keys to move between teams."
				onKeyDown={onKeyDown}
				onPointerMove={(e) => fromPointer(e, sorted.map((t) => pos(t.value) / 100))}
				onPointerDown={(e) => fromPointer(e, sorted.map((t) => pos(t.value) / 100))}
				className={`relative mx-2 mt-3 h-10 touch-pan-y ${focusRing}`}
			>
				<div className="absolute inset-x-0 top-1/2 h-px bg-lab-line-strong" aria-hidden="true" />
				<span aria-hidden="true" className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-lab-ink opacity-30" style={{ left: `${left}%`, width: `${Math.max(0.5, right - left)}%` }} />
				{sorted.map((t, i) => (
					<span
						key={t.team}
						aria-hidden="true"
						className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${t.team === team ? "h-8 w-1 ring-2 ring-lab-page" : i === at ? "h-6 w-0.5 bg-lab-ink" : "h-3.5 w-0.5 bg-lab-line-strong"}`}
						style={{ left: `${pos(t.value)}%`, ...(t.team === team ? { background: color } : {}) }}
					/>
				))}
				{cur.team !== team ? <span aria-hidden="true" className="absolute -top-1 -translate-x-1/2 text-[11px] font-semibold" style={{ left: `${Math.min(96, Math.max(4, pos(cur.value)))}%` }}>{cur.team}</span> : null}
			</div>
			<div className="mx-2 mt-1 flex justify-between text-[11px] text-lab-muted" aria-hidden="true">
				<span>Hardest {pctText(lo)}</span>
				<span>Easiest {pctText(hi)}</span>
			</div>
			<figcaption className={hint}>
				Each tick is a team: the share of its remaining games an average team would win at the venues they are played. The shaded stretch is the give or take on the {me.nick}&rsquo; number from their opponents&rsquo; rating uncertainty.
			</figcaption>
		</figure>
	)
}

// ---------------------------------------------------------------------------------------------- where the season lands

export function RecordChart({ dist, ties, color, nick }: { dist: number[]; ties: number; color: string; nick: string }) {
	const shown = dist.map((p, k) => ({ p, k })).filter((x) => x.p >= 0.005)
	const mode = shown.reduce((a, b) => (b.p > a.p ? b : a), shown[0] ?? { p: 0, k: 0 })
	const { at, onKeyDown, fromPointer } = useCursor(shown.length, Math.max(0, shown.indexOf(mode)))
	if (!shown.length) return null
	const max = Math.max(...shown.map((x) => x.p))
	const cur = shown[at]
	const rec = (k: number) => `${k}-${17 - ties - k}${ties ? `-${ties}` : ""}`
	// "Or better" adds the chances of every record with at least this many wins; it is arithmetic on the shown distribution.
	const orBetter = dist.slice(cur.k).reduce((a, b) => a + b, 0)
	const centres = shown.map((_, i) => (i + 0.5) / shown.length)
	return (
		<figure className="m-0">
			<p className="m-0 min-h-[1.5rem] text-sm" aria-live="polite">
				<span className="font-semibold tabular-nums">{rec(cur.k)}</span> <span className="tabular-nums">{pctText(cur.p)}</span>
				<span className="text-lab-muted">
					{" "}
					exactly; {rec(cur.k)} or better {pctText(orBetter)}
				</span>
			</p>
			<div
				role="group"
				tabIndex={0}
				aria-label={`Chance of each final record for the ${nick}. Use the arrow keys to move between records.`}
				onKeyDown={onKeyDown}
				onPointerMove={(e) => fromPointer(e, centres)}
				onPointerDown={(e) => fromPointer(e, centres)}
				className={`mt-3 flex h-32 touch-pan-y items-end gap-1.5 ${focusRing}`}
			>
				{shown.map((x, i) => (
					<div key={x.k} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" aria-hidden="true">
						<span className={`mb-1 text-xs tabular-nums ${i === at ? "font-semibold text-lab-ink" : "text-lab-muted"}`}>{x.p >= 0.1 || i === at ? pctText(x.p) : ""}</span>
						<div className={`w-full rounded-t-[3px] ${i === at ? "ring-2 ring-lab-ink ring-offset-2 ring-offset-lab-page" : ""}`} style={{ height: `${Math.max(2, (x.p / max) * 78)}%`, background: x.k === mode.k ? color : "var(--lab-line-strong)" }} />
						<span className={`mt-1.5 whitespace-nowrap text-[11px] tabular-nums ${i === at ? "font-semibold text-lab-ink" : "text-lab-soft"}`}>{rec(x.k)}</span>
					</div>
				))}
			</div>
			<figcaption className={hint}>From the independent model&rsquo;s played-out seasons. Records under half a percent are left off.</figcaption>
		</figure>
	)
}
