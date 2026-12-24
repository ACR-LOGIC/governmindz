import { describe, expect, it, vi } from "vitest";
import { AuditLogService } from "../audit-log.service";
import type { AiReasoningChain } from "../types";

const mockDocRef = { id: "log-id-001" };
const addMock = vi.fn().mockResolvedValue(mockDocRef);
const getMock = vi.fn().mockResolvedValue({ docs: [] });

const mockDb = {
	collection: vi.fn().mockReturnValue({
		add: addMock,
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		limit: vi.fn().mockReturnThis(),
		get: getMock,
	}),
} as any;

describe("AuditLogService", () => {
	const service = new AuditLogService(mockDb);

	it("writes a log entry and returns logId", async () => {
		const logId = await service.logSessionLogin({
			tenantId: "tenant-1",
			sessionId: "sess-1",
			userId: "user-1",
			ipAddress: "127.0.0.1",
			userAgent: "Mozilla/5.0",
		});
		expect(logId).toBe("log-id-001");
		expect(addMock).toHaveBeenCalledWith(
			expect.objectContaining({
				eventType: "SESSION_LOGIN",
				tenantId: "tenant-1",
				sessionId: "sess-1",
				userId: "user-1",
				ipAddress: "127.0.0.1",
			}),
		);
	});

	it("logs failed passcode attempt with attempt number", async () => {
		await service.logPasscodeAttempt({
			tenantId: "tenant-1",
			sessionId: "sess-1",
			userId: "user-1",
			success: false,
			attemptNumber: 2,
		});
		expect(addMock).toHaveBeenCalledWith(
			expect.objectContaining({
				eventType: "PASSCODE_ATTEMPT_FAIL",
				metadata: expect.objectContaining({ attemptNumber: 2 }),
			}),
		);
	});

	it("logs successful passcode attempt", async () => {
		await service.logPasscodeAttempt({
			tenantId: "tenant-1",
			sessionId: "sess-1",
			userId: "user-1",
			success: true,
			attemptNumber: 1,
		});
		expect(addMock).toHaveBeenCalledWith(
			expect.objectContaining({ eventType: "PASSCODE_ATTEMPT_SUCCESS" }),
		);
	});

	it("logs AI output with full reasoning chain", async () => {
		const chain: AiReasoningChain = {
			model: "gemini-2.0-flash",
			promptTokens: 512,
			completionTokens: 128,
			steps: [
				{
					stepIndex: 0,
					description: "Identified patient age from DOB",
					intermediateConclusion: "Patient is 3 years old",
				},
				{
					stepIndex: 1,
					description: "Applied pediatric cardiac risk criteria",
					intermediateConclusion: null,
				},
			],
			finalAnswer:
				"Low risk for adult-onset cardiac condition; recommend pediatric cardiology consult",
			confidenceScore: 0.91,
			toolCalls: [
				{
					toolName: "read_phi_file",
					input: { fileId: "file-abc" },
					outputSummary: "Retrieved patient record with DOB and diagnosis",
					calledAt: new Date().toISOString(),
				},
			],
		};

		await service.logAiOutput({
			tenantId: "tenant-1",
			sessionId: "sess-1",
			userId: "user-1",
			messageId: "msg-001",
			modelUsed: "gemini-2.0-flash",
			outputContentHash: "abc123hash",
			reasoningChain: chain,
			referencedFileIds: ["file-abc"],
		});

		expect(addMock).toHaveBeenCalledWith(
			expect.objectContaining({
				eventType: "AI_OUTPUT_GENERATED",
				metadata: expect.objectContaining({
					reasoningChain: expect.objectContaining({
						model: "gemini-2.0-flash",
						steps: expect.arrayContaining([
							expect.objectContaining({ stepIndex: 0 }),
						]),
					}),
				}),
			}),
		);
	});

	it("logs chat message with content hash, not raw content", async () => {
		await service.logChatMessageSent({
			tenantId: "tenant-1",
			sessionId: "sess-1",
			userId: "user-1",
			messageId: "msg-002",
			contentHash: "sha256hashofmessage",
			containedPhi: true,
			fileIds: ["file-xyz"],
		});
		const call = addMock.mock.calls[addMock.mock.calls.length - 1][0];
		expect(call.metadata.contentHash).toBe("sha256hashofmessage");
		expect(call.metadata).not.toHaveProperty("content");
		expect(call.metadata).not.toHaveProperty("rawMessage");
	});

	it("logs human file access denial", async () => {
		await service.logFileAccessDeniedHuman({
			tenantId: "tenant-1",
			sessionId: "sess-1",
			userId: "user-1",
			fileId: "file-protected",
			ipAddress: "10.0.0.1",
		});
		expect(addMock).toHaveBeenCalledWith(
			expect.objectContaining({ eventType: "FILE_ACCESS_DENIED_HUMAN" }),
		);
	});
});
