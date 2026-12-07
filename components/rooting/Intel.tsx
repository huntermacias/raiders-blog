import type { AbsentPlayer } from "@/lib/availability/data"
import type { ChangeExplanation } from "@/lib/forecast/explain"
import type { TeamOutlook } from "@/lib/independent/build"
import type { ScheduleRank, TrendPoint } from "@/lib/independent/schedule"
import { teamByAbbr } from "@/lib/nfl"
import type { PickHolding } from "@/lib/playoffs/draftPicks"
import { type ComboView, pctText, pointsText } from "@/lib/rooting/guide"
import type { Goal } from "@/lib/rooting/types"

// The panels under the headline number: a second model's answer, why the number moved, the two-game combinations, what is left on
// the schedule and who is missing. Server-rendered, no script. Each says what it is made from and what it is not.

const card = "rounded-2xl border border-lab-line bg-lab-surface p-4 sm:p-5"
const eyebrow = "m-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-lab-muted"
const h = "m-0 mt-1 font-serif text-xl font-bold leading-tight"
const small = "m-0 mt-2 text-sm leading-relaxed text-lab-soft"
const nick = (abbr: string) => teamByAbbr(abbr).nick
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`
const signed = (v: number, digits = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`
const day = (iso: string) => {
	const d = new Date(iso)
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })
}

export const INDEPENDENT_KEY: Record<Goal, "playoffs" | "division" | "topSeed" | "top5" | "top10"> = { playoffs: "playoffs", division: "division", bye: "topSeed", top5: "top5", top10: "top10" }

export function SecondOpinion({ team, goal, goalShort, headline, outlook, week, guideWeek, color }: { team: string; goal: Goal; goalShort: string; headline: number; outlook: TeamOutlook; week: number; guideWeek: number; color: string }) {
	const other = outlook[INDEPENDENT_KEY[goal]]
	const gap = Math.abs(headline - other)
	const top = outlook.winsDist.reduce((best, p, k) => (p > outlook.winsDist[best] ? k : best), 0)
	const max = Math.max(...outlook.winsDist)
	const shown = outlook.winsDist.map((p, k) => ({ p, k })).filter((x) => x.p >= 0.005)
	return (
		<section aria-labelledby="models-heading" className={card} data-panel="second-opinion">
			<p className={eyebrow}>Second opinion</p>
			<h2 id="models-heading" className={h}>
				Two models, one question
			</h2>
			<dl className="m-0 mt-3 grid grid-cols-2 gap-3 text-center">
				<div className="rounded-xl bg-lab-tint px-2 py-3">
					<dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-lab-muted">Headline model</dt>
					<dd className="m-0 font-serif text-3xl font-bold leading-tight tabular-nums">{pctText(headline)}</dd>
					<dd className="m-0 text-xs text-lab-muted">reads betting lines</dd>
				</div>
				<div className="rounded-xl bg-lab-tint px-2 py-3">
					<dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-lab-muted">Independent model</dt>
					<dd className="m-0 font-serif text-3xl font-bold leading-tight tabular-nums">{pctText(other)}</dd>
					<dd className="m-0 text-xs text-lab-muted">never sees a line</dd>
				</div>
			</dl>
			<p className={small}>
				{goalShort} chance for the {nick(team)}, {gap < 0.01 ? "and the two agree to within a point" : `${Math.round(gap * 100)} ${Math.round(gap * 100) === 1 ? "point" : "points"} apart`}. The second model uses results, margins and quarterbacks
				only. Neither is the truth: the gap between them is a fair reading of how unsure the forecast is beyond simulation noise.
				{week !== guideWeek ? ` (The independent model is through Week ${week}; the headline is through Week ${guideWeek}.)` : ""}
			</p>
			<p className="m-0 mt-3 text-sm">
				<span className="font-semibold">Projected wins: {outlook.projWins.toFixed(1)}.</span>{" "}
				<span className="text-lab-soft">
					Most likely finish {top}-{17 - top} ({pctText(outlook.winsDist[top])}).
				</span>
			</p>
			<div className="mt-2 flex items-end gap-1" aria-hidden="true" style={{ height: 56 }}>
				{shown.map((x) => (
					<div key={x.k} className="flex min-w-0 flex-1 flex-col items-center justify-end">
						<div className="w-full rounded-sm" style={{ height: `${Math.max(2, Math.round((x.p / max) * 40))}px`, background: x.k === top ? color : "var(--lab-line-strong, #9ca3af)" }} />
						<span className="mt-1 text-[10px] tabular-nums text-lab-muted">{x.k}</span>
					</div>
				))}
			</div>
			<p className="sr-only">
				Chance of each final win total: {shown.map((x) => `${x.k} wins ${pctText(x.p)}`).join(", ")}.
			</p>
		</section>
	)
}

