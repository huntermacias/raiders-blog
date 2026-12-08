// Data files are rebuilt by different jobs at different times. A test that checks one file against another only means something
// when the two come from the same build; when one is a game day newer, a mismatch is the calendar, not a bug. Such tests use
// sameBuild() with it.skipIf, so a stale pair is reported as skipped (with the reason in the test name) instead of failing a
// build that changed no code, and runs again by itself once the older file is refreshed.

export function sameBuild(a: string | null | undefined, b: string | null | undefined, hours = 12): boolean {
	const x = Date.parse(a ?? "")
	const y = Date.parse(b ?? "")
	if (Number.isNaN(x) || Number.isNaN(y)) return false
	return Math.abs(x - y) <= hours * 3_600_000
}
