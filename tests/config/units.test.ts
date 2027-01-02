import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const root = join(__dirname, "..", "..")
const read = (f: string) => readFileSync(join(root, f), "utf8")

describe("the team grades refresh", () => {
	const wf = read(".github/workflows/units.yml")

	it("runs every morning and on four evenings in season, on a schedule that can be started by hand too", () => {
		const crons = (wf.match(/- cron: "[^"]+"/g) ?? []).map((m) => m.slice(9, -1))
		expect(crons).toEqual(["20 13 * 1,9-12 *", "20 23 * 1,9-12 0,3-5"])
		expect(wf).toContain("workflow_dispatch:")
	})

	it("is the only job for the injury reports and the penalty flags", () => {
		for (const f of ["injuries.yml", "flags.yml"]) expect(existsSync(join(root, ".github/workflows", f)), f).toBe(false)
		expect(read("scripts/lab/build_units.py")).toContain("carry_trails(before")
		expect(wf).toContain("scripts/lab/build_flags.py")
	})

	it("shares the Lab data lock, so two jobs never edit the same files at once", () => {
		for (const f of [".github/workflows/units.yml", ".github/workflows/lab-data.yml", ".github/workflows/forecast-intel.yml", ".github/workflows/rooting.yml"]) {
			expect(read(f), f).toMatch(/group: lab-data\s*\n\s*cancel-in-progress: false/)
		}
	})

	it("tests the scripts, builds only the grades, scouting, player profiles and flags, and commits only those files (the trail rides along with the scouting numbers)", () => {
		expect(wf).toContain("pytest scripts/lab/test_build_units.py")
		expect(wf).toContain("scripts/lab/build_units.py")
		expect(wf).toContain("scripts/lab/build_scouting.py")
		expect(wf).toContain("scripts/lab/test_build_players.py")
		expect(wf).toContain("scripts/lab/build_players.py")
		expect(wf).toContain("scripts/lab/test_build_trail.py")
		expect(wf).toContain("scripts/lab/build_trail.py")
		expect(wf).toMatch(/git add data\/lab\/units\.json data\/lab\/scouting\.json data\/lab\/trail\.json data\/lab\/players\.json data\/lab\/player-logs\.json data\/lab\/player-situations\.json data\/lab\/v2\/players\.json data\/lab\/v2\/player-logs\.json data\/lab\/v2\/player-situations\.json "data\/lab\/flags-\$SEASON\.json"\n/)
		expect(wf).toMatch(/build_players\.py --season "\$SEASON" --out data\/lab\/v2\/players\.json/)
		expect(wf).not.toMatch(/git add (-A|\.)/)
		expect(wf).toContain("git diff --cached --quiet")
	})

	it("pushes through the retry script, because the other data bots commit to the same branch", () => {
		expect(wf).toMatch(/bash scripts\/ci\/push-data\.sh data\/lab\/units\.json /)
		expect(wf).not.toMatch(/git push/)
		expect(read(".github/workflows/lab-data.yml")).toMatch(/bash scripts\/ci\/push-data\.sh /)
		const script = read("scripts/ci/push-data.sh")
		expect(script).toMatch(/for i in 1 2 3/)
		expect(script).toMatch(/git reset --quiet --hard/)
	})

	it("counts a game only once its plays are in", () => {
		const py = read("scripts/lab/build_units.py")
		expect(py).toMatch(/play/i)
		expect(read("scripts/lab/test_build_units.py")).toContain("test_a_game_counts_only_once_its_plays_are_in")
	})
})

describe("the scheduled workflows", () => {
	const dir = ".github/workflows"
	const jobs = readdirSync(join(root, dir)).map((f) => ({ f, crons: (read(`${dir}/${f}`).match(/^\s*- cron: "[^"]+"/gm) ?? []).map((m) => m.split('"')[1]) }))

	// Each field is a list of numbers and ranges, or "*". A step ("*/30") is not counted here, so it fails the test below instead.
	const count = (field: string, all: number) => (field === "*" ? all : field.split(",").reduce((n, part) => n + (part.includes("-") ? Number(part.split("-")[1]) - Number(part.split("-")[0]) + 1 : 1), 0))

	it("poll nothing and rest outside the regular season", () => {
		for (const { f, crons } of jobs) {
			for (const c of crons) {
				expect(c, f).not.toContain("/")
				expect(c.split(" ")[3], f).toBe("1,9-12")
			}
		}
	})

	it("start at most 30 runs a week between them", () => {
		const week = jobs.flatMap((j) => j.crons).reduce((n, c) => {
			const [min, hour, , , day] = c.split(" ")
			return n + count(min, 60) * count(hour, 24) * count(day, 7)
		}, 0)
		expect(week).toBeGreaterThan(0)
		expect(week).toBeLessThanOrEqual(30)
	})

	it("are never held back by the push script, because their next run may be a day or more away", () => {
		for (const f of ["units", "rooting", "forecast-intel", "lab-data"]) expect(read(`${dir}/${f}.yml`), f).toMatch(/DATA_COMMIT_MIN_MINUTES: "0"/)
	})
})

describe("the workflows that install the site's packages", () => {
	// The runner's own Yarn is version 1, which refuses a project that pins Yarn 4. setup-node's yarn cache runs `yarn` itself, so Corepack
	// has to be on before it.
	for (const f of ["lab-data", "rooting"]) {
		it(`${f}.yml enables Corepack before setup-node caches Yarn`, () => {
			const wf = read(`.github/workflows/${f}.yml`)
			expect(read("package.json")).toContain('"packageManager": "yarn@')
			const enable = wf.indexOf("run: corepack enable")
			const setup = wf.indexOf("actions/setup-node@v4")
			expect(enable).toBeGreaterThan(-1)
			expect(setup).toBeGreaterThan(-1)
			expect(enable).toBeLessThan(setup)
			expect(wf).toContain("cache: yarn")
		})
	}
})

describe("the clip drawing step in lab-data.yml", () => {
	// resvg and satori are left out of the bundle, so Node finds them by looking upward from the bundle's folder. In /tmp that never reaches
	// the repo's node_modules ("Cannot find module '@resvg/resvg-js'").
	it("writes the bundle inside the repo, next to the packages it leaves out", () => {
		const wf = read(".github/workflows/lab-data.yml")
		expect(wf).toMatch(/--external:@resvg\/resvg-js/)
		expect(wf).toContain("--outfile=node_modules/.cache/render-clips.cjs")
		expect(wf).toContain("node node_modules/.cache/render-clips.cjs")
		expect(wf).not.toContain("/tmp/render-clips.cjs")
	})
})

describe("the weekly Lab job when clips fail", () => {
	// From late November 2026 the clip step died every week, and the finished replays were lost with it.
	it("still commits the replays, and still marks the run as failed", () => {
		const wf = read(".github/workflows/lab-data.yml")
		const draw = wf.slice(wf.indexOf("- name: Draw clips"), wf.indexOf("- name: Add the Lab's pieces"))
		expect(draw).toContain("id: clips")
		expect(draw).toContain("continue-on-error: true")
		// Shorter than the job's own 60 minutes, or the commit step would never be reached.
		expect(Number(/timeout-minutes: (\d+)/.exec(draw)?.[1])).toBeLessThanOrEqual(40)
		expect(wf.indexOf("steps.clips.outcome == 'failure'")).toBeGreaterThan(wf.indexOf("- name: Commit if changed"))
	})

	it("draws each size in its own process, so the memory it takes is given back", () => {
		expect(read("scripts/clips/render.tsx")).toMatch(/spawn\(process\.execPath/)
	})
})

describe("the clip renderer's frame list", () => {
	// ffmpeg's concat demuxer reads a relative path from the folder the list file is in. A path that already includes that folder
	// (which is what a relative --out gives, as in the workflow) fails with "Impossible to open .../.tmp-week-5-landscape/public/lab/clips/...".
	it("names each frame by its file name alone", () => {
		const src = read("scripts/clips/render.tsx")
		expect(src).toMatch(/list\.push\(`file '\$\{base\}'`/)
		expect(src).not.toMatch(/list\.push\(`file '\$\{name\}'`/)
	})
})
