# FrameworkCard

The `FrameworkCard` is the core data model that describes a single analytical framework the AI debate loop can invoke. Each card combines:

- **Identity** — stable `id`, human-readable `name`, semantic `phase` and `category`
- **Prompt contract** — the `template` object (role, format, template string, variable definitions)
- **Guardrails** — runtime behavioral constraints (require evidence, structured output, token hint)
- **Scoring hints** — weighted criteria the judge uses when evaluating this framework's output
- **Output reference** — the Zod schema name that parses the model's JSON response

---

## File Structure

```
libs/model/src/framework-card/
├── schemas/
│   ├── base.schema.ts        ← FrameworkCardSchema + all sub-schemas + inferred types
│   └── output-schemas.ts     ← Per-framework response schemas
├── cards/
│   ├── decision-matrix.card.ts
│   ├── fishbone.card.ts
│   ├── five-why.card.ts
│   └── pre-mortem.card.ts
├── registry.ts               ← frameworkRegistry array + helper functions
├── index.ts                  ← Barrel exports
└── README.md
```

---

## Adding a New Card

1. Create `libs/model/src/framework-card/cards/<your-card>.card.ts`
2. Export a `const` parsed through `FrameworkCardSchema.parse({...})`
3. Add a matching output schema to `output-schemas.ts`
4. Add it to `AnyFrameworkOutputSchema` discriminated union
5. Register it in `registry.ts`
6. Re-export from `index.ts`

---

## Phase ↔ Card Mapping

| Phase      | Cards                              | Priority |
|------------|------------------------------------|----------|
| `diagnose` | fishbone, five-why                 | 80, 65   |
| `compare`  | decision-matrix                    | 70       |
| `validate` | pre-mortem                         | 75       |
| `reframe`  | *(coming soon)*                    | —        |
| `create`   | *(coming soon)*                    | —        |

**Recommended diagnose-phase pairing:** run fishbone first to identify the root-cause *category*, then run 5-Why to drill into the specific cause within that category.

---

## Output Schema Resolution

The orchestrator resolves `card.output.schemaName` to the matching Zod schema at runtime:

```ts
import { AnyFrameworkOutputSchema } from '@governmindz/model/framework-card';

const parsed = AnyFrameworkOutputSchema.parse(rawModelJson);
// parsed is typed as AnyFrameworkOutput — discriminated by frameworkId
```

---

## Versioning

Each card carries a `promptVersion` (semver). When you change a template:
- **Patch** (1.0.x) — fix typos, clarify wording
- **Minor** (1.x.0) — add new variables, extend output fields
- **Major** (x.0.0) — breaking change to output shape or variable contract
