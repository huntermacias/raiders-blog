import { teamByAbbr } from "@/lib/nfl"
import type { PickHolding } from "@/lib/playoffs/draftPicks"

const nick = (abbr: string) => teamByAbbr(abbr).nick
const day = (iso: string) => {
	const d = new Date(iso)
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })
}

/** Who uses the pick a team's record earns. The forecast is of the earned slot; a trade decides who picks there. */
export function PickOwnership({ team, holding, asOf }: { team: string; holding: PickHolding; asOf: string }) {
	const own = holding.own
	const n = holding.controls.firm
	const date = day(`${asOf}T12:00:00Z`)
	return (
		<p className="m-0 mt-4 max-w-2xl border-l-2 border-lab-ink pl-3 text-sm leading-relaxed text-lab-soft" data-panel="pick-ownership" data-own={own.status}>
			<strong className="font-semibold text-lab-ink">Earned slot is not the same as who picks.</strong>{" "}
			{own.status === "keeps"
				? `The ${nick(team)} hold their own first-round pick.`
				: own.status === "traded"
					? `The pick the ${nick(team)}' record earns belongs to the ${nick(own.to)} by trade, so a worse record helps the ${nick(own.to)}, not the ${nick(team)}.`
					: own.text}{" "}
			{holding.extra.length ? `They also hold the first-round ${holding.extra.length === 1 ? "pick" : "picks"} of the ${holding.extra.map(nick).join(" and the ")}. ` : ""}
			{own.status !== "conditional" && holding.pending.length ? `${holding.pending.map((c) => c.text).join(" ")} ` : ""}
			First-round picks controlled: {n}. Trades reported through {date}; later trades, later rounds and compensatory picks are not tracked here.
		</p>
	)
}
