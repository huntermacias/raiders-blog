// The independent model: the site's forecast that never reads a betting line. A Bayesian (Kalman) rating of scoring margin plus a
// quarterback adjustment, selected and back-tested in docs/forecasting. Fitting and filtering happen offline in
// scripts/forecast/independent.py, which stores what the model knew after each week of the season; this file only applies it.
// Pure: no clock, no randomness.

import type { ForecastContract } from "../forecast/contract"

export type WeekState = {
	/** True when every game of the week had been played when the file was built. */
	complete: boolean
	/** Team strength in points against an average team, and the standard deviation of that estimate. In the order of `teams`. */
	rating: number[]
	sd: number[]
	/** Home field in points. */
	homeField: number
	/** Each team's most recent (or announced) starting quarterback: name, his value and the team's recent quarterback level, both in expected points added per dropback. */
	qbStarter: (string | null)[]
	qbValue: number[]
	qbTeam: number[]
	wins: number[]
	games: number[]
}

export type IndependentModel = {
	contract: ForecastContract
	season: number
	/** The latest week with a played game. */
	throughWeek: number
	teams: string[]
	/** Log-odds of a home win: home (not at a neutral site) + kf_margin x rating gap + qb_adj x quarterback gap (EPA per game). */
	win: { home: number; kf_margin: number; qb_adj: number }
	/** Expected home margin in points, same three terms. */
	margin: { home: number; kf_margin: number; qb_adj: number }
	dropbacksPerGame: number
	/** Spread of a team's true strength around its rating on the log-odds scale, for the season simulation. */
	sigma: number
	fitSeasons: [number, number]
	qbOverrides: Record<string, { qb: string; name?: string; source?: string; at?: string; value: number | null }>
	/** State after each week ("0" is before the season), keyed by week number. */
	weeks: Record<string, WeekState>
}

export function stateAfter(model: IndependentModel, week: number): WeekState | null {
	return model.weeks[String(week)] ?? null
}

/** The latest week the model has a state for, at or before `week`. */
export function latestWeek(model: IndependentModel, week: number = Infinity): number {
	let best = 0
	for (const k of Object.keys(model.weeks)) {
		const w = Number(k)
		if (w <= week && w > best) best = w
	}
	return best
}

const idx = (model: IndependentModel, team: string) => model.teams.indexOf(team)

/** A team's quarterback adjustment in expected points per game: the starter against the team's recent quarterback play. */
export function qbAdjustment(model: IndependentModel, s: WeekState, team: string): number {
	const i = idx(model, team)
	return i < 0 ? 0 : (s.qbValue[i] - s.qbTeam[i]) * model.dropbacksPerGame
}

export type Matchup = { home: string; away: string; neutral?: boolean }

/** What goes into one game's forecast, term by term, so a page can show why a team is favored. All in log-odds of a home win. */
export type GameTerms = { homeField: number; rating: number; quarterback: number; total: number }

export function gameTerms(model: IndependentModel, s: WeekState, g: Matchup): GameTerms {
	const h = idx(model, g.home)
	const a = idx(model, g.away)
	const homeField = g.neutral ? 0 : model.win.home
	const rating = h < 0 || a < 0 ? 0 : model.win.kf_margin * (s.rating[h] - s.rating[a])
	const quarterback = model.win.qb_adj * (qbAdjustment(model, s, g.home) - qbAdjustment(model, s, g.away))
	return { homeField, rating, quarterback, total: homeField + rating + quarterback }
}

export const homeLogit = (model: IndependentModel, s: WeekState, g: Matchup): number => gameTerms(model, s, g).total

export const homeChance = (model: IndependentModel, s: WeekState, g: Matchup): number => 1 / (1 + Math.exp(-homeLogit(model, s, g)))

/** Expected home margin in points. */
export function homeMargin(model: IndependentModel, s: WeekState, g: Matchup): number {
	const h = idx(model, g.home)
	const a = idx(model, g.away)
	if (h < 0 || a < 0) return 0
	return (g.neutral ? 0 : model.margin.home) + model.margin.kf_margin * (s.rating[h] - s.rating[a]) + model.margin.qb_adj * (qbAdjustment(model, s, g.home) - qbAdjustment(model, s, g.away))
}

/**
 * One number per team for ranking: points better than an average team on a neutral field with its current quarterback
 * (the rating, plus the quarterback adjustment converted to points with the margin weights).
 */
export function power(model: IndependentModel, s: WeekState, team: string): number {
	const i = idx(model, team)
	if (i < 0) return 0
	return model.margin.kf_margin * s.rating[i] + model.margin.qb_adj * qbAdjustment(model, s, team)
}

/** The chance a league-average team with an average quarterback would beat `opp`, at home, away or on a neutral field. */
export function referenceChance(model: IndependentModel, s: WeekState, opp: string, venue: "home" | "away" | "neutral"): number {
	const o = idx(model, opp)
	if (o < 0) return 0.5
	const edge = -(model.win.kf_margin * s.rating[o] + model.win.qb_adj * qbAdjustment(model, s, opp))
	const hf = venue === "home" ? model.win.home : venue === "away" ? -model.win.home : 0
	return 1 / (1 + Math.exp(-(edge + hf)))
}
