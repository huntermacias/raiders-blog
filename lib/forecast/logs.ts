// The only file that imports the two append-only logs: what the guide has published (data/lab/forecast-log.json) and the point
// spreads the site has seen (data/lab/market-log.json). Both start empty and are only ever added to by the Rooting Guide workflow.

import forecastJson from "@/data/lab/forecast-log.json"
import marketJson from "@/data/lab/market-log.json"
import type { ForecastLog } from "../rooting/log"
import type { MarketLog } from "./marketLog"

export function getForecastLog(): ForecastLog | null {
	const v = forecastJson as unknown as ForecastLog
	return v && Array.isArray(v.entries) ? v : null
}

export function getMarketLog(): MarketLog | null {
	const v = marketJson as unknown as MarketLog
	return v && Array.isArray(v.entries) ? v : null
}
