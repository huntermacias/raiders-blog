// Who is missing. Built by scripts/forecast/availability_test.py from public rosters, snap counts and injury reports. This is
// context: it is shown next to the forecasts and does not change them (the back-test found no adjustment from pre-game information
// that reliably improved the predictions; see /lab/methodology).

import availabilityJson from "@/data/lab/availability.json"

export type ReturnOdds = { next: number; within2: number; within3: number; notAgain: number; n: number }

export type AbsentPlayer = {
	name: string
	/** Position group, e.g. "TE", "IDL". */
	group: string
	/** Share of the unit's snaps over the team's previous four games. */
	share: number
	/** Final injury-report status for the latest game, or "Not listed". */
	status: string
	injury: string | null
	roster: "active" | "reserve" | string
	week: number
	gamePlayed: boolean
	played: boolean
	/** Games missed in a row, counting the latest. */
	missed: number
	/** Historical chance a player with this status plays; null once the game has been played. */
	pPlay: number | null
	/** Historical return timing for players in the same situation (how long out, active roster or reserve list). */
	back: ReturnOdds | null
}

export type Availability = {
	generatedAt: string
	season: number
	week: number
	source: string
	note: string
	history: { playSeasons: [number, number]; returnSeasons: [number, number] }
	teams: Record<string, AbsentPlayer[]>
}

export function getAvailability(): Availability | null {
	const v = availabilityJson as unknown as Availability
	return v && v.teams && typeof v.week === "number" ? v : null
}

const OFFENSE = new Set(["QB", "RB", "WR", "TE", "OT", "IOL"])

/** A team's missing regulars, biggest role first, with which side of the ball each plays on. */
export function teamAbsences(a: Availability | null, team: string): (AbsentPlayer & { side: "offense" | "defense" | "special" })[] {
	return [...(a?.teams[team] ?? [])]
		.sort((x, y) => y.share - x.share)
		.map((p) => ({ ...p, side: OFFENSE.has(p.group) ? ("offense" as const) : p.group === "ST" ? ("special" as const) : ("defense" as const) }))
}
