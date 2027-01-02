import type { Metadata } from "next"

import CompareView from "@/components/lab/players/CompareView"
import { type CompareSearch, compareMetadata } from "@/lib/lab/compareMeta"

// A chosen comparison. Readers see it at /lab/players/compare?a=...&b=...: the middleware rewrites that address to this page, and sends anyone who asks for
// this path by name back to it, so the check in front of comparisons cannot be walked around.

type Props = { searchParams: Promise<CompareSearch> }

export async function generateMetadata(props: Props): Promise<Metadata> {
	return compareMetadata(await props.searchParams)
}

export default async function CompareViewPage(props: Props) {
	return <CompareView q={await props.searchParams} />
}
