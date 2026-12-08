// How often a game ends in a tie, for the season simulation. Fitted offline by scripts/forecast/tie_model.py and stored in
// data/lab/tie-model.json; this file only applies it.
//
// A tie is too rare to model directly, so the chance is the product of two things that each have enough history behind them: the
// chance the game reaches overtime (which falls slightly as the matchup gets more lopsided) and the share of overtime games that
// end level under the ten-minute overtime in use since 2017.

import tieJson from "@/data/lab/tie-model.json"

export type TieModel = {
	generatedAt: string
	source: string
	overtime: { intercept: number; perPointOfSpread: number; seasons: [number, number]; games: number; overtimeGames: number }
	tieGivenOvertime: { rate: number; ties: number; overtimeGames: number; seasons: [number, number] }
}

const model = tieJson as unknown as TieModel

export function getTieModel(): TieModel {
	return model
}

/**
 * The chance a game ends in a tie, from the home team's log-odds of winning. `lineSlope` is the ratings model's own conversion
 * between a point spread and log-odds (log-odds = slope x spread / 10), used backwards here to express any game as a spread.
 */
export function tieChance(homeLogit: number, lineSlope: number, m: TieModel = model): number {
	const spread = lineSlope > 0 ? Math.abs((homeLogit * 10) / lineSlope) : 0
	const overtime = 1 / (1 + Math.exp(-(m.overtime.intercept + m.overtime.perPointOfSpread * spread)))
	return overtime * m.tieGivenOvertime.rate
}
