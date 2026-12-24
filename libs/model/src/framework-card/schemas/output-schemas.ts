/**
 * Output schemas — one per framework.
 * Each schema defines the shape the model MUST return for that card.
 * The FrameworkCard.output.schemaName field references these by name.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Shared base — every output envelope includes these fields
// ---------------------------------------------------------------------------

export const BaseOutputSchema = z.object({
	frameworkId: z.string().min(1),
	promptVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
	summary: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Decision Matrix
// ---------------------------------------------------------------------------

export const DecisionMatrixRowSchema = z.object({
	option: z.string().min(1),
	cost: z.number().min(0).max(10),
	speed: z.number().min(0).max(10),
	risk: z.number().min(0).max(10),
	impact: z.number().min(0).max(10),
	rationale: z.string().min(1),
});

export const DecisionMatrixOutputSchema = BaseOutputSchema.extend({
	frameworkId: z.literal("decision-matrix"),
	options: z.array(DecisionMatrixRowSchema).min(2),
	recommendedOption: z.string().min(1),
	confidenceScore: z.number().min(0).max(1).optional(),
});

// ---------------------------------------------------------------------------
// Fishbone (Ishikawa / Root-Cause Analysis)
// ---------------------------------------------------------------------------

export const FishboneCauseSchema = z.object({
	category: z.string().min(1),
	causes: z.array(z.string().min(1)).min(1),
});

export const FishboneOutputSchema = BaseOutputSchema.extend({
	frameworkId: z.literal("fishbone"),
	problemStatement: z.string().min(1),
	rootCategories: z.array(FishboneCauseSchema).min(3),
	primaryRootCause: z.string().min(1),
	recommendedNextStep: z.string().min(1),
});

// ---------------------------------------------------------------------------
// 5-Why
// ---------------------------------------------------------------------------

export const FiveWhyLevelSchema = z.object({
	level: z.number().int().min(1).max(5),
	question: z.string().min(1),
	answer: z.string().min(1),
	isRootCause: z.boolean(),
});

export const FiveWhyOutputSchema = BaseOutputSchema.extend({
	frameworkId: z.literal("five-why"),
	problemStatement: z.string().min(1),
	whyChain: z.array(FiveWhyLevelSchema).min(2).max(5),
	deepestRootCause: z.string().min(1),
	correctiveAction: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Pre-Mortem
// ---------------------------------------------------------------------------

export const PreMortemRiskSchema = z.object({
	risk: z.string().min(1),
	likelihood: z.enum(["low", "medium", "high"]),
	impact: z.enum(["low", "medium", "high"]),
	mitigation: z.string().min(1),
});

export const PreMortemOutputSchema = BaseOutputSchema.extend({
	frameworkId: z.literal("pre-mortem"),
	scenario: z.string().min(1),
	topRisks: z.array(PreMortemRiskSchema).min(3),
	criticalRisk: z.string().min(1),
	goNoGoRecommendation: z.enum(["go", "no-go", "conditional"]),
	conditions: z.array(z.string()).optional(),
});

// ---------------------------------------------------------------------------
// Union type for runtime output parsing
// ---------------------------------------------------------------------------

export const AnyFrameworkOutputSchema = z.discriminatedUnion("frameworkId", [
	DecisionMatrixOutputSchema,
	FishboneOutputSchema,
	FiveWhyOutputSchema,
	PreMortemOutputSchema,
]);

export type DecisionMatrixOutput = z.infer<typeof DecisionMatrixOutputSchema>;
export type FishboneOutput = z.infer<typeof FishboneOutputSchema>;
export type FiveWhyOutput = z.infer<typeof FiveWhyOutputSchema>;
export type PreMortemOutput = z.infer<typeof PreMortemOutputSchema>;
export type AnyFrameworkOutput = z.infer<typeof AnyFrameworkOutputSchema>;
