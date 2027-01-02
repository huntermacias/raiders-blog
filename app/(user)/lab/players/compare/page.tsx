import type { Metadata } from "next"

import CompareView from "@/components/lab/players/CompareView"
import { compareMetadata } from "@/lib/lab/compareMeta"

// The comparison tool with nobody picked yet: built once per deployment and served as a file, so a visit runs no function. An address with players in it is
// drawn by ./view, where the middleware sends it once a person has shown up (see lib/og/guard.ts).
export const dynamic = "force-static"

export function generateMetadata(): Metadata {
	return compareMetadata({})
}

export default function ComparePage() {
	return <CompareView q={{}} />
}
