import type { Timestamp } from "firebase-admin/firestore";

// ─── PHI Detection ────────────────────────────────────────────────────────────

export type PhiCategory =
	| "SSN"
	| "DOB"
	| "MRN"
	| "NAME_WITH_DIAGNOSIS"
	| "ADDRESS"
	| "PHONE"
	| "EMAIL"
	| "INSURANCE_ID";

export interface PhiSpan {
	start: number;
	end: number;
	category: PhiCategory;
	text: string;
	confidence: number;
}

export interface PhiDetectionResult {
	hasPhi: boolean;
	spans: PhiSpan[];
	redactedText: string;
}

// ─── Authorization ────────────────────────────────────────────────────────────

export const PHI_AUTHORIZED_ROLES = ["admin", "owner", "phi_reviewer"] as const;
export type PhiAuthorizedRole = (typeof PHI_AUTHORIZED_ROLES)[number];

export interface AuthorizationContext {
	userId: string;
	role: string;
	tenantId: string;
}

// ─── Decision ─────────────────────────────────────────────────────────────────

export type PhiDecision = "blocked" | "unblocked";

/**
 * The verbatim legal attestation text shown to the user.
 * Stored alongside the decision record so the exact statement
 * the user agreed to is permanently auditable.
 */
export const PHI_LEGAL_ATTESTATION_TEXT =
	"I certify that I am authorized to access and process this Protected Health Information " +
	"for an approved, legitimate business purpose in accordance with my organization's HIPAA " +
	"policies and applicable law. I acknowledge that this information must be used solely for " +
	"the stated business need and not for any purpose that would cause harm, damage, or unauthorized " +
	"disclosure to the individual whose PHI is being processed, or to my organization. " +
	"I understand that this action is permanently logged, that I am personally accountable for " +
	"this decision, and that misuse of PHI may result in disciplinary action, termination, " +
	"and/or civil or criminal liability under HIPAA and applicable law.";

export interface PhiDecisionRecord {
	decisionId?: string;
	userId: string;
	tenantId: string;
	documentId: string;
	decision: PhiDecision;
	reason: string | null;
	timestamp: Timestamp;
	sessionId: string;
	passcodeHash: string | null;
	/**
	 * Whether the user checked the legal attestation checkbox.
	 * Always true for stored unblocked decisions — server rejects if false.
	 * Always false for blocked decisions (attestation not applicable).
	 */
	legalAcknowledged: boolean;
	/**
	 * ISO timestamp of when the checkbox was checked.
	 * Null for blocked decisions.
	 */
	legalAcknowledgedAt: string | null;
	/**
	 * The verbatim attestation text the user agreed to.
	 * Stored so future audits know exactly what statement was in effect
	 * at the time of the decision, even if the text is later updated.
	 */
	legalAttestationText: string | null;
}

// ─── Session flags ────────────────────────────────────────────────────────────

export interface PhiSessionFlags {
	requiresAuth: boolean;
	phiDecisionId: string | null;
	passcodeHash: string | null;
}

// ─── Second-factor ────────────────────────────────────────────────────────────

export interface SecondFactorVerification {
	sessionId: string;
	userId: string;
	verifiedAt: string | null;
	timeoutMs: number;
}

// ─── Passcode lockout & recovery ──────────────────────────────────────────────

export const MAX_PASSCODE_ATTEMPTS = 4;
export const TEMP_CODE_TTL_MS = 15 * 60 * 1_000;

export interface PasscodeAttemptRecord {
	sessionId: string;
	failCount: number;
	locked: boolean;
	lockedAt: string | null;
	lastAttemptAt: string | null;
}

export interface TempCodeRecord {
	sessionId: string;
	userId: string;
	codeHash: string;
	expiresAt: string;
	used: boolean;
	createdAt: string;
}

export type PhiRecoveryState = "normal" | "locked" | "recovering" | "resetting";

// ─── Audit Logging ────────────────────────────────────────────────────────────

export type AuditEventType =
	| "SESSION_LOGIN"
	| "SESSION_LOGOUT"
	| "SESSION_TIMEOUT"
	| "PASSCODE_ATTEMPT_SUCCESS"
	| "PASSCODE_ATTEMPT_FAIL"
	| "PASSCODE_SESSION_LOCKED"
	| "PASSCODE_RECOVERY_ISSUED"
	| "PASSCODE_RECOVERY_SUCCESS"
	| "PASSCODE_RESET"
	| "PHI_DECISION_BLOCKED"
	| "PHI_DECISION_UNBLOCKED"
	| "PHI_LEGAL_ATTESTATION_SIGNED"
	| "FILE_UPLOADED"
	| "FILE_ENCRYPTED"
	| "FILE_ACCESSED_BY_AI"
	| "FILE_ACCESS_DENIED_HUMAN"
	| "CHAT_MESSAGE_SENT"
	| "AI_OUTPUT_GENERATED"
	| "AI_REASONING_RECORDED"
	| "CITATION_GENERATED";

export interface AiReasoningChain {
	model: string;
	promptTokens: number;
	completionTokens: number;
	steps: AiReasoningStep[];
	finalAnswer: string;
	confidenceScore: number | null;
	toolCalls: AiToolCall[];
}

export interface AiReasoningStep {
	stepIndex: number;
	description: string;
	intermediateConclusion: string | null;
}

export interface AiToolCall {
	toolName: string;
	input: Record<string, unknown>;
	outputSummary: string;
	calledAt: string;
}

export interface AuditLogEntry {
	logId?: string;
	tenantId: string;
	sessionId: string;
	userId: string;
	eventType: AuditEventType;
	timestamp: string;
	metadata: Record<string, unknown>;
	ipAddress: string | null;
	userAgent: string | null;
}

// ─── PHI File Encryption ──────────────────────────────────────────────────────

export interface PhiFileRecord {
	fileId: string;
	tenantId: string;
	sessionId: string;
	uploadedBy: string;
	originalFileName: string;
	mimeType: string;
	fileSizeBytes: number;
	encryptedStoragePath: string;
	iv: string;
	authTag: string;
	uploadedAt: string;
	processedAt: string | null;
	humanAccessible: boolean;
}

export interface PhiFileClientView {
	fileId: string;
	originalFileName: string;
	mimeType: string;
	fileSizeBytes: number;
	uploadedAt: string;
	humanAccessible: false;
	accessLabel: "PHI Protected — AI access only";
}

// ─── Citations ───────────────────────────────────────────────────────────────

export type CitationSourceType =
	| "phi_file"
	| "uploaded_document"
	| "rag_chunk"
	| "web_reference"
	| "reasoning_step"
	| "model_knowledge"
	| "tool_call"
	| "prior_turn";

export interface CitationSource {
	index: number;
	sourceType: CitationSourceType;
	label: string;
	detail: Record<string, unknown>;
	humanAccessible: boolean;
	outputSpans: Array<{ start: number; end: number }> | null;
}

export interface CitationRecord {
	citationId?: string;
	tenantId: string;
	sessionId: string;
	userId: string;
	messageId: string;
	auditLogId: string;
	model: string;
	createdAt: string;
	sources: CitationSource[];
	reasoningSummary: string[];
	containsPhi: boolean;
}

export interface CitationVisibilityPreference {
	sessionId: string;
	userId: string;
	citationsVisible: boolean;
	updatedAt: string;
}

// ─── Admin view ───────────────────────────────────────────────────────────────

export interface PhiDecisionAdminView extends PhiDecisionRecord {
	userDisplayName?: string;
	documentTitle?: string;
}
