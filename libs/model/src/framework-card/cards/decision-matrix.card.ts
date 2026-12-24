import {
	type FrameworkCard,
	FrameworkCardSchema,
} from "../schemas/base.schema";

export const decisionMatrixCard: FrameworkCard = FrameworkCardSchema.parse({
	id: "decision-matrix",
	name: "Decision Matrix",
	description:
		"Score candidate options by weighted criteria (cost, speed, risk, impact) and surface the best choice with structured rationale.",
	phase: "compare",
	category: "decision",
	tags: ["scoring", "tradeoffs", "prioritization", "criteria"],
	promptVersion: "1.0.0",
	enabled: true,
	priority: 70,

	template: {
		role: "system",
		format: "json",
		template: `
You are a structured decision analyst.

Task: evaluate the provided options using a decision matrix.

For each option, score the following criteria from 0 (worst) to 10 (best):
  - cost       (lower spend = higher score)
  - speed      (faster execution = higher score)
  - risk       (lower risk = higher score)
  - impact     (higher positive impact = higher score)

Also write a one-sentence rationale per option.

Then identify the recommended option based on overall weighted performance.

Problem: {{problem}}
Options: {{options}}
Constraints: {{constraints}}

Return valid JSON matching the DecisionMatrixOutputSchema. Do NOT include markdown fences.
    `.trim(),
		variables: [
			{
				name: "problem",
				description: "The decision or trade-off to analyze",
				required: true,
				example: "Which cloud provider should we use for the inference layer?",
			},
			{
				name: "options",
				description: "Comma-separated list of candidate options to evaluate",
				required: true,
				example: "AWS, GCP, Azure",
			},
			{
				name: "constraints",
				description: "Known budget, time, or technical constraints",
				required: false,
				example: "Must stay under $5k/month and support TPU access",
			},
		],
	},

	guardrails: {
		requireEvidence: true,
		requireCounterargument: false,
		requireStructuredOutput: true,
		disallowToolUse: true,
	},

	scoringHints: [
		{
			criterion: "impact",
			weight: 0.4,
			description: "How much does this move the needle?",
		},
		{ criterion: "risk", weight: 0.2, description: "What could go wrong?" },
		{
			criterion: "speed",
			weight: 0.2,
			description: "How fast can we execute?",
		},
		{
			criterion: "cost",
			weight: 0.2,
			description: "What is the financial cost?",
		},
	],

	output: {
		schemaName: "DecisionMatrixOutputSchema",
		version: "1.0.0",
	},

	compatibleModels: ["gemini", "gpt", "claude"],
	createdBy: "system",
	notes: "Core compare-phase card. Reliable for 2–6 options.",
});
