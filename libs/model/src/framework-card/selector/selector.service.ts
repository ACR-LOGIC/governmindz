/**
 * Selector Service
 *
 * Picks the best FrameworkCard(s) for a given debate phase and topic.
 * Scoring is a two-pass approach:
 *   1. Hard filter  — phase match + enabled flag
 *   2. Soft score   — keyword relevance against tags, name, and description
 *
 * The selector is intentionally stateless and side-effect-free so it can be
 * used synchronously in both server and edge environments.
 */

import { frameworkRegistry } from "../registry";
import type { FrameworkCard, Phase } from "../schemas/base.schema";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SelectionContext {
	/** The debate phase to filter by */
	phase: Phase;
	/** Free-form topic or problem statement used for keyword scoring */
	topic: string;
	/** Optional explicit card id — bypasses scoring and returns that card directly */
	forceCardId?: string;
	/** Limit number of cards returned (default: 1) */
	limit?: number;
	/** Override the registry (useful for testing) */
	registry?: FrameworkCard[];
}

export interface ScoredCard {
	card: FrameworkCard;
	/** Composite score: priority weight + keyword relevance (0–100) */
	score: number;
	/** Breakdown for debugging / logging */
	breakdown: {
		priorityScore: number;
		keywordScore: number;
	};
}

// ---------------------------------------------------------------------------
// Keyword scoring
// ---------------------------------------------------------------------------

/**
 * Returns a 0–50 relevance score based on how many of the card's tags,
 * name words, and description words appear in the topic string.
 */
export function scoreCard(card: FrameworkCard, topic: string): number {
	const needle = topic.toLowerCase();
	const tokens = needle.split(/\W+/).filter(Boolean);

	if (tokens.length === 0) return 0;

	const haystack = [
		...card.tags,
		...card.name.toLowerCase().split(/\W+/),
		...card.description.toLowerCase().split(/\W+/),
		card.category,
		card.phase,
	];

	const hits = tokens.filter((t) => haystack.some((h) => h.includes(t)));
	// Scale to 0–50 so keyword score never fully overrides priority
	return Math.round((hits.length / tokens.length) * 50);
}

// ---------------------------------------------------------------------------
// Core selector
// ---------------------------------------------------------------------------

/**
 * Returns the single best card for the given phase + topic.
 * Use `selectCards()` if you need a ranked list for multi-agent runs.
 */
export function selectCard(ctx: SelectionContext): FrameworkCard | undefined {
	const results = selectCards({ ...ctx, limit: 1 });
	return results[0]?.card;
}

/**
 * Returns up to `limit` cards ranked by composite score (priority + keyword relevance).
 */
export function selectCards(ctx: SelectionContext): ScoredCard[] {
	const {
		phase,
		topic,
		forceCardId,
		limit = 1,
		registry = frameworkRegistry,
	} = ctx;

	// Force-select by id (bypasses all scoring)
	if (forceCardId) {
		const card = registry.find((c) => c.id === forceCardId && c.enabled);
		if (!card) return [];
		return [
			{ card, score: 100, breakdown: { priorityScore: 100, keywordScore: 0 } },
		];
	}

	// Hard filter: phase + enabled
	const eligible = registry.filter((c) => c.enabled && c.phase === phase);
	if (eligible.length === 0) return [];

	// Score each eligible card
	const scored: ScoredCard[] = eligible.map((card) => {
		// priority is 1–100; scale to 0–50 to match keyword score range
		const priorityScore = Math.round(card.priority / 2);
		const keywordScore = scoreCard(card, topic);
		return {
			card,
			score: priorityScore + keywordScore,
			breakdown: { priorityScore, keywordScore },
		};
	});

	// Sort descending by composite score
	scored.sort((a, b) => b.score - a.score);

	return scored.slice(0, limit);
}
