// What the page says before a reader has to look at a chart: a few one-line findings, each read straight off the forecast's own
// numbers, and the series behind the page's charts. Nothing here is computed afresh; every figure is one the engine already
// produced (rooting.json, independent-odds.json, the availability file). No finding gives a cause the data does not hold. Pure.

import type { AbsentPlayer } from "../availability/data"
import type { ChangeExplanation } from "../forecast/explain"
import type { IndependentOdds, TeamOutlook } from "../independent/build"
import { type IndependentModel, homeChance, latestWeek, power, stateAfter } from "../independent/model"
import type { ScheduleRank } from "../independent/schedule"
import { teamByAbbr } from "../nfl"
import type { Game } from "../playoffs/types"
import { type ComboView, type Recommendation, baselineOf, isDraftGoal, pctText, teamIndex } from "./guide"
import { GOALS, type Goal, type RootingData, SCALE } from "./types"

const nick = (abbr: string) => teamByAbbr(abbr).nick
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`
const pts = (v: number) => {
	const n = Math.abs(v * 100)
	const t = n >= 9.95 ? n.toFixed(0) : n.toFixed(1)
	return `${t} ${t === "1" || t === "1.0" ? "point" : "points"}`
}

export const INDEPENDENT_KEY: Record<Goal, "playoffs" | "division" | "topSeed" | "top5" | "top10"> = { playoffs: "playoffs", division: "division", bye: "topSeed", top5: "top5", top10: "top10" }

// ---------------------------------------------------------------------------------------------- the team's own remaining games

export type OwnRow = {
	gameId: string
	week: number
	opp: string
	venue: "vs" | "at" | "neutral"
	/** The headline model's chance the team wins, and whether it comes from a posted line. Null when the game is not in the guide. */
	chance: number | null
	line: boolean
	/** The independent model's chance, and the opponent's rating in points against an average team. Null without the ratings. */
	independent: number | null
	oppRating: number | null
}

export function ownSchedule(data: RootingData, schedule: readonly Game[], team: string, model: IndependentModel | null): OwnRow[] {
	const priced = new Map(data.games.map((g) => [g.id, g]))
	const s = model ? stateAfter(model, latestWeek(model)) : null
	return schedule
		.filter((g) => g.status !== "final" && (g.homeTeam === team || g.awayTeam === team))
		.sort((a, b) => a.week - b.week)
		.map((g) => {
			const home = g.homeTeam === team
			const opp = home ? g.awayTeam : g.homeTeam
			const p = priced.get(g.id)
			const pHome = model && s ? homeChance(model, s, { home: g.homeTeam, away: g.awayTeam, neutral: g.neutral }) : null
			return {
				gameId: g.id,
				week: g.week,
				opp,
				venue: g.neutral ? ("neutral" as const) : home ? ("vs" as const) : ("at" as const),
				chance: p ? (home ? p.pHome / SCALE : 1 - p.pHome / SCALE) : null,
				line: p ? p.line : false,
				independent: pHome === null ? null : home ? pHome : 1 - pHome,
				oppRating: model && s ? power(model, s, opp) : null,
			}
		})
}

// ---------------------------------------------------------------------------------------------- the season so far, week by week

export type SeriesPoint = { week: number; p: number }

/**
 * The team's chance at the goal after each week. `headline` is today's headline model run again on each week's results (what it
 * would have said, not what the site published); its last point is the current number. `independent` is the independent model's
 * stored simulation for each week, week 0 being before the first game.
 */
export function historySeries(data: RootingData, team: string, goal: Goal, odds: IndependentOdds | null): { headline: SeriesPoint[]; independent: SeriesPoint[] } {
	const t = teamIndex(data, team)
	const idx = t * GOALS.length + GOALS.indexOf(goal)
	const headline: SeriesPoint[] = t < 0 ? [] : [...data.history].sort((a, b) => a.week - b.week).map((h) => ({ week: h.week, p: h.p[idx] / SCALE }))
	const now = baselineOf(data, team, goal)
	if (now !== null) {
		const last = headline[headline.length - 1]
		if (last && last.week >= data.throughWeek) last.p = now
		else headline.push({ week: data.throughWeek, p: now })
	}
	const key = INDEPENDENT_KEY[goal]
	const independent: SeriesPoint[] = odds
		? Object.values(odds.weeks)
				.filter((w) => w.teams[team])
				.sort((a, b) => a.week - b.week)
				.map((w) => ({ week: w.week, p: (w.teams[team] as TeamOutlook)[key] }))
		: []
	return { headline, independent }
}

// ---------------------------------------------------------------------------------------------- the findings

export type Finding = { key: "game" | "pair" | "change" | "schedule" | "obstacle" | "roster" | "models"; label: string; text: string; href: string }

/** A pair of results is called realistic when both happen in at least this share of simulated seasons. */
export const REALISTIC = 0.05
/** The two models are said to disagree when they are at least this far apart. */
export const MODEL_GAP = 0.03

export type BriefInput = {
	team: string
	goal: Goal
	goalPhrase: string
	baseline: number
	live: boolean
	/** Every game that matters for this goal, biggest swing first (all weeks). */
	games: Recommendation[]
	pairs: ComboView[]
	change: ChangeExplanation | null
	rank: ScheduleRank | null
	own: OwnRow[]
	absences: (AbsentPlayer & { side: string })[]
	independent: number | null
	record: { w: number; l: number; t: number } | null
}

export function findings(x: BriefInput): Finding[] {
	const out: Finding[] = []
	const mine = nick(x.team)

	const top = x.live ? x.games.find((g) => g.best !== null) : undefined
	if (top) {
		const which = top.yours ? `their own, Week ${top.week} ${top.home === x.team ? "against" : "at"} the ${nick(top.home === x.team ? top.away : top.home)}` : `${nick(top.away)} at ${nick(top.home)} in Week ${top.week}`
		out.push({
			key: "game",
			label: "Biggest game left",
			text: `The game that moves the ${mine} most is ${which}: ${pctText(top.worstP as number)} one way, ${pctText(top.bestP as number)} the other.`,
			href: "#root",
		})
	}

	const pair = x.live ? x.pairs.find((p) => p.chance >= REALISTIC && p.p > x.baseline) : undefined
	if (pair) {
		const lose = (g: ComboView["a"]) => (g.winner === g.home ? g.away : g.home)
		const what = pair.a.winner === pair.b.winner ? `the ${nick(pair.a.winner)} beat the ${nick(lose(pair.a))} and the ${nick(lose(pair.b))}` : `the ${nick(pair.a.winner)} beat the ${nick(lose(pair.a))} and the ${nick(pair.b.winner)} beat the ${nick(lose(pair.b))}`
		out.push({ key: "pair", label: "Best realistic double", text: `If ${what}, the chance to ${x.goalPhrase} becomes ${pctText(pair.p)}. Both happen about ${pctText(pair.chance)} of the time.`, href: "#scenarios" })
	}

	const r = x.change?.replayed
	if (r && !r.withinNoise) {
		const big = x.change?.results[0]
		out.push({
			key: "change",
			label: "Since last week",
			text: `${r.change > 0 ? "Up" : "Down"} ${pts(r.change)} since Week ${r.week}, from ${pctText(r.before)} to ${pctText(x.baseline)}.${big ? ` The result that mattered most: ${big.away} ${big.awayScore}, ${big.home} ${big.homeScore}.` : ""}`,
			href: "#changes",
		})
	}

	const rk = x.rank
	if (rk && rk.rank !== null && rk.remaining.refWinPct !== null && rk.remaining.games > 0) {
		const easy = rk.of + 1 - rk.rank
		const place = rk.rank <= rk.of / 2 ? `${ordinal(rk.rank)}-hardest` : `${ordinal(easy)}-easiest`
		const finish = x.record ? ` Their own expected ${rk.remaining.ownWins.toFixed(1)} more wins would leave them near ${Math.round(x.record.w + rk.remaining.ownWins)}-${17 - x.record.t - Math.round(x.record.w + rk.remaining.ownWins)}.` : ""
		// The tension worth a sentence: an easy road with long odds, or a hard road with good ones.
		const easyRoad = easy <= 8
		const hardRoad = rk.rank <= 8
		const lead = !isDraftGoal(x.goal) && x.live && easyRoad && x.baseline < 0.2 ? "An easy road, and long odds anyway. " : !isDraftGoal(x.goal) && x.live && hardRoad && x.baseline > 0.6 ? "Good odds, with a hard road left. " : ""
		out.push({ key: "schedule", label: "The road left", text: `${lead}The ${mine} have the ${place} remaining schedule of ${rk.of}: an average team would win ${pctText(rk.remaining.refWinPct)} of these ${rk.remaining.games} games.${finish}`, href: "#road" })
	}

	const hardest = [...x.own].filter((g) => g.chance !== null).sort((a, b) => (a.chance as number) - (b.chance as number))[0]
	if (hardest && x.own.length > 1) {
		out.push({ key: "obstacle", label: "Hardest game left", text: `Week ${hardest.week} ${hardest.venue === "at" ? "at" : "against"} the ${nick(hardest.opp)}: a ${pctText(hardest.chance as number)} chance to win.`, href: "#road" })
	}

	const out0 = x.absences[0]
	if (out0) {
		const more = x.absences.length - 1
		out.push({
			key: "roster",
			label: "Who is missing",
			text: `${out0.name} (${out0.group}, ${Math.round(out0.share * 100)}% of ${out0.side} snaps) has missed ${out0.missed === 1 ? "the last game" : `the last ${out0.missed} games`}${more > 0 ? `; ${more} other ${more === 1 ? "regular is" : "regulars are"} out or in doubt` : ""}. Shown for context: it does not change these numbers.`,
			href: "#roster",
		})
	}

	if (x.independent !== null && Math.abs(x.independent - x.baseline) >= MODEL_GAP) {
		out.push({ key: "models", label: "Two models disagree", text: `The model that reads betting lines says ${pctText(x.baseline)}; the one that never does says ${pctText(x.independent)}. That gap is a difference between two methods, not a margin of error.`, href: "#road" })
	}
	return out
}

// ---------------------------------------------------------------------------------------------- two games at once, every stored table

export type PairTable = {
	id: string
	a: { gameId: string; away: string; home: string; week: number }
	b: { gameId: string; away: string; home: string; week: number }
	/** Cells in the order [a home & b home, a home & b away, a away & b home, a away & b away]. `enough` is false when the cell came up too rarely to quote. */
	cells: { p: number; share: number; enough: boolean; picks: Record<string, "H" | "A"> }[]
}

/** Fewest simulated seasons behind a cell for it to be quoted (the guide's own floor, MIN_BUCKET). */
const FLOOR = 120

export function pairTables(data: RootingData, team: string, goal: Goal): PairTable[] {
	const byId = new Map(data.games.map((g) => [g.id, g]))
	const out: PairTable[] = []
	for (const c of data.combos?.[team] ?? []) {
		if (c.goal !== goal) continue
		const ga = byId.get(c.a)
		const gb = byId.get(c.b)
		if (!ga || !gb) continue
		out.push({
			id: `${c.a}|${c.b}`,
			a: { gameId: ga.id, away: ga.away, home: ga.home, week: ga.week },
			b: { gameId: gb.id, away: gb.away, home: gb.home, week: gb.week },
			cells: [0, 1, 2, 3].map((k) => ({
				p: c.p[k] / SCALE,
				share: c.share[k] / SCALE,
				enough: c.seasons ? (c.share[k] / SCALE) * c.seasons >= FLOOR : true,
				picks: { [ga.id]: k < 2 ? ("H" as const) : ("A" as const), [gb.id]: k % 2 === 0 ? ("H" as const) : ("A" as const) },
			})),
		})
	}
	return out
}

/**
 * The best thing that can happen alongside the team's own next game going the way that helps: the other stored game and result
 * that, together with it, leave the highest chance. Null when no stored pair includes the game.
 */
export function bestHelp(tables: readonly PairTable[], gameId: string, team: string, helps: "win" | "loss"): { other: PairTable["a"]; winner: string; p: number; chance: number } | null {
	let best: { other: PairTable["a"]; winner: string; p: number; chance: number } | null = null
	for (const t of tables) {
		const mineIsA = t.a.gameId === gameId
		if (!mineIsA && t.b.gameId !== gameId) continue
		const mine = mineIsA ? t.a : t.b
		const other = mineIsA ? t.b : t.a
		const wantHome = (mine.home === team) === (helps === "win")
		for (let k = 0; k < 4; k++) {
			const mineHome = mineIsA ? k < 2 : k % 2 === 0
			const otherHome = mineIsA ? k % 2 === 0 : k < 2
			const cell = t.cells[k]
			if (mineHome !== wantHome || !cell.enough) continue
			if (!best || cell.p > best.p) best = { other, winner: otherHome ? other.home : other.away, p: cell.p, chance: cell.share }
		}
	}
	return best
}
