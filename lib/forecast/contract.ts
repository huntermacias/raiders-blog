// The contract every published forecast carries: which model made it, from what, when, and what it cannot tell you. One shape for
// every forecasting product on the site, so two numbers can be checked for whether they are supposed to agree: forecasts with the same
// model, model version, schedule snapshot and rating snapshot are the same forecast and must match; anything else is a different
// forecast and must say so.

export type ForecastPurpose = "market-informed" | "independent"

export type SimulationConfig = {
	/** Version of the simulation engine (lib/rooting/engine MODEL_VERSION). */
	engine: number
	/** Simulated seasons. 0 means every ending was counted exactly. */
	seasons: number
	/** How the random numbers are made, in words: they are hashes, so this plus the snapshots reproduces the run. */
	seedRule: string
	/** Spread of a team's true strength around its rating (log-odds), shared by its games within one simulated season. */
	strengthSpread: number
	ties: boolean
}

export type ForecastContract = {
	/** Stable identifier of the model: "rr-operational" (reads betting lines) or "rr-independent" (never does). */
	model: string
	modelVersion: string
	purpose: ForecastPurpose
	/** When the forecast was computed. */
	generatedAt: string
	/** The date of the latest result the forecast includes (YYYY-MM-DD), or null before the first game. */
	dataCutoff: string | null
	/** Fingerprint of the schedule and results it was built from. */
	scheduleSnapshot: string
	/** Fingerprint of the team ratings it was built from. */
	ratingSnapshot: string
	/** Fingerprint of the player-availability inputs, or null when the forecast uses none. */
	availabilitySnapshot: string | null
	simulation?: SimulationConfig | null
	sources: string[]
	method: string
	limits: string[]
}

export const SEED_RULE = "Each random number is a hash of (simulation number, game id or team id); simulation numbers run from 0."

/** A short fingerprint (FNV-1a, 32 bits, base 36) of a list of strings. Same function the guide's results key uses. */
export function fingerprint(parts: readonly string[]): string {
	let h = 0x811c9dc5
	for (const part of parts) {
		for (let i = 0; i < part.length; i++) {
			h ^= part.charCodeAt(i)
			h = Math.imul(h, 0x01000193) >>> 0
		}
		h ^= 0x7c
		h = Math.imul(h, 0x01000193) >>> 0
	}
	return h.toString(36).padStart(7, "0")
}

type Scored = { id: string; status: string; homeScore: number | null; awayScore: number | null }

/** Fingerprint of a schedule: every game id and, for finished games, the score. Kickoff times and spreads do not change it. */
export function scheduleFingerprint(games: readonly Scored[]): string {
	return fingerprint([...games].sort((a, b) => (a.id < b.id ? -1 : 1)).map((g) => (g.status === "final" && g.homeScore !== null && g.awayScore !== null ? `${g.id}=${g.awayScore}-${g.homeScore}` : g.id)))
}

/** True when two forecasts are the same forecast and so must agree number for number. */
export function sameForecast(a: ForecastContract, b: ForecastContract): boolean {
	return a.model === b.model && a.modelVersion === b.modelVersion && a.scheduleSnapshot === b.scheduleSnapshot && a.ratingSnapshot === b.ratingSnapshot && a.availabilitySnapshot === b.availabilitySnapshot
}

export function isContract(v: unknown): v is ForecastContract {
	const c = v as Partial<ForecastContract> | null
	return Boolean(c && typeof c === "object" && typeof c.model === "string" && typeof c.modelVersion === "string" && (c.purpose === "independent" || c.purpose === "market-informed") && typeof c.generatedAt === "string" && typeof c.scheduleSnapshot === "string" && typeof c.ratingSnapshot === "string" && Array.isArray(c.sources) && Array.isArray(c.limits) && typeof c.method === "string")
}
