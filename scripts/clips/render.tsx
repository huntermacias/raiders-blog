// Draws the Lab's win-probability clips with satori + resvg and encodes them with ffmpeg.
//
//   node render.cjs [--week N | --all] [--out public/lab/clips] [--manifest data/lab/clips.json] [--sizes landscape,vertical,square]
//
// With no flags it draws only the games whose clip is missing or out of date (see lib/clips/manifest.ts).
// The GitHub Action bundles this file with esbuild (see .github/workflows/lab-data.yml) and runs the result
// under Node, so nothing here needs Next.
//
// Each size is drawn in a process of its own, three at a time. resvg holds on to the memory of every picture it has drawn (about 2 GB a
// game), and one process drawing a whole season ran the GitHub runner out of memory. A process that ends gives all of it back.
//
// A game's files and its line in the manifest are written as soon as that game is done, so a run that is cut short keeps what it finished.
//
// Frames are written once and shown for as long as the plan says (ffmpeg's concat demuxer), so holds on the
// markers and on the final score cost nothing.

import { spawn, spawnSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"

import { Resvg } from "@resvg/resvg-js"
import satori from "satori"

import { getGames, getSeason } from "../../lib/lab/data"
import { type ClipEntry, type ClipManifest, CLIP_VERSION, KINDS, clipCurve, clipHash, clipPath, staleGames } from "../../lib/clips/manifest"
import { CLIP_SIZES, type ClipKind, buildClipSpec, planFrames, renderClipFrame } from "../../lib/clips/story"
import { ogFonts } from "../../lib/og/fonts"

function arg(name: string): string | undefined {
	const i = process.argv.indexOf(`--${name}`)
	return i >= 0 ? process.argv[i + 1] : undefined
}
const flag = (name: string) => process.argv.includes(`--${name}`)

function ffmpeg(args: string[]) {
	const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] })
	if (r.status !== 0) throw new Error(`ffmpeg failed: ${args.slice(-1)[0]}`)
}

async function drawFrames(spec: NonNullable<ReturnType<typeof buildClipSpec>>, kind: ClipKind, dir: string) {
	const plan = planFrames(spec)
	const { w } = CLIP_SIZES[kind]
	const fonts = ogFonts() as never
	const list: string[] = []
	const { h } = CLIP_SIZES[kind]
	for (let i = 0; i < plan.frames.length; i++) {
		const f = plan.frames[i]
		const svg = await satori(renderClipFrame(spec, kind, f), { width: w, height: h, fonts })
		const png = new Resvg(svg, { fitTo: { mode: "width", value: w } }).render().asPng()
		const base = `f${String(i).padStart(4, "0")}.png`
		writeFileSync(join(dir, base), new Uint8Array(png))
		// Just the file's name: the concat demuxer reads a relative path from the folder the list is in, not from where ffmpeg runs, so a
		// path that already includes the folder (as with a relative --out) is looked for inside it twice.
		list.push(`file '${base}'`, `duration ${f.hold.toFixed(4)}`)
	}
	// The concat demuxer ignores the last duration unless the last file is repeated.
	list.push(list[list.length - 2])
	writeFileSync(join(dir, "list.txt"), `${list.join("\n")}\n`)
	return plan
}

/** Draws one size of one game into `dir`, with the GIF and the poster when it is the landscape one. Runs in a child process. */
async function drawSize(week: number, kind: ClipKind, dir: string) {
	const game = getGames().find((g) => g.week === week)
	const spec = game && buildClipSpec(game, getSeason().team)
	if (!spec) throw new Error(`Week ${week}: nothing to draw`)
	const tmp = join(dir, `frames-${kind}`)
	mkdirSync(tmp, { recursive: true })
	await drawFrames(spec, kind, tmp)
	const list = ["-f", "concat", "-safe", "0", "-i", join(tmp, "list.txt")]
	const mp4 = join(dir, basename(clipPath(week, kind)))
	ffmpeg([...list, "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-movflags", "+faststart", "-an", mp4])
	if (kind === "landscape") {
		ffmpeg([...list, "-vf", "fps=10,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=48[p];[b][p]paletteuse=dither=bayer:bayer_scale=4", "-loop", "0", join(dir, basename(clipPath(week, "gif")))])
		ffmpeg(["-sseof", "-0.5", "-i", mp4, "-frames:v", "1", "-q:v", "4", join(dir, basename(clipPath(week, "poster")))])
	}
	rmSync(tmp, { recursive: true, force: true })
}

function drawInChild(week: number, kind: ClipKind, dir: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [process.argv[1], "--draw", kind, "--week", String(week), "--out", dir], { stdio: "inherit" })
		child.on("error", reject)
		child.on("exit", (code, signal) => (code === 0 ? resolve() : reject(new Error(`Week ${week} ${kind}: stopped with ${signal ?? `code ${code}`}`))))
	})
}

async function main() {
	const one = arg("draw")
	if (one) return drawSize(Number(arg("week")), one as ClipKind, arg("out") as string)

	const out = arg("out") ?? "public/lab/clips"
	const manifestPath = arg("manifest") ?? "data/lab/clips.json"
	const kinds = (arg("sizes")?.split(",") ?? KINDS) as ClipKind[]
	const games = getGames()
	const team = getSeason().team
	let manifest: ClipManifest | null = null
	if (existsSync(manifestPath)) {
		try {
			manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as ClipManifest
		} catch {
			manifest = null
		}
	}
	const week = arg("week")
	const todo = week ? games.filter((g) => String(g.week) === week) : flag("all") ? games : staleGames(games, manifest, team)
	if (!todo.length) {
		console.log("All clips are up to date.")
		return
	}
	mkdirSync(out, { recursive: true })
	const next: ClipManifest = {
		version: CLIP_VERSION,
		generatedAt: new Date().toISOString(),
		games: manifest?.version === CLIP_VERSION ? { ...manifest.games } : {},
	}
	let failed = 0
	for (const game of todo) {
		const spec = buildClipSpec(game, team)
		if (!spec) {
			console.log(`Week ${game.week}: no win probability, skipped`)
			continue
		}
		console.log(`Week ${game.week}: drawing`)
		const dir = mkdtempSync(join(tmpdir(), `clip-week-${game.week}-`))
		try {
			const results = await Promise.allSettled(kinds.map((kind) => drawInChild(game.week, kind, dir)))
			const bad = results.find((r): r is PromiseRejectedResult => r.status === "rejected")
			if (bad) throw bad.reason
			const files = {} as ClipEntry["files"]
			const bytes = {} as ClipEntry["bytes"]
			for (const what of [...KINDS, "gif", "poster"] as const) {
				const name = basename(clipPath(game.week, what))
				if (!existsSync(join(dir, name))) continue
				copyFileSync(join(dir, name), join(out, name))
				files[what] = clipPath(game.week, what)
				bytes[what] = statSync(join(out, name)).size
			}
			next.games[String(game.week)] = { week: game.week, hash: clipHash(game), curve: clipCurve(spec), seconds: Math.round(planFrames(spec).seconds * 10) / 10, files, bytes }
			writeFileSync(manifestPath, `${JSON.stringify(next, null, 1)}\n`)
		} catch (err) {
			// One game that cannot be drawn must not cost the others theirs.
			failed++
			console.error(err)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	}
	console.log(`Drew ${todo.length - failed} of ${todo.length} games into ${out}`)
	if (failed) process.exitCode = 1
}

main().catch((err) => {
	console.error(err)
	process.exit(1)
})
