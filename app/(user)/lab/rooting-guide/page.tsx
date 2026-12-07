import type { Metadata } from "next"

import Link from "@/components/SiteLink"
import MoreFromLab from "@/components/lab/MoreFromLab"
import UpdatedStamp from "@/components/lab/UpdatedStamp"
import Provenance from "@/components/forecast/Provenance"
import Fold from "@/components/rooting/Fold"
import { PickOwnership } from "@/components/rooting/Intel"
import PairExplorer, { type PairView } from "@/components/rooting/PairExplorer"
import { DraftBars, HistoryChart, LeagueStrip, ModelKey, ModelRows, OutcomeTree, RecordBars, RosterTable, ScheduleRows } from "@/components/rooting/charts"
import OpenPing from "@/components/rooting/OpenPing"
import RootingControls from "@/components/rooting/RootingControls"
import RootingGame from "@/components/rooting/RootingGame"
import RootingShare from "@/components/rooting/RootingShare"
import StandingsPanel from "@/components/rooting/StandingsPanel"
import PlayoffMachineLink from "@/components/rooting/TrackedLink"
import { TeamBadge } from "@/components/rooting/parts"
import { getAvailability, teamAbsences } from "@/lib/availability/data"
import { explainChange } from "@/lib/forecast/explain"
import { getForecastLog, getMarketLog } from "@/lib/forecast/logs"
import { getIndependentModel, getIndependentOdds } from "@/lib/independent/data"
import { remainingTrend, scheduleRanks } from "@/lib/independent/schedule"
import { getScoreboard } from "@/lib/live/service"
import { getModel } from "@/lib/ratings/data"
import { labWeeks } from "@/lib/lab/toolsData"
import { matchupPath } from "@/lib/lab/unitsKit"
import { teamByAbbr } from "@/lib/nfl"
import { getGames, getSchedule } from "@/lib/playoffs/data"
import { getDraftPicks, pickHolding } from "@/lib/playoffs/draftPicks"
import { NFL_LEAGUE } from "@/lib/playoffs/season"
import { PLAYOFFS_PATH, encodeScenario, scenarioQuery } from "@/lib/playoffs/share"
import { type Finding, INDEPENDENT_KEY, bestHelp, findings, historySeries, ownSchedule, pairTables } from "@/lib/rooting/brief"
import { gameFactsFor } from "@/lib/rooting/facts"
import { GOAL_INFO, actionable, combosFor, draftOutlook, isDraftGoal, pctText, pointsText, rankGames } from "@/lib/rooting/guide"
import { getTieModel } from "@/lib/ratings/ties"
import { getValidation, productionReplay } from "@/lib/ratings/validation"
import { type BoardGame, settledGames } from "@/lib/rooting/live"
import { ROOTING_PATH, SITE_URL, type RawQuery, canonicalFor, readQuery } from "@/lib/rooting/share"
import { getRooting } from "@/lib/rooting/data"
import { tableRows } from "@/lib/rooting/table"
import { getUnits } from "@/lib/lab/data"
import { buildView, shareText, topThree } from "@/lib/rooting/view"

// Built per request from the stored guide (data/lab/rooting.json), the schedule file and ESPN's scoreboard, so a game that has just ended
// comes off the list right away. No simulation runs here: the numbers were worked out when the final scores last arrived, by the
// Rooting Guide workflow, and every request is a lookup. The team, goal and week are in the link, so a share card and its preview are
// built from the same address on the server, with no script involved.

type Props = { searchParams?: Promise<RawQuery> }

const TEAM_IDS: ReadonlySet<string> = new Set(NFL_LEAGUE.teams.map((t) => t.id))

async function liveBoard(): Promise<BoardGame[]> {
	try {
		const slow = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("ESPN was slow")), 1500))
		const board = await Promise.race([getScoreboard(), slow])
		return board.value.map((g) => ({ state: g.state, home: { abbr: g.home.abbr, score: g.home.score }, away: { abbr: g.away.abbr, score: g.away.score } }))
	} catch {
		// The guide works from its own data when ESPN does not answer.
		return []
	}
}

async function load(props: Props) {
	const sp = (await props.searchParams) ?? {}
	const query = readQuery(sp, TEAM_IDS)
	const data = getRooting()
	const schedule = getSchedule()
	const games = getGames()
	if (!data) return { query, data: null, view: null, games, schedule }
	const settled = settledGames(data, games, await liveBoard())
	const view = buildView({ data, schedule: games, query, settled, season: schedule.season, now: Date.now() })
	return { query, data, view, games, schedule }
}

const stampOf = (iso: string) => Date.parse(iso) || 0

