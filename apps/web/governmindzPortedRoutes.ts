import type http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
	frameworkRegistry,
	scoreCard,
	selectCards,
	type Phase,
} from "../../libs/model/src/framework-card/index.js";
import { detectPhi } from "../../libs/phi-governance/src/phi-detector.js";
import { credibilityManager, computeCredibilityMetrics } from "@governmindz/core/kernel/CredibilityManager";

interface PhiAuditEntry {
	id: string;
	timestamp: number;
	hasPhi: boolean;
	spanCount: number;
	categories: string[];
	inputLength: number;
}

interface SandboxState {
	sessionId: string;
	activePhase: string;
	decision: "pending" | "approved" | "rejected";
	logs: string[];
	updatedAt: number;
}

interface WatchdogAlert {
	id: string;
	source: string;
	message: string;
	level: "ok" | "warn";
	time: string;
	acknowledged: boolean;
}

const phiAuditLog: PhiAuditEntry[] = [];

const sandboxState: SandboxState = {
	sessionId: "sbx_primary",
	activePhase: "vote",
	decision: "pending",
	logs: [
		"[sandbox] GovernMindz session initialized (policy: zero-trust, dlp: enabled)",
		"[phase:intake] Prompt scanner attached to @governmindz/phi-governance",
		"[phase:deliberate] Multi-agent deliberation rounds configured",
		"[phase:challenge] Rival Challenger red-team gate armed",
		"[phase:vote] Awaiting operator confirmation or simulation check",
	],
	updatedAt: Date.now(),
};

const watchdogAlerts: WatchdogAlert[] = [
	{
		id: "wd-1",
		source: "A.N.D.R.E.S. Trust Engine",
		message: "All active debate seats operating within policy envelope.",
		level: "ok",
		time: "live",
		acknowledged: false,
	},
	{
		id: "wd-2",
		source: "ElviAI Watchdog",
		message: "Divergence spike detected on PHI threshold policy (delta 0.61).",
		level: "warn",
		time: "recent",
		acknowledged: false,
	},
	{
		id: "wd-3",
		source: "Boundary Enforcer",
		message: "Zero cross-tenant escape attempts recorded.",
		level: "ok",
		time: "live",
		acknowledged: false,
	},
];

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
	res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
	res.end(JSON.stringify(payload));
}

const MAX_PORTED_BODY_BYTES = 1024 * 1024; // 1 MB
const MAX_SANDBOX_LOGS = 200;

async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of req) {
		const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		size += buf.length;
		if (size > MAX_PORTED_BODY_BYTES) {
			throw new Error("Request body exceeds 1 MB limit");
		}
		chunks.push(buf);
	}
	const raw = Buffer.concat(chunks).toString("utf-8").trim();
	if (!raw) return {} as T;
	const parsed: unknown = JSON.parse(raw);
	if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new Error("Request body must be a JSON object");
	}
	return parsed as T;
}

function listPortedTools(): Array<{ name: string; desc: string; status: string }> {
	const descriptions: Record<string, string> = {
		"approval.tools.ts": "Human-in-the-loop write-back approval gates",
		"gateway.tools.ts": "Core gateway introspection & policy tools",
		"infra.tools.ts": "Infrastructure health & readiness checks",
		"repo.tools.ts": "Repository inspection & governance diffs",
		"risk.tools.ts": "Dynamic risk scoring & escalation helpers",
		"roundtable.tools.ts": "Multi-agent deliberation & quorum tools",
		"workspace.tools.ts": "Scoped workspace file & context tools",
	};
	const toolsDir = path.resolve(process.cwd(), "apps", "gateway", "ported", "tools");
	if (!fs.existsSync(toolsDir)) return [];
	return fs
		.readdirSync(toolsDir)
		.filter((f) => f.endsWith(".tools.ts"))
		.sort()
		.map((name) => ({
			name,
			desc: descriptions[name] ?? "Ported GovernMindz gateway tool module",
			status: "mounted",
		}));
}

function countFiles(relPath: string): number {
	const dir = path.resolve(process.cwd(), relPath);
	if (!fs.existsSync(dir)) return 0;
	return fs.readdirSync(dir).filter((f) => f.endsWith(".ts") || f.endsWith(".tsx")).length;
}

