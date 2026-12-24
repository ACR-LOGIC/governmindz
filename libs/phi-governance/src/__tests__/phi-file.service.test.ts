import { describe, expect, it, vi } from "vitest";
import { PhiFileService } from "../phi-file.service";

// ─── Mocks ────────────────────────────────────────────────────────────────────

const masterKey = Buffer.alloc(32, 0x42); // 32 bytes test key

const mockUpload = vi.fn().mockResolvedValue(undefined);
const mockDownload = vi.fn();
const mockDelete = vi.fn().mockResolvedValue(undefined);

const mockBucket = {
	upload: mockUpload,
	download: mockDownload,
	delete: mockDelete,
};

const mockDocRef = {
	set: vi.fn().mockResolvedValue(undefined),
	get: vi.fn(),
	update: vi.fn().mockResolvedValue(undefined),
};

const mockDb = {
	collection: vi.fn().mockReturnValue({
		doc: vi.fn().mockReturnValue(mockDocRef),
		where: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		get: vi.fn().mockResolvedValue({ docs: [] }),
	}),
} as any;

const mockAuditLog = {
	logFileUploaded: vi.fn().mockResolvedValue("log-1"),
	logFileEncrypted: vi.fn().mockResolvedValue("log-2"),
	logFileAccessedByAI: vi.fn().mockResolvedValue("log-3"),
	logFileAccessDeniedHuman: vi.fn().mockResolvedValue("log-4"),
} as any;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("PhiFileService", () => {
	const service = new PhiFileService(
		mockDb,
		mockBucket,
		mockAuditLog,
		masterKey,
	);

	describe("encryptAndStore", () => {
		it("uploads encrypted bytes, not plaintext", async () => {
			const plaintext = Buffer.from("SSN: 123-45-6789, DOB: 01/01/1990");

			const fileId = await service.encryptAndStore({
				tenantId: "tenant-1",
				sessionId: "sess-1",
				uploadedBy: "user-1",
				originalFileName: "patient-record.pdf",
				mimeType: "application/pdf",
				fileData: plaintext,
			});

			expect(fileId).toBeTruthy();
			const uploadedBuffer: Buffer = mockUpload.mock.calls[0][1];
			// Encrypted output must not equal plaintext
			expect(uploadedBuffer.equals(plaintext)).toBe(false);
		});

		it("stores humanAccessible: false in Firestore", async () => {
			await service.encryptAndStore({
				tenantId: "tenant-1",
				sessionId: "sess-1",
				uploadedBy: "user-1",
				originalFileName: "record.pdf",
				mimeType: "application/pdf",
				fileData: Buffer.from("test content"),
			});
			const stored = mockDocRef.set.mock.calls[0][0];
			expect(stored.humanAccessible).toBe(false);
		});

		it("logs FILE_UPLOADED and FILE_ENCRYPTED events", async () => {
			await service.encryptAndStore({
				tenantId: "tenant-1",
				sessionId: "sess-1",
				uploadedBy: "user-1",
				originalFileName: "record.pdf",
				mimeType: "application/pdf",
				fileData: Buffer.from("test"),
			});
			expect(mockAuditLog.logFileUploaded).toHaveBeenCalled();
			expect(mockAuditLog.logFileEncrypted).toHaveBeenCalled();
		});
	});

	describe("getDecryptedFileForAI", () => {
		it("round-trips encryption: decrypted output matches original plaintext", async () => {
			const plaintext = Buffer.from("Patient DOB: 1990-01-01, MRN: 00123456");

			// Encrypt
			const fileId = await service.encryptAndStore({
				tenantId: "tenant-1",
				sessionId: "sess-1",
				uploadedBy: "user-1",
				originalFileName: "test.txt",
				mimeType: "text/plain",
				fileData: plaintext,
			});

			// Capture what was uploaded
			const encryptedBytes: Buffer =
				mockUpload.mock.calls[mockUpload.mock.calls.length - 1][1];
			// Capture stored metadata
			const storedRecord =
				mockDocRef.set.mock.calls[mockDocRef.set.mock.calls.length - 1][0];

			// Mock download to return the encrypted bytes
			mockDownload.mockResolvedValueOnce(encryptedBytes);
			// Mock Firestore get to return the stored record
			mockDocRef.get.mockResolvedValueOnce({
				exists: true,
				data: () => storedRecord,
			});

			const { content } = await service.getDecryptedFileForAI({
				fileId,
				sessionId: "sess-1",
				requestingUserId: "user-1",
				modelUsed: "gemini-2.0-flash",
				purposeSummary: "Clinical context extraction",
			});

			expect(content.equals(plaintext)).toBe(true);
		});
	});

	describe("getClientView", () => {
		it("returns metadata only — no content, no storage path", async () => {
			const fakeRecord = {
				fileId: "file-xyz",
				tenantId: "tenant-1",
				sessionId: "sess-1",
				uploadedBy: "user-1",
				originalFileName: "confidential.pdf",
				mimeType: "application/pdf",
				fileSizeBytes: 4096,
				encryptedStoragePath: "phi-protected/tenant-1/file-xyz",
				iv: "base64iv==",
				authTag: "base64tag==",
				uploadedAt: new Date().toISOString(),
				processedAt: null,
				humanAccessible: false,
			};
			mockDocRef.get.mockResolvedValueOnce({
				exists: true,
				data: () => fakeRecord,
			});

			const view = await service.getClientView({
				fileId: "file-xyz",
				sessionId: "sess-1",
				requestingUserId: "user-1",
				tenantId: "tenant-1",
				ipAddress: "10.0.0.1",
			});

			expect(view.humanAccessible).toBe(false);
			expect(view.accessLabel).toBe("PHI Protected — AI access only");
			expect(view).not.toHaveProperty("encryptedStoragePath");
			expect(view).not.toHaveProperty("iv");
			expect(view).not.toHaveProperty("authTag");
			expect(view).not.toHaveProperty("content");
			expect(mockAuditLog.logFileAccessDeniedHuman).toHaveBeenCalled();
		});
	});
});