export function ChangePanel({ x, goalShort }: { x: ChangeExplanation; goalShort: string }) {
	const r = x.replayed
	return (
		<section aria-labelledby="change-heading" className={card} data-panel="change">
			<p className={eyebrow}>Why it moved</p>
			<h2 id="change-heading" className={h}>
				{r ? `${goalShort}: ${pctText(r.before)} after Week ${r.week}, ${pctText(x.now)} now` : `${goalShort}: ${pctText(x.now)}`}
			</h2>
			{r ? (
				<p className={small}>
					{r.withinNoise
						? `That is inside simulation noise (about ${Math.max(0.1, r.noise * 200).toFixed(1)} points either way), so read it as no real change.`
						: `${r.change > 0 ? "Up" : "Down"} ${Math.abs(r.change * 100).toFixed(1)} points.`}{" "}
					Both numbers come from the same model, so the difference is what happened on the field since.
				</p>
			) : (
				<p className={small}>There is no earlier week to compare with yet.</p>
			)}
			{x.results.length ? (
				<ul className="m-0 mt-3 grid list-none gap-1.5 p-0 text-sm">
					{x.results.map((c) => (
						<li key={c.gameId} className="flex flex-wrap items-baseline gap-x-3">
							<span className="font-mono font-semibold tabular-nums">
								{c.away} {c.awayScore}, {c.home} {c.homeScore}
							</span>
							<span className="text-lab-soft">
								{c.effect} by {Math.abs(c.swing * 100).toFixed(1)} {Math.abs(c.swing * 100).toFixed(1) === "1.0" ? "point" : "points"}
							</span>
						</li>
					))}
				</ul>
			) : r && !r.withinNoise ? (
				<p className={small}>No single result since then moved this number by half a point; it is the sum of small ones.</p>
			) : null}
			{x.results.length ? <p className="m-0 mt-2 text-xs text-lab-muted">Each result is measured against the opposite result, so these are sizes, not pieces that add up to the change.</p> : null}
			<p className="m-0 mt-3 border-t border-lab-line pt-3 text-xs text-lab-muted">
				{x.published
					? `Last published before these results (${day(x.published.at)}, through Week ${x.published.throughWeek}): ${pctText(x.published.before)}. ${x.published.newFinals} final ${x.published.newFinals === 1 ? "score" : "scores"} since${x.published.modelChanged ? "; the model was also updated in between, so not all of the change is results" : ""}.`
					: "The site's permanent record of published forecasts starts with this version of the guide, so there is no earlier published number to quote yet."}
				{x.lineMoves.length
					? ` Betting lines that moved since: ${x.lineMoves.map((m) => `${m.away} at ${m.home} ${m.from === null ? "opened" : `${signed(m.from)} to`} ${m.to === null ? "off the board" : signed(m.to)}`).join("; ")} (home team's points).`
					: ""}
			</p>
		</section>
	)
}

function comboText(c: ComboView): string {
	const lose = (g: ComboView["a"]) => (g.winner === g.home ? g.away : g.home)
	if (c.a.winner === c.b.winner) return `${nick(c.a.winner)} beat the ${nick(lose(c.a))} and the ${nick(lose(c.b))}`
	if (lose(c.a) === lose(c.b)) return `${nick(c.a.winner)} and ${nick(c.b.winner)} both beat the ${nick(lose(c.a))}`
	return `${nick(c.a.winner)} beat the ${nick(lose(c.a))} and ${nick(c.b.winner)} beat the ${nick(lose(c.b))}`
}

