# Orchestrator

The orchestrator is the thin pipeline layer that connects the framework card registry to live model calls. It owns sequencing and error boundaries — not business logic.

---

## Pipeline

```
OrchestratorRunOptions
        ↓
  [1] selectCards()          ← selector service: phase filter + keyword scoring
        ↓
  [2] buildPrompt()          ← interpolates {{variables}} in the card template
        ↓
  [3] ModelAdapter.complete() ← sends prompt to Gemini / GPT / Claude
        ↓
  [4] parseModelResponse()   ← strips fences, JSON.parse, AnyFrameworkOutputSchema.parse()
        ↓
  OrchestratorResult         ← typed output + card + prompt + timing + scores
```

---

## Quick Start

```ts
import { runFrameworkCard } from '@governmindz/orchestrator';
import { GeminiAdapter } from '@governmindz/orchestrator/adapters';

const adapter = new GeminiAdapter({ apiKey: process.env.GEMINI_API_KEY! });

const result = await runFrameworkCard({
  phase: 'diagnose',
  topic: 'nightly sync job failing silently',
  variables: {
    problem: 'The nightly data sync job failed silently for 3 days',
    context: 'Node 22, NX monorepo, Cloud Scheduler, no alerting',
  },
  model: adapter,
});

console.log(result.card.name);        // "Fishbone (Ishikawa)"
console.log(result.output.frameworkId); // "fishbone"
console.log(result.durationMs);       // e.g. 1842
// result.output is fully typed as FishboneOutput
```

---

## Chaining Cards (Fishbone → 5-Why)

```ts
// Step 1: Fishbone identifies the root-cause category
const fishboneResult = await runFrameworkCard({
  phase: 'diagnose',
  topic: 'latency spike after deploy',
  variables: { problem: 'Inference latency spiked 3x after v4.2 deploy' },
  model: adapter,
  forceCardId: 'fishbone',
});

const { primaryRootCause } = fishboneResult.output as FishboneOutput;

// Step 2: 5-Why drills into the specific cause
const fiveWhyResult = await runFrameworkCard({
  phase: 'diagnose',
  topic: primaryRootCause,
  variables: {
    problem: primaryRootCause,
    context: 'GCP Cloud Run, Gemini 1.5 Pro, 50k req/day',
  },
  model: adapter,
  forceCardId: 'five-why',
});
```

---

## Error Handling

The orchestrator throws typed `OrchestratorError` with a `code` property:

| Code | Cause |
|---|---|
| `NO_CARD_FOUND` | No enabled card matches the requested phase |
| `MODEL_INCOMPATIBLE` | Card's `compatibleModels` excludes the requested model family |
| `MODEL_CALL_FAILED` | The model adapter threw during the API call |
| `MISSING_VARIABLE` | A required template variable was not provided |
| `PARSE_ERROR` | Model returned non-JSON or malformed JSON |
| `VALIDATION_ERROR` | JSON parsed but failed Zod schema validation |

```ts
import { OrchestratorError } from '@governmindz/orchestrator';

try {
  const result = await runFrameworkCard(options);
} catch (err) {
  if (err instanceof OrchestratorError) {
    console.error(err.code, err.message);
  }
}
```

---

## Adding a Model Adapter

1. Create `libs/orchestrator/src/adapters/<provider>.adapter.ts`
2. Implement the `ModelAdapter` interface: `complete(prompt, options?) => Promise<string>`
3. Export from `adapters/index.ts`

The adapter only needs to return the raw string response. The orchestrator handles all JSON parsing and Zod validation.