export async function generateMetadata(props: Props): Promise<Metadata> {
	const sp = (await props.searchParams) ?? {}
	const query = readQuery(sp, TEAM_IDS)
	const data = getRooting()
	const info = teamByAbbr(query.team)
	const season = getSchedule().season
	const canonical = canonicalFor(query.team)
	if (!data) {
		const title = `${info.nick} Sunday Rooting Guide ${season} | Raiders Rundown`
		const description = `Which NFL games to root for if you are a ${info.nick} fan, ranked by how much each one moves your playoff chances.`
		return { title, description, alternates: { canonical }, openGraph: { type: "website", title, description, url: canonical, siteName: "Raiders Rundown" }, twitter: { card: "summary_large_image", title, description } }
	}
	const games = getGames()
	const view = buildView({ data, schedule: games, query, settled: settledGames(data, games, []), season })
	const lead = topThree(view)[0]
	const own = view.own
	const goal = GOAL_INFO[query.goal]
	const weekText = view.week ? `Week ${view.week}` : `${season}`
	const title = `${info.nick} Sunday Rooting Guide: who to root for in ${weekText} | Raiders Rundown`
	const base = view.goals.find((g) => g.goal === query.goal)
	const standing = base && base.status === "live" ? `The ${info.nick}' chance to ${goal.phrase} is ${pctText(base.baseline)}. ` : view.headline ? `${view.headline} ` : ""
	const mine = own && base?.status === "live" ? `The next game, ${own.venue} the ${teamByAbbr(own.opp).nick}, is worth a ${Math.round(own.swing * 100)}-point swing: ${pctText(own.win.p)} with a win, ${pctText(own.loss.p)} with a loss. ` : ""
	const top = lead && lead.rootFor ? `${mine}Biggest game to root for elsewhere: the ${teamByAbbr(lead.rootFor).nick} (${Math.round(lead.spread * 100)}-point swing).` : mine ? mine.trim() : "See which games still move your odds."
	const description = `${standing}${top}`
	const card = `${SITE_URL}/api/og?type=rooting&team=${query.team}&goal=${query.goal}${view.week ? `&week=${view.week}` : ""}&size=wide&v=${stampOf(data.generatedAt)}`
	return {
		title,
		description,
		alternates: { canonical },
		openGraph: { type: "website", title, description, url: `${SITE_URL}${ROOTING_PATH}?team=${query.team}&goal=${query.goal}${view.week ? `&week=${view.week}` : ""}`, siteName: "Raiders Rundown", images: [card] },
		twitter: { card: "summary_large_image", title, description, images: [card] },
	}
}

const kindText: Record<string, string> = { helped: "Helped", hurt: "Hurt", neutral: "Barely moved" }

