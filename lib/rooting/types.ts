// The shapes of the Sunday Rooting Guide's data. Plain types, no imports from the site, so the engine, the page, the share card and
// the tests can all use them.

import type { ForecastContract } from "../forecast/contract"

/**
 * What a fan can root for: make the playoffs, win the division, take the conference's top seed (the bye), or, for a season that has
 * gone the other way, finish with one of the first five or first ten picks of the draft (the slot the record earns; trades are not tracked).
 */
export type Goal = "playoffs" | "division" | "bye" | "top5" | "top10"

export const GOALS: readonly Goal[] = ["playoffs", "division", "bye", "top5", "top10"]
/** Draft slots the simulation tracks: the picks that go to teams that miss the playoffs in the 14-team format. */
export const DRAFT_SLOTS = 18
export const DEFAULT_GOAL: Goal = "playoffs"

/** A game's result from the home team's side: home win, away win, tie. */
export type Result = "H" | "A" | "T"

/** Probabilities are stored as whole numbers out of this many, so the file stays small and exact when read back. */
export const SCALE = 10_000

/**
 * What the build writes to data/lab/rooting.json. Every list of numbers that says "per team and goal" has one entry for each
 * (team, goal): the index is `teamIndex * GOALS.length + goalIndex`, with teams in the order of `teams` and goals in the order of GOALS.
 */
export type RootingData = {
	version: number
	season: number
	/** The last week with a played game. */
	throughWeek: number
	generatedAt: string
	/** Identifies the results, the model and the settings this was made from. When it changes, the guide is stale. */
	resultsKey: string
	finals: number
	open: number
	/** Simulated seasons behind the odds. 0 when every open game was played out exactly. */
	sims: number
	exact: boolean
	tieSims: number
	source: string
	/** The date (YYYY-MM-DD) of the most recent final score the numbers include, or null before the first game. */
	lastFinal: string | null
	/** The team-strength model behind the chances: the fitted file it came from, and how wide a team's true strength is around its rating. */
	model: ModelInfo
	/** How far the baseline moves when the model is refitted on resampled seasons, per (team, goal). Null when that was not worked out. */
	range: { draws: number; sims: number; lo: number[]; hi: number[] } | null
	teams: string[]
	/** Each team's chance at each goal as things stand, out of SCALE. */
	baseline: number[]
	/** One entry per game still to play. */
	games: RootingGame[]
	/** Each (team, goal)'s chance if the game ended in a tie, for the games where that was worked out. */
	ties: Record<string, number[]>
	/** Recently finished games and how much each result was worth to every team. */
	completed: CompletedGame[]
	/** The odds as they stood when each earlier week finished, for "since last week". */
	history: HistoryPoint[]
	/** Each team's chance of each of the first `slots` draft picks, out of SCALE: index `teamIndex * slots + (pick - 1)`. */
	draft: { slots: number; dist: number[] }
	/** The chance a simulated game ended in a tie in the main pass (0 when every ending was counted exactly, which leaves ties out). */
	tieRate: number
	/** Two-game tables for each team's biggest games (see Combo), keyed by team. Absent on files built before they existed. */
	combos?: Record<string, Combo[]>
	/** What this forecast is: model, snapshots, simulation settings, sources and limits (lib/forecast/contract.ts). */
	contract: ForecastContract
}

/** What the team-strength model was when the guide was built, so the page can say how it was checked. */
export type ModelInfo = {
	version: number
	/** The fitted file's own timestamp: a refit changes it, and the guide is then out of date. */
	fitted: string
	/** Spread of a team's true strength around its rating, on the log-odds scale. */
	sigma: number
	fitSeasons: [number, number]
}

export type RootingGame = {
	id: string
	week: number
	away: string
	home: string
	/** The date (YYYY-MM-DD) and Eastern kickoff time ("13:00") of the game, when the schedule has them. */
	date: string | null
	time: string | null
	/** The model's chance the home team wins, out of SCALE. */
	pHome: number
	/** True when that chance comes from the game's posted spread; false when it comes from the two teams' ratings. */
	line: boolean
	/** Simulated seasons in which the home team won, and in which the away team won. 0 for both when played out exactly. */
	n: [number, number]
	/** Each (team, goal)'s chance if the home team wins / if the away team wins, out of SCALE. */
	H: number[]
	A: number[]
	/** The lowest and highest (chance if home wins minus chance if away wins) across refits of the model, out of SCALE (signed). Empty when not worked out. */
	swingLo: number[]
	swingHi: number[]
}

/**
 * Two open games taken together, for one team and goal. Cells are in the order [a home & b home, a home & b away, a away & b home,
 * a away & b away]: `share` is how often that pair of results happens and `p` the team's chance at the goal when it does, both out of SCALE.
 * `seasons` is the number of simulated seasons behind the whole table (0 when every ending was counted).
 */
export type Combo = { goal: Goal; a: string; b: string; share: [number, number, number, number]; p: [number, number, number, number]; seasons: number }

export type CompletedGame = {
	id: string
	week: number
	away: string
	home: string
	awayScore: number
	homeScore: number
	result: Result
	/** For each (team, goal): its chance with this result minus its chance had the other team won, out of SCALE (signed). Empty for a tie. */
	swing: number[]
}

export type HistoryPoint = {
	/** The week that had just finished. */
	week: number
	/** Identifies the results through that week, so a snapshot is only reused when they have not changed. */
	key: string
	p: number[]
}
