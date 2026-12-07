import type { Metadata } from "next"

import Link from "@/components/SiteLink"
import UpdatedStamp from "@/components/lab/UpdatedStamp"
import { getForecastLog } from "@/lib/forecast/logs"
import { getModel } from "@/lib/ratings/data"
import { getTieModel } from "@/lib/ratings/ties"
import { type GameWeekRow, getValidation, productionReplay } from "@/lib/ratings/validation"
import { getRooting } from "@/lib/rooting/data"
import { MODEL_VERSION, ROOTING_SIMS } from "@/lib/rooting/engine"

// How the site's forecasts are made and how well they have done: the data, the models, the simulation, every back-test (including
// the ones the models lost) and what the numbers cannot tell you. Static: it reads the fitted model files and the stored
// back-test results, so the page always describes the model that is actually running.

const SITE_URL = "https://www.raidersrundown.com"
const PATH = "/lab/methodology"
const TITLE = "How Raiders Rundown forecasts the NFL: methodology and back-tests"
const DESCRIPTION = "The data, models, season simulation and tiebreakers behind the Playoff Machine and the Sunday Rooting Guide, with every back-test result, the experiments that failed and the known limits."

export const metadata: Metadata = {
	title: `${TITLE} | Raiders Rundown`,
	description: DESCRIPTION,
	alternates: { canonical: `${SITE_URL}${PATH}` },
	openGraph: { type: "article", title: TITLE, description: DESCRIPTION, url: `${SITE_URL}${PATH}`, siteName: "Raiders Rundown" },
	twitter: { card: "summary", title: TITLE, description: DESCRIPTION },
}