export default async function RootingGuidePage(props: Props) {
	const { query, data, view, games, schedule } = await load(props)
	const info = teamByAbbr(query.team)
	const season = schedule.season

	if (!data || !view) {
		return (
			<div className="lab min-h-screen bg-lab-page text-lab-ink">
				<section className="container max-w-3xl py-12">
					<p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-lab-muted">
						<Link href="/lab" className="hover:text-lab-ink">
							The Lab
						</Link>{" "}
						&middot; {season} season
					</p>
					<h1 className="mt-3 font-serif text-3xl font-bold leading-tight sm:text-5xl">Sunday Rooting Guide</h1>
					<p className="mt-4 text-lg leading-relaxed text-lab-soft">The guide&rsquo;s numbers are not available right now. They are rebuilt every time a final score comes in, so this should fix itself soon.</p>
					<p className="mt-4">
						<Link href={PLAYOFFS_PATH} className="font-semibold underline underline-offset-4">
							Open the Playoff Machine instead
						</Link>
					</p>
				</section>
			</div>
		)
	}

	const facts = gameFactsFor(games, view.recs, view.team, view.goal)
	const stamp = stampOf(data.generatedAt)
	const goalInfo = GOAL_INFO[view.goal]
	const nextGame = games.find((g) => g.status !== "final" && (g.homeTeam === view.team || g.awayTeam === view.team))
	const nextOpp = nextGame ? (nextGame.homeTeam === view.team ? nextGame.awayTeam : nextGame.homeTeam) : null
	const machineHref = `${PLAYOFFS_PATH}${view.team === "LV" ? "" : `?${scenarioQuery("", view.team)}`}`
	const scopeLabel = view.scope === "all" || view.week === null ? "All remaining games" : `Week ${view.week}`
	const baseGoal = view.goals.find((g) => g.goal === view.goal)
	const unitTeams = getUnits().teams
	const ranks = Object.fromEntries(Object.entries(unitTeams).map(([abbr, t]) => [abbr, { off: t.overall.off?.rank ?? null, def: t.overall.def?.rank ?? null }]))
	const standings = tableRows({ data, schedule: games, goal: view.goal, settled: view.settled, ranks })
	const model = getModel()
	const draft = isDraftGoal(view.goal) ? draftOutlook(data, view.team) : null
	const replay = productionReplay(getValidation(), model.sigma)
	const periods = getValidation().periods
	const tieModel = getTieModel()
	// The panels under the headline: a second model, why the number moved, pairs of results, the schedule left and who is missing.
	const indepOdds = getIndependentOdds()
	const indepTeam = indepOdds ? (indepOdds.weeks[String(indepOdds.throughWeek)]?.teams[view.team] ?? null) : null
	const schedRank = indepOdds ? (scheduleRanks(indepOdds).find((r) => r.team === view.team) ?? null) : null
	const trend = indepOdds ? remainingTrend(getIndependentModel(), games, view.team) : []
	const availability = getAvailability()
	const absences = teamAbsences(availability, view.team)
	const change = explainChange(data, view.team, view.goal, { forecasts: getForecastLog(), market: getMarketLog() })
	const combos = view.status === "live" ? combosFor(data, view.team, view.goal) : { best: [], worst: [] }
	const picks = getDraftPicks()
	// Everything below is read from the stored forecast; nothing is worked out again here.
	const fresh = view.freshness.state === "current"
	const cutoff = data.lastFinal ? `${new Date(`${data.lastFinal}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })} (Week ${data.throughWeek})` : null
	const allRecs = rankGames(data, view.team, view.goal)
	const recById = new Map(allRecs.map((r) => [r.gameId, r]))
	const nickOf = (abbr: string) => teamByAbbr(abbr).nick
	const ownRows = ownSchedule(data, games, view.team, indepOdds ? getIndependentModel() : null)
	const series = historySeries(data, view.team, view.goal, indepOdds)
	const indepNow = indepTeam ? indepTeam[INDEPENDENT_KEY[view.goal]] : null
	const allRanks = indepOdds ? scheduleRanks(indepOdds) : []
	const tables = view.status === "live" ? pairTables(data, view.team, view.goal) : []
	const helped = view.own ? bestHelp(tables, view.own.gameId, view.team, view.own.helps) : null
	const help = helped ? { text: `the ${nickOf(helped.winner)} beat the ${nickOf(helped.winner === helped.other.home ? helped.other.away : helped.other.home)} in Week ${helped.other.week}`, p: helped.p, chance: helped.chance } : null
	const pairs: PairView[] = tables.map((t) => ({
		id: t.id,
		label: `${nickOf(t.a.away)} at ${nickOf(t.a.home)} (Wk ${t.a.week})  +  ${nickOf(t.b.away)} at ${nickOf(t.b.home)} (Wk ${t.b.week})`,
		a: [`${nickOf(t.a.home)} beat the ${nickOf(t.a.away)}`, `${nickOf(t.a.away)} beat the ${nickOf(t.a.home)}`],
		b: [`${nickOf(t.b.home)} beat the ${nickOf(t.b.away)}`, `${nickOf(t.b.away)} beat the ${nickOf(t.b.home)}`],
		cells: t.cells.map((c) => ({ p: c.p, share: c.share, enough: c.enough, href: `${PLAYOFFS_PATH}?${scenarioQuery(encodeScenario(games, c.picks), view.team)}` })) as PairView["cells"],
	}))
	const bestPair = combos.best[0]
	const pairStart = bestPair ? Math.max(0, tables.findIndex((t) => t.a.gameId === bestPair.a.gameId && t.b.gameId === bestPair.b.gameId)) : 0
	const brief = findings({
		team: view.team,
		goal: view.goal,
		goalPhrase: goalInfo.phrase,
		baseline: baseGoal?.baseline ?? 0,
		live: view.status === "live",
		games: actionable(allRecs),
		pairs: combos.best,
		change,
		rank: schedRank,
		own: ownRows,
		absences,
		independent: indepNow,
		record: indepTeam ? indepTeam.record : null,
	})
	const completedMax = Math.max(0.01, ...view.completed.map((c) => Math.abs(c.swing)))
	const onPage: [string, string][] = [
		["#brief", "The read"],
		...(view.status === "live" && view.own ? ([["#next", "Next game"]] as [string, string][]) : []),
		["#root", "Who to root for"],
		...(pairs.length ? ([["#scenarios", "Two results at once"]] as [string, string][]) : []),
		["#road", "The road left"],
		["#changes", "What changed"],
		...(availability ? ([["#roster", "Who is missing"]] as [string, string][]) : []),
		["#method", "How it works"],
	]
	const calibrationGap = Math.max(1, Math.round(100 * Math.max(...model.calibration.later.filter((b) => b.n >= 1000).map((b) => Math.abs(b.predicted - b.observed)))))
	const jsonLd = {
		"@context": "https://schema.org",
		"@type": "WebPage",
		name: `${info.nick} Sunday Rooting Guide ${season}`,
		url: `${SITE_URL}${ROOTING_PATH}`,
		description: `Which NFL games to root for if you are a ${info.nick} fan, ranked by how much each one changes your playoff, division or No. 1 seed chances.`,
		isPartOf: { "@type": "WebSite", name: "Raiders Rundown", url: SITE_URL },
		publisher: { "@type": "Organization", name: "Raiders Rundown", url: SITE_URL },
	}

	return (
		<div className="lab min-h-screen bg-lab-page text-lab-ink">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
			<OpenPing team={view.team} goal={view.goal} />

			<section className="border-b border-lab-line">
				<div className="container py-5 sm:py-9">
					<p className="m-0 text-xs text-lab-muted">
						<Link href="/lab" className="underline-offset-4 hover:text-lab-ink hover:underline">
							The Lab
						</Link>{" "}
						/ {season} season
					</p>
					<div className="mt-1 flex flex-wrap items-end justify-between gap-x-10 gap-y-2">
						<h1 className="m-0 font-serif text-[2rem] font-bold leading-none tracking-tight sm:text-5xl">Sunday Rooting Guide</h1>
						<p className="m-0 max-w-md text-sm leading-relaxed text-lab-soft">Who to root for this week, what each result is worth to your team, and the math behind it.</p>
					</div>

					{fresh ? null : (
						<p role="status" className="m-0 mt-5 bg-lab-ink px-3 py-2 text-sm font-semibold text-lab-page" data-testid="stale-banner">
							{view.freshness.pending > 0
								? `These numbers are behind the scoreboard: ${view.freshness.pending} finished ${view.freshness.pending === 1 ? "game is" : "games are"} not counted yet.`
								: "These numbers are behind the scoreboard."}
						</p>
					)}
					<div className={`border-b ${fresh ? "mt-5 border-t border-lab-line" : "border-lab-ink"}`}>
						<Fold title={<span className="font-sans text-sm font-semibold">{cutoff ? `Forecast counts every final through ${cutoff}` : "No games have been played yet"}</span>} openFrom={640}>
					<dl className="m-0 grid gap-x-10 gap-y-3 text-sm sm:grid-cols-3" data-freshness={view.freshness.state}>
						<div>
							<dt className="text-xs text-lab-muted">When it was built</dt>
							<dd className="m-0">
								<UpdatedStamp at={data.generatedAt} kind="odds" className="mt-0.5" />
							</dd>
						</div>
						<div>
							<dt className="text-xs text-lab-muted">Since then, on the live scoreboard</dt>
							<dd className="m-0">
								<p role="status" data-state={view.freshness.state} className={`m-0 ${fresh ? "text-lab-soft" : "font-semibold"}`}>
									{view.freshness.text}
								</p>
							</dd>
						</div>
						<div>
							<dt className="text-xs text-lab-muted">Next update</dt>
							<dd className="m-0 text-lab-soft">Rebuilt automatically once final scores are in, and published at most about once every three hours on a game day. Records and standings here use the same cutoff as the forecast.</dd>
						</div>
					</dl>
						</Fold>
					</div>
				</div>
			</section>

			<section className="container py-5 sm:py-7" aria-label="Choose a team and a goal">
				<RootingControls team={view.team} goal={view.goal} scope={view.scope} week={view.week} goals={view.goals} counts={{ week: countWeek(view), all: view.remaining }} color={info.color} />
				{view.weekNote ? (
					<p role="status" className="m-0 mt-4 border-l-2 border-lab-ink pl-3 text-sm text-lab-soft">
						{view.weekNote}
					</p>
				) : null}
				{view.notes.map((n) => (
					<p key={n} role="status" className="m-0 mt-4 border-l-2 border-lab-ink pl-3 text-sm text-lab-soft">
						{n}
					</p>
				))}
			</section>

			<nav aria-label="On this page" className="border-y border-lab-line">
				<div className="container">
				<ul className="m-0 flex list-none gap-x-6 overflow-x-auto whitespace-nowrap p-0 text-sm">
					{onPage.map(([href, label]) => (
						<li key={href}>
							<a href={href} className="inline-block py-3 text-lab-soft underline-offset-4 hover:text-lab-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lab-ink">
								{label}
							</a>
						</li>
					))}
				</ul>
				</div>
			</nav>

			<section id="brief" aria-label={`The ${info.nick} at a glance`} className="scroll-mt-24">
				<div className="container grid gap-x-14 gap-y-7 py-7 sm:py-11 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
					<div>
						<div className="flex items-center gap-3">
							<TeamBadge abbr={view.team} size={44} />
							<div className="min-w-0">
								<h2 className="m-0 font-serif text-2xl font-bold leading-tight">{teamByAbbr(view.team).name}</h2>
								<p className="m-0 text-sm text-lab-soft">
									<span className="font-semibold tabular-nums text-lab-ink">{view.standing.record}</span>, {view.standing.text.charAt(0).toLowerCase() + view.standing.text.slice(1)}
								</p>
							</div>
						</div>
						<p className="m-0 mt-6 text-sm text-lab-soft">Chance to {goalInfo.phrase}</p>
						<p className="m-0 font-serif text-7xl font-bold leading-[0.95] tracking-tight tabular-nums sm:text-8xl" data-testid="headline-number">
							{baseGoal?.text}
						</p>
						{fresh ? null : <p className="m-0 mt-1 text-sm font-semibold">Before {view.freshness.pending > 0 ? `${view.freshness.pending} finished ${view.freshness.pending === 1 ? "game" : "games"}` : "the latest scores"}; see the scoreboard note above.</p>}
						{view.status !== "live" ? <p className="m-0 mt-2 max-w-md text-sm leading-relaxed text-lab-soft">{view.emptyText}</p> : null}
						<ul className="m-0 mt-3 grid list-none gap-1 p-0 text-sm text-lab-soft">
							{view.since ? (
								<li>
									{sinceText(view.since).charAt(0).toUpperCase() + sinceText(view.since).slice(1)} since the end of Week {view.since.week} ({pctText(view.since.before)} to {pctText(view.since.now)}).
								</li>
							) : null}
							{view.status === "live" && view.baselineRange ? (
								<li>
									{pctText(view.baselineRange[0])} to {pctText(view.baselineRange[1])} if the model&rsquo;s weights were refit. That covers the weights only, not everything the model could be wrong about.
								</li>
							) : null}
							{indepNow !== null ? (
								<li>
									The independent model, which never reads a betting line, says {pctText(indepNow)}.
								</li>
							) : null}
						</ul>
					</div>
					<div>
						<h2 className="m-0 font-serif text-xl font-bold">The read</h2>
						{brief.length ? (
							<div className="mt-3 border-y border-lab-line-strong" data-testid="the-read">
								<dl className="m-0 divide-y divide-lab-line">{brief.slice(0, 3).map(findingRow)}</dl>
								{brief.length > 3 ? (
									<Fold title={<span className="font-sans text-sm font-semibold">{brief.length - 3} more {brief.length - 3 === 1 ? "finding" : "findings"}</span>} openFrom={640}>
										<dl className="m-0 divide-y divide-lab-line">{brief.slice(3).map(findingRow)}</dl>
									</Fold>
								) : null}
							</div>
						) : (
							<p className="m-0 mt-3 text-sm text-lab-soft">Nothing on the schedule changes this goal any more.</p>
						)}
						<p className="m-0 mt-2 text-xs text-lab-muted">Every line is read off the forecast&rsquo;s own numbers by fixed rules. Nothing here is written by hand or guessed.</p>
					</div>
				</div>
			</section>

			{view.status === "live" && view.own ? (
				<Band id="next" title="The next game" dek={`Week ${view.own.week} ${view.own.venue === "vs" ? "against" : "at"} the ${teamByAbbr(view.own.opp).nick}. What a win and a loss each leave the ${info.nick} with.`}>
					<OutcomeTree own={view.own} team={view.team} goalShort={goalInfo.short} baseline={baseGoal?.baseline ?? 0} color={info.color} help={help} />
				</Band>
			) : null}

			{draft && view.status === "live" ? (
				<Band
					id="draft"
					title={`Where the ${info.nick} would pick`}
					dek={
						draft.likeliest === null
							? `The ${info.nick} make the playoffs in almost every played-out season, so their pick will come after the 18 teams that miss.`
							: `Most often No. ${draft.likeliest}; between No. ${draft.low} and No. ${draft.high} in four of five seasons where they miss the playoffs.`
					}
				>
					{draft.likeliest !== null ? <DraftBars slots={draft.slots} miss={draft.miss} color={info.color} likeliest={draft.likeliest} /> : null}
					<PickOwnership team={view.team} holding={pickHolding(view.team, picks)} asOf={picks.asOf} />
				</Band>
			) : null}

			<Band
				id="root"
				wide
				title={`${scopeLabel}: who to root for`}
				dek={`Ranked by swing: how far the ${info.nick}’ chance to ${goalInfo.phrase} moves between the best and the worst result of each game, whoever is favored. Changes are in percentage points.`}
				aside={view.week !== null && view.empty !== "clinched" && view.empty !== "out" ? <RootingShare team={view.team} nick={info.nick} goal={view.goal} goalLabel={goalInfo.label} week={view.week} scope={view.scope} stamp={stamp} text={shareText(view)} /> : null}
			>
				<div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-10">
					<div className="min-w-0">
						{view.recs.length ? (
							<ol className="m-0 list-none border-t border-lab-line-strong p-0">
								{view.recs.map((rec, i) => (
									<RootingGame key={rec.gameId} rec={rec} rank={i + 1} team={view.team} color={info.color} facts={facts[rec.gameId]} />
								))}
							</ol>
						) : (
							<div className="border-y border-lab-line-strong py-5">
								<p className="m-0 font-serif text-xl font-bold">{emptyTitle(view.empty)}</p>
								<p className="m-0 mt-2 max-w-2xl text-sm leading-relaxed text-lab-soft">{view.emptyText}</p>
								<p className="m-0 mt-4 flex flex-wrap gap-4 text-sm font-semibold">
									{view.empty === "no-games-this-week" ? (
										<Link href={`${ROOTING_PATH}?team=${view.team}&goal=${view.goal}${view.week ? `&week=${view.week}` : ""}&scope=all`} className="underline underline-offset-4">
											See every remaining game
										</Link>
									) : null}
									<PlayoffMachineLink href={machineHref} className="underline underline-offset-4">
										Try it in the Playoff Machine
									</PlayoffMachineLink>
								</p>
							</div>
						)}

						{view.quiet > 0 && view.recs.length ? (
							<p className="m-0 mt-3 text-sm text-lab-muted">
								{view.quiet} other {view.quiet === 1 ? "game" : "games"} {view.scope === "all" ? "still to play" : `in Week ${view.week}`} {view.quiet === 1 ? "moves" : "move"} your odds by less than a point, or by less than the guide can tell apart from chance, so {view.quiet === 1 ? "it is" : "they are"} left off.
							</p>
						) : null}

						{view.settled.length ? (
							<div className="mt-6 border-t-2 border-lab-ink pt-3">
								<h3 className="m-0 font-serif text-lg font-bold">Just finished</h3>
								<p className="m-0 mt-1 text-xs text-lab-muted">Over, so off the list. The forecast above was made before these results and does not count them yet.</p>
								<ul className="m-0 mt-2 list-none divide-y divide-lab-line p-0 text-sm">
									{view.settled.map((s) => {
										const rec = recById.get(s.gameId)
										const winner = s.homeScore === s.awayScore ? null : s.homeScore > s.awayScore ? s.home : s.away
										const verdict = !rec || rec.best === null || rec.impact === "none" ? null : winner === null ? "a tie" : winner === rec.rootFor ? "the result you wanted" : "not the result you wanted"
										return (
											<li key={s.gameId} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
												<span className="font-mono tabular-nums">
													{s.away} {s.awayScore}, {s.home} {s.homeScore}
												</span>
												<span className="text-xs text-lab-muted">Final</span>
												{verdict ? (
													<span className={`ml-auto text-sm ${winner === rec?.rootFor ? "font-semibold" : "text-lab-soft"}`}>
														{verdict.charAt(0).toUpperCase() + verdict.slice(1)}, in a game worth {Math.max(1, Math.round((rec?.spread ?? 0) * 100))} {Math.round((rec?.spread ?? 0) * 100) === 1 ? "point" : "points"}
													</span>
												) : (
													<span className="ml-auto text-sm text-lab-muted">Did not move this goal</span>
												)}
											</li>
										)
									})}
								</ul>
							</div>
						) : null}
					</div>
					<div className="mt-8 lg:mt-0">
						<Fold title="The playoff race" note="standings and odds">
						<StandingsPanel rows={standings} team={view.team} goal={view.goal} goalShort={goalInfo.short} week={view.week} color={info.color} />
						</Fold>
					</div>
				</div>
			</Band>

			{view.status === "live" && pairs.length ? (
				<Band id="scenarios" title="Two results at once" dek={`Two swings do not simply add. Pick a pair of games to see the ${info.nick}’ chance under each of the four ways they can go.`}>
					<PairExplorer pairs={pairs} start={pairStart} baseline={baseGoal?.baseline ?? 0} goalPhrase={goalInfo.phrase} />
				</Band>
			) : null}

			<Band id="road" title="The road left" dek={schedRank && schedRank.rank !== null ? `${schedRank.remaining.games} ${schedRank.remaining.games === 1 ? "game" : "games"} to go.` : undefined}>
				{ownRows.length ? (
					<>
						<h3 className="m-0 font-serif text-lg font-bold">Game by game</h3>
						<div className="mt-2">
							<ModelKey className="mb-2" />
							<ScheduleRows rows={ownRows} team={view.team} />
						</div>
					</>
				) : (
					<p className="m-0 text-sm text-lab-soft">The {info.nick} have no games left.</p>
				)}
				<div className="mt-8">
					{allRanks.length && schedRank && schedRank.rank !== null ? (
						<Fold title="Against the rest of the league" note={schedRank.rank <= schedRank.of / 2 ? `${ordinalOf(schedRank.rank)} hardest of ${schedRank.of}` : `${ordinalOf(schedRank.of + 1 - schedRank.rank)} easiest of ${schedRank.of}`}>
							<LeagueStrip ranks={allRanks} team={view.team} color={info.color} />
							{trend.length > 1 ? (
								<p className="m-0 mt-3 max-w-2xl text-sm leading-relaxed text-lab-soft">
									The same opponents rated {signedPts(trend[0].oppRating)} points before Week 1 and rate {signedPts(trend[trend.length - 1].oppRating)} now. The games already played were worth {pctText(schedRank.played.refWinPct ?? 0.5)} to an average team.
								</p>
							) : null}
						</Fold>
					) : null}
					{indepTeam ? (
						<Fold title="Where the season lands" note={`${indepTeam.projWins.toFixed(1)} projected wins`}>
							<div className="grid gap-x-12 gap-y-8 xl:grid-cols-2">
								<RecordBars dist={indepTeam.winsDist} color={info.color} ties={indepTeam.record.t} />
								<ModelRows rows={view.goals.map((g) => ({ label: g.short, headline: g.baseline, independent: indepTeam[INDEPENDENT_KEY[g.goal]], selected: g.goal === view.goal }))} />
							</div>
						</Fold>
					) : null}
				</div>
			</Band>

			<Band id="changes" title="What changed" dek={change?.replayed ? `${goalInfo.short}: ${pctText(change.replayed.before)} after Week ${change.replayed.week}, ${pctText(change.now)} now.` : undefined}>
				<HistoryChart headline={series.headline} independent={series.independent} goalShort={goalInfo.short} team={view.team} />
				{change?.replayed ? (
					<p className="m-0 mt-5 max-w-2xl text-sm leading-relaxed text-lab-soft">
						{change.replayed.withinNoise
							? `The move since Week ${change.replayed.week} is inside sampling noise (about ${Math.max(0.1, change.replayed.noise * 200).toFixed(1)} points either way), so read it as no real change.`
							: `${change.replayed.change > 0 ? "Up" : "Down"} ${Math.abs(change.replayed.change * 100).toFixed(1)} points since Week ${change.replayed.week}. Both numbers come from the same model, so the difference is what happened on the field.`}{" "}
						{change.published
							? `The number published before these results (${new Date(change.published.at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}) was ${pctText(change.published.before)}${change.published.modelChanged ? "; the model was also updated in between" : ""}.`
							: "The site’s permanent record of published forecasts starts with this version of the guide, so there is no earlier published number to quote yet."}
					</p>
				) : null}
				{view.completed.length ? (
					<div className="mt-7">
						<h3 className="m-0 font-serif text-lg font-bold">Results that already moved your odds</h3>
						<p className="m-0 mt-1 max-w-2xl text-xs leading-relaxed text-lab-muted">How much better or worse off the {info.nick} are for the way each game ended, against the other team winning. These are sizes; they do not add up to the change above.</p>
						<ul className="m-0 mt-3 list-none border-t border-lab-line-strong p-0">
							{view.completed.map((c) => (
								<li key={c.gameId} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-lab-line py-2 text-sm">
									<span className="font-mono tabular-nums">
										{c.away} {c.awayScore}, {c.home} {c.homeScore} <span className="font-sans text-xs text-lab-muted">Wk {c.week}</span>
									</span>
									<span className="relative block h-2.5" aria-hidden="true">
										<span className="absolute inset-y-0 left-1/2 w-px bg-lab-ink" />
										{c.effect === "neutral" ? null : (
											<span className="absolute inset-y-0" style={c.swing > 0 ? { left: "50%", width: `${(Math.abs(c.swing) / completedMax) * 50}%`, background: info.color } : { right: "50%", width: `${(Math.abs(c.swing) / completedMax) * 50}%`, background: "var(--lab-line-strong)" }} />
										)}
									</span>
									<span className={`whitespace-nowrap text-right tabular-nums ${c.effect === "helped" ? "font-semibold" : "text-lab-soft"}`}>
										{kindText[c.effect]} {c.effect === "neutral" ? "" : pointsText(c.swing)}
									</span>
								</li>
							))}
						</ul>
					</div>
				) : null}
			</Band>

			{availability ? (
				<Band id="roster" title="Who is missing" dek="Context, not an input. No injury adjustment made from what is known before kickoff reliably improved the predictions, so none is applied.">
					<Fold title={absences.length ? `${absences.length} ${info.nick} ${absences.length === 1 ? "regular" : "regulars"} out or in doubt` : `No ${info.nick} regulars listed as missing`} note={`reports through Week ${availability.week}`}>
						<RosterTable rows={absences.slice(0, 8)} more={Math.max(0, absences.length - 8)} />
						<p className="m-0 mt-3 max-w-2xl text-xs leading-relaxed text-lab-muted">
							A regular had been taking at least a quarter of his unit&rsquo;s snaps. &ldquo;Out&rdquo; is games missed in a row. The last columns are how often players in the same situation returned ({availability.history.returnSeasons[0]} to{" "}
							{availability.history.returnSeasons[1]}): history, not a prognosis. The public record has no return dates and the guide does not invent them. A player on injured reserve must miss at least four games; being eligible to return is not the same as
							being expected back.
						</p>
					</Fold>
				</Band>
			) : null}

			<Band id="sources" title="About these forecasts" dek="What each number was made from, and when.">
				<div className="grid gap-3 xl:grid-cols-2">
					<Provenance contract={data.contract} note="The headline numbers on this page." />
					{indepOdds ? <Provenance contract={indepOdds.contract} note="The second opinion and the schedule ratings." /> : null}
				</div>
				<p className="m-0 mt-3 text-sm">
					<Link href="/lab/methodology" className="font-semibold underline underline-offset-4">
						Full methodology and back-tests
					</Link>
				</p>
			</Band>

			<section id="method" className="scroll-mt-24 border-t border-lab-line-strong" aria-label="About the Sunday Rooting Guide">
				<div className="container max-w-3xl py-10 sm:py-14">
					<Fold title="Method, accuracy and limits" note="how the guide works and what it cannot know" openFrom={768}>
					<h2 className="m-0 font-serif text-2xl font-bold">How the Sunday Rooting Guide works</h2>
					<p className="mt-3 leading-relaxed text-lab-soft">
						For every game still to play, the guide asks one question: how much does the result change your team&rsquo;s chance to {goalInfo.phrase}? It plays the rest of the {season}{" "}
						season {data.exact ? "every possible way" : `${data.sims.toLocaleString("en-US")} times`}, with the same win chances and the same NFL tiebreakers as the{" "}
						<PlayoffMachineLink href={machineHref} className="underline underline-offset-4">
							Playoff Machine
						</PlayoffMachineLink>
						. In each simulated season it records who made the playoffs, who won each division, who took the No. 1 seed and the draft order of the teams that missed. A game&rsquo;s swing is the difference
						between your team&rsquo;s chance in the seasons where one side won and in the seasons where the other did. Swings cannot be added together: each is measured with every other game left open.
					</p>
					<h2 className="mt-8 font-serif text-2xl font-bold">Swing and change from now are different things</h2>
					<p className="mt-3 leading-relaxed text-lab-soft">
						The <strong>swing</strong> is what a game is worth: your chance after the result you want minus your chance after the one you do not. It is the same whether the team you are cheering
						for is a heavy favorite or a long shot, and it is what the list is ranked by. The <strong>change from now</strong> is how far a result would move today&rsquo;s number. It depends on how
						likely the result was: if your team was expected to win, winning barely changes the picture, while an upset changes it a lot. Both are shown, and the card says which is which.
						Everything is in percentage points of your team&rsquo;s chance, not percent growth.
					</p>
					<h2 className="mt-8 font-serif text-2xl font-bold">Where the win chances come from</h2>
					<p className="mt-3 leading-relaxed text-lab-soft">
						A game with a posted betting line is priced from the line: in our back-test, adding team ratings on top of the spread did not make the forecast of the coming week&rsquo;s games any better. Every other game is priced from
						two team ratings, an Elo rating built from this season&rsquo;s scores that starts from a share of last season&rsquo;s, and a rating backed out of the spreads of the games so far, with recent
						weeks counting most. The weights were fitted on {model.fitSeasons[0]} to {model.fitSeasons[1]} and nothing was adjusted by hand to make the output look reasonable.
					</p>
					<p className="mt-3 leading-relaxed text-lab-soft">
						We checked it on seasons the fit never saw ({model.holdout.scoredOn}). Against a coin flip the log loss is {model.holdout.coinFlip.logLoss.toFixed(3)}; the model this replaces scored{" "}
						{model.holdout.previousModel.allGames.logLoss.toFixed(3)} and this one {model.holdout.newModel.allGames.logLoss.toFixed(3)} (lower is better), and for the coming week&rsquo;s games{" "}
						{model.holdout.previousModel.nextWeek.logLoss.toFixed(3)} against {model.holdout.newModel.nextWeek.logLoss.toFixed(3)}. Across forecasts from 20% to 90%, the share that came true was within {calibrationGap} {calibrationGap === 1 ? "point" : "points"} of the forecast at every level with a large sample.
					</p>
					<h2 className="mt-8 font-serif text-2xl font-bold">How sure is it?</h2>
					<p className="mt-3 leading-relaxed text-lab-soft">
						There are two kinds of doubt, and they are kept apart. <strong>Team strength is uncertain</strong>, because a rating is an estimate: in every simulated season each team is a little better or
						worse than its rating says (about {Math.round(model.sigma * 100) / 100} on the log-odds scale, worth roughly two wins over a full season, measured from how much real teams&rsquo; win totals have
						varied beyond what independent games would give), and a team that is better wins more of its games all year. That is part of the answer, not an error bar. <strong>Simulation noise</strong> is how much
						{data.exact ? " a sample of seasons would wobble; here every ending was counted, so there is none." : ` ${data.sims.toLocaleString("en-US")} seasons wobble from run to run: under half a point on a team's odds, and the margin shown on each game.`}
						{data.range ? ` Separately, we replayed those same seasons under ${data.range.draws} refits of the model on resampled past seasons. The range shown beside a team's chance, and the range of each swing, is how far the answer moves when the model itself changes.` : ""}
					</p>
					{replay?.periods.validation.calibration && replay.periods.test.calibration ? (
						<>
							<h2 className="mt-8 font-serif text-2xl font-bold">Has it been right before?</h2>
							<p className="mt-3 leading-relaxed text-lab-soft">
								We replayed every season from 2006 to 2025 through this simulation, week by week, with only what was known at the time. From {periods.validation[0]} to {periods.validation[1]}, teams given a 10% to 25% chance of the
								playoffs made it {Math.round(100 * replay.periods.validation.calibration[2].happened)}% of the time and teams given 75% to 90% made it {Math.round(100 * replay.periods.validation.calibration[6].happened)}%. From {periods.test[0]} to {periods.test[1]} it was
								too confident in the middle: {Math.round(100 * replay.periods.test.calibration[2].happened)}% and {Math.round(100 * replay.periods.test.calibration[6].happened)}% for the same two groups. So a number in the middle of the range carries several points of doubt beyond
								the range printed beside it. The{" "}
								<Link href="/lab/methodology#playoff-calibration" className="underline underline-offset-4">
									full table and every other test
								</Link>{" "}
								are on the methodology page.
							</p>
						</>
					) : null}
					<h2 className="mt-8 font-serif text-2xl font-bold">What it does not know</h2>
					<p className="mt-3 leading-relaxed text-lab-soft">
						This is a model&rsquo;s estimate, not a prediction. It knows nothing about injuries or quarterbacks beyond what the betting lines and the results already show: a player hurt today changes the coming
						week&rsquo;s number once the line moves, and later weeks only as results come in. Simulated games end in a tie at the rate NFL games have since {tieModel.tieGivenOvertime.seasons[0]} (about 1 in {Math.round(1 / Math.max(data.tieRate, 1e-6)).toLocaleString("en-US")} here); what a tie in one
						particular game would do is worked out separately for the biggest games, from a smaller sample. A tie in the standings that the NFL would settle on points or a coin toss is settled by a fair draw in each simulated season.
						Cross-conference games matter only through tiebreakers such as strength of victory. Draft slots are the ones a record earns; trades are not tracked. The numbers are rebuilt when final
						scores reach our data; the line near the top says whether they include every result, and a game that has just finished is taken off the list in the meantime.
					</p>
					<p className="mt-6 text-sm">
						<PlayoffMachineLink href={machineHref} className="font-semibold underline underline-offset-4">
							Build your own scenario in the Playoff Machine
						</PlayoffMachineLink>
						{nextOpp ? (
							<>
								{" "}
								&middot;{" "}
								<Link href={matchupPath(view.team, nextOpp)} className="font-semibold underline underline-offset-4">
									{info.nick} vs. {teamByAbbr(nextOpp).nick}, position group by position group
								</Link>
							</>
						) : null}{" "}
						&middot;{" "}
						<Link href={`/lab/teams?team=${view.team}`} className="font-semibold underline underline-offset-4">
							How the {info.nick} stack up
						</Link>
					</p>
					<p className="mt-6 text-xs leading-relaxed text-lab-muted">
						Engine {data.version}, ratings model fitted {model.generatedAt.slice(0, 10)}.{" "}
						<Link href="/lab/methodology" className="underline underline-offset-4 hover:text-lab-ink">
							Methodology, back-tests and version history
						</Link>
						. Schedule and scores: the{" "}
						<a className="underline underline-offset-4 hover:text-lab-ink" href="https://github.com/nflverse/nfldata" target="_blank" rel="noopener noreferrer">
							nflverse nfldata
						</a>{" "}
						games file, CC BY 4.0. Odds and tiebreakers calculated by Raiders Rundown.
					</p>
				</Fold>
				</div>
			</section>
			<MoreFromLab current="/lab/rooting-guide" weeks={labWeeks()} />
		</div>
	)
}

