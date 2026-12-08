// The record of the point spreads the site has seen. Free sources give one spread per game with no history, so a line that moves
// overwrites the one before it and the earlier number is gone. This log keeps each number the first time it is seen, with the time,
// so that from the day it starts the site has its own point-in-time market history: what the line was when a forecast was made,
// and how it moved. Entries are only ever added. Nothing before the first entry is filled in afterwards. Pure.

import type { Game } from "../playoffs/types"

export const MARKET_LOG_VERSION = 1

export type MarketEntry = {
	/** When the site saw this number (not when the bookmaker posted it). */
	at: string
	game: string
	week: number
	home: string
	away: string
	/** Points the home team is favored by; null when a line that had been posted is no longer in the source. */
	spread: number | null
}

export type MarketLog = { version: number; season: number; entries: MarketEntry[] }

type Lined = Pick<Game, "id" | "week" | "homeTeam" | "awayTeam" | "status" | "spread">

const lineOf = (g: Lined): number | null => (typeof g.spread === "number" && Number.isFinite(g.spread) ? g.spread : null)

/** The latest number recorded for each game. */
export function latestLines(log: MarketLog | null | undefined): Map<string, MarketEntry> {
	const out = new Map<string, MarketEntry>()
	for (const e of log?.entries ?? []) out.set(e.game, e)
	return out
}

/**
 * The log with every new or changed line of a game still to be played added at the end. A game whose line has not changed adds
 * nothing, a game that has never had a line adds nothing, and a finished game is left alone (its last entry is its closing number
 * as far as the site saw). A log for another season, or one that cannot be read, starts again empty.
 */
export function appendMarket(log: MarketLog | null | undefined, season: number, games: readonly Lined[], at: string): MarketLog {
	const kept = log && log.version === MARKET_LOG_VERSION && log.season === season && Array.isArray(log.entries) ? log.entries : []
	const last = latestLines({ version: MARKET_LOG_VERSION, season, entries: kept })
	const added: MarketEntry[] = []
	for (const g of games) {
		if (g.status === "final") continue
		const spread = lineOf(g)
		const prev = last.get(g.id)
		if (!prev && spread === null) continue
		if (prev && prev.spread === spread) continue
		added.push({ at, game: g.id, week: g.week, home: g.homeTeam, away: g.awayTeam, spread })
	}
	return added.length || kept !== log?.entries ? { version: MARKET_LOG_VERSION, season, entries: [...kept, ...added] } : (log as MarketLog)
}

/** Every number recorded for one game, oldest first. */
export function lineHistory(log: MarketLog | null | undefined, game: string): MarketEntry[] {
	return (log?.entries ?? []).filter((e) => e.game === game)
}

export type LineMove = { game: string; week: number; home: string; away: string; from: number | null; to: number | null; at: string }

/** Lines that changed after `since` (an ISO time): for each game, the number that stood at `since` and the latest one. A first sighting after `since` has from = null. */
export function movesSince(log: MarketLog | null | undefined, since: string): LineMove[] {
	const before = new Map<string, MarketEntry>()
	const after = new Map<string, MarketEntry>()
	for (const e of log?.entries ?? []) (e.at <= since ? before : after).set(e.game, e)
	const out: LineMove[] = []
	after.forEach((e, game) => {
		const b = before.get(game)
		if (b && b.spread === e.spread) return
		out.push({ game, week: e.week, home: e.home, away: e.away, from: b ? b.spread : null, to: e.spread, at: e.at })
	})
	return out
}
