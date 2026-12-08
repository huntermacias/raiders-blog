// Loads everything the Blogger vs. the Math page (and its share cards) need: the blogger's boards from Studio,
// the season from ESPN, last season's ratings, the box scores, and then the finished report. Server only.

import { groq } from "next-sanity"

import { readClient } from "../sanity.client"
import { SEASON } from "../predictions"
import { type RankingsDoc, buildBoards } from "../rankings"
import { getBoxes, getPriorRatings, getSeasonSchedule } from "../live/service"
import { cached } from "../live/cache"
import { HOT, type MathReport, buildOdds, buildReport, finals, plainOdds } from "./report"
import { annotate } from "./situation"
import { getIndependentModel, getIndependentOdds } from "../independent/data"
import { getGames } from "../playoffs/data"
import { latestWeek } from "../independent/model"
import { covers, type IndependentInput } from "./model"

const rankingsQuery = groq`
	*[_type == 'powerRankings' && season == $season && !(_id in path('drafts.**'))] | order(_updatedAt asc) {
		_id, season, week, headline,
		teams[]{ _key, team, note }
	}
`

export type MathPage = {
	/** Weeks with a published board, oldest first. */
	weeks: number[]
	/** The latest of them, or null when no board is published yet. */
	newest: number | null
	/** The week the report is for. */
	week: number | null
	/** Null when there is no board, or the game results couldn't be read. */
	report: MathReport | null
}

export { HOT }

/** "full" starts from last season and weighs box scores; "season" is this season's scores alone. */
export type ModelChoice = "full" | "season"

/** `asked` is honored only if there is a board for that week. */
export async function loadMath(asked?: number, opts: { boxBudgetMs?: number; model?: ModelChoice } = {}): Promise<MathPage> {
	const docs: RankingsDoc[] = (await readClient.fetch(rankingsQuery, { season: SEASON })) ?? []
	const boards = buildBoards(docs)
	const boardWeeks = boards.map((b) => b.week)
	const newestBoard = boardWeeks.length ? boardWeeks[boardWeeks.length - 1] : null
	if (newestBoard == null) return { weeks: boardWeeks, newest: newestBoard, week: null, report: null }
	const full = (opts.model ?? "full") === "full"
	// The independent model keeps going after the latest rankings post, so the page opens on the model's latest week and compares it
	// with the latest board there is. (The Elo view stays on the weeks that have a board, as it always did.)
	const indModel = getIndependentModel()
	const live = full && indModel.season === SEASON ? latestWeek(indModel) : 0
	const newest = Math.max(newestBoard, live)
	const weeks = live > newestBoard ? [...boardWeeks, live] : boardWeeks
	const week = asked != null && weeks.includes(asked) ? asked : newest

	const [sched, prior] = await Promise.all([getSeasonSchedule(week), full ? getPriorRatings() : Promise.resolve(null)])
	if (!sched) return { weeks, newest, week, report: null }
	const games = annotate(sched.games)
	const played = finals(games, week)
	if (played.length === 0) return { weeks, newest, week, report: null }

	const boxes = full ? await getBoxes(games, week, opts.boxBudgetMs ?? 6000) : []
	// "full" is the independent model whenever its files cover the week; otherwise the Elo it replaced, as before.
	const neutralSites = new Set(getGames().filter((g) => g.neutral).map((g) => `${g.week}|${g.homeTeam}|${g.awayTeam}`))
	const candidate: IndependentInput = { model: getIndependentModel(), odds: getIndependentOdds(), neutral: (w, h, a) => neutralSites.has(`${w}|${h}|${a}`) }
	const independent = full && candidate.model.season === SEASON && covers(candidate, week) ? candidate : null
	const model = { prior, boxes, independent }
	if (independent) {
		// Nothing to simulate here: the season simulation was run on the shared engine when the data was built.
		const odds = sched.complete && independent.odds ? buildOdds(games, week, model) : null
		return { weeks, newest, week, report: buildReport(boards, games, week, odds, model, null) }
	}
	// Ten thousand simulated seasons are worth keeping for ten minutes, not redoing on every visit.
	const key = `mathodds:${week}:${played.length}:${games.length}:${prior ? "p" : "-"}:${boxes.length}`
	const odds = sched.complete ? (await cached(key, 600_000, async () => buildOdds(games, week, model))).value : null
	// Beside the fuller model, what results alone say: the gap between them is itself worth showing.
	const plain = odds && full && (prior || boxes.length > 0) ? (await cached(`mathplain:${week}:${played.length}:${games.length}`, 600_000, async () => plainOdds(games, week))).value : null
	return { weeks, newest, week, report: buildReport(boards, games, week, odds, model, plain) }
}
