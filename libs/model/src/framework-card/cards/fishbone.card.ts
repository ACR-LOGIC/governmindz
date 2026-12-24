import {
	type FrameworkCard,
	FrameworkCardSchema,
} from "../schemas/base.schema";

export const fishboneCard: FrameworkCard = FrameworkCardSchema.parse({
	id: "fishbone",
	name: "Fishbone (Ishikawa)",
	description:
		"Systematically decompose a problem into root-cause categories using the Ishikawa diagram method. Surfaces the primary root cause and a recommended next step.",
	phase: "diagnose",
	category: "root-cause",
	tags: ["ishikawa", "root-cause", "5-why", "diagnosis", "cause-effect"],
	promptVersion: "1.0.0",
	enabled: true,
	priority: 80,

	template: {
		role: "system",
		format: "json",
		template: `
You are a root-cause analysis expert.

Task: perform a Fishbone (Ishikawa) analysis on the problem below.

Identify at least 3 root-cause categories (e.g. People, Process, Technology, Environment, Materials, Measurement). For each category, list specific contributing causes.

Then identify the single most likely root cause across all categories and recommend the immediate next investigative or corrective step.

Problem: {{problem}}
Context: {{context}}

Return valid JSON matching the FishboneOutputSchema. Do NOT include markdown fences.
    `.trim(),
		variables: [
			{
				name: "problem",
				description: "The problem or failure event to analyze",
				required: true,
				example: "Inference latency spiked 3x after the v4.2 deploy",
			},
			{
				name: "context",
				description: "Additional context about the system or environment",
				required: false,
				example: "NX monorepo, GCP Cloud Run, Gemini 1.5 Pro, 50k requests/day",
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
			criterion: "specificity",
			weight: 0.35,
			description: "Are causes specific and actionable?",
		},
		{
			criterion: "coverage",
			weight: 0.35,
			description: "Are all plausible root-cause categories covered?",
		},
		{
			criterion: "root-cause-clarity",
			weight: 0.3,
			description: "Is the primary root cause well-justified?",
		},
	],

	output: {
		schemaName: "FishboneOutputSchema",
		version: "1.0.0",
	},

	compatibleModels: ["gemini", "gpt", "claude"],
	createdBy: "system",
	notes: "Lead diagnose-phase card. Best paired with 5-Why for deep dives.",
});
