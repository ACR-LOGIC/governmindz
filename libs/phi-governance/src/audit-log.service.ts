import type { Firestore } from "firebase-admin/firestore";
import type { AiReasoningChain, AuditEventType, AuditLogEntry } from "./types";

const AUDIT_COLLECTION = "phi_audit_logs";

/**
 * AuditLogService — append-only event log for all PHI session activity.
 *
 * Covers:
 *   - Session logins / logouts / timeouts
 *   - Every passcode attempt (pass and fail), lockouts, recovery events
 *   - PHI block/unblock decisions
 *   - File uploads, encryption events, AI file reads, denied human access attempts
 *   - Every chat message sent (content hash only — not raw content)
 *   - Every AI output with full reasoning chain
 *
 * NEVER call update() or delete() on phi_audit_logs documents.
 * Firestore security rules enforce this at the database layer.
 */
export class AuditLogService {
	constructor(private readonly db: Firestore) {}

	// ─── Core write ────────────────────────────────────────────────────────────

	/**
	 * Write a single audit log entry. Returns the generated logId.
	 * All other methods on this service delegate here.
	 */
	async log(
		entry: Omit<AuditLogEntry, "logId" | "timestamp"> & { timestamp?: string },
	): Promise<string> {
		const record: Omit<AuditLogEntry, "logId"> = {
			...entry,
			timestamp: entry.timestamp ?? new Date().toISOString(),
		};
		const ref = await this.db.collection(AUDIT_COLLECTION).add(record);
		return ref.id;
	}

	// ─── Session events ────────────────────────────────────────────────────────

