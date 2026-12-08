import { describe, expect, it } from "vitest"

import { getPlayers } from "../../lib/lab/data"
import { getPlayerLogs } from "../../lib/lab/playerData"
import {
	overallRank,
	BOX,
	GROUP_META,
	GROUP_ORDER,
	countWord,
	formName,
	formNameFor,
	gradeScore,
	hasOverall,
	ladderOutOfOrder,
	lineRecord,
	overall,
	HEADLINE,
	STAT,
	type PlayerLog,
	type PlayerRow,
	ageOn,
	bioFacts,
	boardFor,
	badgesFor,
	boards,
	buildVsPeers,
	extremeGames,
	gameDetail,
	fingerprint,
	ladder,
	observedKeyOf,
	scoutingRead,
	statInfo,
	confidenceOf,
	contextOf,
	gameLog,
	heightText,
	initialsOf,
	leaders,
	logoUrl,
	headshotUrl,
	percentileBars,
	pctFromRank,
	rankPhrase,
	roleOf,
	rowsFor,
	search,
	searchIndex,
	seasonWord,
	snapsOutOf10,
	tierOf,
	topPhrase,
	trailLine,
	shownPct,
	winSentence,
	yardPos,
} from "../../lib/lab/playersKit"

import { isV2Site } from "../../lib/lab/labMethod"
const data = getPlayers()
const logs = getPlayerLogs()

describe("saying where a number sits", () => {
	it("names ranks and tiers in plain words", () => {
		expect(rankPhrase(1, 38)).toBe("1st of 38")
		expect(rankPhrase(22, 40)).toBe("22nd of 40")
		expect(topPhrase(2, 40)).toBe("Top 5%")
		expect(topPhrase(39, 40)).toBe("Bottom 5%")
		expect(tierOf(95)).toBe("elite")
		expect(tierOf(50)).toBe("typical")
		expect(tierOf(5)).toBe("worst")
		expect(pctFromRank(1, 11)).toBe(100)
		expect(pctFromRank(11, 11)).toBe(0)
		expect(pctFromRank(1, 1)).toBe(50)
	})

	it("always puts better on the right of a strip, including for stats where lower is better", () => {
		const y = { n: 30, mean: 5, sd: 2, q: [2, 3.5, 5, 6.5, 8] as [number, number, number, number, number] }
		expect(yardPos(8, y, true)).toBeGreaterThan(yardPos(2, y, true))
		expect(yardPos(2, y, false)).toBeGreaterThan(yardPos(8, y, false))
		expect(yardPos(2, y, true)).toBe(0)
		expect(yardPos(8, y, true)).toBe(1)
	})

	it("calls a change clear only when it is well beyond the noise", () => {
		expect(confidenceOf(2.4)).toBe("clear")
		expect(confidenceOf(-2.4)).toBe("clear")
		expect(confidenceOf(1)).toBe("leaning")
		expect(confidenceOf(0.2)).toBe("noise")
		expect(confidenceOf(undefined)).toBe("noise")
	})

	it("describes the season-to-date trail as its own measure, not the recent form", () => {
		expect(trailLine([[1, 0, 1, null], [2, 0, 1, 80], [3, 0, 1, 30]])).toMatch(/^Season rank slipped: 80th to 30th percentile since Wk 2\.$/)
		expect(trailLine([[2, 0, 1, 40], [3, 0, 1, 44]])).toMatch(/holding near the 44th percentile/)
		expect(trailLine([[1, 0, 1, null]])).toBe("")
	})
})

describe("playing time in words", () => {
	const row = (form: [number, number, number] | null, earlier: [number, number, number] | null) => ({ snaps: { season: null, form, earlier } }) as unknown as PlayerRow

	it("tells a player back from a missed game from one whose role grew", () => {
		// Missed 2 of 2 earlier games, then played the one game since: back, not "a bigger role".
		const back = roleOf(row([0.8, 1, 1], [0, 0, 2]))
		expect(back?.kind).toBe("back")
		expect(back?.detail).toMatch(/missed 2 games earlier/)
		expect(back?.detail).toMatch(/about 8 of every 10 plays/)
		const out = roleOf(row([0, 0, 2], [0.9, 3, 3]))
		expect(out?.kind).toBe("out")
		expect(roleOf(row([0.9, 2, 2], [0.5, 3, 3]))?.kind).toBe("bigger")
		expect(roleOf(row([0.4, 2, 2], [0.8, 3, 3]))?.kind).toBe("smaller")
		expect(roleOf(row([0.82, 2, 2], [0.8, 3, 3]))).toBeNull()
	})

	it("turns a share into plays out of ten", () => {
		expect(snapsOutOf10(0.8)).toBe("about 8 of every 10 plays")
		expect(snapsOutOf10(0.99)).toBe("nearly every play")
		expect(snapsOutOf10(0.02)).toBe("almost no plays")
	})
})

