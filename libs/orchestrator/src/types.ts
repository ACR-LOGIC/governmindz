/**
 * Shared types for the framework-card orchestrator.
 */

import type { FrameworkCard } from "../../model/src/framework-card/schemas/base.schema";
import type { AnyFrameworkOutput } from "../../model/src/framework-card/schemas/output-schemas";

// ---------------------------------------------------------------------------
// Model adapter interface
// ---------------------------------------------------------------------------

/**
 * Minimal interface the orchestrator expects from any model client.
 * Implement this for Gemini, GPT, Claude, or any future provider.
 */
export interface ModelAdapter {
	/**
	 * Send a prompt to the model and return the raw text response.
	 * The orchestrator handles JSON parsing via Zod — the adapter
	 * only needs to return the raw string.
	 */
	complete(prompt: string, options?: ModelCallOptions): Promise<string>;
}

export interface ModelCallOptions {
	/** Soft token limit hint from the card's guardrails */
	maxTokens?: number;
	/** Model family identifier (e.g. 'gemini', 'gpt', 'claude') */
	model?: string;
	/** Temperature override (default: model's own default) */
	temperature?: number;
}

// ---------------------------------------------------------------------------
// Orchestrator run options
// ---------------------------------------------------------------------------

export interface OrchestratorRunOptions {
	/** The debate phase for this run */
	phase: FrameworkCard["phase"];
	/** Problem statement or topic — used for card selection and as a template variable */
	topic: string;
	/** Template variable values keyed by variable name */
	variables: Record<string, string>;
	/** Model adapter to use for this run */
	model: ModelAdapter;
	/** Optional: force a specific card by id (bypasses selector scoring) */
	forceCardId?: string;
	/** Optional: model family hint for compatibility filtering */
	modelFamily?: string;
}

// ---------------------------------------------------------------------------
// Orchestrator result
// ---------------------------------------------------------------------------

export interface OrchestratorResult {
	/** The card that was selected and executed */
	card: FrameworkCard;
	/** The fully-interpolated prompt that was sent to the model */
	prompt: string;
	/** The raw string response from the model */
	rawResponse: string;
	/** The parsed, typed, Zod-validated output */
	output: AnyFrameworkOutput;
	/** Wall-clock time for the model call in milliseconds */
	durationMs: number;
	/** Selector scoring breakdown (useful for observability) */
	selectionScore: {
		priorityScore: number;
		keywordScore: number;
		total: number;
	};
}
