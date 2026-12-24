import { describe, expect, it, vi } from "vitest";
import { PhiGovernanceService } from "../phi-governance.service";
import type { AuthorizationContext } from "../types";

const mockDocRef = { id: "test-decision-id" };
const mockSessionDoc = { exists: false, data: () => ({}) };

const mockCollection = vi.fn(() => ({
	add: vi.fn().mockResolvedValue(mockDocRef),
	doc: vi.fn(() => ({
		set: vi.fn().mockResolvedValue(undefined),
		get: vi.fn().mockResolvedValue(mockSessionDoc),
	})),
	where: vi.fn().mockReturnThis(),
	orderBy: vi.fn().mockReturnThis(),
	limit: vi.fn().mockReturnThis(),
	get: vi.fn().mockResolvedValue({ docs: [] }),
}));

const mockDb = { collection: mockCollection } as any;

const adminCtx: AuthorizationContext = {
	userId: "user-001",
	role: "admin",
	tenantId: "tenant-abc",
};
const unauthorizedCtx: AuthorizationContext = {
	userId: "user-002",
	role: "viewer",
	tenantId: "tenant-abc",
};

describe("PhiGovernanceService", () => {
	const service = new PhiGovernanceService(mockDb);

	describe("authorization gate", () => {
		it("rejects unauthorized user on recordDecision", async () => {
			await expect(
				service.recordDecision(unauthorizedCtx, {
					documentId: "doc-1",
					decision: "blocked",
					reason: null,
					sessionId: "sess-1",
				}),
			).rejects.toThrow("UNAUTHORIZED");
		});
	});

	describe("blocked decision", () => {
		it("records without reason, passcode, or legal ack", async () => {
			const result = await service.recordDecision(adminCtx, {
				documentId: "doc-1",
				decision: "blocked",
				reason: null,
				sessionId: "sess-1",
			});
			expect(result.decision).toBe("blocked");
			expect(result.legalAcknowledged).toBe(false);
			expect(result.legalAcknowledgedAt).toBeNull();
			expect(result.legalAttestationText).toBeNull();
		});
	});

	describe("unblocked decision — legal acknowledgment enforcement", () => {
		it("rejects when legalAcknowledged is missing", async () => {
			await expect(
				service.recordDecision(adminCtx, {
					documentId: "doc-1",
					decision: "unblocked",
					reason: "Clinical necessity",
					sessionId: "sess-1",
					passcode: "SecurePass99",
					// legalAcknowledged omitted
				}),
			).rejects.toThrow("VALIDATION_ERROR");
		});

		it("rejects when legalAcknowledged is false", async () => {
			await expect(
				service.recordDecision(adminCtx, {
					documentId: "doc-1",
					decision: "unblocked",
					reason: "Clinical necessity",
					sessionId: "sess-1",
					passcode: "SecurePass99",
					legalAcknowledged: false,
				}),
			).rejects.toThrow("VALIDATION_ERROR");
		});

		it("rejects empty reason even with legal ack", async () => {
			await expect(
				service.recordDecision(adminCtx, {
					documentId: "doc-1",
					decision: "unblocked",
					reason: "   ",
					sessionId: "sess-1",
					passcode: "SecurePass99",
					legalAcknowledged: true,
				}),
			).rejects.toThrow("VALIDATION_ERROR");
		});

		it("rejects missing passcode even with legal ack", async () => {
			await expect(
				service.recordDecision(adminCtx, {
					documentId: "doc-1",
					decision: "unblocked",
					reason: "Clinical necessity",
					sessionId: "sess-1",
					legalAcknowledged: true,
					// passcode omitted
				}),
			).rejects.toThrow("VALIDATION_ERROR");
		});

		it("succeeds with valid reason + legal ack + passcode", async () => {
			const result = await service.recordDecision(adminCtx, {
				documentId: "doc-2",
				decision: "unblocked",
				reason: "DOB required for age-adjusted cardiac risk calculation",
				sessionId: "sess-2",
				passcode: "SecurePass99",
				legalAcknowledged: true,
				legalAcknowledgedAt: new Date().toISOString(),
			});
			expect(result.decision).toBe("unblocked");
			expect(result.legalAcknowledged).toBe(true);
			expect(result.legalAcknowledgedAt).not.toBeNull();
			// Verbatim attestation text must be stored
			expect(result.legalAttestationText).toContain(
				"approved, legitimate business purpose",
			);
			expect(result.passcodeHash).not.toBeNull();
			expect(result.passcodeHash).not.toBe("SecurePass99");
		});
	});
});
