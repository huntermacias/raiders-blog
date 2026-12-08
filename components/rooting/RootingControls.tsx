"use client"

import { useRouter } from "next/navigation"

import Link from "@/components/SiteLink"
import TeamPicker from "@/components/playoffs/TeamPicker"
import { trackRooting } from "@/lib/analytics"
import type { GoalSummary } from "@/lib/rooting/view"
import { guidePath, type Scope } from "@/lib/rooting/share"
import type { Goal } from "@/lib/rooting/types"

type Props = {
	team: string
	goal: Goal
	scope: Scope
	week: number | null
	goals: GoalSummary[]
	/** How many games matter this week and how many in all, for the scope toggle's labels. */
	counts: { week: number; all: number }
	/** What to call the week tab when this week is done and the guide shows the next one instead. */
	weekLabel?: string
	color: string
}

/** Labels short enough for five across a 320-pixel phone. */
const TINY: Record<string, string> = { playoffs: "Playoffs", division: "Division", bye: "No. 1", top5: "Top 5", top10: "Top 10" }

const tile = "flex min-w-0 flex-col justify-between border-b-2 px-1.5 py-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lab-ink sm:px-3 sm:py-2.5"

/** The team picker, the three goals (each with the team's chance) and the week / all-games switch. Every choice is a link to a URL, so it can be shared. */
export default function RootingControls({ team, goal, scope, week, goals, counts, weekLabel, color }: Props) {
	const router = useRouter()
	const href = (over: Partial<{ team: string; goal: Goal; scope: Scope }>) => guidePath({ team: over.team ?? team, goal: over.goal ?? goal, week, scope: over.scope ?? scope })

	return (
		<div className="grid gap-3 sm:gap-4">
			<div className="flex flex-wrap items-center gap-3">
				<TeamPicker
					value={team}
					onChange={(next) => {
						trackRooting("rooting_team_selected", { team: next })
						router.push(href({ team: next }), { scroll: false })
					}}
				/>
				<p className="m-0 hidden text-xs text-lab-muted sm:block">Pick any of the 32 teams. The link updates, so you can share it.</p>
			</div>

			<div role="group" aria-label="What you are rooting for" className="grid grid-cols-5 gap-px">
				{goals.map((g) => {
					const on = g.goal === goal
					return (
						<Link
							key={g.goal}
							href={href({ goal: g.goal })}
							scroll={false}
							aria-current={on ? "true" : undefined}
							onClick={() => {
								if (!on) trackRooting("rooting_goal_changed", { goal: g.goal })
							}}
							className={`${tile} ${on ? "border-lab-ink bg-lab-ink text-lab-page" : "border-lab-line-strong bg-lab-tint text-lab-ink hover:border-lab-ink"}`}
							style={on ? { boxShadow: `inset 0 3px 0 ${color}` } : undefined}
						>
							<span className={`text-[11px] leading-tight sm:text-[13px] ${on ? "font-semibold" : "text-lab-soft"}`}>
								<span className="sm:hidden">{TINY[g.goal] ?? g.short}</span>
								<span className="hidden sm:inline lg:hidden">{g.short}</span>
								<span className="hidden lg:inline">{g.label}</span>
							</span>
							<span className="mt-1 whitespace-nowrap font-serif text-lg font-bold leading-none tabular-nums sm:text-3xl">{g.text}</span>
						</Link>
					)
				})}
			</div>

			<div role="group" aria-label="Which games" className="inline-flex w-full max-w-md border-b border-lab-line-strong text-sm sm:w-auto">
				{(
					[
						{ id: "week" as const, label: weekLabel ?? (week ? `Week ${week}` : "This week"), n: counts.week },
						{ id: "all" as const, label: "All remaining", n: counts.all },
					] as const
				).map((s) => (
					<Link
						key={s.id}
						href={href({ scope: s.id })}
						scroll={false}
						aria-current={scope === s.id ? "true" : undefined}
						onClick={() => {
							if (scope !== s.id) trackRooting("rooting_scope_changed", { scope: s.id })
						}}
						className={`-mb-px flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lab-ink sm:flex-none sm:px-4 ${scope === s.id ? "border-lab-ink font-semibold text-lab-ink" : "border-transparent text-lab-muted hover:text-lab-ink"}`}
					>
						{s.label}
						<span className="text-xs tabular-nums text-lab-muted">{s.n}</span>
						<span className="sr-only">{s.n === 1 ? "game that matters" : "games that matter"}</span>
					</Link>
				))}
			</div>
		</div>
	)
}
