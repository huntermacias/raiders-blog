// The only file that imports the independent model's files. Both are rebuilt by the data workflow.

import modelJson from "@/data/lab/independent-model.json"
import oddsJson from "@/data/lab/independent-odds.json"
import type { IndependentOdds } from "./build"
import type { IndependentModel } from "./model"

const model = modelJson as unknown as IndependentModel
const odds = oddsJson as unknown as IndependentOdds

export function getIndependentModel(): IndependentModel {
	return model
}

/** The independent season simulation, or null when it was built from a different model state than the one in the repo. */
export function getIndependentOdds(): IndependentOdds | null {
	return odds && odds.contract && odds.contract.ratingSnapshot === model.contract.ratingSnapshot ? odds : null
}
