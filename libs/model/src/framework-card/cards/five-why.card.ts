import {
	type FrameworkCard,
	FrameworkCardSchema,
} from "../schemas/base.schema";

export const fiveWhyCard: FrameworkCard = FrameworkCardSchema.parse({
	id: "five-why",
	name: "5-Why",
	description:
		'Drill through up to five sequential "why" layers to reach the true root cause of a problem. Surfaces the deepest actionable cause and the corrective action that addresses it at the source.',
	phase: "diagnose",
	category: "root-cause",
	tags: ["5-why", "root-cause", "iterative", "diagnosis", "toyota"],
	promptVersion: "1.0.0",
	enabled: true,
	priority: 65,

	template: {
		role: "system",
		format: "json",
		template: `
You are a root-cause analyst using the 5-Why method.

Task: starting from the problem statement below, ask "why" up to five times in sequence. Each answer becomes the input to the next "why". Stop earlier than five if you reach a root cause that is:
  1. Fully within the team's control to fix, AND
  2. If corrected, would prevent the problem from recurring

For each level provide:
  - level: integer 1–5
  - question: the "why" question asked at this level
  - answer: the cause identified at this level
  - isRootCause: true only on the final level

Then state the deepest root cause and propose a corrective action that addresses it directly.

Problem: {{problem}}
Context: {{context}}

Return valid JSON matching the FiveWhyOutputSchema. Do NOT include markdown fences.
    `.trim(),
		variables: [
			{
				name: "problem",
				description: "The problem or failure event to drill into",
				required: true,
				example: "The nightly data sync job failed silently for 3 days",
			},
			{
				name: "context",
				description:
					"System context, environment, or constraints relevant to the investigation",
				required: false,
				example:
					"Node 22, NX monorepo, Cloud Scheduler trigger, no alerting configured",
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
			criterion: "depth",
			weight: 0.35,
			description:
				"Does the chain reach a genuinely deep root cause rather than stopping at a symptom?",
		},
		{
			criterion: "logical-chain",
			weight: 0.4,
			description:
				'Does each "why" answer logically follow from the previous level?',
		},
		{
			criterion: "corrective-action",
			weight: 0.25,
			description:
				"Is the corrective action specific, actionable, and root-cause-targeted?",
		},
	],

	output: {
		schemaName: "FiveWhyOutputSchema",
		version: "1.0.0",
	},

	compatibleModels: ["gemini", "gpt", "claude"],
	createdBy: "system",
	notes:
		"Pairs naturally with fishbone. Use fishbone to find the category, then 5-Why to drill into it.",
});