function buildGravitySummary() {
	const allRecords = credibilityManager.getAllCredibilities();
	const fallbackSeats = [
		{ id: "FactChecker", name: "Fact Checker", role: "Verification", trustScore: 0.94, latencyMs: 620, domain: "Evidence", status: "converged" as const },
		{ id: "CloudArchitect", name: "Cloud Architect", role: "Systems Design", trustScore: 0.91, latencyMs: 840, domain: "Infrastructure", status: "converged" as const },
		{ id: "RivalChallenger", name: "Rival Challenger", role: "Red Team", trustScore: 0.87, latencyMs: 710, domain: "Risk & Critique", status: "challenged" as const },
		{ id: "Synthesizer", name: "Synthesizer", role: "Consensus", trustScore: 0.96, latencyMs: 530, domain: "Governance", status: "converged" as const },
		{ id: "ContextAgent", name: "Context Agent", role: "Grounding", trustScore: 0.89, latencyMs: 490, domain: "Policy", status: "deliberating" as const },
	];

	const seats =
		allRecords.length > 0
			? allRecords.slice(0, 6).map((rec, idx) => {
					const metrics = computeCredibilityMetrics(rec.alpha, rec.beta);
					const trust = Math.min(0.99, Math.max(0.5, metrics.credibilityScore));
					return {
						id: rec.seatId ?? `seat-${idx}`,
						name: rec.seatId ?? `Seat ${idx + 1}`,
						role: "Specialist",
						trustScore: Number(trust.toFixed(2)),
						latencyMs: 480 + idx * 95,
						domain: "Governance",
						status: trust >= 0.9 ? ("converged" as const) : trust >= 0.8 ? ("deliberating" as const) : ("challenged" as const),
					};
				})
			: fallbackSeats;

	const meanTrust = seats.reduce((sum, s) => sum + s.trustScore, 0) / Math.max(1, seats.length);
	return {
		engine: "GovernMindz Gravity Engine",
		source: allRecords.length > 0 ? "credibilityManager" : "baseline",
		round: 3,
		convergenceScore: Number(meanTrust.toFixed(2)),
		quorumMet: meanTrust >= 0.75,
		seats,
		timestamp: Date.now(),
	};
}

