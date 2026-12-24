/**
 * Framework Card Orchestrator
 *
 * Full end-to-end pipeline:
 *   1. Select the best card for the given phase + topic (via selector service)
 *   2. Build the interpolated prompt from the card's template + caller variables
 *   3. Call the model via the provided ModelAdapter
 *   4. Parse and validate the raw response with AnyFrameworkOutputSchema
 *   5. Return a typed OrchestratorResult
 *
 * The orchestrator is intentionally thin — it owns sequencing and error
 * boundaries, not business logic. Each concern (selection, parsing, model
 * calling) lives in its own module.
 */

import type { FrameworkCard } from "../../model/src/framework-card/schemas/base.schema";
import {
	type AnyFrameworkOutput,
	AnyFrameworkOutputSchema,
} from "../../model/src/framework-card/schemas/output-schemas";
import {
	type SelectionContext,
	selectCards,
} from "../../model/src/framework-card/selector/selector.service";
import type { OrchestratorResult, OrchestratorRunOptions } from "./types";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Run a single framework card end-to-end.
 *
 * @example
 * const result = await runFrameworkCard({
 *   phase: 'diagnose',
 *   topic: 'nightly sync job failing silently',
 *   variables: {
 *     problem: 'The nightly data sync job failed silently for 3 days',
 *     context: 'Node 22, NX monorepo, Cloud Scheduler, no alerting',
 *   },
 *   model: geminiAdapter,
 * });
 *
 * console.log(result.output); // fully typed AnyFrameworkOutput
 */
export async function runFrameworkCard(
	options: OrchestratorRunOptions,
): Promise<OrchestratorResult> {
	const { phase, topic, variables, model, forceCardId, modelFamily } = options;

	// ------------------------------------------------------------------
	// 1. Select card
	// ------------------------------------------------------------------
	const ctx: SelectionContext = { phase, topic, forceCardId, limit: 1 };
	const [scored] = selectCards(ctx);

	if (!scored) {
		throw new OrchestratorError(
			`No eligible card found for phase="${phase}" topic="${topic}"`,
			"NO_CARD_FOUND",
		);
	}

	const { card } = scored;

	// Compatibility check
	if (
		modelFamily &&
		card.compatibleModels.length > 0 &&
		!card.compatibleModels.includes(modelFamily)
	) {
		throw new OrchestratorError(
			`Card "${card.id}" is not compatible with model family "${modelFamily}". Compatible: [${card.compatibleModels.join(", ")}]`,
			"MODEL_INCOMPATIBLE",
		);
	}

	// ------------------------------------------------------------------
	// 2. Build prompt
	// ------------------------------------------------------------------
	const prompt = buildPrompt(card, variables);

	// ------------------------------------------------------------------
	// 3. Call model
	// ------------------------------------------------------------------
	const callOptions = card.guardrails.maxTokensHint
		? { maxTokens: card.guardrails.maxTokensHint, model: modelFamily }
		: { model: modelFamily };

	const start = Date.now();
	let rawResponse: string;

	try {
		rawResponse = await model.complete(prompt, callOptions);
	} catch (err) {
		throw new OrchestratorError(
			`Model call failed for card "${card.id}": ${String(err)}`,
			"MODEL_CALL_FAILED",
			err,
		);
	}

	const durationMs = Date.now() - start;

	// ------------------------------------------------------------------
	// 4. Parse + validate
	// ------------------------------------------------------------------
	const output = parseModelResponse(rawResponse, card);

	// ------------------------------------------------------------------
	// 5. Return result
	// ------------------------------------------------------------------
	return {
		card,
		prompt,
		rawResponse,
		output,
		durationMs,
		selectionScore: {
			priorityScore: scored.breakdown.priorityScore,
			keywordScore: scored.breakdown.keywordScore,
			total: scored.score,
		},
	};
}

// ---------------------------------------------------------------------------
// Prompt builder
// ---------------------------------------------------------------------------

/**
 * Interpolates `{{variableName}}` placeholders in the card template.
 * Throws if a required variable is missing from the caller-provided map.
 */
export function buildPrompt(
	card: FrameworkCard,
	variables: Record<string, string>,
): string {
	// Validate required variables
	for (const v of card.template.variables) {
		if (v.required && !(v.name in variables)) {
			throw new OrchestratorError(
				`Required variable "${v.name}" missing for card "${card.id}"`,
				"MISSING_VARIABLE",
			);
		}
	}

	// Interpolate placeholders
	let prompt = card.template.template;
	for (const [key, value] of Object.entries(variables)) {
		prompt = prompt.replaceAll(`{{${key}}}`, value);
	}

	// Strip any unresolved optional placeholders
	prompt = prompt.replace(/\{\{[a-zA-Z_]+\}\}/g, "").trim();

	return prompt;
}

// ---------------------------------------------------------------------------
// Response parser
// ---------------------------------------------------------------------------

/**
 * Strips optional markdown fences, parses JSON, and validates against
 * AnyFrameworkOutputSchema. The discriminated union routes to the correct
 * per-card schema automatically via `frameworkId`.
 */
export function parseModelResponse(
	raw: string,
	card: FrameworkCard,
): AnyFrameworkOutput {
	// Strip markdown code fences if the model included them despite instructions
	const cleaned = raw
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/i, "")
		.trim();

	let json: unknown;
	try {
		json = JSON.parse(cleaned);
	} catch {
		throw new OrchestratorError(
			`Card "${card.id}" returned non-JSON response. Raw: ${cleaned.slice(0, 200)}`,
			"PARSE_ERROR",
		);
	}

	// Inject frameworkId if the model omitted it (defensive)
	if (typeof json === "object" && json !== null && !("frameworkId" in json)) {
		(json as Record<string, unknown>).frameworkId = card.id;
	}

	const result = AnyFrameworkOutputSchema.safeParse(json);

	if (!result.success) {
		throw new OrchestratorError(
			`Card "${card.id}" output failed schema validation: ${result.error.message}`,
			"VALIDATION_ERROR",
		);
	}

	return result.data;
}

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export type OrchestratorErrorCode =
	| "NO_CARD_FOUND"
	| "MODEL_INCOMPATIBLE"
	| "MODEL_CALL_FAILED"
	| "MISSING_VARIABLE"
	| "PARSE_ERROR"
	| "VALIDATION_ERROR";

export class OrchestratorError extends Error {
	constructor(
		message: string,
		public readonly code: OrchestratorErrorCode,
		public readonly cause?: unknown,
	) {
		super(message);
		this.name = "OrchestratorError";
	}
}