describe("who he is", () => {
	it("makes the image addresses from ids and team codes", () => {
		expect(headshotUrl(4432665)).toBe("https://a.espncdn.com/i/headshots/nfl/players/full/4432665.png")
		expect(logoUrl("LV")).toBe("https://a.espncdn.com/i/teamlogos/nfl/500/lv.png")
		expect(logoUrl("WAS")).toBe("https://a.espncdn.com/i/teamlogos/nfl/500/wsh.png")
	})

	it("works out age, height and the season of his career", () => {
		expect(ageOn("2002-12-13", new Date(Date.UTC(2026, 9, 12)))).toBe(23)
		expect(ageOn("2002-12-13", new Date(Date.UTC(2026, 11, 13)))).toBe(24)
		expect(ageOn("nope", new Date())).toBeNull()
		expect(heightText(75)).toBe(`6'3"`)
		expect(heightText(undefined)).toBeNull()
		expect(seasonWord(0)).toBe("Rookie")
		expect(seasonWord(2)).toBe("3rd NFL season")
		expect(initialsOf("Brock Bowers")).toBe("BB")
		expect(initialsOf("T.J. Hockenson")).toBe("TH")
		expect(initialsOf("Cher")).toBe("C")
	})

	it("lists only the facts the roster file has", () => {
		const facts = bioFacts({ ht: 75, wt: 235, college: "Georgia", draft: ["LV", 13, 2024], exp: 2 }, new Date(Date.UTC(2026, 9, 12)))
		expect(facts.map((f) => f.label)).toEqual(["Height", "Weight", "College", "Drafted", "Experience"])
		expect(facts.find((f) => f.label === "Drafted")?.value).toBe("2024, No. 13 overall (LV)")
		expect(bioFacts({ exp: 1 }, new Date()).find((f) => f.label === "Drafted")?.value).toBe("Not drafted")
		expect(bioFacts(undefined, new Date())).toEqual([])
	})

	it("has a bio and a headshot id for nearly everyone it ranks", () => {
		const slugs = Array.from(new Set(data.players.map((p) => p.slug)))
		const withBio = slugs.filter((s) => logs.bio[s])
		expect(withBio.length / slugs.length).toBeGreaterThan(0.9)
		const withPhoto = data.players.filter((p) => p.espn || p.shot)
		expect(withPhoto.length / data.players.length).toBeGreaterThan(0.9)
	})
})

describe("does it show up in winning?", () => {
	it("says so only when the best games really went with winning, and says when they did not", () => {
		const strong = winSentence({ n: 150, t: [0.28, 0.41, 0.84] }, "Quarterback", "EPA per dropback")
		expect(strong).toMatch(/teams won 84% of the time/)
		expect(strong).toMatch(/28% when he was in the worst third/)
		expect(strong).toMatch(/EPA per dropback/)
		expect(strong).toMatch(/not proof he caused it/)
		expect(winSentence({ n: 150, t: [0.46, 0.5, 0.52] }, "Tight end", "Drop rate")).toMatch(/has not lined up much/)
		expect(winSentence({ n: 10, t: [0, 0.5, 1] }, "Tight end", "x")).toBeNull()
		expect(winSentence(undefined, "Tight end", "x")).toBeNull()
	})

	it("is built from real league games: more wins when the number is better, never a made-up share", () => {
		for (const [g, byStat] of Object.entries(logs.win)) {
			expect(GROUP_ORDER).toContain(g)
			for (const [k, w] of Object.entries(byStat ?? {})) {
				expect(STAT[g as keyof typeof STAT][k], `${g}.${k}`).toBeTruthy()
				expect(w.n).toBeGreaterThanOrEqual(30)
				for (const share of w.t) {
					expect(share).toBeGreaterThanOrEqual(0)
					expect(share).toBeLessThanOrEqual(1)
				}
			}
		}
		// Quarterbacks are the clearest case in football: the best third of games should win more than the worst.
		const qb = logs.win.qb?.epaDb
		if (qb) expect(qb.t[2]).toBeGreaterThan(qb.t[0])
	})
})

