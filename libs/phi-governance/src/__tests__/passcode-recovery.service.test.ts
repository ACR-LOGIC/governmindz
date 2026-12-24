import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PasscodeRecoveryService } from "../passcode-recovery.service";
import { MAX_PASSCODE_ATTEMPTS } from "../types";

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockNotifications = {
	sendTempCode: vi.fn().mockResolvedValue(undefined),
};

const mockDocData: Record<string, unknown> = {};

const mockDocRef = {
	get: vi.fn().mockImplementation(() => ({
		exists: Object.keys(mockDocData).length > 0,
		data: () => ({ ...mockDocData }),
	})),
	set: vi.fn().mockImplementation((data: Record<string, unknown>) => {
		Object.assign(mockDocData, data);
		return Promise.resolve();
	}),
	update: vi.fn().mockImplementation((data: Record<string, unknown>) => {
		Object.assign(mockDocData, data);
		return Promise.resolve();
	}),
};

const mockCollection = vi.fn().mockReturnValue({
	doc: vi.fn().mockReturnValue(mockDocRef),
	batch: vi.fn(),
});

const mockBatch = {
	update: vi.fn(),
	commit: vi.fn().mockResolvedValue(undefined),
};

const mockDb = {
	collection: mockCollection,
	batch: vi.fn().mockReturnValue(mockBatch),
} as any;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("PasscodeRecoveryService", () => {
	let service: PasscodeRecoveryService;

	beforeEach(() => {
		service = new PasscodeRecoveryService(mockDb, mockNotifications);
		vi.clearAllMocks();
		Object.keys(mockDocData).forEach((k) => {
			delete mockDocData[k];
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("attempt tracking", () => {
		it("starts at 0 failures, not locked", async () => {
			// mockDocRef.get returns exists: false when mockDocData is empty
			const result = await service.recordFailedAttempt("sess-1");
			expect(result.failCount).toBe(1);
			expect(result.locked).toBe(false);
		});

		it(`locks after ${MAX_PASSCODE_ATTEMPTS} failures`, async () => {
			let result = { locked: false, failCount: 0 };
			for (let i = 0; i < MAX_PASSCODE_ATTEMPTS; i++) {
				// Simulate incremental state by setting mockDocData before each call
				mockDocRef.get.mockImplementationOnce(() => ({
					exists: i > 0,
					data: () => ({
						sessionId: "sess-1",
						failCount: i,
						locked: false,
						lockedAt: null,
						lastAttemptAt: null,
					}),
				}));
				result = await service.recordFailedAttempt("sess-1");
			}
			expect(result.locked).toBe(true);
			expect(result.failCount).toBe(MAX_PASSCODE_ATTEMPTS);
		});

		it("resets attempt counter", async () => {
			await service.resetAttempts("sess-1");
			expect(mockDocRef.set).toHaveBeenCalledWith(
				expect.objectContaining({ failCount: 0, locked: false }),
			);
		});
	});

	describe("temp code issuance", () => {
		it("calls notification service with raw code", async () => {
			await service.issueTempCode(
				"sess-1",
				"user-1",
				"tenant-1",
				"email",
				"user@example.com",
			);
			expect(mockNotifications.sendTempCode).toHaveBeenCalledOnce();
			const call = mockNotifications.sendTempCode.mock.calls[0][0];
			expect(call.rawCode).toHaveLength(8);
			expect(call.channel).toBe("email");
			expect(call.destination).toBe("user@example.com");
		});

		it("does not store raw code in Firestore", async () => {
			await service.issueTempCode(
				"sess-1",
				"user-1",
				"tenant-1",
				"sms",
				"+15551234567",
			);
			const stored = mockDocRef.set.mock.calls[0][0];
			// codeHash should be a 64-char hex string (SHA-256), not the raw 8-char code
			expect(stored.codeHash).toMatch(/^[a-f0-9]{64}$/);
			expect(stored).not.toHaveProperty("rawCode");
		});
	});

	describe("temp code verification", () => {
		it("returns invalid when no record exists", async () => {
			mockDocRef.get.mockImplementationOnce(() => ({
				exists: false,
				data: () => ({}),
			}));
			const result = await service.verifyTempCode("sess-1", "ABCD1234");
			expect(result).toBe("invalid");
		});

		it("returns used when code already consumed", async () => {
			mockDocRef.get.mockImplementationOnce(() => ({
				exists: true,
				data: () => ({
					codeHash: "anything",
					expiresAt: new Date(Date.now() + 60_000).toISOString(),
					used: true,
				}),
			}));
			const result = await service.verifyTempCode("sess-1", "ABCD1234");
			expect(result).toBe("used");
		});

		it("returns expired when TTL passed", async () => {
			mockDocRef.get.mockImplementationOnce(() => ({
				exists: true,
				data: () => ({
					codeHash: "anything",
					expiresAt: new Date(Date.now() - 1_000).toISOString(),
					used: false,
				}),
			}));
			const result = await service.verifyTempCode("sess-1", "ABCD1234");
			expect(result).toBe("expired");
		});

		it("returns invalid on hash mismatch", async () => {
			mockDocRef.get.mockImplementationOnce(() => ({
				exists: true,
				data: () => ({
					codeHash: "deadbeef",
					expiresAt: new Date(Date.now() + 60_000).toISOString(),
					used: false,
				}),
			}));
			const result = await service.verifyTempCode("sess-1", "WRONGCODE");
			expect(result).toBe("invalid");
		});
	});

	describe("passcode reset", () => {
		it("rejects passcode shorter than 4 chars", async () => {
			await expect(
				service.resetPasscode("sess-1", "decision-1", "123"),
			).rejects.toThrow("VALIDATION_ERROR");
		});

		it("calls batch update on both session and decision documents", async () => {
			await service.resetPasscode("sess-1", "decision-1", "NewPass99");
			expect(mockBatch.update).toHaveBeenCalledTimes(2);
			expect(mockBatch.commit).toHaveBeenCalledOnce();
		});
	});
});
