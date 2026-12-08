import type { ForecastContract } from "@/lib/forecast/contract"

// "About this forecast": the contract every forecasting page shows, in the same words everywhere. Collapsed by default, so a reader
// who only wants the number is not slowed down and one who wants to check it can. Plain HTML, no script.

const MODEL_NAME: Record<string, string> = {
	"rr-operational": "Operational model (reads betting lines)",
	"rr-independent": "Independent model (never reads a betting line)",
}

const when = (iso: string) => {
	const d = new Date(iso)
	return Number.isNaN(d.getTime()) ? iso : `${d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })} ET`
}

export default function Provenance({ contract, tone = "lab", note }: { contract: ForecastContract; tone?: "lab" | "site"; note?: string }) {
	const muted = tone === "lab" ? "text-lab-muted" : "text-muted-foreground"
	const line = tone === "lab" ? "border-lab-line" : "border-border"
	const sim = contract.simulation
	const rows: [string, string][] = [
		["Model", `${MODEL_NAME[contract.model] ?? contract.model}, version ${contract.modelVersion}`],
		["Built", when(contract.generatedAt)],
		["Results through", contract.dataCutoff ?? "before the first game"],
		["Schedule snapshot", contract.scheduleSnapshot],
		["Ratings snapshot", contract.ratingSnapshot],
		["Player availability inputs", contract.availabilitySnapshot ?? "none"],
		...(sim ? ([["Simulation", `engine ${sim.engine}; ${sim.seasons ? `${sim.seasons.toLocaleString("en-US")} simulated seasons` : "every ending counted exactly"}; team-strength spread ${sim.strengthSpread}; ties ${sim.ties ? "simulated" : "off"}. ${sim.seedRule}`]] as [string, string][]) : []),
		["Method", contract.method],
		["Sources", contract.sources.join("; ")],
	]
	return (
		<details className={`rounded-xl border ${line} px-4 py-3 text-sm`} data-forecast-model={contract.model} data-forecast-version={contract.modelVersion} data-schedule-snapshot={contract.scheduleSnapshot} data-rating-snapshot={contract.ratingSnapshot}>
			<summary className="cursor-pointer font-semibold">About this forecast: {MODEL_NAME[contract.model] ?? contract.model}</summary>
			{note ? <p className={`m-0 mt-2 ${muted}`}>{note}</p> : null}
			<dl className="m-0 mt-3 grid gap-x-4 gap-y-1.5 sm:grid-cols-[11rem_1fr]">
				{rows.map(([k, v]) => (
					<div key={k} className="contents">
						<dt className={`text-xs font-semibold uppercase tracking-wide ${muted}`}>{k}</dt>
						<dd className="m-0 break-words">{v}</dd>
					</div>
				))}
				<div className="contents">
					<dt className={`text-xs font-semibold uppercase tracking-wide ${muted}`}>What it cannot tell you</dt>
					<dd className="m-0">
						<ul className="m-0 list-disc pl-5">
							{contract.limits.map((l) => (
								<li key={l}>{l}</li>
							))}
						</ul>
					</dd>
				</div>
			</dl>
			<p className={`m-0 mt-3 text-xs ${muted}`}>
				Two forecasts with the same model, version and snapshots are the same forecast and show the same numbers on every page. <a className="underline underline-offset-4" href="/lab/methodology#two-models">Why the site runs two models</a>.
			</p>
		</details>
	)
}