	async logSessionLogin(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		ipAddress?: string;
		userAgent?: string;
	}): Promise<string> {
		return this.log({
			...params,
			eventType: "SESSION_LOGIN",
			metadata: {},
			ipAddress: params.ipAddress ?? null,
			userAgent: params.userAgent ?? null,
		});
	}

	async logSessionEnd(
		params: { tenantId: string; sessionId: string; userId: string },
		reason: "logout" | "timeout",
	): Promise<string> {
		const eventType: AuditEventType =
			reason === "logout" ? "SESSION_LOGOUT" : "SESSION_TIMEOUT";
		return this.log({
			...params,
			eventType,
			metadata: { reason },
			ipAddress: null,
			userAgent: null,
		});
	}

	// ─── Passcode events ───────────────────────────────────────────────────────

	async logPasscodeAttempt(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		success: boolean;
		attemptNumber: number;
		ipAddress?: string;
	}): Promise<string> {
		const eventType: AuditEventType = params.success
			? "PASSCODE_ATTEMPT_SUCCESS"
			: "PASSCODE_ATTEMPT_FAIL";
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType,
			metadata: { attemptNumber: params.attemptNumber },
			ipAddress: params.ipAddress ?? null,
			userAgent: null,
		});
	}

	async logPasscodeLocked(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		ipAddress?: string;
	}): Promise<string> {
		return this.log({
			...params,
			eventType: "PASSCODE_SESSION_LOCKED",
			metadata: { maxAttemptsReached: true },
			ipAddress: params.ipAddress ?? null,
			userAgent: null,
		});
	}

	async logPasscodeRecoveryIssued(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		channel: "sms" | "email";
		/** Masked destination only — never log the real phone/email */
		maskedDestination: string;
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "PASSCODE_RECOVERY_ISSUED",
			metadata: {
				channel: params.channel,
				maskedDestination: params.maskedDestination,
			},
			ipAddress: null,
			userAgent: null,
		});
	}

	async logPasscodeReset(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
	}): Promise<string> {
		return this.log({
			...params,
			eventType: "PASSCODE_RESET",
			metadata: {},
			ipAddress: null,
			userAgent: null,
		});
	}

	// ─── PHI decision events ───────────────────────────────────────────────────

	async logPhiDecision(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		decision: "blocked" | "unblocked";
		documentId: string;
		/** Reason text only logged for 'unblocked' decisions */
		reason?: string;
		phiDecisionId: string;
	}): Promise<string> {
		const eventType: AuditEventType =
			params.decision === "blocked"
				? "PHI_DECISION_BLOCKED"
				: "PHI_DECISION_UNBLOCKED";
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType,
			metadata: {
				documentId: params.documentId,
				phiDecisionId: params.phiDecisionId,
				...(params.decision === "unblocked" && params.reason
					? { reason: params.reason }
					: {}),
			},
			ipAddress: null,
			userAgent: null,
		});
	}

	// ─── File events ───────────────────────────────────────────────────────────

	async logFileUploaded(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		fileId: string;
		fileName: string;
		fileSizeBytes: number;
		mimeType: string;
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "FILE_UPLOADED",
			metadata: {
				fileId: params.fileId,
				fileName: params.fileName,
				fileSizeBytes: params.fileSizeBytes,
				mimeType: params.mimeType,
			},
			ipAddress: null,
			userAgent: null,
		});
	}

	async logFileEncrypted(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		fileId: string;
		fileName: string;
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "FILE_ENCRYPTED",
			metadata: { fileId: params.fileId, fileName: params.fileName },
			ipAddress: null,
			userAgent: null,
		});
	}

	async logFileAccessedByAI(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		fileId: string;
		modelUsed: string;
		purposeSummary: string;
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "FILE_ACCESSED_BY_AI",
			metadata: {
				fileId: params.fileId,
				modelUsed: params.modelUsed,
				purposeSummary: params.purposeSummary,
			},
			ipAddress: null,
			userAgent: null,
		});
	}

	async logFileAccessDeniedHuman(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		fileId: string;
		ipAddress?: string;
		userAgent?: string;
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "FILE_ACCESS_DENIED_HUMAN",
			metadata: { fileId: params.fileId },
			ipAddress: params.ipAddress ?? null,
			userAgent: params.userAgent ?? null,
		});
	}

	// ─── Conversation events ───────────────────────────────────────────────────

	/**
	 * Log a user chat message.
	 * Raw message content is NOT stored in the audit log.
	 * A SHA-256 content hash is stored so the message can be verified
	 * against chat history records if needed, without exposing PHI
	 * in the audit trail itself.
	 */
	async logChatMessageSent(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		messageId: string;
		/** SHA-256 hex hash of the message content */
		contentHash: string;
		/** Whether the message contained PHI spans */
		containedPhi: boolean;
		fileIds: string[];
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "CHAT_MESSAGE_SENT",
			metadata: {
				messageId: params.messageId,
				contentHash: params.contentHash,
				containedPhi: params.containedPhi,
				attachedFileIds: params.fileIds,
			},
			ipAddress: null,
			userAgent: null,
		});
	}

	/**
	 * Log an AI output with its full reasoning chain.
	 * This is the complete decision trail — model used, every reasoning step,
	 * tool calls made (including file reads), and final answer.
	 */
	async logAiOutput(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		messageId: string;
		modelUsed: string;
		/** SHA-256 hash of the output content */
		outputContentHash: string;
		reasoningChain: AiReasoningChain;
		/** File IDs that were referenced in this output */
		referencedFileIds: string[];
	}): Promise<string> {
		return this.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "AI_OUTPUT_GENERATED",
			metadata: {
				messageId: params.messageId,
				modelUsed: params.modelUsed,
				outputContentHash: params.outputContentHash,
				referencedFileIds: params.referencedFileIds,
				reasoningChain: params.reasoningChain,
			},
			ipAddress: null,
			userAgent: null,
		});
	}

	// ─── Admin query ───────────────────────────────────────────────────────────

	/**
	 * Retrieve audit logs for a session, newest first.
	 * Admin/owner only — caller must enforce authorization before calling.
	 */
	async getSessionAuditLog(
		tenantId: string,
		sessionId: string,
		limit = 100,
	): Promise<AuditLogEntry[]> {
		const snap = await this.db
			.collection(AUDIT_COLLECTION)
			.where("tenantId", "==", tenantId)
			.where("sessionId", "==", sessionId)
			.orderBy("timestamp", "desc")
			.limit(limit)
			.get();
		return snap.docs.map((doc) => ({
			logId: doc.id,
			...(doc.data() as Omit<AuditLogEntry, "logId">),
		}));
	}

	/**
	 * Retrieve all audit logs for a tenant across all sessions.
	 * Used by admin dashboard event feed.
	 */
	async getTenantAuditLog(
		tenantId: string,
		filters?: {
			eventTypes?: AuditEventType[];
			since?: string;
			until?: string;
		},
		limit = 200,
	): Promise<AuditLogEntry[]> {
		let query = this.db
			.collection(AUDIT_COLLECTION)
			.where("tenantId", "==", tenantId) as FirebaseFirestore.Query;

		if (filters?.eventTypes?.length) {
			query = query.where("eventType", "in", filters.eventTypes);
		}
		if (filters?.since) {
			query = query.where("timestamp", ">=", filters.since);
		}
		if (filters?.until) {
			query = query.where("timestamp", "<=", filters.until);
		}

		const snap = await query.orderBy("timestamp", "desc").limit(limit).get();
		return snap.docs.map((doc) => ({
			logId: doc.id,
			...(doc.data() as Omit<AuditLogEntry, "logId">),
		}));
	}
}
