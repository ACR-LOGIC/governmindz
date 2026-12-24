<p align="center"><img src="assets/governmindz-logo.png" alt="GOVERNMINDZ" width="220"></p>

# GOVERNMINDZ

**A local-first AI governance, multi-agent research, and decision-accountability workspace.**

GovernMindz runs structured, role-separated debates across **Zetaris Lightning federated data**, **live web research**, and **local project context** — then shows you the disagreements, evidence rows, credibility scores, and a **SHA-256 hash-chained audit ledger** behind every answer.

It ships as:
1. A **React 19 + TypeScript Mission Control Web App** (`apps/web`)
2. A **Node/TypeScript Gateway & CLI Debate Engine** (`apps/gateway`)
3. A **stdio MCP Server** (`apps/gateway/src/mcp-server.ts`) so external AI clients (Claude Desktop, Cursor, VS Code) can call GovernMindz tools under explicit permission gates.

---

## Why GovernMindz Exists

Most AI tools give you one confident answer from one model and hide how it got there. GovernMindz separates **research**, **red-teaming**, **fact-checking**, **synthesis**, and **execution approval** into distinct roles and persists the full record in SQLite so every decision can be inspected, exported, and verified.

---

## What It Actually Does Today

### 1. Core Debate, Research & Evidence Pipeline (Wired & Tested)
- **Parallel Research Crews (8 Agents):**
  - **Data Crew (4):** Catalog, Query, Anomaly, and Provenance specialists querying Zetaris Lightning via read-only SQL gates (with deterministic fallback catalog when Zetaris isn't configured).
  - **Web Search Crew (4):** Standards/regulatory, freshness, scholarly, and counter-evidence investigators gathering cited web sources.
- **Barrier Synchronization & Live UI:** Animated crew bubbles stream progress independently and synchronize at a barrier before the combined summary enters deliberation.
- **Role-Separated Council:**
  - **Supervisor** (coordinator & deliverable contract classifier)
  - **Rival Challenger** (independent red-team audit)
  - **Fact Checker** (claim grounding against primary sources)
  - **Thinker** (reasoning completeness & edge-case checks)
  - **Synthesizer** (reconciles evidence & drafts output)
  - **Design Assistant** (compiles & validates artifacts on disk)
- **Adaptive Credibility & Gravity Weighting:**
  - `CredibilityManager` updates per-seat trust using a **Beta-Binomial Bayesian model** driven by feedback (`POST /api/feedback`).
  - `GravityFormula` applies orbital-zone weights and role-decay multipliers (`RESEARCHER`, `FACT_CHECKER`, `SYNTHESIZER`).
- **Cryptographic Audit Trail & Exports:**
  - SHA-256 hash-chained ledger persisted to SQLite (`AuditTrailEmitter`, `SqliteAuditPersistence`, `AuditChainVerifier`) with verification endpoints (`/api/audit/verify`, `/api/audit/certificate/:id`).
  - Exports conversations as **PDF, DOCX, XLSX, CSV, JSON, Markdown, Audit JSONL, or a ZIP archive**.

### 2. Mission Control Web App (8 Tabs)
| Tab | What It Does | Status |
|---|---|---|
| **Conversation** | Run live or demo debates with parallel crew bubbles, citations, and final deliverable card | Live |
| **Execution** | Step-by-step execution explorer of rounds, agents, and timeline events | Live |
| **Trust & Evidence** | Interactive Zetaris data explorer (search, sort, SQL/JSON copy) and audit verification | Live |
| **Frameworks** | Browse, filter, and topic-score 4 reasoning cards (`fishbone`, `five-why`, `decision-matrix`, `pre-mortem`) via `@governmindz/model` | Live API + offline fallback |
| **PHI Guard** | Scan text for sensitive entities (`SSN`, `DOB`, `MRN`, `PHONE`, `EMAIL`, `INSURANCE_ID`, `ADDRESS`, `NAME_WITH_DIAGNOSIS`), preview redaction, and log audit scans via `@governmindz/phi-governance` | Live scanner + in-memory audit log |
| **Gravity** | Seat convergence ring, Seat Trust Card, and structured output views (Table, JSON, Code, Summary) | Live `CredibilityManager` with baseline defaults |
| **Sandbox** | 5-phase rail (`intake → deliberate → challenge → vote → approve`), human approval gate, and execution log terminal | Interactive in-memory session API |
| **Ops** | Trust index KPIs, PHI scan count, disagreement feed, acknowledgeable alerts, and a live **System Wiring Matrix** (`/api/system/wiring`) | Live wiring matrix + in-memory alert state |

### 3. Platform, Integrations & MCP
- **Stdio MCP Server (`npm run mcp`)**: exposes `project_catalog_search`, `zetaris_query`, `web_search`, `debate_start`, and `debate_result`, gated by `enforcePolicy`.
- **AI Provider Registry & Secure Config**: configure Meterless, OpenAI, Anthropic, Google, OpenRouter, or custom providers with encrypted local credential storage.
- **External Client Authorization & Governed Change Execution**: approve/revoke external clients and run propose → prepare → review → approve → execute workflows.
- **Integrations**: Zetaris Lightning, GitHub App OAuth & read-only local project connect, Notion, Google Docs, Outgoing Webhooks, and lazy-loaded **ElevenLabs Voice/TTS** (`@governmindz/voice`).
- **Offline / Local-First Mode**: Demo scenarios run with zero API keys; Meterless Runtime routes local/zero-cloud-cost execution when configured.

---

## Repository Structure

```text
apps/
  web/                    React 19 Mission Control UI + Node HTTP server (`server.ts`, `governmindzPortedRoutes.ts`)
  gateway/                Orchestrator, debate runner, MCP server, policy middleware, tools & services
libs/
  core/                   Debate loop, agents, crews, gravity, credibility, audit chain, SQLite, exports, integrations
  mcp-core/               Shared MCP tool & registry types
  voice/                  ElevenLabs TTS/STT wrapper (lazy-loaded on demand)
  model/                  Framework Card registry, Zod schemas, and topic selector
  orchestrator/           Framework Card orchestrator + Gemini REST adapter
  phi-governance/         PHI/PII detector, redaction helpers, and governance services/components
tests/                    Unit, service, integration, and Playwright E2E tests
```

> Historical/unwired snapshots from the earlier `AI-Roundtable` port are archived on git branch `archive/ai-roundtable-port` rather than cluttering `main`.

---

## Quick Start

```bash
npm install
npm run setup        # generates .env.local and AUDIT_TRAIL_SECRET
npm run web          # builds frontend (preweb) and starts server on http://127.0.0.1:8787
```

For Vite hot-reload during development:
```bash
npm run dev          # http://127.0.0.1:5173 (spawns backend API on :8787)
```

---

## Command Reference

| Command | Description |
|---|---|
| `npm run setup` | Initialize `.env.local` and audit secret |
| `npm start` | Run setup, build web app (`prestart`), and start server |
| `npm run web` | Build web app (`preweb`) and start `apps/web/server.ts` |
| `npm run dev` | Start Vite dev server with HMR and backend auto-launcher |
| `npm run build` | Production Vite build (`apps/web/dist`) |
| `npm run typecheck` | Run `tsc --noEmit` across active workspaces |
| `npm test` | Run Node test suite (`scripts/run-tests.mjs`) |
| `npm run test:sample` | Run sample debate smoke test |
| `npm run test:e2e` | Run Playwright end-to-end tests |
| `npm run demo` | Run CLI debate pipeline |
| `npm run demo:dry` | Dry-run CLI debate pipeline |
| `npm run demo:sample` | Run sample CLI debate with zero API keys |
| `npm run samples` | Run benchmark sample suite |
| `npm run smoke` | Run gateway smoke test |
| `npm run orchestrator` | Run CLI in orchestrator mode |
| `npm run zetaris:check` | Check Zetaris Lightning connectivity |
| `npm run mcp` | Start the stdio MCP server |

---

## API Overview (Added Governance & Workspace Routes)

| Method & Path | Purpose |
|---|---|
| `GET /api/system/wiring` | Live matrix of `@governmindz/*` libs, active tabs, and mounted endpoints |
| `GET /api/frameworks` | Return registered Framework Cards |
| `POST /api/frameworks/select` | Score and select cards by `{ topic, phase?, limit? }` |
| `POST /api/phi/scan` | Scan text for PHI/PII spans and record an in-memory audit entry |
| `GET /api/phi/audit` | Fetch recent PHI scan audit entries |
| `GET /api/gravity/summary` | Seat credibility summary (`CredibilityManager` or baseline defaults) |
| `GET /api/sandbox/session` | Fetch current sandbox phase, decision, and terminal logs |
| `POST /api/sandbox/action` | Transition phase, record `approved`/`rejected`, simulate check, or reset |
| `GET /api/ops/overview` | Trust index, PHI scan counts, tool list, disagreements, and watchdog alerts |
| `POST /api/ops/alerts/:id/ack` | Acknowledge a watchdog alert by ID |

For core debate, Zetaris, GitHub, voice, webhook, and audit endpoints, see [`DEMO_GUIDE.md`](DEMO_GUIDE.md) and [`Zetaris.md`](Zetaris.md).

---

## Related Docs

- [`DEMO_GUIDE.md`](DEMO_GUIDE.md) — Walkthrough of MCP, provider registry, governed changes, webhooks, and Mission Control tabs
- [`Zetaris.md`](Zetaris.md) — Zetaris Lightning federated data integration guide
- [`docs/METERLESS.md`](docs/METERLESS.md) & [`docs/METERLESS_COMPARISON.md`](docs/METERLESS_COMPARISON.md) — Meterless Runtime notes
- [`docs/THREAT_MODEL.md`](docs/THREAT_MODEL.md) — Security threat model
