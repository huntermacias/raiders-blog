// The rating model behind "the math", in one place. Since December 2026 this is the site's independent model (lib/independent): a
// Bayesian rating of scoring margin plus a quarterback adjustment, the best forecast in the back-tests that never reads a betting
// line (see /lab/methodology). The Elo it replaced is still here, unchanged, as the fallback when the independent files do not
// cover a week and as the "previous Elo" view, so every number the page used to show can still be reproduced.
//
// Either way the page gets the same shape back: ratings on the familiar 1500 scale (25 points per point on the scoreboard),
// each game's effect on them, and the chance and margin of any matchup.

import type { IndependentOdds } from "../independent/build"
import { type IndependentModel, type WeekState, homeChance as indChance, homeMargin as indMargin, latestWeek, power, qbAdjustment, stateAfter } from "../independent/model"
import { type EloRun, type EloShift, type FinalGame, type Ratings, START_RATING, runElo } from "./elo"
import { type GameBox, type Underlying, underlying } from "./efficiency"
import { ELO_PER_POINT, expectedMargin, winChance } from "./season"

export type IndependentInput = {
	model: IndependentModel
	/** The season simulation built from it, when one matches the model state. */
	odds: IndependentOdds | null
	/** Whether a game is at a neutral site (the ESPN schedule the page uses does not say). */
	neutral?: (week: number, home: string, away: string) => boolean
}

export type Model = {
	/** Starting ratings (last season carried over), or none to start every team at 1500. Elo only. */
	prior?: Ratings | null
	/** Box scores of finished games: shown beside the ratings; they only move a rating in the Elo view. */
	boxes?: GameBox[]
	/** The independent model. When present and it covers the week, it is the model. */
	independent?: IndependentInput | null
}

/** What one team's rating is made of in the independent model, for the page's explanations. */
export type Makeup = { points: number; sd: number; strength: number; qb: string | null; qbPoints: number }

export type Rated = {
	kind: "independent" | "elo"
	/** Each game's rating shift (`log`), and the ratings after each week. */
	run: EloRun
	/** Ratings after `week` on the 1500 scale. */
	at: (week: number) => Ratings
	/** Box-score numbers per team after `week` (empty when there aren't enough box scores). */
	under: (week: number) => Record<string, Underlying>
	/** The chance the home team wins, and its expected margin, as the model stood after `week`. */
	chance: (week: number, home: string, away: string, edge?: number) => number
	margin: (week: number, home: string, away: string, edge?: number) => number
	/** Independent model only: what a team's rating is made of after `week`. */
	makeup: (week: number, team: string) => Makeup | null
	/** Independent model only: log-odds a home team gets for home field. */
	homeEdge: number | null
}

/** Whether the independent model can speak for every week up to `week`. */
export function covers(ind: IndependentInput | null | undefined, week: number): ind is IndependentInput {
	return Boolean(ind && ind.model && stateAfter(ind.model, week))
}

function rateIndependent(finished: FinalGame[], ind: IndependentInput, boxes: GameBox[]): Rated {
	const m = ind.model
	const scale = (s: WeekState): Ratings => Object.fromEntries(m.teams.map((t) => [t, START_RATING + ELO_PER_POINT * power(m, s, t)]))
	const byWeek: Record<number, Ratings> = {}
	const weeks = Array.from(new Set(finished.map((g) => g.week))).sort((a, b) => a - b)
	for (const w of weeks) {
		const s = stateAfter(m, w)
		if (s) byWeek[w] = scale(s)
	}
	const before = (w: number): Ratings => {
		for (let k = w - 1; k >= 0; k--) {
			const s = stateAfter(m, k)
			if (s) return scale(s)
		}
		return {}
	}
	const log: EloShift[] = []
	const played: Record<string, number> = {}
	for (const g of [...finished].sort((a, b) => a.week - b.week)) {
		const now = byWeek[g.week]
		const was = before(g.week)
		const d = (t: string) => (now && was[t] !== undefined ? (now[t] ?? START_RATING) - was[t] : 0)
		// A Bayesian rating is not zero-sum: each side's change is its own.
		log.push({ week: g.week, home: g.home, away: g.away, homeScore: g.homeScore, awayScore: g.awayScore, shiftHome: d(g.home), shiftAway: d(g.away) })
		played[g.home] = (played[g.home] ?? 0) + 1
		played[g.away] = (played[g.away] ?? 0) + 1
	}
	const last = weeks.length ? weeks[weeks.length - 1] : 0
	const state = (week: number) => stateAfter(m, latestWeek(m, week)) as WeekState
	const unders = new Map<number, Record<string, Underlying>>()
	return {
		kind: "independent",
		run: { log, ratings: byWeek[last] ?? scale(state(last)), byWeek, played },
		at: (week) => byWeek[week] ?? scale(state(week)),
		under: (week) => {
			let u = unders.get(week)
			if (!u) unders.set(week, (u = underlying(boxes, week)))
			return u
		},
		chance: (week, home, away) => indChance(m, state(week), { home, away, neutral: ind.neutral?.(week, home, away) }),
		margin: (week, home, away) => indMargin(m, state(week), { home, away, neutral: ind.neutral?.(week, home, away) }),
		makeup: (week, team) => {
			const s = state(week)
			const i = m.teams.indexOf(team)
			if (i < 0) return null
			const qbPoints = m.margin.qb_adj * qbAdjustment(m, s, team)
			return { points: power(m, s, team), sd: s.sd[i], strength: m.win.kf_margin * s.rating[i] + m.win.qb_adj * qbAdjustment(m, s, team), qb: s.qbStarter[i], qbPoints }
		},
		homeEdge: m.win.home,
	}
}

function rateElo(finished: FinalGame[], model: Model): Rated {
	const run = runElo(finished, model.prior ?? {})
	const boxes = model.boxes ?? []
	const unders = new Map<number, Record<string, Underlying>>()
	const under = (week: number) => {
		let u = unders.get(week)
		if (!u) unders.set(week, (u = underlying(boxes, week)))
		return u
	}
	const at = (week: number): Ratings => {
		const base = run.byWeek[week] ?? run.ratings
		const u = under(week)
		const out: Ratings = { ...base }
		for (const [team, x] of Object.entries(u)) out[team] = (out[team] ?? 1500) + x.adj
		return out
	}
	const r = (week: number, t: string) => at(week)[t] ?? START_RATING
	return {
		kind: "elo",
		run,
		at,
		under,
		chance: (week, home, away, edge = 0) => winChance(r(week, home), r(week, away), edge),
		margin: (week, home, away, edge = 0) => expectedMargin(r(week, home), r(week, away), edge),
		makeup: () => null,
		homeEdge: null,
	}
}

export function rateSeason(finished: FinalGame[], model: Model = {}): Rated {
	const last = finished.reduce((m, g) => Math.max(m, g.week), 0)
	if (covers(model.independent, last)) return rateIndependent(finished, model.independent, model.boxes ?? [])
	return rateElo(finished, model)
}
