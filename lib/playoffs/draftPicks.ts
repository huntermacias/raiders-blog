// Who holds each first-round pick. A team's record decides where its ORIGINAL pick falls (the "earned slot", which is what the
// simulation forecasts); a trade decides who uses it. This file answers the second question from a short hand-kept list of the
// first-round picks that have changed hands (data/lab/draft-picks.json, with its sources and the date it was last checked).
// Later rounds, conditions that depend on playing time, and compensatory picks are not tracked.

import picksJson from "@/data/lab/draft-picks.json"

export type PickCondition = { teams: string[]; holders: string[]; text: string }
export type DraftPicks = {
	draft: number
	round: number
	checked: string
	asOf: string
	note: string
	sources: { name: string; url: string }[]
	moved: { from: string; to: string; either?: string }[]
	conditions: Record<string, PickCondition>
}

export function getDraftPicks(): DraftPicks {
	return picksJson as DraftPicks
}

export type PickHolding = {
	/** Who uses the pick this team's record earns: the team itself, another team, or one of two when a condition is unsettled. */
	own: { status: "keeps" } | { status: "traded"; to: string } | { status: "conditional"; holders: string[]; text: string }
	/** Other teams' first-round picks this team holds outright. */
	extra: string[]
	/** Conditions this team is on the receiving or holding side of (other than for its own pick). */
	pending: PickCondition[]
	/** First-round picks the team controls: a firm count, and one more for each unsettled condition it could come out ahead on. */
	controls: { firm: number; possible: number }
}

export function pickHolding(team: string, picks: DraftPicks = getDraftPicks()): PickHolding {
	const condOf = (m: { either?: string }) => (m.either ? picks.conditions[m.either] : undefined)
	const mine = picks.moved.find((m) => m.from === team)
	const myCond = mine ? condOf(mine) : undefined
	// A pick is in an unsettled condition when it is one of the picks the condition names.
	const inCondition = Object.values(picks.conditions).find((c) => c.teams.includes(team))
	const own: PickHolding["own"] = inCondition
		? { status: "conditional", holders: inCondition.holders, text: inCondition.text }
		: mine && !myCond
			? { status: "traded", to: mine.to }
			: { status: "keeps" }
	const extra = picks.moved.filter((m) => m.to === team && !m.either).map((m) => m.from)
	const pending = Object.values(picks.conditions).filter((c) => c.holders.includes(team))
	// Firm: own pick if kept outright, plus picks held outright. A condition over n picks split between its holders always leaves
	// each holder at least (n - what the others can take); with two picks and two holders that is one each when the team is owed one
	// of two, and one for the team that owes one of its two.
	let firm = (own.status === "keeps" ? 1 : 0) + extra.length
	let possible = 0
	for (const c of pending) {
		if (c.teams.length === 2 && c.holders.length === 2) firm += 1
		else possible += 1
	}
	return { own, extra, pending, controls: { firm, possible } }
}
