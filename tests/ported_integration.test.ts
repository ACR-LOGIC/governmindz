import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { frameworkRegistry, scoreCard, selectCards } from "../libs/model/src/framework-card/index.js";
import { detectPhi } from "../libs/phi-governance/src/phi-detector.js";
import { handlePortedRoutes } from "../apps/web/governmindzPortedRoutes.js";

test("frameworkRegistry exposes all 4 framework cards and scores topics", () => {
	assert.equal(frameworkRegistry.length, 4);
	const ids = frameworkRegistry.map((c) => c.id);
	assert.ok(ids.includes("fishbone"));
	assert.ok(ids.includes("five-why"));
	assert.ok(ids.includes("decision-matrix"));
	assert.ok(ids.includes("pre-mortem"));

	const ranked = frameworkRegistry
		.map((card) => ({ card, score: scoreCard(card, "root cause failure analysis") }))
		.sort((a, b) => b.score - a.score);
	assert.ok(ranked[0].score > 0);

	const framing = selectCards({ phase: "framing", topic: "failure modes", limit: 2 });
	assert.ok(Array.isArray(framing));
});

test("detectPhi flags SSN, DOB, MRN, email, phone and redacts text", () => {
	const sample = "Patient Jane Doe, DOB 01/15/1990, MRN: AB123456, SSN 123-45-6789, jane@example.com, (555) 234-5678";
	const res = detectPhi(sample);
	assert.equal(res.hasPhi, true);
	assert.ok(res.spans.length >= 4);
	assert.ok(res.redactedText.includes("[PHI:SSN]"));
	assert.ok(res.redactedText.includes("[PHI:DOB]"));
	assert.ok(res.redactedText.includes("[PHI:EMAIL]"));
	assert.ok(!res.redactedText.includes("123-45-6789"));

	const clean = detectPhi("Evaluate caching strategies for read-heavy API workloads.");
	assert.equal(clean.hasPhi, false);
	assert.equal(clean.spans.length, 0);
});

test("handlePortedRoutes serves all wired API endpoints", async () => {
	const server = http.createServer(async (req, res) => {
		const url = new URL(req.url || "/", "http://127.0.0.1");
		const handled = await handlePortedRoutes(req, res, url.pathname);
		if (!handled) {
			res.writeHead(404);
			res.end("not found");
		}
	});

	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const addr = server.address();
		assert.ok(addr && typeof addr === "object");
		const base = `http://127.0.0.1:${addr.port}`;

		const wiringRes = await fetch(`${base}/api/system/wiring`);
		assert.equal(wiringRes.status, 200);
		const wiring = (await wiringRes.json()) as { ok: boolean; tabs: string[]; endpoints: string[] };
		assert.equal(wiring.ok, true);
		assert.ok(wiring.tabs.includes("frameworks"));
		assert.ok(wiring.tabs.includes("governance"));
		assert.ok(wiring.tabs.includes("gravity"));
		assert.ok(wiring.tabs.includes("sandbox"));
		assert.ok(wiring.tabs.includes("ops"));

		const fwRes = await fetch(`${base}/api/frameworks`);
		assert.equal(fwRes.status, 200);
		const fw = (await fwRes.json()) as { count: number };
		assert.equal(fw.count, 4);

		const phiRes = await fetch(`${base}/api/phi/scan`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text: "Contact test@example.com or 123-45-6789" }),
		});
		assert.equal(phiRes.status, 200);
		const phi = (await phiRes.json()) as { hasPhi: boolean; audit: { id: string } };
		assert.equal(phi.hasPhi, true);
		assert.ok(phi.audit.id.startsWith("phi_"));

		const auditRes = await fetch(`${base}/api/phi/audit`);
		assert.equal(auditRes.status, 200);
		const audit = (await auditRes.json()) as { entries: unknown[] };
		assert.ok(audit.entries.length >= 1);

		const gravityRes = await fetch(`${base}/api/gravity/summary`);
		assert.equal(gravityRes.status, 200);
		const gravity = (await gravityRes.json()) as { seats: unknown[]; quorumMet: boolean };
		assert.ok(gravity.seats.length >= 1);
		assert.equal(typeof gravity.quorumMet, "boolean");

		const sbxRes = await fetch(`${base}/api/sandbox/action`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "decision", decision: "approved" }),
		});
		assert.equal(sbxRes.status, 200);
		const sbx = (await sbxRes.json()) as { decision: string };
		assert.equal(sbx.decision, "approved");

		const opsRes = await fetch(`${base}/api/ops/overview`);
		assert.equal(opsRes.status, 200);
		const ops = (await opsRes.json()) as { tools: unknown[]; alerts: unknown[] };
		assert.ok(Array.isArray(ops.tools));
		assert.ok(ops.alerts.length >= 1);

		const ackRes = await fetch(`${base}/api/ops/alerts/wd-2/ack`, { method: "POST" });
		assert.equal(ackRes.status, 200);
		const ack = (await ackRes.json()) as { ok: boolean };
		assert.equal(ack.ok, true);

		// /api/frameworks/select — valid + empty body
		const selectRes = await fetch(`${base}/api/frameworks/select`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ topic: "root cause", phase: "framing", limit: 2 }),
		});
		assert.equal(selectRes.status, 200);
		const selected = (await selectRes.json()) as { ranked: unknown[]; byPhase: unknown[] };
		assert.equal(selected.ranked.length, 4);
		assert.ok(Array.isArray(selected.byPhase));

		const selectEmptyRes = await fetch(`${base}/api/frameworks/select`, { method: "POST" });
		assert.equal(selectEmptyRes.status, 200);

		// /api/sandbox/session — GET
		const sbxGetRes = await fetch(`${base}/api/sandbox/session`);
		assert.equal(sbxGetRes.status, 200);
		const sbxGet = (await sbxGetRes.json()) as { sessionId: string; logs: string[] };
		assert.equal(sbxGet.sessionId, "sbx_primary");
		assert.ok(Array.isArray(sbxGet.logs));

		// Edge cases: malformed JSON, non-object JSON, invalid action, non-string text, unknown alert ID
		const badJsonRes = await fetch(`${base}/api/phi/scan`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{not-json",
		});
		assert.equal(badJsonRes.status, 400);

		const nullJsonRes = await fetch(`${base}/api/frameworks/select`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "null",
		});
		assert.equal(nullJsonRes.status, 400);

		const nonStringTextRes = await fetch(`${base}/api/phi/scan`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text: 12345 }),
		});
		assert.equal(nonStringTextRes.status, 400);

		const badActionRes = await fetch(`${base}/api/sandbox/action`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "unknown-op" }),
		});
		assert.equal(badActionRes.status, 400);

		const missingAlertRes = await fetch(`${base}/api/ops/alerts/does-not-exist/ack`, { method: "POST" });
		assert.equal(missingAlertRes.status, 404);
		const missingAlert = (await missingAlertRes.json()) as { ok: boolean };
		assert.equal(missingAlert.ok, false);
	} finally {
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
});
