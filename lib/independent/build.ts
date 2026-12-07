// The independent model's season simulation: the same engine, tiebreakers, ties and draft order as the Rooting Guide (lib/rooting,
// lib/playoffs), fed with the independent model's win chances instead of the betting-line model's. One simulation per week of the
// season so far, so the page can show how the picture moved. scripts/independent/build.ts writes the result to
// data/lab/independent-odds.json. Pure and deterministic.

import { type ForecastContract, SEED_RULE, scheduleFingerprint } from "../forecast/contract"
import { rollerFor } from "../playoffs/odds"
import type { Game } from "../playoffs/types"
import { tieChance } from "../ratings/ties"
import { getModel } from "../ratings/data"
import { type Context, MODEL_VERSION, gamesThroughWeek, makeContext, scenarios } from "../rooting/engine"
import { GOALS } from "../rooting/types"
import { type IndependentModel, type WeekState, homeLogit, power, referenceChance, stateAfter } from "./model"

export const MAIN_SIMS = 20_000
export const HISTORY_SIMS = 3_000
export const MAX_WINS = 17

/** How hard a schedule is, several ways. "ref" numbers are about the schedule alone; "own" is about this team playing it. */
export type ScheduleStrength = {
	games: number
	/** Average opponent power rating (points better than average, with its current quarterback). Ignores where the game is played. */
	oppRating: number | null
	/** Win percentage a league-average team would be expected to post against these opponents at these venues. Lower is harder. */
	refWinPct: number | null
	/** One standard deviation of refWinPct from the uncertainty in the opponents' ratings. */
	refWinSd: number | null
	/** The same on a neutral field: opponent quality with the home/away split taken out. */
	neutralWinPct: number | null
	/** Wins this team is expected to add in these games. */
	ownWins: number
}

export type TeamOutlook = {
	record: { w: number; l: number; t: number }
	projWins: number
	playoffs: number
	division: number
	topSeed: number
	top5: number
	top10: number
	/** Chance of finishing with exactly k wins (a tie counts half and is rounded down), k = 0..17. */
	winsDist: number[]
	remaining: ScheduleStrength
	played: ScheduleStrength
}

export type WeekOutlook = { week: number; sims: number; teams: Record<string, TeamOutlook> }

export type IndependentOdds = {
	contract: ForecastContract
	season: number
	throughWeek: number
	/** Final scores the schedule file has that the ratings had not seen when they were built (0 when they agree). */
	lagging: number
	weeks: Record<string, WeekOutlook>
}

function strength(model: IndependentModel, s: WeekState, games: readonly Game[], team: string, want: (g: Game) => boolean): ScheduleStrength {
	const mine = games.filter((g) => (g.homeTeam === team || g.awayTeam === team) && want(g))
	if (!mine.length) return { games: 0, oppRating: null, refWinPct: null, refWinSd: null, neutralWinPct: null, ownWins: 0 }
	let opp = 0
	let ref = 0
	let neutral = 0
	let variance = 0
	let own = 0
	for (const g of mine) {
		const home = g.homeTeam === team
		const o = home ? g.awayTeam : g.homeTeam
		const venue = g.neutral ? "neutral" : home ? "home" : "away"
		const p = referenceChance(model, s, o, venue)
		opp += power(model, s, o)
		ref += p
		neutral += referenceChance(model, s, o, "neutral")
		// delta method: d p / d rating = p (1 - p) x weight; opponents' rating errors treated as independent
		const sd = s.sd[model.teams.indexOf(o)] ?? 0
		variance += (p * (1 - p) * model.win.kf_margin * sd) ** 2
		const ph = 1 / (1 + Math.exp(-homeLogit(model, s, { home: g.homeTeam, away: g.awayTeam, neutral: g.neutral })))
		own += home ? ph : 1 - ph
	}
	const n = mine.length
	return { games: n, oppRating: opp / n, refWinPct: ref / n, refWinSd: Math.sqrt(variance) / n, neutralWinPct: neutral / n, ownWins: own }
}

function contextFor(games: readonly Game[], model: IndependentModel, s: WeekState): Context {
	const base = makeContext(games, undefined, { sigma: model.sigma })
	const logits = base.open.map((g) => homeLogit(model, s, { home: g.homeTeam, away: g.awayTeam, neutral: g.neutral }))
	const line = getModel().line.slope
	const ties = logits.map((l) => tieChance(l, line))
	return { ...base, logits, chances: logits.map((l) => 1 / (1 + Math.exp(-l))), lined: logits.map(() => false), sigma: model.sigma, tieChances: ties, roll: rollerFor(base.open, logits, model.sigma, ties) }
}

