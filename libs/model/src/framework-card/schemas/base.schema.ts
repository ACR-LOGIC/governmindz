import { z } from "zod";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const PhaseSchema = z.enum([
	"diagnose",
	"compare",
	"reframe",
	"create",
	"validate",
]);

export const FrameworkCategorySchema = z.enum([
	"root-cause",
	"decision",
	"ideation",
	"risk",
	"strategy",
	"validation",
	"systems",
]);

export const PromptRoleSchema = z.enum([
	"system",
	"developer",
	"user-fragment",
]);

export const OutputFormatSchema = z.enum(["json", "markdown", "text"]);

// ---------------------------------------------------------------------------
// Prompt variable — describes a slot in the template string
// ---------------------------------------------------------------------------

export const PromptVariableSchema = z.object({
	name: z.string().min(1),
	description: z.string().min(1),
	required: z.boolean().default(true),
	example: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Prompt template — the actual prompt content + metadata
// ---------------------------------------------------------------------------

export const PromptTemplateSchema = z.object({
	role: PromptRoleSchema.default("system"),
	format: OutputFormatSchema.default("markdown"),
	template: z.string().min(20),
	variables: z.array(PromptVariableSchema).default([]),
});

// ---------------------------------------------------------------------------
// Guardrails — behavioral constraints applied at runtime
// ---------------------------------------------------------------------------

export const FrameworkGuardrailsSchema = z.object({
	requireEvidence: z.boolean().default(false),
	requireCounterargument: z.boolean().default(false),
	requireStructuredOutput: z.boolean().default(true),
	maxTokensHint: z.number().int().positive().optional(),
	disallowToolUse: z.boolean().default(false),
});

// ---------------------------------------------------------------------------
// Scoring hints — weights for judge evaluation
// ---------------------------------------------------------------------------

export const FrameworkScoringHintSchema = z.object({
	criterion: z.string().min(1),
	weight: z.number().min(0).max(1),
	description: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Output schema reference — points to the parser contract
// ---------------------------------------------------------------------------

export const FrameworkOutputSchemaRef = z.object({
	schemaName: z.string().min(1),
	version: z.string().min(1),
});

// ---------------------------------------------------------------------------
// FrameworkCard — the canonical card schema
// ---------------------------------------------------------------------------

export const FrameworkCardSchema = z.object({
	/** Unique slug, kebab-case, used as a stable identifier across runs */
	id: z.string().regex(/^[a-z0-9-]+$/),

	/** Human-readable name */
	name: z.string().min(1),

	/** Short description shown in the selector UI */
	description: z.string().min(1),

	/** Which debate phase this card is eligible for */
	phase: PhaseSchema,

	/** Semantic category for filtering and analytics */
	category: FrameworkCategorySchema,

	/** Free-form tags for search and grouping */
	tags: z.array(z.string().min(1)).default([]),

	/** Semver-style version of the prompt template itself */
	promptVersion: z.string().regex(/^\d+\.\d+\.\d+$/),

	/** Toggle without deletion */
	enabled: z.boolean().default(true),

	/** 1–100; higher = preferred when multiple cards match */
	priority: z.number().int().min(1).max(100).default(50),

	/** The actual prompt template and its variable contract */
	template: PromptTemplateSchema,

	/** Runtime behavioral constraints */
	guardrails: FrameworkGuardrailsSchema.default({
		requireEvidence: false,
		requireCounterargument: false,
		requireStructuredOutput: true,
		disallowToolUse: false,
	}),

	/** Weights used by the judge when scoring this framework's output */
	scoringHints: z.array(FrameworkScoringHintSchema).default([]),

	/** Reference to the Zod schema that parses the model's response */
	output: FrameworkOutputSchemaRef,

	/** Restrict to specific model families; empty = all models allowed */
	compatibleModels: z.array(z.string().min(1)).default([]),

	/** Who created this card (system | username) */
	createdBy: z.string().min(1).default("system"),

	/** ISO-8601 timestamp of last modification */
	updatedAt: z.string().datetime().optional(),

	/** Optional human notes for maintainers */
	notes: z.string().optional(),
});

// ---------------------------------------------------------------------------
// TypeScript types inferred from schemas
// ---------------------------------------------------------------------------

export type Phase = z.infer<typeof PhaseSchema>;
export type FrameworkCategory = z.infer<typeof FrameworkCategorySchema>;
export type PromptRole = z.infer<typeof PromptRoleSchema>;
export type OutputFormat = z.infer<typeof OutputFormatSchema>;
export type PromptVariable = z.infer<typeof PromptVariableSchema>;
export type PromptTemplate = z.infer<typeof PromptTemplateSchema>;
export type FrameworkGuardrails = z.infer<typeof FrameworkGuardrailsSchema>;
export type FrameworkScoringHint = z.infer<typeof FrameworkScoringHintSchema>;
export type FrameworkCard = z.infer<typeof FrameworkCardSchema>;