describe("the percentile profile and the game log", () => {
	const star = data.players.filter((p) => p.group === "te").sort((a, b) => b.stats.length - a.stats.length)[0]

	it("lists every graded stat best first, each between 0 and 100", () => {
		const bars = percentileBars(data, star)
		expect(bars.length).toBeGreaterThan(2)
		for (const b of bars) {
			expect(b.pct).toBeGreaterThanOrEqual(0)
			expect(b.pct).toBeLessThanOrEqual(100)
		}
		expect(bars.map((b) => b.pct)).toEqual(bars.map((b) => b.pct).sort((a, b) => b - a))
		// A style stat is never graded, so it is not a bar.
		expect(bars.every((b) => STAT.te[b.k].higher !== null)).toBe(true)
	})

	it("builds one row per game with the opponent, how it ended and his numbers that game", () => {
		const log = logs.logs[star.slug]?.te as PlayerLog
		const rows = gameLog(data, star, log, logs.res)
		expect(rows.length).toBeGreaterThan(0)
		expect(rows.map((r) => r.week)).toEqual(rows.map((r) => r.week).sort((a, b) => a - b))
		for (const r of rows) {
			if (r.result) expect(r.result).toMatch(/^[WLT] \d+–\d+$/)
			expect(r.won === null || typeof r.won === "boolean").toBe(true)
		}
		expect(gameLog(data, star, undefined, logs.res)).toEqual([])
	})

	it("agrees with the box totals: the game by game adds up to the season", () => {
		let checked = 0
		for (const p of data.players) {
			const b = logs.logs[p.slug]?.[p.group]?.b
			if (!b) continue
			for (const [k, pts] of Object.entries(b)) {
				if (p.box[k] === undefined) continue
				const sum = pts.reduce((a, x) => a + x[1], 0)
				expect(Math.abs(sum - p.box[k]), `${p.name} ${p.group} ${k}`).toBeLessThan(0.51)
				checked++
			}
		}
		expect(checked).toBeGreaterThan(100)
	})
})

describe("the catalog matches the data", () => {
	it("has a label, a unique url and a headline for every stat the build writes", () => {
		for (const g of GROUP_ORDER) {
			const yard = data.yard[g] ?? {}
			for (const k of Object.keys(yard)) expect(STAT[g][k], `${g}.${k} is in the data but not in the catalog`).toBeTruthy()
			if (data.players.some((p) => p.group === g)) expect(HEADLINE[g] in yard, `${g} headline`).toBe(true)
			const paths = boards(g).map((b) => b.path)
			expect(new Set(paths).size, `${g} paths`).toBe(paths.length)
			for (const b of boards(g)) expect(boardFor(g, b.path)).toEqual(b)
			expect(GROUP_META[g].peers).toBeTruthy()
		}
	})

	it("only grades a stat the catalog says is graded, and every player's stat is in his group's catalog", () => {
		for (const p of data.players) for (const s of p.stats) expect(STAT[p.group][s.k], `${p.name} ${p.group}.${s.k}`).toBeTruthy()
		for (const b of Object.keys(BOX)) expect(GROUP_ORDER).toContain(b)
	})

	it("ranks a board by the stat and says 'league rank' even when filtered to a team", () => {
		const board = boards("te")[0]
		const all = leaders(data, board)
		expect(all[0].rank).toBe(1)
		const team = all[3].player.team
		const filtered = leaders(data, board, { team })
		expect(filtered.every((r) => r.player.team === team)).toBe(true)
		expect(filtered.find((r) => r.player.slug === all[3].player.slug)?.rank).toBe(all[3].rank)
	})
})

