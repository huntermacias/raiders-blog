// The record of which clips exist, kept in data/lab/clips.json so pages can show a clip only when its file is
// really there and the weekly job can skip games whose clip is already current.

import { createHash } from "node:crypto"

import type { LabGame } from "../lab/types"
import { CLIP_SIZES, type ClipKind, type ClipSpec, buildClipSpec, wpAt } from "./story"

/** Bump when the look of the clips changes, so every clip is drawn again. */
export const CLIP_VERSION = 1

export type ClipEntry = {
	week: number
	/** Fingerprint of the game's facts (teams, scores, final); a different one means redraw. */
	hash: string
	/** The win probability the clip shows; the clip is redrawn only when the numbers have moved enough to notice. */
	curve?: ClipCurve
	seconds: number
	/** Public paths, e.g. "/lab/clips/week-4-landscape.mp4". */
	files: Record<ClipKind | "gif" | "poster", string>
	bytes: Record<ClipKind | "gif" | "poster", number>
}

export type ClipManifest = { version: number; generatedAt: string; games: Record<string, ClipEntry> }

export const KINDS = Object.keys(CLIP_SIZES) as ClipKind[]

/** What is kept of a drawn curve, in points of win probability (0-100) and seconds from kickoff. */
export type ClipCurve = { low: [el: number, points: number]; swing: [el: number, points: number] | null; every5min: number[] }

/** The facts a clip states: who played, the running score and the final. */
export function clipHash(game: LabGame): string {
	const h = createHash("sha256")
	h.update(JSON.stringify({ v: CLIP_VERSION, w: game.week, o: game.opp, n: game.oppName, h: game.home, r: game.result, s: game.score, sc: game.scores }))
	return h.digest("hex").slice(0, 16)
}

/** The win probability a clip shows: its two markers and the curve read every five minutes. */
export function clipCurve(spec: ClipSpec): ClipCurve {
	const points = (p: number) => Math.round(p * 1000) / 10
	const every5min: number[] = []
	for (let el = 0; el < spec.maxT; el += 300) every5min.push(points(wpAt(spec.series, el)))
	return { low: [spec.low.el, points(spec.low.p)], swing: spec.swing ? [spec.swing.el, points(spec.swing.p)] : null, every5min }
}

/** How far a number may move, in points of win probability, before the clip is drawn again. */
export const CURVE_TOLERANCE = 5
/** How far the biggest swing may move, in seconds of game time, and still be the same play. */
const SAME_PLAY = 60

/**
 * Whether a clip drawn from `a` still tells the story of `b`. nflverse re-runs its win probability model over the
 * whole season from time to time, which moves every game's numbers by a point or two. Comparing them exactly
 * marked every clip of the season out of date at once, and the weekly job never finished drawing them again.
 */
export function sameCurve(a: ClipCurve, b: ClipCurve): boolean {
	const near = (x: number, y: number) => Math.abs(x - y) <= CURVE_TOLERANCE
	// The lowest point can hop between two moments that are nearly as low, so only its value counts. The swing names a play, so that has to match.
	const swing = a.swing && b.swing ? Math.abs(a.swing[0] - b.swing[0]) <= SAME_PLAY && near(a.swing[1], b.swing[1]) : a.swing === b.swing
	return swing && near(a.low[1], b.low[1]) && a.every5min.length === b.every5min.length && a.every5min.every((p, i) => near(p, b.every5min[i]))
}

/** The public path of one of a game's files. */
export function clipPath(week: number, what: ClipKind | "gif" | "poster"): string {
	if (what === "gif") return `/lab/clips/week-${week}.gif`
	if (what === "poster") return `/lab/clips/week-${week}-poster.jpg`
	return `/lab/clips/week-${week}-${what}.mp4`
}

/** Games whose clip is missing or out of date. A game with no win probability has no clip to draw. */
export function staleGames(games: LabGame[], manifest: ClipManifest | null, team = "LV"): LabGame[] {
	return games.filter((g) => {
		const spec = buildClipSpec(g, team)
		if (!spec) return false
		const drawn = manifest?.version === CLIP_VERSION ? manifest.games[String(g.week)] : undefined
		return !drawn?.curve || drawn.hash !== clipHash(g) || !sameCurve(drawn.curve, clipCurve(spec))
	})
}
