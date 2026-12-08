// Puts the Sunday Rooting Guide's data together: the main pass over every open game, the tie runs for the games a fan will be shown,
// what the last couple of weeks' results were worth, and a snapshot of the odds after each finished week. Pure and deterministic.
// scripts/rooting/build.ts reads the schedule file, calls this and writes data/lab/rooting.json.

import type { Game } from "../playoffs/types"
import { getModel } from "../ratings/data"
import type { RatingsModel } from "../ratings/model"
import {
	EXACT_MAX_OPEN,
	HISTORY_SIMS,
	MODEL_VERSION,
	PAIR_SIMS,
	simulatePairs,
	RANGE_DRAWS,
	RANGE_SIMS,
	ROOTING_SIMS,
	SWING_SIMS,
	TIE_SIMS,
	gamesThroughWeek,
	makeContext,
	replaysFor,
	resultOf,
	resultSwing,
	resultsKey,
	simulateBaseline,
	simulateConditional,
	simulateTie,
} from "./engine"
import { SEED_RULE, fingerprint, scheduleFingerprint } from "../forecast/contract"
import { actionable, rankGames, tieTargets } from "./guide"

/** The model behind the Rooting Guide and the Playoff Machine: the one that reads betting lines. */
export const OPERATIONAL_MODEL = "rr-operational"
import { type Combo, type CompletedGame, DRAFT_SLOTS, GOALS, type Goal, type HistoryPoint, type RootingData, SCALE } from "./types"

/** How many of the most recent weeks with a played game get "what was this result worth" worked out. */
export const COMPLETED_WEEKS = 2
/** How many of a team's biggest games are paired with each other for the two-game tables. */
export const COMBO_TOP = 5

export type BuildOptions = {
	season: number
	generatedAt: string
	source: string
	sims?: number
	tieSims?: number
	swingSims?: number
	historySims?: number
	pairSims?: number
	exactMax?: number
	completedWeeks?: number
	/** Refits of the model replayed to measure model error, and how many of the simulated seasons they are replayed on. 0 draws turns it off. */
	rangeDraws?: number
	rangeSims?: number
	model?: RatingsModel
	/** The file from the last build. Snapshots whose results have not changed are reused instead of simulated again. */
	previous?: RootingData | null
	log?: (line: string) => void
}

const ints = (list: readonly number[]): number[] => list.map((v) => Math.round(v * SCALE))
/** Rounded outward, so a stored range never claims to be tighter than it was. */
const floors = (list: readonly number[]): number[] => list.map((v) => Math.floor(v * SCALE + 1e-9))
const ceils = (list: readonly number[]): number[] => list.map((v) => Math.ceil(v * SCALE - 1e-9))

/** The weeks in which every game has been played, in order. */
export function finishedWeeks(games: readonly Game[]): number[] {
	const left = new Map<string, number>()
	const weeks = new Set<number>()
	for (const g of games) {
		weeks.add(g.week)
		left.set(String(g.week), (left.get(String(g.week)) ?? 0) + (g.status === "final" ? 0 : 1))
	}
	return Array.from(weeks)
		.sort((a, b) => a - b)
		.filter((w) => left.get(String(w)) === 0)
}