describe("finding people", () => {
	const index = searchIndex(data)

	it("has one entry per person and finds by full name, last name and misspelled-free prefix", () => {
		expect(new Set(index.map((e) => e.slug)).size).toBe(index.length)
		const e = index.find((x) => x.name.includes(" "))!
		const last = e.name.split(" ").slice(-1)[0]
		expect(search(index, e.name).map((x) => x.slug)).toContain(e.slug)
		expect(search(index, last.slice(0, 4)).length).toBeGreaterThan(0)
		expect(search(index, "")).toEqual([])
		expect(search(index, "zzzzqq")).toEqual([])
	})

	it("opens the same person under every role he plays", () => {
		const multi = Array.from(new Set(data.players.map((p) => p.slug))).find((s) => rowsFor(data, s).length > 1)
		if (multi) expect(new Set(rowsFor(data, multi).map((r) => r.group)).size).toBeGreaterThan(1)
	})
})

describe("context on one number", () => {
	it("gives a rank, a tier and a range for a graded stat, and no grade for a style stat", () => {
		const p = data.players.find((x) => x.group === "qb" && x.stats.length)!
		for (const s of p.stats) {
			const c = contextOf(data, p, s)!
			if (STAT.qb[s.k].higher === null) {
				expect(c.tier).toBeNull()
				expect(c.stylePct).not.toBeNull()
			} else {
				expect(c.rank).toBeGreaterThan(0)
				expect(c.of).toBeGreaterThanOrEqual(c.rank!)
				// A stat that is still mostly luck is ranked but never called elite or poor.
				if (c.signal === "luck") expect(c.tier).toBeNull()
				else expect(c.tier).not.toBeNull()
			}
		}
	})
})

describe("numbers a reader can check", () => {
	it("never shows a 100th (or 0th) percentile: the top of the league reads 99 and the bottom 1", () => {
		expect(shownPct(100)).toBe(99)
		expect(shownPct(99.6)).toBe(99)
		expect(shownPct(0)).toBe(1)
		expect(shownPct(0.2)).toBe(1)
		expect(shownPct(63.4)).toBe(63)
		expect(trailLine([[3, 0, 1, 100], [4, 0, 1, 93.9], [5, 0, 1, 100]])).toBe("Season rank holding near the 99th percentile since Wk 3.")
	})

	it("shows the plays behind each game: they add up to the plays on his season line, for every player and stat", () => {
		const data = getPlayers()
		let checked = 0
		for (const p of data.players) {
			const log = logs.logs[p.slug]?.[p.group]
			if (!log) continue
			for (const s of p.stats) {
				const pts = log.g[s.k]
				if (!pts?.length) continue
				const sum = pts.reduce((a, t) => a + t[2], 0)
				expect(Math.abs(sum - s.season.n), `${p.name} ${s.k}`).toBeLessThan(0.6)
				checked++
			}
		}
		expect(checked).toBeGreaterThan(1000)
	})

	it("counts a receiver's target share over his targets, not over the team's passes", () => {
		const data = getPlayers()
		const logs = getPlayerLogs()
		const bowers = data.players.find((p) => p.slug === "brock-bowers")!
		const pts = logs.logs[bowers.slug].te!.g.share
		const box = logs.logs[bowers.slug].te!.b!.tgt
		expect(pts.map((t) => t[2])).toEqual(box.map((t) => t[1]))
	})
})