const f4 = (x: number) => x.toFixed(4)
const pct1 = (x: number) => `${(100 * x).toFixed(1)}%`
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(4)}`
const range = (v: [number, number, number]) => `${signed(v[0])} (${signed(v[1])} to ${signed(v[2])})`
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/New_York" })

const th = "border-b border-lab-line-strong px-2 py-2 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-lab-muted"
const td = "border-b border-lab-line px-2 py-2 align-top tabular-nums"
const h2 = "mt-12 scroll-mt-24 font-serif text-2xl font-bold sm:text-3xl"
const h3 = "mt-8 scroll-mt-24 font-serif text-xl font-bold"
const para = "mt-3 leading-relaxed text-lab-soft"

function GameWeekTable({ id, caption, rows }: { id: string; caption: string; rows: GameWeekRow[] }) {
	return (
		<div className="mt-4 overflow-x-auto">
			<table id={id} className="w-full min-w-[640px] border-collapse text-sm">
				<caption className="mb-2 text-left text-sm text-lab-muted">{caption}</caption>
				<thead>
					<tr>
						<th scope="col" className={th}>Forecast</th>
						<th scope="col" className={th}>Reads betting lines?</th>
						<th scope="col" className={th}>Log loss</th>
						<th scope="col" className={th}>Brier</th>
						<th scope="col" className={th}>Winners picked</th>
						<th scope="col" className={th}>Log loss vs. the closing spread (95% range)</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((r) => (
						<tr key={r.label} className={r.selected ? "bg-lab-tint font-semibold" : undefined}>
							<th scope="row" className={`${td} text-left font-normal`}>{r.label}</th>
							<td className={td}>{r.kind === "market" ? "Yes" : "No"}</td>
							<td className={td}>{f4(r.logLoss)}</td>
							<td className={td}>{f4(r.brier)}</td>
							<td className={td}>{pct1(r.accuracy)}</td>
							<td className={td}>{r.label === "The closing point spread" ? "—" : range(r.vsMarket)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}

export default function MethodologyPage() {
	const v = getValidation()
	const model = getModel()
	const avail = getValidation().availability
	const allForecasts = getForecastLog()?.entries ?? []
	const recordTotal = allForecasts.length
	const record = allForecasts.slice(-8).reverse()
	const tie = getTieModel()
	const guide = getRooting()
	const val = v.gameWeek.validation
	const test = v.gameWeek.test
	const live = v.gameWeek.live
	const pick = (rows: GameWeekRow[], label: string) => rows.find((r) => r.label === label) as GameWeekRow
	const sel = pick(test.rows, "Bayesian rating + quarterback (selected independent model)")
	const math = pick(test.rows, "\"The Math\" Elo, as it runs on the rankings page")
	const market = pick(test.rows, "The closing point spread")
	const replay = productionReplay(v, model.sigma)
	const noShock = productionReplay(v, 0)
	const coin = v.seasonReplay.runs.find((r) => r.mode === "coin")
	const indep = v.seasonReplay.runs.find((r) => r.mode === "independent")
	const sigmas = v.seasonReplay.runs.filter((r) => r.mode === "site").sort((a, b) => a.sigma - b.sigma)
	const aheadV = v.weeksAhead.validation
	const aheadT = v.weeksAhead.test
	const horizons = ["2-4 weeks ahead", "5-8 weeks ahead", "9+ weeks ahead", "all later weeks"]
	const tiePickem = tie.tieGivenOvertime.rate / (1 + Math.exp(-tie.overtime.intercept))
	const jsonLd = {
		"@context": "https://schema.org",
		"@type": "TechArticle",
		headline: TITLE,
		description: DESCRIPTION,
		url: `${SITE_URL}${PATH}`,
		dateModified: v.generatedAt,
		author: { "@type": "Organization", name: "Raiders Rundown", url: SITE_URL },
		publisher: { "@type": "Organization", name: "Raiders Rundown", url: SITE_URL },
		isBasedOn: ["https://github.com/nflverse/nfldata", "https://github.com/nflverse/nflverse-data"],
	}

	return (
		<div className="lab min-h-screen bg-lab-page text-lab-ink">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
			<article className="container max-w-4xl py-8 sm:py-14">
				<p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-lab-muted">
					<Link href="/lab" className="hover:text-lab-ink">The Lab</Link> &middot; Methodology
				</p>
				<h1 className="mt-3 font-serif text-3xl font-bold leading-[1.05] tracking-tight sm:text-5xl">How the forecasts are made, and how they have done</h1>
				<p className="mt-4 max-w-3xl text-lg leading-relaxed text-lab-soft">
					Every playoff, division, seeding and draft-slot number in the <Link href="/lab/rooting-guide" className="underline underline-offset-4">Sunday Rooting Guide</Link> and the{" "}
					<Link href="/lab/playoff-machine" className="underline underline-offset-4">Playoff Machine</Link> comes from one model and one simulation. This page says what they are, shows every test we ran on
					them, including the ones a new idea lost, and lists what the numbers cannot tell you.
				</p>
				<UpdatedStamp at={v.generatedAt} kind="odds" what="Back-tests last run" note={null} className="mt-4" />

				<nav aria-label="On this page" className="mt-6 rounded-2xl border border-lab-line bg-lab-surface p-4 text-sm">
					<ol className="m-0 grid list-decimal gap-1 pl-5 sm:grid-cols-2">
						{[
							["summary", "The short version"],
							["data", "Data and attribution"],
							["game-probabilities", "How a game is priced"],
							["simulation", "The season simulation"],
							["tiebreakers", "Tiebreakers and draft order"],
							["rooting-guide", "The Rooting Guide's math"],
							["validation", "Back-test results"],
							["experiments", "What we tried and did not adopt"],
							["limitations", "Known limits"],
							["versions", "Version history"],
							["cite", "Citing this work"],
						].map(([id, label]) => (
							<li key={id}><a className="underline underline-offset-4" href={`#${id}`}>{label}</a></li>
						))}
					</ol>
				</nav>

				<h2 id="summary" className={h2}>The short version</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li>A game with a posted point spread is priced from the spread. Nothing we built forecasts games better than the closing line, and this page shows the test: on {test.seasons[0]} to {test.seasons[1]} ({test.games.toLocaleString("en-US")} games the models never saw) the line scored a log loss of {f4(market.logLoss)}, and our best forecast that does not read betting lines scored {f4(sel.logLoss)}.</li>
					<li>Games further out have no line, so they are priced from two team ratings: an Elo rating from scores and a rating backed out of this season&rsquo;s spreads. We tested replacements (a Bayesian rating, opponent-adjusted efficiency, a quarterback adjustment, machine-learned combinations). None beat it for games weeks ahead, so it stays.</li>
					<li>The season is then played out {ROOTING_SIMS.toLocaleString("en-US")} times with the NFL&rsquo;s tiebreakers. Replayed week by week over {v.periods.validation[0]} to {v.periods.test[1]}, a team given a 2% to 10% chance of the playoffs made it about {replay ? pct1(((replay.periods.validation.calibration?.[1].happened ?? 0) * (replay.periods.validation.calibration?.[1].n ?? 0) + (replay.periods.test.calibration?.[1].happened ?? 0) * (replay.periods.test.calibration?.[1].n ?? 0)) / ((replay.periods.validation.calibration?.[1].n ?? 0) + (replay.periods.test.calibration?.[1].n ?? 0))) : "as often"} of the time. The full calibration table, including where it was off, is below.</li>
					<li>The model does not know about an injury, a quarterback change or a trade until it shows up in a betting line or a result.</li>
				</ul>

				<h2 id="data" className={h2}>Data and attribution</h2>
				<p className={para}>Observed facts, all from public sources, none of them ours:</p>
				<div className="mt-4 overflow-x-auto">
					<table className="w-full min-w-[640px] border-collapse text-sm">
						<thead>
							<tr>
								<th scope="col" className={th}>What</th>
								<th scope="col" className={th}>Source</th>
								<th scope="col" className={th}>Used for</th>
								<th scope="col" className={th}>Refreshed</th>
							</tr>
						</thead>
						<tbody>
							<tr><th scope="row" className={`${td} text-left font-normal`}>Schedule, final scores, closing point spreads, neutral sites, starting quarterbacks (1999 on)</th><td className={td}><a className="underline underline-offset-4" href="https://github.com/nflverse/nfldata" rel="noopener noreferrer" target="_blank">nflverse nfldata</a> games file, CC BY 4.0</td><td className={td}>Everything on this page</td><td className={td}>Every 30 minutes on game days</td></tr>
							<tr><th scope="row" className={`${td} text-left font-normal`}>Final scores in the hours before nflverse has them</th><td className={td}>ESPN&rsquo;s public scoreboard</td><td className={td}>Filling a finished game&rsquo;s score sooner; never overrides nflverse</td><td className={td}>With each refresh</td></tr>
							<tr><th scope="row" className={`${td} text-left font-normal`}>Play-by-play with expected points added (1999 on)</th><td className={td}><a className="underline underline-offset-4" href="https://github.com/nflverse/nflverse-data" rel="noopener noreferrer" target="_blank">nflverse-data</a> (nflfastR), CC BY 4.0</td><td className={td}>Research only: the efficiency and quarterback models tested below</td><td className={td}>When the back-tests are rerun</td></tr>
							<tr><th scope="row" className={`${td} text-left font-normal`}>Tiebreaking and draft-order rules</th><td className={td}>NFL Football Operations (operations.nfl.com)</td><td className={td}>Standings, seeding and draft order</td><td className={td}>Checked each season</td></tr>
						</tbody>
					</table>
				</div>
				<p className={para}>
					Everything else here is a <strong>model estimate</strong> made by Raiders Rundown: ratings, win chances, simulated seasons, playoff and draft odds. A third kind of number, a result the standings already{" "}
					<strong>prove</strong> (clinched, eliminated), is worked out separately from the simulation and labelled as such wherever it appears. A simulated chance of zero is never shown as elimination.
				</p>

				<h2 id="game-probabilities" className={h2}>How a game is priced</h2>
				<h3 className={h3}>A game with a posted spread</h3>
				<p className={para}>
					The home team&rsquo;s log-odds of winning are {model.line.slope.toFixed(3)} for every ten points it is favored by, a single number fitted on {model.fitSeasons[0]} to {model.fitSeasons[1]}. A 3-point favorite wins about{" "}
					{pct1(1 / (1 + Math.exp(-(model.line.slope * 3) / 10)))} of the time, a 7-point favorite about {pct1(1 / (1 + Math.exp(-(model.line.slope * 7) / 10)))}. Because these chances come from the betting market, the site&rsquo;s accuracy on
					these games is the market&rsquo;s accuracy, not evidence that we can out-forecast anyone.
				</p>
				<h3 className={h3}>A game with no spread yet</h3>
				<p className={para}>
					Log-odds = {model.far.home.toFixed(3)} for home field + {model.far.elo.toFixed(3)} per 100 points of Elo difference + {model.far.market.toFixed(3)} per 10 points of market-rating difference. The Elo rating (K = {model.elo.k}, {Math.round(model.elo.carry * 100)}% of last
					season carried over) is built from final scores and margins. The market rating is a ridge regression that finds the team strengths, in points, that best explain this season&rsquo;s spreads, with a game&rsquo;s weight halving every{" "}
					{model.market.halfLife} weeks. Opponent quality enters both: beating a weak team moves an Elo rating less than beating a strong one, and a spread is already a statement about both teams. The three weights were fitted, not chosen.
				</p>
				<h3 className={h3}>The independent model</h3>
				<p className={para}>
					For readers who want a forecast that owes nothing to a sportsbook, the back-tests also select the best model that never reads a line: a Bayesian (Kalman filter) rating of scoring margin whose settings were fitted by maximum
					likelihood, plus a quarterback adjustment (the starter&rsquo;s shrunken, time-decayed expected points added per dropback against the team&rsquo;s recent quarterback play). It picked {pct1(sel.accuracy)} of winners on the test seasons against{" "}
					{pct1(math.accuracy)} for the Elo on the rankings page, and it trails the closing line by {f4(sel.vsMarket[0])} in log loss. It does not drive the headline playoff odds, because for games weeks ahead it did not beat the production model (below; the two are close, and on the test seasons the difference is inside the noise). Since December 2026 it does drive{" "}
					<Link href="/rankings/math" className="underline underline-offset-4">The Math</Link> on the rankings page and the &ldquo;second opinion&rdquo; on the Rooting Guide.
				</p>

				<h2 id="two-models" className={h2}>Two models, and why they can disagree</h2>
				<p className={para}>
					The site publishes two forecasts on purpose. They share one simulation engine, one schedule file, one set of tiebreakers and one way of labelling a forecast, and they differ in exactly one thing: what a single game&rsquo;s win chance is made from.
				</p>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>The operational model</strong> (the Rooting Guide and the Playoff Machine) reads betting lines. A line carries injuries, quarterback changes and everything else the market knows, which is why nothing we built beats it. Its weakness is that it is not ours: it cannot be explained beyond &ldquo;the market says so&rdquo;.</li>
					<li><strong>The independent model</strong> (The Math on the rankings page, and the second opinion on the guide) never reads a line. It is a rating of scoring margin plus a quarterback term, and every number in it can be traced to results. It is less accurate, by the margin the tables below show.</li>
				</ul>
				<p className={para}>
					When the two give different playoff odds for a team, neither is a mistake. The gap is the most honest measure the site has of <em>model uncertainty</em>, the kind no amount of simulation removes. Every page says which model its numbers come from, in an &ldquo;About this forecast&rdquo; note that also carries the
					time it was built, the results it includes, and fingerprints of the schedule and ratings it used. Two pages showing the same model from the same fingerprints show the same numbers: with no picks made, the Playoff Machine shows the Rooting Guide&rsquo;s published odds rather than a fresh sample of its own.
				</p>

				<h2 id="uncertainty" className={h2}>Four kinds of uncertainty</h2>
				<p className={para}>These are different things, and the site tries not to blur them.</p>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>Simulation (Monte Carlo) error.</strong> The wobble from using {ROOTING_SIMS.toLocaleString("en-US")} simulated seasons instead of infinitely many: at most about {(100 * 0.5 / Math.sqrt(ROOTING_SIMS)).toFixed(1)} points. It says how exactly the computer worked out the model&rsquo;s answer, and nothing about whether the model is right. More simulations shrink only this.</li>
					<li><strong>Confidence intervals</strong> on back-test scores (the ranges in the tables). They say how much a score could differ with a different sample of past weeks. They are about our measurement of a model, not about any team.</li>
					<li><strong>Predictive uncertainty.</strong> The forecast itself. &ldquo;30%&rdquo; means that in about 30 of 100 seasons like this one, it happens. It is the largest of the four and cannot be reduced: games are not decided in advance. The calibration tables check that these percentages mean what they say.</li>
					<li><strong>Model uncertainty.</strong> The chance the model itself is off: wrong weights, a missing input, a league that has changed. The &ldquo;if the model were refit&rdquo; range beside a team&rsquo;s number covers only the weights, so it is too narrow. The gap between the two models is a second, blunter reading of it.</li>
				</ul>

				<h2 id="simulation" className={h2}>The season simulation</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>All 32 teams, every remaining game.</strong> Finished games keep their real result in every simulated season.</li>
					<li><strong>Team strength is uncertain, so outcomes are correlated.</strong> Each simulated season first draws how much better or worse every team really is than its rating (a normal draw with spread {model.sigma.toFixed(2)} on the log-odds scale, estimated from how much more real win totals vary than independent games would allow), and that draw applies to all of the team&rsquo;s games. Each game&rsquo;s average chance is unchanged. Replaying past seasons with this switched off made the playoff odds worse (table below).</li>
					<li><strong>Ties.</strong> A game ends level with the chance it reaches overtime (a fit on {tie.overtime.games.toLocaleString("en-US")} games, {tie.overtime.seasons[0]} to {tie.overtime.seasons[1]}) times the share of overtime games that ended tied under the ten-minute overtime ({tie.tieGivenOvertime.ties} of {tie.tieGivenOvertime.overtimeGames} since {tie.tieGivenOvertime.seasons[0]}): about {pct1(tiePickem)} for an even matchup.</li>
					<li><strong>Reproducible.</strong> Every random number is a hash of the simulation number and the game or team it belongs to. The same schedule and model always give the same file, a game keeps its dice when other games change, and two scenarios are compared on the same simulated seasons (common random numbers).</li>
					<li><strong>How many seasons.</strong> Sampling error follows counting theory: at {ROOTING_SIMS.toLocaleString("en-US")} seasons a probability is good to about {(100 * 0.5 / Math.sqrt(ROOTING_SIMS)).toFixed(1)} points at worst. Running more would not make the forecast better: the model&rsquo;s own error, measured in the tables below, is several times larger. More simulations only make the same answer steadier.</li>
				</ul>
				<div className="mt-4 overflow-x-auto">
					<table id="convergence" className="w-full min-w-[480px] border-collapse text-sm">
						<caption className="mb-2 text-left text-sm text-lab-muted">Sampling error measured on the current schedule: twelve separate batches at each size, error pooled over every team and goal.</caption>
						<thead><tr><th scope="col" className={th}>Simulated seasons</th><th scope="col" className={th}>Error between batches</th><th scope="col" className={th}>Error theory predicts</th><th scope="col" className={th}>Worst case (a 50% chance)</th></tr></thead>
						<tbody>
							{v.convergence.map((c) => (
								<tr key={c.sims}><th scope="row" className={`${td} text-left font-normal`}>{c.sims.toLocaleString("en-US")}</th><td className={td}>{(100 * c.observed).toFixed(2)} pts</td><td className={td}>{(100 * c.theory).toFixed(2)} pts</td><td className={td}>{(100 * c.worstCase).toFixed(2)} pts</td></tr>
							))}
						</tbody>
					</table>
				</div>

				<h2 id="tiebreakers" className={h2}>Tiebreakers and draft order</h2>
				<p className={para}>
					Division and wild-card ties go through the NFL&rsquo;s published steps in order: head-to-head (a sweep for three or more wild-card clubs), division record, common games (minimum four for a wild card), conference record, strength of victory and strength of
					schedule, restarting from the top whenever a step removes a club. Replayed on the final standings of the twenty seasons from 2006 to 2025, the engine produced the real playoff field and the real first-round byes every time.
				</p>
				<p className={para}>
					The remaining steps (points scored and allowed, net points, net touchdowns, coin toss) need final scores, which a projection does not have. A simulated tie that gets that far is settled by a fair draw that belongs to that simulated season. Before December 2026 those ties went to the
					team whose abbreviation came first in the alphabet. On the schedule of December 6, 2026, replacing that with the draw and adding simulated ties moved the most-affected team&rsquo;s playoff chance by 0.45 points and the average team&rsquo;s by 0.07.
				</p>
				<p className={para}>
					Draft slots for the teams that miss the playoffs follow the league&rsquo;s rule: worst record first, then the easier strength of schedule, then the standings tiebreakers in reverse. Checked against the first ten picks the NFL published for the 2025 draft. Two limits: a tie in both record and strength of
					schedule between clubs from different conferences goes straight to the draw, and the slot is the one a team&rsquo;s record earns, wherever a trade has sent the pick.
				</p>

				<h2 id="rooting-guide" className={h2}>The Rooting Guide&rsquo;s math</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>Baseline</strong>: the share of simulated seasons in which the team reaches the goal.</li>
					<li><strong>Chance given a result</strong>: the same share among the seasons where that side won the game. One pass answers every game, team and goal on the same seasons.</li>
					<li><strong>Swing</strong> (leverage): chance if the better result happens minus chance if the worse one does, in percentage points. Games are ranked by it.</li>
					<li><strong>Change from now</strong>: chance given the result minus the baseline. It equals the swing times the chance the result did not happen, so an upset moves the number more than an expected win; it is shown, but not used to rank.</li>
					<li><strong>Not additive</strong>: two games&rsquo; swings cannot be added. Each is measured with every other game left open, and results interact through the standings and tiebreakers. The Playoff Machine answers &ldquo;what if both happen&rdquo; exactly.</li>
					<li><strong>Too little to say</strong>: a side that came up in fewer than 120 simulated seasons is not quoted, and a swing inside three standard errors is listed as no real impact.</li>
				</ul>

				<h2 id="validation" className={h2}>Back-test results</h2>
				<p className={para}>
					Three periods, each with one job. Settings of every rating system were chosen on {v.periods.training[0]} to {v.periods.training[1]}. Models were compared and one picked on {v.periods.validation[0]} to {v.periods.validation[1]}. Then {v.periods.test[0]} to {v.periods.test[1]} was scored once and is reported whatever it said. Every forecast
					for a season comes from a model fitted only on earlier seasons, with ratings that had only seen earlier weeks. Lower log loss and Brier score are better; a coin flip scores 0.6931 and 0.25. Ranges are 95% intervals from resampling whole weeks, because games in the same week are not independent.
				</p>
				<h3 id="game-week" className={h3}>Forecasting a game at kickoff</h3>
				<p className={para}>
					Corrected in December 2026: this table was first headed &ldquo;at the start of its week&rdquo;, which was wrong for two of its rows. The closing spread and the rows that use the game&rsquo;s actual starting quarterback are both kickoff information, and they are compared with each other on that footing. The row that assumes last week&rsquo;s starter is the
					one a reader could have had at the start of the week; the difference between it and the actual-starter row is what knowing the starter is worth.
				</p>
				<GameWeekTable id="game-week-test" caption={`Test seasons ${test.seasons[0]} to ${test.seasons[1]}: ${test.games.toLocaleString("en-US")} regular-season games, scored once.`} rows={test.rows} />
				<GameWeekTable id="game-week-validation" caption={`Validation seasons ${val.seasons[0]} to ${val.seasons[1]}: ${val.games.toLocaleString("en-US")} games, used to choose between models.`} rows={val.rows} />
				<GameWeekTable id="game-week-live" caption={`The ${live.seasons[0]} season so far: ${live.games} games. Too few to separate most rows; the ranges say so.`} rows={live.rows} />

				<h3 id="weeks-ahead" className={h3}>Forecasting games weeks ahead (what the simulation runs on)</h3>
				<p className={para}>Before every week, every later game of that season was forecast from what was known then. Log loss by how far ahead the game was; the last column compares each model with the production model over all later weeks. One row was added in review: the production model as first tested was allowed the coming week&rsquo;s <em>closing</em> lines, which on the site it only sees before they close. The row &ldquo;without the coming week&rsquo;s closing lines&rdquo; removes them, so the
					production model&rsquo;s real standing lies between that row and its own.</p>
				{([["test", aheadT], ["validation", aheadV]] as const).map(([name, a]) => (
					<div key={name} className="mt-4 overflow-x-auto">
						<table id={`weeks-ahead-${name}`} className="w-full min-w-[720px] border-collapse text-sm">
							<caption className="mb-2 text-left text-sm text-lab-muted">{name === "test" ? "Test" : "Validation"} seasons {a.seasons[0]} to {a.seasons[1]}: {a.rows[0].n.toLocaleString("en-US")} forecasts.</caption>
							<thead>
								<tr>
									<th scope="col" className={th}>Forecast</th>
									<th scope="col" className={th}>Reads lines?</th>
									{horizons.map((h) => <th key={h} scope="col" className={th}>{h}</th>)}
									<th scope="col" className={th}>vs. production (95% range)</th>
								</tr>
							</thead>
							<tbody>
								{a.rows.map((r) => (
									<tr key={r.label} className={r.production ? "bg-lab-tint font-semibold" : undefined}>
										<th scope="row" className={`${td} text-left font-normal`}>{r.label}</th>
										<td className={td}>{r.kind === "market" ? "Yes" : "No"}</td>
										{horizons.map((h) => <td key={h} className={td}>{f4(r.logLoss[h])}</td>)}
										<td className={td}>{r.production ? "—" : range(r.vsProduction)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				))}

				<h3 id="season-replay" className={h3}>Were the playoff odds right?</h3>
				<p className={para}>
					Each season from 2006 to 2025 was replayed through the site&rsquo;s own simulation before every week, with the ratings and weights it would have had then, and the playoff odds compared with what happened. A row of the table is every team-week the model put in that range.
					Team-weeks are far from independent (one team has up to eighteen of them, and a season has one playoff field), so read the differences as rough.
				</p>
				{replay ? (
					<div className="mt-4 overflow-x-auto">
						<table id="playoff-calibration" className="w-full min-w-[560px] border-collapse text-sm">
							<caption className="mb-2 text-left text-sm text-lab-muted">Playoff chance the model gave, and how often those teams made the playoffs.</caption>
							<thead>
								<tr>
									<th scope="col" className={th}>Model said</th>
									<th scope="col" className={th}>{v.periods.validation[0]}-{v.periods.validation[1]}: forecast</th>
									<th scope="col" className={th}>Made it</th>
									<th scope="col" className={th}>Team-weeks</th>
									<th scope="col" className={th}>{v.periods.test[0]}-{v.periods.test[1]}: forecast</th>
									<th scope="col" className={th}>Made it</th>
									<th scope="col" className={th}>Team-weeks</th>
								</tr>
							</thead>
							<tbody>
								{(replay.periods.validation.calibration ?? []).map((b, i) => {
									const t = replay.periods.test.calibration?.[i]
									return (
										<tr key={b.lo}>
											<th scope="row" className={`${td} text-left font-normal`}>{Math.round(b.lo * 100)}% to {Math.round(b.hi * 100)}%</th>
											<td className={td}>{pct1(b.forecast)}</td><td className={td}>{pct1(b.happened)}</td><td className={td}>{b.n}</td>
											<td className={td}>{t ? pct1(t.forecast) : "—"}</td><td className={td}>{t ? pct1(t.happened) : "—"}</td><td className={td}>{t ? t.n : "—"}</td>
										</tr>
									)
								})}
							</tbody>
						</table>
					</div>
				) : null}
				<p className={para}>
					In {v.periods.validation[0]} to {v.periods.validation[1]} the odds were close at every level. In {v.periods.test[0]} to {v.periods.test[1]} they were too confident in the middle: teams given 10% to 25% made the playoffs about a quarter of the time, and teams given 75% to 90% about three times in four. Five seasons cannot say whether that is the model or
					those seasons, so the model has not been changed to fit them; treat a mid-range number as carrying several points of doubt beyond the range printed next to it.
				</p>
				<div className="mt-4 overflow-x-auto">
					<table id="season-brier" className="w-full min-w-[640px] border-collapse text-sm">
						<caption className="mb-2 text-left text-sm text-lab-muted">Brier score of the playoff odds (lower is better), and the difference from the production setting with a 95% range from resampling seasons.</caption>
						<thead>
							<tr>
								<th scope="col" className={th}>Simulation</th>
								<th scope="col" className={th}>{v.periods.validation[0]}-{v.periods.validation[1]}</th>
								<th scope="col" className={th}>vs. production</th>
								<th scope="col" className={th}>{v.periods.test[0]}-{v.periods.test[1]}</th>
								<th scope="col" className={th}>vs. production</th>
							</tr>
						</thead>
						<tbody>
							{[
								...(coin ? [{ label: "Every remaining game a coin flip", run: coin, prod: false }] : []),
								...sigmas.map((r) => ({ label: `Production model, team-strength spread ${r.sigma === 0 ? "0 (independent games)" : r.sigma}${Math.abs(r.sigma - model.sigma) < 1e-6 ? " (in production)" : ""}`, run: r, prod: Math.abs(r.sigma - model.sigma) < 1e-6 })),
								...(indep ? [{ label: "Independent model (no betting lines)", run: indep, prod: false }] : []),
							].map(({ label, run, prod }) => (
								<tr key={label} className={prod ? "bg-lab-tint font-semibold" : undefined}>
									<th scope="row" className={`${td} text-left font-normal`}>{label}</th>
									<td className={td}>{f4(run.periods.validation.playoffs.brier)}</td>
									<td className={td}>{prod ? "—" : range(run.periods.validation.playoffs.vsProduction)}</td>
									<td className={td}>{f4(run.periods.test.playoffs.brier)}</td>
									<td className={td}>{prod ? "—" : range(run.periods.test.playoffs.vsProduction)}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<p className={para}>
					The team-strength spread in production ({model.sigma.toFixed(2)}) was estimated on {model.fitSeasons[0]} to {model.fitSeasons[1]}, which overlaps these seasons, so the rows above are a sensitivity check and not an out-of-sample choice. They show the result does not hinge on the exact value{noShock ? `, and that treating games as independent coin flips at fixed odds scored ${f4(noShock.periods.test.playoffs.brier)} on the test seasons against ${f4(replay?.periods.test.playoffs.brier ?? 0)}` : ""}.
				</p>

				<h2 id="experiments" className={h2}>What we tried and did not adopt</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>Replacing the production ratings with a Bayesian rating and a quarterback adjustment.</strong> Better than any Elo for the coming week. For games weeks ahead it was behind the production model on the validation seasons; on the test seasons, once the production model is denied closing lines it would not have had, the two are inside each other&rsquo;s noise. Not adopted for the headline simulation; adopted as the site&rsquo;s independent model.</li>
					{avail ? (
						<li><strong>An injury adjustment.</strong> See <a href="#availability" className="underline underline-offset-4">player availability</a> below: real after the fact, not reliably useful before kickoff, so it is shown as context and left out of the forecasts.</li>
					) : null}
					<li><strong>Adding our features on top of the spread.</strong> No gain in either period: the line already contains them.</li>
					<li><strong>Opponent-adjusted offense and defense per play</strong> (expected points added, passing and rushing separately). On its own about as good as a rating from scores; added to one, nothing.</li>
					<li><strong>A rating built from play-by-play efficiency instead of points.</strong> Slightly worse than the rating from points, and no better combined with it.</li>
					<li><strong>Rest days, bye weeks and division games.</strong> No measurable effect on top of the ratings.</li>
					<li><strong>Gradient boosting.</strong> Lost to a three-number linear model on the validation seasons, which is what a few thousand noisy games usually do to a flexible model.</li>
					<li><strong>The quarterback adjustment for games weeks away.</strong> It helps when the starter is known; assuming last week&rsquo;s starter for later games added nothing.</li>
				</ul>
				<p className={para}>One thing the tests exposed in our own pages: the Elo behind the rankings page&rsquo;s &ldquo;Math&rdquo; is too timid. On the test seasons its calibration slope was {math.calSlope.toFixed(2)} where 1 is calibrated, meaning its forecasts sat about half as far from 50% as the results justified; recalibrating it closes{" "}
					{Math.round((100 * (math.logLoss - pick(test.rows, "\"The Math\" Elo, recalibrated").logLoss)) / (math.logLoss - sel.logLoss))}% of its gap to the independent model above. That page now runs on the independent model above; the old Elo is still available there, labelled as retired.</p>

				{avail ? (
					<>
						<h2 id="availability" className={h2}>Player availability</h2>
						<p className={para}>
							The site now tracks who is missing: one table joins rosters, snap counts and injury reports for {avail.seasons[0]} to {avail.seasons[1]}, so a player&rsquo;s role (his share of his unit&rsquo;s snaps over the previous four games) and his status sit side by side. A &ldquo;regular&rdquo; is anyone at {Math.round(avail.regularShare * 100)}% or more.
							Three questions were tested, each on seasons the numbers were not fitted on.
						</p>
						<h3 className={h3}>Does a listed player play?</h3>
						<div className="mt-3 overflow-x-auto">
							<table id="availability-status" className="w-full min-w-[480px] border-collapse text-sm">
								<caption className="mb-2 text-left text-sm text-lab-muted">Final injury-report status against whether the player took a snap. The forecast for each season comes from earlier seasons only.</caption>
								<thead>
									<tr>
										<th scope="col" className={th}>Final status</th>
										<th scope="col" className={th}>Forecast to play</th>
										<th scope="col" className={th}>Played</th>
										<th scope="col" className={th}>Player-games</th>
									</tr>
								</thead>
								<tbody>
									{Object.entries(avail.playByStatus).map(([k, r]) => (
										<tr key={k}>
											<th scope="row" className={`${td} text-left font-normal`}>{k}</th>
											<td className={td}>{pct1(r.forecast)}</td>
											<td className={td}>{pct1(r.played)}</td>
											<td className={td}>{r.n.toLocaleString("en-US")}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<h3 className={h3}>Does knowing who is out improve the game forecast?</h3>
						<div className="mt-3 overflow-x-auto">
							<table id="availability-ablation" className="w-full min-w-[640px] border-collapse text-sm">
								<caption className="mb-2 text-left text-sm text-lab-muted">
									{avail.ablation.games.toLocaleString("en-US")} games, {avail.ablation.seasons[0]} to {avail.ablation.seasons[1]}, walk-forward. &ldquo;Lineup missing&rdquo; is the snap share of absent regulars. Negative is better.
								</caption>
								<thead>
									<tr>
										<th scope="col" className={th}>Model</th>
										<th scope="col" className={th}>Log loss</th>
										<th scope="col" className={th}>Change from its base (95% range)</th>
									</tr>
								</thead>
								<tbody>
									{avail.ablation.rows.map((r) => (
										<tr key={r.model}>
											<th scope="row" className={`${td} text-left font-normal`}>{r.model}</th>
											<td className={td}>{f4(r.logLoss)}</td>
											<td className={td}>{r.model === r.base ? "base" : `${range(r.vsBase)} vs. ${r.base}`}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<p className={para}>
							Read the rows in pairs. Knowing who <em>actually</em> sat out helps the independent model, which is hindsight. Using only the final injury report, which is what a forecast can have, the gain shrinks and its range includes zero. Added to the closing spread it does nothing, because the line has already moved on the news.
							So no injury adjustment is applied to any forecast on the site. The table is kept as context beside the forecasts and for &ldquo;what if&rdquo; reading, which is what the evidence supports.
						</p>
						<h3 className={h3}>When does a missing player come back?</h3>
						<p className={para}>
							Public data has no return dates and the site does not invent them. What it can give is a base rate: of regulars who missed a game, how many were back the next game, within two, within three, or not again that season, by how long they had been out and whether they were on the active roster or a reserve list. Rates were
							measured on {avail.returnTiming.fit[0]} to {avail.returnTiming.fit[1]} and checked on {avail.returnTiming.check[0]} to {avail.returnTiming.check[1]} ({avail.returnTiming.absences.toLocaleString("en-US")} absences; Brier score {avail.returnTiming.brierTable.toFixed(4)} against {avail.returnTiming.brierFlat.toFixed(4)} for one flat rate).
							Reserve-list rates shown on the site use 2022 onward only, because the injured-reserve rules changed that year. Being eligible to return (after four games on injured reserve) is not the same as being expected back, and the guide says so wherever it shows these rates.
						</p>
					</>
				) : null}

				<h2 id="schedule-strength" className={h2}>Remaining schedule strength</h2>
				<p className={para}>&ldquo;Strength of schedule&rdquo; means several different things, so the guide reports them separately instead of one blended number.</p>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>An average team&rsquo;s expected win rate</strong> against the opponents left, at the venues they will be played at. This is about the schedule alone, so it is the one ranked across the league. Its give-or-take comes from the uncertainty in each opponent&rsquo;s rating, and when several teams sit inside it the rank is called approximate.</li>
					<li><strong>The same without home field</strong>: opponent quality only.</li>
					<li><strong>Opponents&rsquo; average rating in points</strong>, the easiest to read and the least exact, since a win chance is not a straight line in points.</li>
					<li><strong>The team&rsquo;s own expected wins</strong> in those games. This depends on the team as much as the schedule, so it is never called schedule strength.</li>
				</ul>
				<p className={para}>
					All four use the independent model&rsquo;s current ratings, with each opponent&rsquo;s current quarterback. The guide also re-rates the same remaining opponents as of every earlier week, which shows whether the road ahead has turned out easier or harder than it looked. (The draft-order tiebreaker called strength of schedule is a
					different thing again: opponents&rsquo; combined win percentage over the whole season, by rule.)
				</p>

				<h2 id="scenarios" className={h2}>Scenarios: conditioning is not forcing</h2>
				<p className={para}>The site answers &ldquo;what if this team wins?&rdquo; in two ways, and they are meant to differ.</p>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>Conditioning</strong> (the Rooting Guide). Among the simulated seasons, take the ones where the result happened and count. In those seasons the winner is, on average, a little better than its rating, because that is partly why it won, and its later games reflect that. This is the right answer to &ldquo;if I learn they won, what should I now believe?&rdquo;. A test checks the size of that shift against Bayes&rsquo; rule by direct integration.</li>
					<li><strong>Forcing</strong> (a pick in the Playoff Machine). Set the result by hand and simulate everything else as before. Nothing is learned about either team. This is the right answer to &ldquo;suppose it just happens&rdquo;.</li>
				</ul>
				<p className={para}>
					Two games at once are handled the same way as one: the simulated seasons are split four ways by who won both, and the goal is counted in each. The numbers obey the law of total probability (the four cells, weighted by how often each happens, give back the team&rsquo;s overall chance) and that is tested on every build. Two swings do not
					simply add, so the guide shows what adding would have said next to the real figure. A combination seen in too few simulated seasons is not quoted.
				</p>

				<h2 id="freshness" className={h2}>How fresh the numbers are</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>Results.</strong> On game days a job checks for new final scores every 30 minutes and rebuilds the guide when one arrives. Between rebuilds the page compares itself with the live scoreboard and says how many finished games it has not counted yet.</li>
					<li><strong>Betting lines.</strong> Read at each rebuild. Free sources keep no history, so from December 2026 every line the site sees is added to its own log with the time it was seen. Nothing before that date is reconstructed.</li>
					<li><strong>Injuries, inactives and roster moves.</strong> Refreshed from public weekly files, which lag the news by hours to days. They are shown as context and labelled with the week they cover.</li>
					<li><strong>Quarterback changes.</strong> The independent model assumes each team&rsquo;s most recent starter. An announced change can be entered by hand with its source; nothing guesses one.</li>
					<li><strong>Why a number changed.</strong> The guide compares the current forecast with the same model on last week&rsquo;s results (so the difference is the games played), lists the results that moved it most, and, once the log holds one, quotes the number actually published before.</li>
					<li><strong>When something fails.</strong> A rebuild that fails its checks is not published; the page keeps the last good numbers and says they are behind.</li>
				</ul>

				<h2 id="limitations" className={h2}>Known limits</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>Injuries and rosters.</strong> Injury reports and rosters are now read and shown, but they do not change a forecast (see player availability above). No depth chart or transaction feed is read, and a player&rsquo;s value is measured only by his share of snaps, which treats a guard and a quarterback alike. A change is priced only once it moves a betting line (the coming week) or a result. For games beyond the coming week, a team is assumed to be as strong as its ratings say, whoever is hurt today and whenever they return. We did not ship a per-player availability model. We tested the largest single-player effect, the quarterback: it improved forecasts only when the starter was known, which for the coming week the betting line already reflects, and public injury reports give a weekly status, not a return date, so there is nothing to project a later week from.</li>
					<li><strong>Spreads are closing lines in the back-tests</strong> and the lines posted at build time on the site. A line taken earlier in the week is slightly less informed than the close.</li>
					<li><strong>Expected points added</strong> comes from a model (nflfastR) fitted on many seasons at once, so the research models that use it are not perfectly &ldquo;as known at the time&rdquo;. The production model does not use it.</li>
					<li><strong>Home field</strong> has been worth less since 2019 (home teams won {pct1(0.5318)} of non-neutral games from 2019 to 2025, {pct1(0.5742)} from 2010 to 2018). The fitted home-field weight is an average over {model.fitSeasons[0]} to {model.fitSeasons[1]} and adapts only when the model is refitted.</li>
					<li><strong>The range shown beside a team&rsquo;s chance</strong> covers refits of the model&rsquo;s weights only. It is narrower than the real uncertainty, as the calibration table shows.</li>
					<li><strong>Weather, travel, coaching changes and motivation</strong> (resting starters in Week 18) are not modeled.</li>
					<li><strong>Draft slots</strong> are the slots a team&rsquo;s own record earns. Who uses a pick is shown for first-round picks only, from a short hand-checked list of trades with its date; later rounds, compensatory picks and conditions that depend on playing time are not tracked. Slots stop at the 18 teams that miss the playoffs, because picks 19 to 32 depend on playoff results the simulation does not play out.</li>
					<li><strong>The back-test seasons have been looked at.</strong> {v.periods.test[0]} to {v.periods.test[1]} was scored once for the first model choices, then inspected again during review. Anything chosen after that is treated as chosen with those seasons in view, and the only untouched evidence from here on is the log of forecasts published before the games they describe.</li>
				</ul>

				<h2 id="versions" className={h2}>Version history</h2>
				<ul className="mt-3 grid list-disc gap-2 pl-5 leading-relaxed text-lab-soft">
					<li><strong>December 2026, second release.</strong> One labelled forecast contract on every page; the independent model replaces the old Elo on the rankings page; two-game scenario tables; remaining schedule strength; player availability as context; first-round pick ownership; a log of the betting lines the site sees; corrections to this page from an independent review (the kickoff table&rsquo;s heading, the closing-line row, the four kinds of uncertainty).</li>
					<li><strong>Engine {MODEL_VERSION}, December 2026.</strong> Simulated ties; a fair draw instead of alphabetical order for ties the standings cannot settle; draft-slot odds; a permanent log of every published forecast; this page and its back-tests. The win-chance model is unchanged because nothing beat it.</li>
					<li><strong>Engine 2, October 2026.</strong> One fitted ratings model for every playoff-odds page (spreads where posted, Elo plus market ratings elsewhere), uncertain team strength, ranges from refits.</li>
					<li><strong>Engine 1, October 2026.</strong> Elo from this season&rsquo;s scores only, starting every team level.</li>
				</ul>
				<p className={para}>The ratings model in use was fitted {day(model.generatedAt)} on {model.fitSeasons[0]} to {model.fitSeasons[1]}.{guide ? ` The guide's current numbers were built ${day(guide.generatedAt)} from results through Week ${guide.throughWeek}.` : ""} Since engine 3, every set of odds the guide publishes is added to a log that is never rewritten, so a forecast can be checked later against what it said at the time.</p>

				<h2 id="record" className={h2}>The record of published forecasts</h2>
				<p className={para}>
					Every time the guide is rebuilt from new results, the odds it publishes for all 32 teams are added to a file in the site&rsquo;s public repository (<code>data/lab/forecast-log.json</code>) with the forecast&rsquo;s contract: model and version, build time, the results it included, and fingerprints of the schedule and ratings. Entries are
					never recomputed or rewritten, so a forecast can be checked later against what was actually said, not against a reconstruction. To cite a forecast, give its build time and its key; both are in the &ldquo;About this forecast&rdquo; note on the page and in the log.
				</p>
				{record.length ? (
					<div className="mt-3 overflow-x-auto">
						<table id="forecast-record" className="w-full min-w-[560px] border-collapse text-sm">
							<caption className="mb-2 text-left text-sm text-lab-muted">The latest {record.length} of {recordTotal} published forecasts.</caption>
							<thead>
								<tr>
									<th scope="col" className={th}>Built</th>
									<th scope="col" className={th}>Key</th>
									<th scope="col" className={th}>Results through</th>
									<th scope="col" className={th}>Model</th>
								</tr>
							</thead>
							<tbody>
								{record.map((e) => (
									<tr key={`${e.at}-${e.key}`} id={`forecast-${e.key}`}>
										<th scope="row" className={`${td} text-left font-normal`}>{e.at}</th>
										<td className={td}><code>{e.key}</code></td>
										<td className={td}>Week {e.throughWeek} ({e.finals} finals)</td>
										<td className={td}>{e.contract ? `${e.contract.model} ${e.contract.modelVersion}` : `engine ${e.engine}`}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<p className={para}>The log is empty until the first rebuild after this release; nothing earlier has been back-filled, because a back-filled entry would be a reconstruction and the point of the log is that it holds none.</p>
				)}

				<h2 id="cite" className={h2}>Citing this work</h2>
				<p className={para}>
					The odds, simulations and back-tests are original work by Raiders Rundown and may be quoted with a link. Please cite the page and the date shown on it, since the numbers change with every result, for example: &ldquo;Raiders Rundown Sunday Rooting Guide, odds as of [date on the page], raidersrundown.com/lab/rooting-guide&rdquo;.
					Scores, schedules and spreads belong to their sources above. Each table on this page has its own address (for example <a className="underline underline-offset-4" href="#playoff-calibration">#playoff-calibration</a>).
				</p>
			</article>
		</div>
	)
}
