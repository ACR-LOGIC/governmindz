import * as crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { AuditLogService } from "./audit-log.service";
import type { PhiFileClientView, PhiFileRecord } from "./types";

const PHI_FILES_COLLECTION = "phi_files";
const PHI_STORAGE_PREFIX = "phi-protected";

const ALGORITHM = "aes-256-gcm" as const;
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16; // 128-bit IV for GCM
const AUTH_TAG_LENGTH = 16;

/**
 * Cloud Storage interface — wire to @google-cloud/storage Bucket.
 * Abstracted so the service is testable without a real GCS bucket.
 */
export interface StorageBucket {
	upload(
		path: string,
		data: Buffer,
		options?: { contentType?: string },
	): Promise<void>;
	download(path: string): Promise<Buffer>;
	delete(path: string): Promise<void>;
}

/**
 * PhiFileService
 *
 * Handles encryption-at-rest for all files shared in PHI sessions.
 *
 * Encryption:
 *   - AES-256-GCM per file
 *   - IV is randomly generated per file
 *   - Encryption key derived via HKDF from tenant master key + fileId salt
 *     (tenant master key should be stored in Secret Manager, never in Firestore)
 *   - Ciphertext stored in Cloud Storage under phi-protected/{tenantId}/{fileId}
 *   - IV + auth tag stored in Firestore metadata (phi_files/{fileId})
 *   - Plaintext is NEVER persisted
 *
 * Access model:
 *   - AI models: getDecryptedFileForAI() — returns Buffer, server-only
 *   - Human clients: getClientView() — returns metadata only, no content
 *   - Any human attempt to access content is logged as FILE_ACCESS_DENIED_HUMAN
 */
export class PhiFileService {
	constructor(
		private readonly db: Firestore,
		private readonly bucket: StorageBucket,
		private readonly auditLog: AuditLogService,
		/**
		 * Tenant master encryption key (32 bytes).
		 * In production: load from Google Cloud Secret Manager.
		 * Never store in Firestore or environment variables directly.
		 */
		private readonly tenantMasterKey: Buffer,
	) {}

	// ─── Upload & encrypt ──────────────────────────────────────────────────────

	/**
	 * Encrypt a file and store it. Returns the fileId.
	 *
	 * Call this immediately after the file is received from the client upload.
	 * The raw buffer should be discarded after this method resolves.
	 */
	async encryptAndStore(params: {
		tenantId: string;
		sessionId: string;
		uploadedBy: string;
		originalFileName: string;
		mimeType: string;
		fileData: Buffer;
	}): Promise<string> {
		const fileId = crypto.randomUUID();
		const iv = crypto.randomBytes(IV_LENGTH);

		// Derive a per-file key using HKDF
		const fileKey = this._deriveKey(fileId);

		// Encrypt
		const cipher = crypto.createCipheriv(ALGORITHM, fileKey, iv, {
			authTagLength: AUTH_TAG_LENGTH,
		});
		const encrypted = Buffer.concat([
			cipher.update(params.fileData),
			cipher.final(),
		]);
		const authTag = cipher.getAuthTag();

		// Store encrypted bytes in GCS
		const storagePath = `${PHI_STORAGE_PREFIX}/${params.tenantId}/${fileId}`;
		await this.bucket.upload(storagePath, encrypted, {
			contentType: "application/octet-stream",
		});

		// Write metadata to Firestore
		const record: PhiFileRecord = {
			fileId,
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			uploadedBy: params.uploadedBy,
			originalFileName: params.originalFileName,
			mimeType: params.mimeType,
			fileSizeBytes: params.fileData.byteLength,
			encryptedStoragePath: storagePath,
			iv: iv.toString("base64"),
			authTag: authTag.toString("base64"),
			uploadedAt: new Date().toISOString(),
			processedAt: null,
			humanAccessible: false,
		};
		await this.db.collection(PHI_FILES_COLLECTION).doc(fileId).set(record);

		// Audit log
		await this.auditLog.logFileUploaded({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.uploadedBy,
			fileId,
			fileName: params.originalFileName,
			fileSizeBytes: params.fileData.byteLength,
			mimeType: params.mimeType,
		});
		await this.auditLog.logFileEncrypted({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.uploadedBy,
			fileId,
			fileName: params.originalFileName,
		});

		return fileId;
	}

	// ─── AI access (server-only) ───────────────────────────────────────────────

