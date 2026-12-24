import { describe, expect, it, vi } from "vitest";
import { CitationService } from "../citation.service";
import type { AiReasoningChain } from "../types";

// ─── Mocks ────────────────────────────────────────────────────────────────────

const addMock = vi.fn().mockResolvedValue({ id: "citation-001" });
const getMock = vi.fn();

const mockDb = {
	collection: vi.fn().mockReturnValue({
		add: addMock,
		doc: vi.fn().mockReturnValue({
			get: getMock,
			set: vi.fn().mockResolvedValue(undefined),
		}),
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		limit: vi.fn().mockReturnThis(),
		get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
	}),
} as any;

const mockAuditLog = {
	log: vi.fn().mockResolvedValue("audit-001"),
} as any;

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const baseChain: AiReasoningChain = {
	model: "gemini-2.0-flash",
	promptTokens: 400,
	completionTokens: 120,
	steps: [
		{
			stepIndex: 0,
			description: "Identified patient age from DOB",
			intermediateConclusion: "Patient is 3 years old",
		},
		{
			stepIndex: 1,
			description: "Applied pediatric criteria",
			intermediateConclusion: null,
		},
	],
	finalAnswer: "Low adult-onset cardiac risk; recommend pediatric consult",
	confidenceScore: 0.91,
	toolCalls: [
		{
			toolName: "read_phi_file",
			input: { fileId: "file-abc" },
			outputSummary: "Retrieved patient DOB and diagnosis",
			calledAt: new Date().toISOString(),
		},
	],
};

const baseParams = {
	tenantId: "tenant-1",
	sessionId: "sess-1",
	userId: "user-1",
	messageId: "msg-001",
	auditLogId: "audit-001",
	model: "gemini-2.0-flash",
	reasoningChain: baseChain,
	phiFileIds: [{ fileId: "file-abc", fileName: "patient-record.pdf" }],
	uploadedDocRefs: [],
	ragChunks: [],
	webRefs: [],
	priorTurnIds: [],
	containsPhi: true,
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("CitationService", () => {
	const service = new CitationService(mockDb, mockAuditLog);

	describe("buildAndPersist", () => {
		it("returns a citationId", async () => {
			const id = await service.buildAndPersist(baseParams);
			expect(id).toBe("citation-001");
		});

		it("persists a record to ai_citations", async () => {
			await service.buildAndPersist(baseParams);
			expect(addMock).toHaveBeenCalledWith(
				expect.objectContaining({
					tenantId: "tenant-1",
					sessionId: "sess-1",
					messageId: "msg-001",
					containsPhi: true,
				}),
			);
		});

		it("marks phi_file sources as humanAccessible: false", async () => {
			await service.buildAndPersist(baseParams);
			const record = addMock.mock.calls[0][0];
			const phiSources = record.sources.filter(
				(s: { sourceType: string }) => s.sourceType === "phi_file",
			);
			expect(phiSources.length).toBeGreaterThan(0);
			for (const src of phiSources) {
				expect(src.humanAccessible).toBe(false);
			}
		});

		it("includes tool calls as citation sources", async () => {
			await service.buildAndPersist(baseParams);
			const record = addMock.mock.calls[0][0];
			const toolSources = record.sources.filter(
				(s: { sourceType: string }) => s.sourceType === "tool_call",
			);
			expect(toolSources.length).toBe(1);
			expect(toolSources[0].detail.toolName).toBe("read_phi_file");
		});

		it("includes reasoning steps as citation sources", async () => {
			await service.buildAndPersist(baseParams);
			const record = addMock.mock.calls[0][0];
			const reasoningSteps = record.sources.filter(
				(s: { sourceType: string }) => s.sourceType === "reasoning_step",
			);
			expect(reasoningSteps.length).toBe(2);
		});

		it("populates reasoningSummary with step descriptions", async () => {
			await service.buildAndPersist(baseParams);
			const record = addMock.mock.calls[0][0];
			expect(record.reasoningSummary[0]).toContain(
				"Identified patient age from DOB",
			);
			expect(record.reasoningSummary[0]).toContain("Patient is 3 years old");
		});

		it("adds model_knowledge source when no external sources exist", async () => {
			const paramsNoExternal = {
				...baseParams,
				phiFileIds: [],
				uploadedDocRefs: [],
				ragChunks: [],
				webRefs: [],
				priorTurnIds: [],
				reasoningChain: { ...baseChain, toolCalls: [] },
			};
			await service.buildAndPersist(paramsNoExternal);
			const record = addMock.mock.calls[addMock.mock.calls.length - 1][0];
			const modelKnowledge = record.sources.filter(
				(s: { sourceType: string }) => s.sourceType === "model_knowledge",
			);
			expect(modelKnowledge.length).toBe(1);
		});

		it("logs CITATION_GENERATED to audit trail", async () => {
			await service.buildAndPersist(baseParams);
			expect(mockAuditLog.log).toHaveBeenCalledWith(
				expect.objectContaining({ eventType: "CITATION_GENERATED" }),
			);
		});

		it("assigns sequential index numbers to all sources", async () => {
			await service.buildAndPersist({
				...baseParams,
				ragChunks: [
					{
						chunkId: "c1",
						sourceLabel: "Clinical Guidelines 2024",
						excerpt: "Pediatric cardiac criteria...",
						score: 0.88,
					},
				],
				webRefs: [
					{
						url: "https://example.com/cardiology",
						title: "Cardiology Reference",
					},
				],
			});
			const record = addMock.mock.calls[addMock.mock.calls.length - 1][0];
			const indices: number[] = record.sources.map(
				(s: { index: number }) => s.index,
			);
			// Indices should start at 1 and be sequential
			expect(indices[0]).toBe(1);
			for (let i = 1; i < indices.length; i++) {
				expect(indices[i]).toBe(indices[i - 1] + 1);
			}
		});
	});

	describe("visibility preference", () => {
		it("defaults to visible when no preference stored", async () => {
			getMock.mockResolvedValueOnce({ exists: false, data: () => ({}) });
			const pref = await service.getVisibilityPreference("sess-1", "user-1");
			expect(pref.citationsVisible).toBe(true);
		});

		it("returns stored preference", async () => {
			getMock.mockResolvedValueOnce({
				exists: true,
				data: () => ({
					sessionId: "sess-1",
					userId: "user-1",
					citationsVisible: false,
					updatedAt: new Date().toISOString(),
				}),
			});
			const pref = await service.getVisibilityPreference("sess-1", "user-1");
			expect(pref.citationsVisible).toBe(false);
		});
	});
});