/** "up 3 pts", "down 1 pt" or "unchanged", from the numbers as they are shown, so 71% to 71% never reads as a move. */
function sinceText(since: { before: number; now: number }): string {
	const change = Math.round(since.now * 100) - Math.round(since.before * 100)
	if (change === 0) return "unchanged"
	return `${change > 0 ? "up" : "down"} ${Math.abs(change)} ${Math.abs(change) === 1 ? "pt" : "pts"}`
}

function countWeek(view: ReturnType<typeof buildView>): number {
	// Games that matter in the guide's week: the scope toggle's count, whichever scope is showing.
	return view.scope === "week" ? view.recs.length : view.recs.filter((r) => r.week === view.week).length
}

function emptyTitle(empty: string): string {
	switch (empty) {
		case "clinched":
			return "Already clinched"
		case "out":
			return "Out of reach"
		case "season-over":
			return "The regular season is over"
		case "no-games-this-week":
			return "Nothing this week moves the needle"
		default:
			return "Nothing left moves the needle"
	}
}

const ordinalOf = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`
const signedPts = (v: number) => `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v).toFixed(1)}`

/** One section of the page: its name and a line about it in the margin on a wide screen, the content beside it. `wide` puts the name above instead. */
function Band({ id, title, dek, aside, wide, children }: { id: string; title: string; dek?: string; aside?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
	return (
		<section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24 border-t border-lab-line-strong">
			<div className={`container grid gap-x-12 gap-y-5 py-8 sm:py-12 ${wide ? "" : "lg:grid-cols-[14rem_minmax(0,1fr)]"}`}>
				<header className={wide ? "flex flex-wrap items-end justify-between gap-x-8 gap-y-3" : ""}>
					<div className={wide ? "max-w-2xl" : ""}>
						<h2 id={`${id}-heading`} className="m-0 font-serif text-2xl font-bold leading-tight sm:text-[1.75rem]">
							{title}
						</h2>
						{dek ? <p className="m-0 mt-2 text-sm leading-relaxed text-lab-muted">{dek}</p> : null}
					</div>
					{aside}
				</header>
				<div className="min-w-0">{children}</div>
			</div>
		</section>
	)
}

const findingRow = (f: Finding) => (
	<div key={f.key} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]" data-finding={f.key}>
		<dt className="text-sm font-semibold">
			<a href={f.href} className="underline-offset-4 hover:underline">
				{f.label}
			</a>
		</dt>
		<dd className="m-0 text-[15px] leading-relaxed text-lab-soft">{f.text}</dd>
	</div>
)