	/**
	 * Decrypt and return file content for an AI model.
	 * NEVER call this from a client-facing route.
	 * Logs FILE_ACCESSED_BY_AI to the audit trail.
	 */
	async getDecryptedFileForAI(params: {
		fileId: string;
		sessionId: string;
		requestingUserId: string;
		modelUsed: string;
		purposeSummary: string;
	}): Promise<{ content: Buffer; record: PhiFileRecord }> {
		const record = await this._getRecord(params.fileId);

		const encrypted = await this.bucket.download(record.encryptedStoragePath);
		const iv = Buffer.from(record.iv, "base64");
		const authTag = Buffer.from(record.authTag, "base64");
		const fileKey = this._deriveKey(params.fileId);

		const decipher = crypto.createDecipheriv(ALGORITHM, fileKey, iv, {
			authTagLength: AUTH_TAG_LENGTH,
		});
		decipher.setAuthTag(authTag);
		const decrypted = Buffer.concat([
			decipher.update(encrypted),
			decipher.final(),
		]);

		await this.auditLog.logFileAccessedByAI({
			tenantId: record.tenantId,
			sessionId: params.sessionId,
			userId: params.requestingUserId,
			fileId: params.fileId,
			modelUsed: params.modelUsed,
			purposeSummary: params.purposeSummary,
		});

		return { content: decrypted, record };
	}

	// ─── Human client access (metadata only) ──────────────────────────────────

	/**
	 * Return the safe client view of a PHI file.
	 * Logs FILE_ACCESS_DENIED_HUMAN if a human tries to access file content.
	 *
	 * The client receives name, size, type, and humanAccessible: false.
	 * No download URL, no content, no signed URL.
	 */
	async getClientView(params: {
		fileId: string;
		sessionId: string;
		requestingUserId: string;
		tenantId: string;
		ipAddress?: string;
		userAgent?: string;
	}): Promise<PhiFileClientView> {
		const record = await this._getRecord(params.fileId);

		// Log that a human attempted to access this file
		await this.auditLog.logFileAccessDeniedHuman({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.requestingUserId,
			fileId: params.fileId,
			ipAddress: params.ipAddress,
			userAgent: params.userAgent,
		});

		return {
			fileId: record.fileId,
			originalFileName: record.originalFileName,
			mimeType: record.mimeType,
			fileSizeBytes: record.fileSizeBytes,
			uploadedAt: record.uploadedAt,
			humanAccessible: false,
			accessLabel: "PHI Protected — AI access only",
		};
	}

	/**
	 * Return a list of client-safe file metadata for a session.
	 * Used to populate the chat source list in the UI.
	 * Never returns file content or storage paths.
	 */
	async listSessionFiles(
		tenantId: string,
		sessionId: string,
	): Promise<PhiFileClientView[]> {
		const snap = await this.db
			.collection(PHI_FILES_COLLECTION)
			.where("tenantId", "==", tenantId)
			.where("sessionId", "==", sessionId)
			.orderBy("uploadedAt", "asc")
			.get();

		return snap.docs.map((doc) => {
			const r = doc.data() as PhiFileRecord;
			return {
				fileId: r.fileId,
				originalFileName: r.originalFileName,
				mimeType: r.mimeType,
				fileSizeBytes: r.fileSizeBytes,
				uploadedAt: r.uploadedAt,
				humanAccessible: false,
				accessLabel: "PHI Protected — AI access only",
			} satisfies PhiFileClientView;
		});
	}

	// ─── Mark as processed ─────────────────────────────────────────────────────

	/** Call this when the AI has finished using the file in the current processing step */
	async markProcessed(fileId: string): Promise<void> {
		await this.db
			.collection(PHI_FILES_COLLECTION)
			.doc(fileId)
			.update({ processedAt: new Date().toISOString() });
	}

	// ─── Internal helpers ──────────────────────────────────────────────────────

	private async _getRecord(fileId: string): Promise<PhiFileRecord> {
		const snap = await this.db
			.collection(PHI_FILES_COLLECTION)
			.doc(fileId)
			.get();
		if (!snap.exists) throw new Error(`FILE_NOT_FOUND: ${fileId}`);
		return snap.data() as PhiFileRecord;
	}

	/**
	 * Derive a 256-bit per-file encryption key using HKDF.
	 * Salt = fileId (unique per file)
	 * IKM = tenant master key
	 * Info = 'phi-file-encryption'
	 */
	private _deriveKey(fileId: string): Buffer {
		return crypto.hkdfSync(
			"sha256",
			this.tenantMasterKey,
			Buffer.from(fileId),
			Buffer.from("phi-file-encryption"),
			KEY_LENGTH,
		);
	}
}
