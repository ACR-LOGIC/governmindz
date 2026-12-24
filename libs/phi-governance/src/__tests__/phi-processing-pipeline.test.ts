import { describe, expect, it, vi } from "vitest";
import { PhiProcessingPipeline } from "../phi-processing-pipeline";
import type { AuthorizationContext } from "../types";

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockRecordDecision = vi.fn().mockResolvedValue({ decisionId: "dec-001" });
const mockPhiService = { recordDecision: mockRecordDecision } as any;

const mockLog = vi.fn().mockResolvedValue("log-001");
const mockLogPhiDecision = vi.fn().mockResolvedValue("log-002");
const mockAuditLog = {
	log: mockLog,
	logPhiDecision: mockLogPhiDecision,
} as any;

const mockSendAlert = vi.fn().mockResolvedValue(undefined);
const mockAdminAlerts = { sendPhiUploadAlert: mockSendAlert } as any;

// ─── Contexts ─────────────────────────────────────────────────────────────────

const adminCtx: AuthorizationContext = {
	userId: "user-admin",
	role: "admin",
	tenantId: "tenant-1",
};

const viewerCtx: AuthorizationContext = {
	userId: "user-viewer",
	role: "viewer",
	tenantId: "tenant-1",
};

// Text with real PHI patterns that the detector will catch
const phiText =
	"Patient John Smith, SSN 123-45-6789, DOB 01/15/1990, MRN 00456789.";
const cleanText =
	"The patient presented with mild symptoms and was discharged.";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("PhiProcessingPipeline", () => {
	const pipeline = new PhiProcessingPipeline(
		mockPhiService,
		mockAuditLog,
		mockAdminAlerts,
	);

	describe("no PHI in document", () => {
		it("returns no_phi_detected path with original text unchanged", async () => {
			const result = await pipeline.process({
				ctx: viewerCtx,
				documentId: "doc-1",
				fileName: "notes.txt",
				sessionId: "sess-1",
				text: cleanText,
			});
			expect(result.path).toBe("no_phi_detected");
			expect(result.textForAi).toBe(cleanText);
			expect(result.adminAlerted).toBe(false);
		});
	});

	describe("unauthorized user uploads PHI document", () => {
		it("returns unauthorized_auto_redacted path", async () => {
			const result = await pipeline.process({
				ctx: viewerCtx,
				documentId: "doc-phi",
				fileName: "patient-record.pdf",
				sessionId: "sess-1",
				text: phiText,
			});
			expect(result.path).toBe("unauthorized_auto_redacted");
		});

		it("textForAi is redacted — never the original PHI text", async () => {
			const result = await pipeline.process({
				ctx: viewerCtx,
				documentId: "doc-phi",
				fileName: "patient-record.pdf",
				sessionId: "sess-1",
				text: phiText,
			});
			// Redacted text must not contain the raw SSN
			expect(result.textForAi).not.toContain("123-45-6789");
			// Original text is preserved internally but never forwarded to AI
			expect(result.originalText).toBe(phiText);
		});

		it("fires admin alert with correct metadata", async () => {
			await pipeline.process({
				ctx: viewerCtx,
				documentId: "doc-phi",
				fileName: "patient-record.pdf",
				sessionId: "sess-1",
				text: phiText,
			});
			// Alert is fire-and-forget; wait a tick for the promise
			await new Promise((r) => setTimeout(r, 10));
			expect(mockSendAlert).toHaveBeenCalledWith(
				expect.objectContaining({
					userId: "user-viewer",
					tenantId: "tenant-1",
					fileName: "patient-record.pdf",
					reason: "unauthorized_upload",
				}),
			);
		});

		it("logs PHI_DECISION_BLOCKED with autoRedacted:true to audit trail", async () => {
			await pipeline.process({
				ctx: viewerCtx,
				documentId: "doc-phi",
				fileName: "patient-record.pdf",
				sessionId: "sess-1",
				text: phiText,
			});
			expect(mockLog).toHaveBeenCalledWith(
				expect.objectContaining({
					eventType: "PHI_DECISION_BLOCKED",
					metadata: expect.objectContaining({
						autoRedacted: true,
						adminAlerted: true,
						userRole: "viewer",
					}),
				}),
			);
		});

		it("sets adminAlerted: true on result", async () => {
			const result = await pipeline.process({
				ctx: viewerCtx,
				documentId: "doc-phi",
				fileName: "patient-record.pdf",
				sessionId: "sess-1",
				text: phiText,
			});
			expect(result.adminAlerted).toBe(true);
		});
	});

	describe("authorized user — blocked decision", () => {
		it("returns authorized_blocked path with redacted text", async () => {
			const detection = { hasPhi: true, spans: [], redactedText: "[REDACTED]" };
			const result = await pipeline.processAuthorizedDecision({
				ctx: adminCtx,
				documentId: "doc-phi",
				sessionId: "sess-1",
				originalText: phiText,
				redactedText: "[REDACTED]",
				detection,
				decision: "blocked",
				reason: null,
				passcode: null,
			});
			expect(result.path).toBe("authorized_blocked");
			expect(result.textForAi).toBe("[REDACTED]");
		});
	});

	describe("authorized user — unblocked decision", () => {
		it("returns authorized_unblocked path with original PHI text", async () => {
			const detection = { hasPhi: true, spans: [], redactedText: "[REDACTED]" };
			const result = await pipeline.processAuthorizedDecision({
				ctx: adminCtx,
				documentId: "doc-phi",
				sessionId: "sess-1",
				originalText: phiText,
				redactedText: "[REDACTED]",
				detection,
				decision: "unblocked",
				reason: "Age-adjusted cardiac risk calculation requires DOB",
				passcode: "SecurePass99",
			});
			expect(result.path).toBe("authorized_unblocked");
			// AI gets the full original PHI text
			expect(result.textForAi).toBe(phiText);
		});

		it("rejects unauthorized user even on processAuthorizedDecision", async () => {
			const detection = { hasPhi: true, spans: [], redactedText: "[REDACTED]" };
			await expect(
				pipeline.processAuthorizedDecision({
					ctx: viewerCtx,
					documentId: "doc-phi",
					sessionId: "sess-1",
					originalText: phiText,
					redactedText: "[REDACTED]",
					detection,
					decision: "unblocked",
					reason: "trying to bypass",
					passcode: "anypass",
				}),
			).rejects.toThrow("UNAUTHORIZED");
		});
	});
});
