// The back-test results the methodology page shows. Written by scripts/forecast/publish.py from the result files in docs/forecasting;
// this is the one file that reads it.

import validationJson from "@/data/lab/forecast-validation.json"

type Interval = [number, number, number]
export type GameWeekRow = { label: string; kind: "independent" | "market"; logLoss: number; brier: number; accuracy: number; calSlope: number; marginMAE: number | null; vsMarket: Interval; selected: boolean }
export type AheadRow = { label: string; kind: "independent" | "market"; production: boolean; logLoss: Record<string, number>; calSlope: Record<string, number>; vsProduction: Interval; n: number }
export type CalibrationBin = { lo: number; hi: number; n: number; forecast: number; happened: number }
export type ReplayPeriod = {
	playoffs: { brier: number; vsProduction: Interval }
	division: { brier: number; vsProduction: Interval }
	bye: { brier: number; vsProduction: Interval }
	teamWeeks: number
	calibration?: CalibrationBin[]
	byStage?: Record<string, number>
}
export type ReplayRun = { mode: "site" | "independent" | "coin"; sigma: number; sims: number; periods: Record<"validation" | "test", ReplayPeriod> }

export type AvailabilityStudy = {
	seasons: [number, number]
	regularShare: number
	/** Out-of-sample: the chance the status forecast, how often those players played, and how many player-games. */
	playByStatus: Record<string, { forecast: number; played: number; n: number }>
	ablation: { seasons: [number, number]; games: number; rows: { model: string; n: number; logLoss: number; accuracy: number; vsBase: [number, number, number]; base: string }[] }
	returnTiming: { fit: [number, number]; check: [number, number]; brierTable: number; brierFlat: number; absences: number }
}

export type Validation = {
	generatedAt: string
	periods: { training: [number, number]; validation: [number, number]; test: [number, number] }
	gameWeek: Record<"validation" | "test" | "live", { seasons: [number, number]; games: number; rows: GameWeekRow[] }>
	weeksAhead: Record<"validation" | "test", { seasons: [number, number]; rows: AheadRow[] }>
	/** The player-availability study (scripts/forecast/availability_test.py). Absent on files published before it existed. */
	availability?: AvailabilityStudy
	seasonReplay: { runs: ReplayRun[] }
	convergence: { sims: number; observed: number; theory: number; worstCase: number }[]
}

const data = validationJson as unknown as Validation

export function getValidation(): Validation {
	return data
}

/** The replay of the production model at the team-strength spread it ships with. */
export function productionReplay(v: Validation = data, sigma: number): ReplayRun | undefined {
	return v.seasonReplay.runs.find((r) => r.mode === "site" && Math.abs(r.sigma - sigma) < 1e-6)
}
