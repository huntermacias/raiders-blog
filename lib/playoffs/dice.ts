// The random numbers of the simulations. Every one is a hash of what it is for (a simulation number and a game, a team or a tie to
// settle), never the next value of a stream, so a number does not change when something unrelated is added, removed or reordered,
// and two scenarios can be compared on exactly the same simulated seasons. No clock and no Math.random anywhere.

/** A number from 0 up to (not including) 1 that depends only on the simulation number and the key. Murmur3's finalizer. */
export function uniform(sim: number, key: number): number {
	let h = Math.imul(sim + 1, 0x9e3779b1) ^ Math.imul(key + 1, 0x85ebca6b)
	h ^= h >>> 16
	h = Math.imul(h, 0x85ebca6b)
	h ^= h >>> 13
	h = Math.imul(h, 0xc2b2ae35)
	h ^= h >>> 16
	return (h >>> 0) / 4294967296
}

/** A 32-bit number for a game or team id (FNV-1a), so its dice belong to the id and not to a position in a list. */
export function keyOf(id: string): number {
	let h = 0x811c9dc5
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i)
		h = Math.imul(h, 0x01000193)
	}
	return h >>> 0
}

/**
 * The teams in the order a fair draw puts them, for one simulated season: the stand-in for the last steps of the NFL's tiebreakers
 * (points, touchdowns, the coin toss), which a projection has no scores for. The same season and the same teams always give the same
 * order, and no team is favored by its name.
 */
export function tossOrder(toss: number, teams: readonly string[]): string[] {
	return [...teams].sort((a, b) => uniform(toss, keyOf(`toss:${a}`)) - uniform(toss, keyOf(`toss:${b}`)) || (a < b ? -1 : 1))
}