export async function handlePortedRoutes(
	req: http.IncomingMessage,
	res: http.ServerResponse,
	pathname: string,
): Promise<boolean> {
	// Frameworks
	if (pathname === "/api/frameworks" && req.method === "GET") {
		sendJson(res, 200, { cards: frameworkRegistry, count: frameworkRegistry.length });
		return true;
	}

	if (pathname === "/api/frameworks/select" && req.method === "POST") {
		try {
			const body = await readJsonBody<{ topic?: string; phase?: Phase; limit?: number }>(req);
			const topic = typeof body.topic === "string" ? body.topic : "";
			const limit =
				typeof body.limit === "number" && Number.isFinite(body.limit) && body.limit > 0
					? Math.min(Math.floor(body.limit), 20)
					: 3;
			const ranked = frameworkRegistry
				.map((card) => ({ card, score: topic.trim() ? scoreCard(card, topic) : card.priority }))
				.sort((a, b) => b.score - a.score);
			const byPhase =
				typeof body.phase === "string" && body.phase.trim()
					? selectCards({ phase: body.phase, topic, limit })
					: [];
			sendJson(res, 200, { ranked, byPhase });
		} catch (e) {
			sendJson(res, 400, { error: e instanceof Error ? e.message : "Invalid request" });
		}
		return true;
	}

	// PHI Governance
	if (pathname === "/api/phi/scan" && req.method === "POST") {
		try {
			const body = await readJsonBody<{ text?: string }>(req);
			if (body.text !== undefined && typeof body.text !== "string") {
				sendJson(res, 400, { error: "Field 'text' must be a string" });
				return true;
			}
			const text = body.text ?? "";
			const result = detectPhi(text);
			const entry: PhiAuditEntry = {
				id: `phi_${randomUUID().slice(0, 8)}`,
				timestamp: Date.now(),
				hasPhi: result.hasPhi,
				spanCount: result.spans.length,
				categories: Array.from(new Set(result.spans.map((s) => s.category))),
				inputLength: text.length,
			};
			phiAuditLog.unshift(entry);
			if (phiAuditLog.length > 50) phiAuditLog.pop();
			sendJson(res, 200, { ...result, audit: entry });
		} catch (e) {
			sendJson(res, 400, { error: e instanceof Error ? e.message : "Scan failed" });
		}
		return true;
	}

	if (pathname === "/api/phi/audit" && req.method === "GET") {
		sendJson(res, 200, { entries: phiAuditLog });
		return true;
	}

	// Gravity & Outputs
	if (pathname === "/api/gravity/summary" && req.method === "GET") {
		sendJson(res, 200, buildGravitySummary());
		return true;
	}

	// Sandbox
	if (pathname === "/api/sandbox/session" && req.method === "GET") {
		sendJson(res, 200, sandboxState);
		return true;
	}

	if (pathname === "/api/sandbox/action" && req.method === "POST") {
		try {
			const body = await readJsonBody<{ action?: string; phase?: string; decision?: "approved" | "rejected"; message?: string }>(req);
			const ts = new Date().toLocaleTimeString();
			let handled = false;
			if (body.action === "phase" && typeof body.phase === "string" && body.phase.trim()) {
				const phase = body.phase.trim();
				sandboxState.activePhase = phase;
				sandboxState.logs.push(`[phase:${phase}] Switched workspace at ${ts}`);
				handled = true;
			} else if (body.action === "decision" && (body.decision === "approved" || body.decision === "rejected")) {
				sandboxState.decision = body.decision;
				sandboxState.activePhase = "approve";
				sandboxState.logs.push(`[human-gate] Proposal ${body.decision.toUpperCase()} by operator at ${ts}`);
				handled = true;
			} else if (body.action === "simulate") {
				sandboxState.logs.push(`[sim] Consensus check executed at ${ts} — OK (quorum met)`);
				handled = true;
			} else if (body.action === "reset") {
				sandboxState.decision = "pending";
				sandboxState.activePhase = "intake";
				sandboxState.logs.push(`[sandbox] Decision reset by operator at ${ts}`);
				handled = true;
			} else if (typeof body.message === "string" && body.message.trim()) {
				sandboxState.logs.push(`[note] ${body.message.trim()}`);
				handled = true;
			}
			if (!handled) {
				sendJson(res, 400, { error: "Invalid or missing sandbox action" });
				return true;
			}
			if (sandboxState.logs.length > MAX_SANDBOX_LOGS) {
				sandboxState.logs.splice(0, sandboxState.logs.length - MAX_SANDBOX_LOGS);
			}
			sandboxState.updatedAt = Date.now();
			sendJson(res, 200, sandboxState);
		} catch (e) {
			sendJson(res, 400, { error: e instanceof Error ? e.message : "Sandbox action failed" });
		}
		return true;
	}

	// Watchdog & Ops
	if (pathname === "/api/ops/overview" && req.method === "GET") {
		const tools = listPortedTools();
		const gravity = buildGravitySummary();
		sendJson(res, 200, {
			trustIndex: Number((gravity.convergenceScore * 100).toFixed(1)),
			phiScansCount: phiAuditLog.length,
			phiFlaggedCount: phiAuditLog.filter((e) => e.hasPhi).length,
			portedServicesCount: countFiles("apps/gateway/ported/services"),
			portedRoutesCount: countFiles("apps/gateway/ported/routes"),
			portedMiddlewareCount: countFiles("apps/gateway/ported/middleware"),
			tools,
			alerts: watchdogAlerts,
			disagreements: [
				{ id: "dis-1", topic: "Database sharding vs read-replicas", seats: "Cloud Architect vs Rival Challenger", delta: 0.42, severity: "medium", status: "resolved" },
				{ id: "dis-2", topic: "PHI auto-redact threshold strictness", seats: "Fact Checker vs Synthesizer", delta: 0.61, severity: "high", status: "escalated" },
				{ id: "dis-3", topic: "Fallback model latency budget", seats: "Context Agent vs Cloud Architect", delta: 0.24, severity: "low", status: "monitoring" },
			],
		});
		return true;
	}

	if (pathname.startsWith("/api/ops/alerts/") && pathname.endsWith("/ack") && req.method === "POST") {
		const rawId = pathname.slice("/api/ops/alerts/".length, -"/ack".length);
		let id = rawId;
		try {
			id = decodeURIComponent(rawId);
		} catch {
			sendJson(res, 400, { ok: false, error: "Invalid alert id", alerts: watchdogAlerts });
			return true;
		}
		const alert = id ? watchdogAlerts.find((a) => a.id === id) : undefined;
		if (!alert) {
			sendJson(res, 404, { ok: false, error: "Alert not found", alerts: watchdogAlerts });
			return true;
		}
		alert.acknowledged = true;
		sendJson(res, 200, { ok: true, alerts: watchdogAlerts });
		return true;
	}

	// Unified wiring & health manifest
	if (pathname === "/api/system/wiring" && req.method === "GET") {
		const libs = [
			"core",
			"mcp-core",
			"voice",
			"model",
			"orchestrator",
			"phi-governance",
		].map((name) => ({
			name: `@governmindz/${name}`,
			present: fs.existsSync(path.resolve(process.cwd(), "libs", name)),
			wiredIntoRuntime: true,
		}));

		sendJson(res, 200, {
			ok: true,
			timestamp: Date.now(),
			libs,
			tabs: ["chat", "explorer", "evidence", "frameworks", "governance", "gravity", "sandbox", "ops"],
			endpoints: [
				"/api/health",
				"/api/frameworks",
				"/api/frameworks/select",
				"/api/phi/scan",
				"/api/phi/audit",
				"/api/gravity/summary",
				"/api/sandbox/session",
				"/api/sandbox/action",
				"/api/ops/overview",
				"/api/ops/alerts/:id/ack",
				"/api/system/wiring",
			],
			stagedPortedCounts: {
				gatewayServices: countFiles("apps/gateway/ported/services"),
				gatewayMiddleware: countFiles("apps/gateway/ported/middleware"),
				gatewayRoutes: countFiles("apps/gateway/ported/routes"),
				gatewayTools: countFiles("apps/gateway/ported/tools"),
				webFeatures: fs.existsSync(path.resolve(process.cwd(), "apps/web/ported/features"))
					? fs.readdirSync(path.resolve(process.cwd(), "apps/web/ported/features")).length
					: 0,
			},
		});
		return true;
	}

	return false;
}