export function CombosPanel({ team, goalPhrase, baseline, best, worst }: { team: string; goalPhrase: string; baseline: number; best: ComboView[]; worst: ComboView[] }) {
	if (!best.length) return null
	const rows = [...best.map((c) => ({ c, kind: "best" as const })), ...worst.filter((w) => !best.includes(w)).map((c) => ({ c, kind: "worst" as const }))]
	return (
		<section aria-labelledby="combo-heading" className={card} data-panel="combos">
			<p className={eyebrow}>Two results at once</p>
			<h2 id="combo-heading" className={h}>
				The pairs of results that matter most
			</h2>
			<p className={small}>
				The {nick(team)}&rsquo; chance to {goalPhrase} is {pctText(baseline)} now. Here is what it becomes when two games both go a certain way, and how often that pair happens.
			</p>
			<div className="-mx-1 overflow-x-auto">
				<table className="mt-3 w-full border-collapse text-sm">
					<caption className="sr-only">Chance to {goalPhrase} after pairs of results</caption>
					<thead>
						<tr className="text-left text-[11px] font-bold uppercase tracking-[0.1em] text-lab-muted">
							<th scope="col" className="border-b border-lab-line-strong px-1 py-1">If both happen</th>
							<th scope="col" className="border-b border-lab-line-strong px-1 py-1 text-right">Chance then</th>
							<th scope="col" className="border-b border-lab-line-strong px-1 py-1 text-right">How often</th>
							<th scope="col" className="hidden border-b border-lab-line-strong px-1 py-1 text-right sm:table-cell">If swings just added</th>
						</tr>
					</thead>
					<tbody>
						{rows.map(({ c, kind }) => (
							<tr key={`${c.a.gameId}-${c.b.gameId}-${c.a.winner}-${c.b.winner}`}>
								<th scope="row" className="border-b border-lab-line px-1 py-1.5 text-left font-normal">
									{kind === "worst" ? <span className="mr-1 rounded bg-lab-tint px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lab-muted">Worst</span> : null}
									{comboText(c)} <span className="text-xs text-lab-muted">(Wk {c.a.week === c.b.week ? c.a.week : `${c.a.week}, ${c.b.week}`})</span>
								</th>
								<td className="border-b border-lab-line px-1 py-1.5 text-right font-semibold tabular-nums">{pctText(c.p)}</td>
								<td className="border-b border-lab-line px-1 py-1.5 text-right tabular-nums">{pctText(c.chance)}</td>
								<td className="hidden border-b border-lab-line px-1 py-1.5 text-right tabular-nums text-lab-muted sm:table-cell">{pctText(Math.min(1, Math.max(0, c.additive)))}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<p className="m-0 mt-2 text-xs text-lab-muted">
				Counted from the simulated seasons where both results happened, not by adding two single-game numbers<span className="hidden sm:inline">: the last column shows what adding would have said</span>. A pair that came up in too few simulated seasons to
				trust is left out.
			</p>
		</section>
	)
}

export function SchedulePanel({ team, rank, trend }: { team: string; rank: ScheduleRank; trend: TrendPoint[] }) {
	const r = rank.remaining
	if (!r.games || r.refWinPct === null || rank.rank === null) return null
	const first = trend[0]
	const last = trend[trend.length - 1]
	const moved = first && last ? last.oppRating - first.oppRating : 0
	const easy = rank.of + 1 - rank.rank
	return (
		<section aria-labelledby="sos-heading" className={card} data-panel="schedule">
			<p className={eyebrow}>What is left</p>
			<h2 id="sos-heading" className={h}>
				{rank.rank <= rank.of / 2 ? `${ordinal(rank.rank)}-hardest` : `${ordinal(easy)}-easiest`} remaining schedule of {rank.of}
			</h2>
			<p className={small}>
				An average team would be expected to win {pctText(r.refWinPct)} of the {nick(team)}&rsquo; last {r.games} {r.games === 1 ? "game" : "games"}, give or take {Math.round((r.refWinSd ?? 0) * 100)} points
				{rank.tiedWith ? ` (${rank.tiedWith} other ${rank.tiedWith === 1 ? "team is" : "teams are"} inside that margin, so the rank is approximate)` : ""}. The games already played came to {pctText(rank.played.refWinPct ?? 0.5)}.
			</p>
			<dl className="m-0 mt-3 grid grid-cols-3 gap-2 text-center text-sm">
				<div className="rounded-xl bg-lab-tint px-1 py-2">
					<dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-lab-muted">Opponents&rsquo; rating</dt>
					<dd className="m-0 font-serif text-xl font-bold tabular-nums">{signed(r.oppRating ?? 0)}</dd>
					<dd className="m-0 text-[11px] text-lab-muted">points vs. average</dd>
				</div>
				<div className="rounded-xl bg-lab-tint px-1 py-2">
					<dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-lab-muted">Without home field</dt>
					<dd className="m-0 font-serif text-xl font-bold tabular-nums">{pctText(r.neutralWinPct ?? 0.5)}</dd>
					<dd className="m-0 text-[11px] text-lab-muted">average team&rsquo;s win rate</dd>
				</div>
				<div className="rounded-xl bg-lab-tint px-1 py-2">
					<dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-lab-muted">{nick(team)} expected</dt>
					<dd className="m-0 font-serif text-xl font-bold tabular-nums">{r.ownWins.toFixed(1)}</dd>
					<dd className="m-0 text-[11px] text-lab-muted">more wins</dd>
				</div>
			</dl>
			{first && last && trend.length > 1 ? (
				<p className="m-0 mt-3 text-xs text-lab-muted">
					These same opponents rated {signed(first.oppRating)} before Week 1 and {signed(last.oppRating)} now: {Math.abs(moved) < 0.3 ? "about what was expected" : moved < 0 ? "weaker than they looked" : "stronger than they looked"}. Ratings are the
					independent model&rsquo;s (results and quarterbacks, no betting lines); the first two columns are about the schedule, the third about the {nick(team)} playing it.
				</p>
			) : null}
		</section>
	)
}

function backText(p: AbsentPlayer): string {
	if (!p.back) return ""
	const n = p.back.n.toLocaleString("en-US")
	if (p.roster !== "active") return `On a reserve list. Players there were back within three games ${pctText(p.back.within3)} of the time and did not return that season ${pctText(p.back.notAgain)} (${n} cases).`
	return `Similar players were back the next game ${pctText(p.back.next)} of the time, within three ${pctText(p.back.within3)} (${n} cases).`
}

export function AvailabilityPanel({ team, week, absences, seasons }: { team: string; week: number; absences: (AbsentPlayer & { side: string })[]; seasons: [number, number] }) {
	const shown = absences.slice(0, 5)
	const rest = absences.length - shown.length
	return (
		<section aria-labelledby="avail-heading" className={card} data-panel="availability">
			<p className={eyebrow}>Who is missing &middot; context only</p>
			<h2 id="avail-heading" className={h}>
				{absences.length ? `${absences.length} ${nick(team)} ${absences.length === 1 ? "regular" : "regulars"} out or in doubt` : `No ${nick(team)} regulars listed as missing`}
			</h2>
			<p className={small}>
				From rosters, snap counts and injury reports through Week {week}. A regular is a player who had been taking at least a quarter of his unit&rsquo;s snaps.{" "}
				<strong className="font-semibold">This does not change the numbers above</strong>: in testing, no injury adjustment made from what is known before kickoff reliably improved the predictions, and the betting lines the headline
				model reads already react to this news.
			</p>
			{shown.length ? (
				<ul className="m-0 mt-3 grid list-none gap-2.5 p-0 text-sm">
					{shown.map((p) => (
						<li key={`${p.name}-${p.group}`}>
							<span className="font-semibold">{p.name}</span>{" "}
							<span className="text-lab-soft">
								{p.group}, {Math.round(p.share * 100)}% of {p.side} snaps &middot; {p.status}
								{p.injury ? ` (${p.injury.toLowerCase()})` : ""} &middot; missed {p.missed === 1 ? "the last game" : `the last ${p.missed} games`}
							</span>
							<span className="block text-xs text-lab-muted">{backText(p)}</span>
						</li>
					))}
				</ul>
			) : null}
			<p className="m-0 mt-3 text-xs text-lab-muted">
				{rest > 0 ? `${rest} more with smaller roles. ` : ""}Return rates are history ({seasons[0]} to {seasons[1]}), not a prognosis for any player: the public record has no return dates, and the guide does not invent them. A
				player on injured reserve must miss at least four games before he may return; being eligible is not the same as being expected back.
			</p>
		</section>
	)
}

export function PickOwnership({ team, holding, asOf }: { team: string; holding: PickHolding; asOf: string }) {
	const own = holding.own
	const n = holding.controls.firm
	const date = day(`${asOf}T12:00:00Z`)
	return (
		<p className="m-0 mt-3 max-w-2xl rounded-lg bg-lab-tint px-3 py-2 text-sm text-lab-soft" data-panel="pick-ownership" data-own={own.status}>
			<strong className="font-semibold text-lab-ink">Earned slot is not the same as who picks.</strong>{" "}
			{own.status === "keeps"
				? `The ${nick(team)} hold their own first-round pick.`
				: own.status === "traded"
					? `The pick the ${nick(team)}' record earns belongs to the ${nick(own.to)} by trade, so a worse record helps the ${nick(own.to)}, not the ${nick(team)}.`
					: own.text}{" "}
			{holding.extra.length ? `They also hold the first-round ${holding.extra.length === 1 ? "pick" : "picks"} of the ${holding.extra.map(nick).join(" and the ")}. ` : ""}
			{own.status !== "conditional" && holding.pending.length ? `${holding.pending.map((c) => c.text).join(" ")} ` : ""}
			First-round picks controlled: {n}. Trades reported through {date}; later trades, later rounds and compensatory picks are not tracked here.
		</p>
	)
}