describe("the profile hero", () => {
	const star = data.players.find((p) => p.name === "Brock Bowers" && p.group === "te") ?? data.players.filter((p) => p.group === "te").sort((a, b) => b.games - a.games)[0]

	it("only badges real top places, in order, and never a stat that is mostly zeros", () => {
		for (const p of data.players) {
			const b = badgesFor(data, p)
			expect(b.length).toBeLessThanOrEqual(6)
			for (let i = 0; i < b.length; i++) {
				expect(b[i].rank).toBeLessThanOrEqual(5)
				expect(b[i].text).toMatch(/^((Best|Top [2-5]) in |Lowest |(2nd|3rd|4th|5th) lowest )/)
				// More-is-worse totals (missed tackles, picks thrown, penalties) are never an honor.
				if (b[i].kind === "box") expect(BOX[p.group][b[i].key].bad).toBeUndefined()
				if (i) expect(b[i].rank).toBeGreaterThanOrEqual(b[i - 1].rank)
				if (b[i].kind === "stat") expect(statInfo(p.group, b[i].key)?.counts).not.toBe(false)
			}
		}
	})

	it("words a fewer-is-better badge as the lowest, never as the best", () => {
		const texts = data.players.flatMap((p) => badgesFor(data, p, 5, 20)).filter((b) => b.kind === "stat" && statInfo("lb", b.key)?.higher === false).map((b) => b.text)
		for (const t of texts) expect(t).not.toMatch(/^(Best|Top \d) in /)
		expect(BOX.lb.missed.bad).toBe(true)
		expect(BOX.qb.int.bad).toBe(true)
		expect(BOX.ol.pen.bad).toBe(true)
		expect(BOX.wr.yds.bad).toBeUndefined()
	})

	it("describes style only for stats far from the middle and never grades it", () => {
		for (const p of data.players) {
			const t = fingerprint(data, p, 3)
			expect(t.length).toBeLessThanOrEqual(3)
			for (const x of t) expect(Math.abs(x.pct - 50)).toBeGreaterThanOrEqual(30)
		}
	})

	it("writes a read for every player that never contradicts itself", () => {
		for (const p of data.players) {
			const r = scoutingRead(data, p).join(" ")
			if (/none of his advanced numbers far from the middle/i.test(r)) expect(badgesFor(data, p, 3).filter((b) => b.kind === "stat").length).toBe(0)
		}
		expect(star).toBeTruthy()
	})
})

describe("where he sits around the league", () => {
	const wr = data.players.filter((p) => p.group === "wr").sort((a, b) => b.games - a.games)[0]
	const key = HEADLINE.wr

	it("shows the players just above and below on a board, himself in the middle when he can be", () => {
		const l = ladder(data, wr, key)!
		expect(l.rungs.length).toBe(5)
		expect(l.rungs.filter((r) => r.me).length).toBe(1)
		const ranks = l.rungs.map((r) => r.rank)
		expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
		expect(ladder(data, wr, "not-a-stat")).toBeNull()
	})

	it("holds a leader at the top of his own ladder", () => {
		const board = boards("wr").find((b) => b.kind === "stat" && b.key === key)!
		const first = leaders(data, board)[0].player
		const l = ladder(data, first, key)!
		expect(l.rungs[0].rank).toBe(1)
		expect(l.rungs[0].me).toBe(true)
	})

	it("sets height, weight and age against the position, with plain words that agree with the percentile", () => {
		const bios = data.players.filter((p) => p.group === "wr").map((p) => logs.bio[p.slug])
		const lines = buildVsPeers(wr, logs.bio[wr.slug], bios, new Date("2026-10-04"))
		for (const l of lines) {
			expect(l.pct).toBeGreaterThanOrEqual(0)
			expect(l.pct).toBeLessThanOrEqual(100)
			expect(l.word).toMatch(l.pct >= 50 ? /(taller|heavier|older) than/ : /(shorter|lighter|younger) than/)
			expect(l.word).not.toMatch(/\b(0|100)%/)
		}
		expect(buildVsPeers(wr, undefined, bios, new Date())).toEqual([])
		expect(buildVsPeers(wr, logs.bio[wr.slug], bios.slice(0, 3), new Date())).toEqual([])
	})

	it("picks his best and worst game by what the stat counts as better, among games with real volume", () => {
		const log: PlayerLog = { g: { x: [[1, 5, 10, null], [2, 9, 12, null], [3, 1, 11, null], [4, 99, 1, null]] } }
		expect(extremeGames(log, "x", true, 5)).toEqual({ best: { week: 2, value: 9, volume: 12 }, worst: { week: 3, value: 1, volume: 11 } })
		expect(extremeGames(log, "x", false, 5)).toEqual({ best: { week: 3, value: 1, volume: 11 }, worst: { week: 2, value: 9, volume: 12 } })
		expect(extremeGames(log, "x", null, 5)).toBeNull()
		expect(extremeGames(log, "x", true, 11)).toBeNull()
		expect(extremeGames(undefined, "x", true, 1)).toBeNull()
	})
})

