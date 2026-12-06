// Replays finished seasons through the site's own simulation, week by week, and writes what it would have said about every team's
// chance to make the playoffs, win its division and take a first-round bye, next to what then happened. scripts/forecast/season_score.py
// scores the output. This is the season-level half of the back-test: the game-level half (backtest.py, horizon.py) says whether the
// game probabilities are good; this says whether the playoff odds built from them are.
//
// Everything a replayed week uses was available at the time: results through that week, the spreads posted by then (the next week's
// only), ratings carried in from the season before and formula weights fitted on earlier seasons (season_export.py). The one
// exception is the team-strength spread sigma, which is passed in: the production value was estimated on 2008-2025, so the replay
// is run at several values and none is claimed as an out-of-sample choice.
//
//   npx esbuild scripts/forecast/season-replay.ts --bundle --platform=node --format=cjs --alias:@=. --outfile=/tmp/season-replay.cjs
//   node /tmp/season-replay.cjs --in <cache>/season-replay.json --out <file> --mode site|independent|coin --sigma 0.4853 [--seasons 2015,2016] [--sims 2000]

import { readFileSync, writeFileSync } from "node:fs"

import { TEAMS } from "../../lib/nfl"
import { rollerFor } from "../../lib/playoffs/odds"
import { buildSeason } from "../../lib/playoffs/season"
import { seedConference } from "../../lib/playoffs/standings"
import type { Game, League } from "../../lib/playoffs/types"
import { getModel } from "../../lib/ratings/data"
import { type RatingsModel, logistic } from "../../lib/ratings/model"
import { type Context, gamesThroughWeek, makeContext, simulateBaseline } from "../../lib/rooting/engine"

type Row = { id: string; week: number; home: string; away: string; homeScore: number; awayScore: number; spread?: number; neutral?: boolean }
type SeasonFile = {
	format: { wildCards: number; byes: number }
	games: Row[]
	playoffTeams: string[]
	byeTeams: string[]
	site: { teams: string[]; elo: number[]; market: number[]; far: { home: number; elo: number; market: number }; line: number }
	independent: Record<string, Record<string, number>>
}

function arg(name: string, fallback: string): string {
	const i = process.argv.indexOf(`--${name}`)
	return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const input = JSON.parse(readFileSync(arg("in", ""), "utf8")) as Record<string, SeasonFile>
const mode = arg("mode", "site") as "site" | "independent" | "coin"
const sigma = Number(arg("sigma", "0.4853"))
const sims = Number(arg("sims", "2000"))
const only = arg("seasons", "")
const years = Object.keys(input).filter((y) => !only || only.split(",").includes(y))

function toGames(rows: Row[]): Game[] {
	return rows.map((r) => {
		const tie = r.homeScore === r.awayScore
		return {
			id: r.id,
			week: r.week,
			homeTeam: r.home,
			awayTeam: r.away,
			homeScore: r.homeScore,
			awayScore: r.awayScore,
			status: "final" as const,
			winner: tie ? null : r.homeScore > r.awayScore ? r.home : r.away,
			tie,
			spread: r.spread ?? null,
			...(r.neutral ? { neutral: true } : {}),
		}
	})
}

const out: Record<string, unknown> = {}
for (const year of years) {
	const s = input[year]
	const league: League = { teams: TEAMS.map((t) => ({ id: t.abbr, name: t.name, conference: t.conference, division: t.division })), wildCards: s.format.wildCards, byes: s.format.byes }
	const games = toGames(s.games)
	const model: RatingsModel = { ...getModel(), far: s.site.far, line: { slope: s.site.line }, sigma, priors: { season: Number(year), teams: s.site.teams, elo: s.site.elo, market: s.site.market } }

	// What happened, from the engine's own seeding of the finished season, checked against the teams that played in January.
	const final = buildSeason(league, games, {})
	const made = new Set<string>()
	const won = new Set<string>()
	const bye = new Set<string>()
	for (const c of ["AFC", "NFC"] as const) {
		const sc = seedConference(final, c)
		sc.seeds.forEach((id, k) => {
			made.add(id)
			if (k < league.byes) bye.add(id)
		})
		sc.winners.forEach((id) => won.add(id))
	}
	const fieldOk = Array.from(made).sort().join() === [...s.playoffTeams].sort().join()
	const byeOk = Array.from(bye).sort().join() === [...s.byeTeams].sort().join()
	if (!fieldOk || !byeOk) console.log(`${year}: the engine's seeding differs from the real field`, { engine: Array.from(made).sort(), real: s.playoffTeams, engineBye: Array.from(bye).sort(), realBye: s.byeTeams })

	const lastWeek = games.reduce((m, g) => Math.max(m, g.week), 0)
	const cuts: { cut: number; open: number; p: number[] }[] = []
	for (let cut = 0; cut < lastWeek; cut++) {
		const through = gamesThroughWeek(games, cut)
		let ctx: Context = makeContext(through, league, { model, sigma })
		if (mode !== "site") {
			const probs = mode === "coin" ? {} : (s.independent[String(cut)] ?? {})
			const logits = ctx.open.map((g) => {
				const p = mode === "coin" ? 0.5 : probs[g.id]
				if (p === undefined) throw new Error(`${year} cut ${cut}: no independent forecast for ${g.id}`)
				return Math.log(p / (1 - p))
			})
			ctx = { ...ctx, logits, chances: logits.map(logistic), roll: rollerFor(ctx.open, logits, sigma) }
		}
		cuts.push({ cut, open: ctx.open.length, p: simulateBaseline(ctx, { sims }).map((v) => Math.round(v * 1e4) / 1e4) })
	}
	out[year] = { teams: league.teams.map((t) => t.id), made: Array.from(made), won: Array.from(won), bye: Array.from(bye), fieldOk, byeOk, cuts }
	console.log(`${year}: ${cuts.length} weeks replayed, field ${fieldOk ? "matches" : "DIFFERS"}, byes ${byeOk ? "match" : "DIFFER"}`)
}
writeFileSync(arg("out", "/tmp/season-replay-out.json"), JSON.stringify({ mode, sigma, sims, seasons: out }) + "\n")
