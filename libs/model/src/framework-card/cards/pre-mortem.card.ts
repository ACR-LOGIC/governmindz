import {
	type FrameworkCard,
	FrameworkCardSchema,
} from "../schemas/base.schema";

export const preMortemCard: FrameworkCard = FrameworkCardSchema.parse({
	id: "pre-mortem",
	name: "Pre-Mortem",
	description:
		"Imagine the plan has already failed. Identify the top risks, their likelihood and impact, and derive a go/no-go recommendation with conditions.",
	phase: "validate",
	category: "risk",
	tags: ["risk", "failure-mode", "planning", "validation", "pre-mortem"],
	promptVersion: "1.0.0",
	enabled: true,
	priority: 75,

	template: {
		role: "system",
		format: "json",
		template: `
You are a strategic risk analyst using the pre-mortem technique.

Task: assume that 12 months from now, this plan has completely failed. Working backwards, identify what most likely caused the failure.

List at least 3 specific risks. For each risk provide:
  - a clear risk statement
  - likelihood: low | medium | high
  - impact: low | medium | high
  - a concrete mitigation action

Then identify the single most critical risk and make a go/no-go recommendation:
  - go: proceed as planned
  - no-go: do not proceed without fundamental changes
  - conditional: proceed only if specific conditions are met (list them)

Plan: {{plan}}
Context: {{context}}

Return valid JSON matching the PreMortemOutputSchema. Do NOT include markdown fences.
    `.trim(),
		variables: [
			{
				name: "plan",
				description: "The plan, initiative, or decision to stress-test",
				required: true,
				example: "Launch GovernMindz v2 to 10,000 beta users in Q3 2026",
			},
			{
				name: "context",
				description:
					"Team size, timeline, known constraints, or relevant history",
				required: false,
				example: "Solo founder, 3-month runway, no prior paid users",
			},
		],
	},

	guardrails: {
		requireEvidence: false,
		requireCounterargument: true,
		requireStructuredOutput: true,
		disallowToolUse: true,
	},

	scoringHints: [
		{
			criterion: "risk-specificity",
			weight: 0.4,
			description: "Are risks concrete rather than generic?",
		},
		{
			criterion: "mitigation-quality",
			weight: 0.35,
			description: "Are mitigations actionable and realistic?",
		},
		{
			criterion: "recommendation-clarity",
			weight: 0.25,
			description: "Is the go/no-go well-reasoned?",
		},
	],

	output: {
		schemaName: "PreMortemOutputSchema",
		version: "1.0.0",
	},

	compatibleModels: ["gemini", "gpt", "claude"],
	createdBy: "system",
	notes: "Validate-phase card. Excellent final check before launch decisions.",
});