describe("what a per-game number counts", () => {
	it("says per-100 numbers are rates over snaps, never a count of plays", () => {
		const g = gameDetail("edge", "tflRate", 3.6, 56)
		expect(g?.unit).toBe("per 100 snaps")
		expect(g?.detail).toMatch(/in 56 snaps/)
		expect(g?.detail).toMatch(/^2 tackles for loss|^2 /)
	})
	it("says a missed-tackle share is a share of his tackle chances", () => {
		const g = gameDetail("lb", "missedPct", 0.14, 7)
		expect(g?.unit).toMatch(/tackle chances missed/)
		expect(g?.detail).toMatch(/1 missed tackle on 7 tackle chances/)
		expect(gameDetail("lb", "missedPct", 0, 5)?.detail).toMatch(/^0 missed tackles on 5 tackle chances/)
	})
	it("has nothing to say for stats that are not counted", () => {
		expect(gameDetail("wr", "epaTgt", 0.3, 8)).toBeNull()
	})
})

describe("stacking and see-through headers", () => {
	const css = require("node:fs").readFileSync("styles/globals.css", "utf8") as string
	it("never isolates the profile sections, which would trap the share popup under the next section", () => {
		const block = css.slice(css.indexOf(".pc-sheen {"), css.indexOf("}", css.indexOf(".pc-sheen {")))
		expect(block).not.toMatch(/isolation/)
	})
	it("paints sticky table headers over an opaque surface", () => {
		expect(css).toMatch(/\.lab-solid-tint\s*{[^}]*background-color: var\(--lab-surface\)/)
	})
})

describe("gradeScore", () => {
	it.skipIf(isV2Site())("keeps 50 at 50, orders players by grade, and puts the league's top 1% near 80", () => {
		const scored = data.players
			.map((p) => ({ o: overall(p), s: gradeScore(data, p) }))
			.filter((x): x is { o: number; s: number } => x.o !== null && x.s !== null)
		expect(scored.length).toBeGreaterThan(100)
		for (const x of scored) {
			expect(x.s).toBeGreaterThanOrEqual(1)
			expect(x.s).toBeLessThanOrEqual(99)
		}
		const sorted = [...scored].sort((a, b) => a.o - b.o)
		for (let i = 1; i < sorted.length; i++) expect(sorted[i].s).toBeGreaterThanOrEqual(sorted[i - 1].s)
		const top = sorted[Math.floor(sorted.length * 0.99)]
		expect(top.s).toBeGreaterThan(74)
		expect(top.s).toBeLessThan(86)
	})
})

describe("the v2 standing", () => {
	it.skipIf(!isV2Site())("is the observed percentile: 1 to 99, in the order of the rank, the same for every job and independent of earlier seasons", () => {
		const scored = data.players.map((p) => ({ p, s: gradeScore(data, p), r: overallRank(data, p) })).filter((x): x is { p: PlayerRow; s: number; r: { rank: number; of: number } } => x.s !== null && x.r !== null)
		expect(scored.length).toBeGreaterThan(100)
		for (const x of scored) {
			expect(x.s).toBeGreaterThanOrEqual(1)
			expect(x.s).toBeLessThanOrEqual(99)
		}
		// Within one job a better rank never has a lower standing.
		for (const g of GROUP_ORDER) {
			const rows = scored.filter((x) => x.p.group === g).sort((a, b) => a.r.rank - b.r.rank)
			for (let i = 1; i < rows.length; i++) expect(rows[i].s, `${g} ${rows[i].p.name}`).toBeLessThanOrEqual(rows[i - 1].s)
		}
	})
})

describe("offensive linemen have no overall grade", () => {
	it("gives a grade only to jobs with two stats of their own, so every other job still has one", () => {
		expect(hasOverall("ol")).toBe(false)
		for (const g of GROUP_ORDER.filter((x) => x !== "ol")) expect(hasOverall(g), g).toBe(true)
	})

	it("returns no overall, no score and no rank for a lineman, and his record and line numbers instead", () => {
		const ol = data.players.filter((p) => p.group === "ol")
		expect(ol.length).toBeGreaterThan(50)
		for (const p of ol) {
			expect(overall(p)).toBeNull()
			expect(gradeScore(data, p)).toBeNull()
			expect(p.mover ?? null).toBeNull()
		}
		const rec = lineRecord(data, ol[0])!
		expect(rec.mine.map((m) => m.label)).toEqual(["Starts", "Snaps", "Penalties"])
		expect(rec.line.map((l) => l.k).sort()).toEqual(["runSucc", "sackRate"])
		expect(lineRecord(data, data.players.find((p) => p.group === "qb")!)).toBeNull()
	})

	it("keeps a lineman's line numbers out of his reads, ladders-worth stats and look-alikes", () => {
		const p = data.players.find((x) => x.group === "ol")!
		const read = scoutingRead(data, p, {}).join(" ")
		expect(read).toMatch(/no overall grade/i)
		expect(read).not.toMatch(/line run success/i)
		expect(read).not.toMatch(/Season rank|average place/)
		// Teammates share a line's numbers, so look-alikes are never just the other men on his line.
		const mates = new Set(data.players.filter((x) => x.team === p.team && x.group === "ol").map((x) => x.slug))
		expect(p.like.filter((s) => mates.has(s)).length).toBeLessThan(p.like.length)
	})
})