export function outlookFor(games: readonly Game[], model: IndependentModel, s: WeekState, week: number, sims: number): WeekOutlook {
	const ctx = contextFor(games, model, s)
	const T = ctx.teams.length
	const NG = GOALS.length
	const hits = new Float64Array(T * NG)
	const dist = new Float64Array(T * (MAX_WINS + 1))
	const winsSum = new Float64Array(T)
	const base = new Float64Array(T)
	const rec = ctx.teams.map(() => ({ w: 0, l: 0, t: 0 }))
	for (const g of games) {
		if (g.status !== "final" || g.homeScore === null || g.awayScore === null) continue
		const h = ctx.teamIndex.get(g.homeTeam) as number
		const a = ctx.teamIndex.get(g.awayTeam) as number
		if (g.homeScore > g.awayScore) {
			rec[h].w++
			rec[a].l++
		} else if (g.homeScore < g.awayScore) {
			rec[a].w++
			rec[h].l++
		} else {
			rec[h].t++
			rec[a].t++
		}
	}
	rec.forEach((r, i) => (base[i] = r.w + r.t / 2))
	const oh = ctx.open.map((g) => ctx.teamIndex.get(g.homeTeam) as number)
	const oa = ctx.open.map((g) => ctx.teamIndex.get(g.awayTeam) as number)
	const wins = new Float64Array(T)
	let total = 0
	const exact = ctx.open.length === 0
	scenarios(ctx, { sims: exact ? 0 : sims, exact }, (codes, w, flags) => {
		total += w
		wins.set(base)
		for (let i = 0; i < codes.length; i++) {
			if (codes[i] === 0) wins[oh[i]] += 1
			else if (codes[i] === 1) wins[oa[i]] += 1
			else {
				wins[oh[i]] += 0.5
				wins[oa[i]] += 0.5
			}
		}
		for (let t = 0; t < T; t++) {
			winsSum[t] += w * wins[t]
			dist[t * (MAX_WINS + 1) + Math.min(MAX_WINS, Math.floor(wins[t]))] += w
			for (let k = 0; k < NG; k++) if (flags[t * NG + k]) hits[t * NG + k] += w
		}
	})
	const teams: Record<string, TeamOutlook> = {}
	const r4 = (v: number) => Math.round(v * 1e4) / 1e4
	ctx.teams.forEach((id, t) => {
		const p = (k: number) => (total > 0 ? r4(hits[t * NG + k] / total) : 0)
		const remaining = strength(model, s, games, id, (g) => g.status !== "final")
		const played = strength(model, s, games, id, (g) => g.status === "final")
		const round = (x: ScheduleStrength): ScheduleStrength => ({ games: x.games, oppRating: x.oppRating === null ? null : Math.round(x.oppRating * 100) / 100, refWinPct: x.refWinPct === null ? null : r4(x.refWinPct), refWinSd: x.refWinSd === null ? null : r4(x.refWinSd), neutralWinPct: x.neutralWinPct === null ? null : r4(x.neutralWinPct), ownWins: Math.round(x.ownWins * 100) / 100 })
		teams[id] = {
			record: rec[t],
			projWins: total > 0 ? Math.round((winsSum[t] / total) * 100) / 100 : base[t],
			playoffs: p(0),
			division: p(1),
			topSeed: p(2),
			top5: p(3),
			top10: p(4),
			winsDist: Array.from({ length: MAX_WINS + 1 }, (_, k) => (total > 0 ? r4(dist[t * (MAX_WINS + 1) + k] / total) : 0)),
			remaining: round(remaining),
			played: round(played),
		}
	})
	return { week, sims: exact ? 0 : sims, teams }
}

export function buildIndependentOdds(schedule: readonly Game[], model: IndependentModel, opts: { generatedAt: string; sims?: number; historySims?: number; log?: (line: string) => void } = { generatedAt: "" }): IndependentOdds {
	const weeks: Record<string, WeekOutlook> = {}
	const all = Object.keys(model.weeks).map(Number).sort((a, b) => a - b)
	const last = all[all.length - 1]
	for (const w of all) {
		const s = stateAfter(model, w) as WeekState
		// The latest week is the schedule as it stands (a week in progress keeps the games already played); earlier weeks are wound back.
		const games = w === last ? schedule : gamesThroughWeek(schedule, w)
		opts.log?.(`independent outlook: week ${w}`)
		weeks[String(w)] = outlookFor(games, model, s, w, w === last ? opts.sims ?? MAIN_SIMS : opts.historySims ?? HISTORY_SIMS)
	}
	const finals = schedule.filter((g) => g.status === "final").length
	const seen = (stateAfter(model, last) as WeekState).games.reduce((a, b) => a + b, 0) / 2
	return {
		contract: {
			...model.contract,
			generatedAt: opts.generatedAt,
			scheduleSnapshot: scheduleFingerprint(schedule),
			simulation: { engine: MODEL_VERSION, seasons: opts.sims ?? MAIN_SIMS, seedRule: SEED_RULE, strengthSpread: model.sigma, ties: true },
		},
		season: model.season,
		throughWeek: model.throughWeek,
		lagging: Math.max(0, finals - seen),
		weeks,
	}
}