export function buildRooting(games: readonly Game[], opts: BuildOptions): RootingData {
	const log = opts.log ?? (() => undefined)
	const sims = opts.sims ?? ROOTING_SIMS
	const tieSims = opts.tieSims ?? TIE_SIMS
	const swingSims = opts.swingSims ?? SWING_SIMS
	const historySims = opts.historySims ?? HISTORY_SIMS
	const exactMax = opts.exactMax ?? EXACT_MAX_OPEN

	const model = opts.model ?? getModel()
	const ctx = makeContext(games, undefined, { model })
	const finals = games.filter((g) => g.status === "final")
	const throughWeek = finals.reduce((m, g) => Math.max(m, g.week), 0)
	const lastFinal = finals.reduce<string | null>((m, g) => (g.date && (m === null || g.date > m) ? g.date : m), null)

	log(`main pass: ${ctx.open.length} open games`)
	const replays = replaysFor(ctx, model, opts.rangeDraws ?? RANGE_DRAWS)
	const cond = simulateConditional(ctx, { sims, exactMax, replays, rangeSims: opts.rangeSims ?? RANGE_SIMS })
	const data: RootingData = {
		version: MODEL_VERSION,
		season: opts.season,
		throughWeek,
		generatedAt: opts.generatedAt,
		resultsKey: resultsKey(games, { sims, tieSims, model }),
		finals: finals.length,
		open: ctx.open.length,
		sims: cond.sims,
		exact: cond.exact,
		tieSims,
		source: opts.source,
		lastFinal,
		model: { version: model.version, fitted: model.generatedAt, sigma: ctx.sigma, fitSeasons: model.fitSeasons },
		range: cond.range ? { draws: cond.range.draws, sims: cond.range.sims, lo: floors(cond.range.baselineLo), hi: ceils(cond.range.baselineHi) } : null,
		teams: ctx.teams,
		baseline: ints(cond.baseline),
		games: ctx.open.map((g, i) => ({
			id: g.id,
			week: g.week,
			away: g.awayTeam,
			home: g.homeTeam,
			date: g.date ?? null,
			time: g.time ?? null,
			pHome: Math.round(ctx.chances[i] * SCALE),
			line: ctx.lined[i],
			n: cond.games[i].n,
			H: ints(cond.games[i].H),
			A: ints(cond.games[i].A),
			swingLo: cond.games[i].swingLo ? floors(cond.games[i].swingLo as number[]) : [],
			swingHi: cond.games[i].swingHi ? ceils(cond.games[i].swingHi as number[]) : [],
		})),
		ties: {},
		completed: [],
		history: [],
		draft: { slots: DRAFT_SLOTS, dist: ints(cond.draft) },
		contract: {
			model: OPERATIONAL_MODEL,
			modelVersion: `${MODEL_VERSION}.${model.version}`,
			purpose: "market-informed",
			generatedAt: opts.generatedAt,
			dataCutoff: lastFinal,
			scheduleSnapshot: scheduleFingerprint(games),
			// the fitted model, every team's two ratings and every posted spread the open games are priced from
			ratingSnapshot: fingerprint([model.generatedAt, ...ctx.teams.map((t) => `${t}:${(ctx.strength.elo[t] ?? 1500).toFixed(2)}:${(ctx.strength.market[t] ?? 0).toFixed(3)}`), ...ctx.open.map((g) => `${g.id}@${g.spread ?? ""}`)]),
			availabilitySnapshot: null,
			simulation: { engine: MODEL_VERSION, seasons: cond.sims, seedRule: SEED_RULE, strengthSpread: ctx.sigma, ties: ctx.tieChances !== null },
			sources: ["nflverse nfldata games.csv (schedule, scores, point spreads), CC BY 4.0", "ESPN public scoreboard (final scores not yet in nflverse)"],
			method: "Posted point spread where there is one; otherwise Elo and market ratings with fitted weights. Season simulated with the NFL tiebreakers. See /lab/methodology.",
			limits: ["Reads no injury report or depth chart: an absence counts only once a betting line or a result reflects it.", "Spreads are the lines posted when the forecast was built.", "Draft slots are the ones a record earns; trades are not tracked."],
		},
		tieRate: Math.round(cond.tieRate * 1e6) / 1e6,
	}

	// Ties: only for the games a fan is shown (the top few for every team and goal), since each one needs its own run.
	const targets = tieTargets(data)
	log(`tie runs: ${targets.length} games`)
	for (const id of targets) {
		const index = ctx.open.findIndex((g) => g.id === id)
		if (index >= 0) data.ties[id] = ints(simulateTie(ctx, index, { sims: tieSims, exactMax }))
	}

	// Two games at once: for every team, its biggest few games for the playoffs and for a top-10 pick, pair by pair.
	const pairGoals: Goal[] = ["playoffs", "top10"]
	const pairTargets: { team: string; goal: Goal; a: string; b: string; f: number; i: number; j: number }[] = []
	const openIndex = new Map(ctx.open.map((g, i) => [g.id, i]))
	for (const team of data.teams) {
		for (const goal of pairGoals) {
			const top = actionable(rankGames(data, team, goal)).slice(0, COMBO_TOP)
			for (let x = 0; x < top.length; x++) {
				for (let y = x + 1; y < top.length; y++) {
					const i = openIndex.get(top[x].gameId)
					const j = openIndex.get(top[y].gameId)
					if (i === undefined || j === undefined) continue
					pairTargets.push({ team, goal, a: top[x].gameId, b: top[y].gameId, f: (ctx.teamIndex.get(team) as number) * GOALS.length + GOALS.indexOf(goal), i, j })
				}
			}
		}
	}
	log(`two-game tables: ${pairTargets.length}`)
	const pairs = simulatePairs(ctx, pairTargets, { sims: opts.pairSims ?? PAIR_SIMS, exactMax })
	const combos: Record<string, Combo[]> = {}
	pairTargets.forEach((t, k) => {
		const r = pairs[k]
		if (r.total <= 0) return
		const share = r.n.map((v) => Math.round((v / r.total) * SCALE)) as Combo["share"]
		const p = r.n.map((v, c) => (v > 0 ? Math.round((r.hits[c] / v) * SCALE) : 0)) as Combo["p"]
		;(combos[t.team] ??= []).push({ goal: t.goal, a: t.a, b: t.b, share, p, seasons: cond.exact ? 0 : (opts.pairSims ?? PAIR_SIMS) })
	})
	data.combos = combos

	// What the recent results were worth.
	const weeks = Array.from(new Set(finals.map((g) => g.week))).sort((a, b) => a - b)
	const recent = new Set(weeks.slice(-(opts.completedWeeks ?? COMPLETED_WEEKS)))
	const done: CompletedGame[] = []
	for (const g of finals.filter((x) => recent.has(x.week)).sort((a, b) => a.week - b.week || (a.id < b.id ? -1 : 1))) {
		const result = resultOf(g)
		if (!result || g.homeScore === null || g.awayScore === null) continue
		log(`swing: ${g.id}`)
		const swing = result === "T" ? null : resultSwing(games, g.id, { sims: swingSims, exactMax }, undefined, model)
		done.push({ id: g.id, week: g.week, away: g.awayTeam, home: g.homeTeam, awayScore: g.awayScore, homeScore: g.homeScore, result, swing: swing ? ints(swing) : [] })
	}
	data.completed = done

	// Snapshots after each finished week.
	const reuse = new Map((opts.previous?.history ?? []).map((h) => [h.key, h]))
	const history: HistoryPoint[] = []
	for (const w of finishedWeeks(games)) {
		const through = gamesThroughWeek(games, w)
		const key = resultsKey(through, { sims: historySims, tieSims: 0, model })
		const old = reuse.get(key)
		if (old && old.week === w) {
			history.push(old)
			continue
		}
		log(`snapshot: week ${w}`)
		history.push({ week: w, key, p: ints(simulateBaseline(makeContext(through, undefined, { model }), { sims: historySims, exactMax })) })
	}
	data.history = history
	return data
}