describe("wording that could mislead", () => {
	it("says 1 penalty, not 1 penalties", () => {
		expect(countWord(1, "penalties")).toBe("penalty")
		expect(countWord(2, "penalties")).toBe("penalties")
		expect(countWord(1, "passing yards")).toBe("passing yard")
		expect(countWord(1, "tackles for loss")).toBe("tackles for loss")
	})

	it("says how many of the team's recent games a player actually played", () => {
		const base = data.players.find((p) => p.group === "ol")!
		const mk = (form: [number, number, number]) => ({ ...base, snaps: { ...base.snaps, form } }) as typeof base
		// The window's length depends on the week of the data, so take the label from the data and check what is added to it.
		const label = formName(data, base.group)
		expect(label).toMatch(/^Last (game|\d+ games)$/)
		expect(formNameFor(data, mk([1, 2, 2]))).toBe(label)
		expect(formNameFor(data, mk([0.5, 1, 2]))).toBe(`${label} (played 1)`)
		expect(formNameFor(data, mk([0, 0, 2]))).toBe(`${label} (none played)`)
	})

	it("flags a ladder whose order is not the order of the numbers shown", () => {
		const r = (rank: number, value: number) => ({ slug: String(rank), name: "x", team: "LV", rank, value, volume: 100, me: false })
		expect(ladderOutOfOrder([r(1, 0.4), r(2, 0.38), r(3, 0.3)], true)).toBe(false)
		expect(ladderOutOfOrder([r(151, 0.31), r(152, 0.3), r(153, 0.32)], true)).toBe(true)
		expect(ladderOutOfOrder([r(1, 3), r(2, 4), r(3, 5)], false)).toBe(false)
		expect(ladderOutOfOrder([r(1, 3), r(2, 5), r(3, 4)], false)).toBe(true)
	})
})

describe("the recent-stretch line in a read", () => {
	it("calls only a clear change playing better or worse", () => {
		const mk = (z: number) => {
			const p = data.players.find((q) => q.group === "qb" && q.mover && q.stats.some((s) => s.form && s.earlier))!
			return { ...p, mover: { ...p.mover!, score: -9, z, driver: p.mover!.driver } }
		}
		const text = (z: number) => scoutingRead(data, mk(z), {}).join(" ")
		expect(text(-2)).toMatch(/Lately he is playing worse/)
		expect(text(-1)).toMatch(/Lately his numbers lean down/)
		expect(text(-0.2)).toMatch(/says nothing reliable yet/)
		expect(text(-1)).not.toMatch(/playing worse/)
	})
	it.skipIf(!isV2Site())("has the written read say the same rank the card shows, on the one observed stat, with no average of stats and no averaged trend", () => {
		const logs = getPlayerLogs()
		let checked = 0
		for (const p of data.players.filter((x) => ["qb", "wr", "te"].includes(x.group) && x.games >= 3)) {
			const rk = overallRank(data, p)
			if (!rk) continue
			const read = scoutingRead(data, p, { log: logs.logs[p.slug]?.[p.group] })
			const st = p.stats.find((x) => x.k === observedKeyOf(p.group))!
			expect(rk.rank, p.name).toBe(st.season.r)
			expect(read[0], p.name).toContain(`ranks ${rankPhrase(rk.rank, rk.of)}`)
			expect(read.join(" "), p.name).not.toMatch(/settled advanced|average place/)
			checked++
		}
		expect(checked).toBeGreaterThan(50)
	})
})
