/**
 * Framework Card Registry
 *
 * Single source of truth for all registered FrameworkCards.
 * Import `frameworkRegistry` anywhere in the monorepo to access cards.
 * The selector service queries this registry at runtime to pick the
 * best card(s) for a given debate phase and topic.
 */

import { decisionMatrixCard } from "./cards/decision-matrix.card";
import { fishboneCard } from "./cards/fishbone.card";
import { fiveWhyCard } from "./cards/five-why.card";
import { preMortemCard } from "./cards/pre-mortem.card";
import type { FrameworkCard } from "./schemas/base.schema";

/** All registered cards — add new cards here to make them available */
export const frameworkRegistry: FrameworkCard[] = [
	fishboneCard,
	fiveWhyCard,
	decisionMatrixCard,
	preMortemCard,
];

/** Look up a single card by its stable id. Returns undefined if not found. */
export function getCardById(id: string): FrameworkCard | undefined {
	return frameworkRegistry.find((c) => c.id === id);
}

/** Return all enabled cards eligible for a given phase, sorted by priority desc. */
export function getCardsByPhase(
	phase: FrameworkCard["phase"],
): FrameworkCard[] {
	return frameworkRegistry
		.filter((c) => c.enabled && c.phase === phase)
		.sort((a, b) => b.priority - a.priority);
}

/** Return all enabled cards matching a category, sorted by priority desc. */
export function getCardsByCategory(
	category: FrameworkCard["category"],
): FrameworkCard[] {
	return frameworkRegistry
		.filter((c) => c.enabled && c.category === category)
		.sort((a, b) => b.priority - a.priority);
}
