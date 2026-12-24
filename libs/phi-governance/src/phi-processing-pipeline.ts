import type { AuditLogService } from "./audit-log.service";
import { isPhiAuthorized } from "./authorization-gate";
import { detectPhi } from "./phi-detector";
import type { PhiGovernanceService } from "./phi-governance.service";
import type {
	AuthorizationContext,
	PhiDecision,
	PhiDetectionResult,
} from "./types";

export interface AdminAlertService {
	sendPhiUploadAlert(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		documentId: string;
		fileName: string;
		detectedCategories: string[];
		timestamp: string;
		reason: "unauthorized_upload";
	}): Promise<void>;
}

export interface PhiPipelineResult {
	textForAi: string;
	originalText: string;
	detection: PhiDetectionResult;
	path:
		| "unauthorized_auto_redacted"
		| "authorized_blocked"
		| "authorized_unblocked"
		| "no_phi_detected";
	phiDecisionId: string | null;
	adminAlerted: boolean;
}

export class PhiProcessingPipeline {
	constructor(
		private readonly phiService: PhiGovernanceService,
		private readonly auditLog: AuditLogService,
		private readonly adminAlerts: AdminAlertService,
	) {}

	async process(params: {
		ctx: AuthorizationContext;
		documentId: string;
		fileName: string;
		sessionId: string;
		text: string;
		ipAddress?: string;
	}): Promise<PhiPipelineResult> {
		const detection = detectPhi(params.text);

		if (!detection.hasPhi) {
			return {
				textForAi: params.text,
				originalText: params.text,
				detection,
				path: "no_phi_detected",
				phiDecisionId: null,
				adminAlerted: false,
			};
		}

		const authorized = isPhiAuthorized(params.ctx);
		if (!authorized) {
			return this._handleUnauthorized(params, detection);
		}

		return {
			textForAi: detection.redactedText,
			originalText: params.text,
			detection,
			path: "authorized_blocked",
			phiDecisionId: null,
			adminAlerted: false,
		};
	}

	/**
	 * Apply an authorized user's PHI decision.
	 * legalAcknowledged MUST be true for 'unblocked' — enforced here AND
	 * in PhiGovernanceService.recordDecision() (double enforcement).
	 */
	async processAuthorizedDecision(params: {
		ctx: AuthorizationContext;
		documentId: string;
		sessionId: string;
		originalText: string;
		redactedText: string;
		detection: PhiDetectionResult;
		decision: PhiDecision;
		reason: string | null;
		passcode: string | null;
		legalAcknowledged: boolean;
		legalAcknowledgedAt: string | null;
	}): Promise<PhiPipelineResult> {
		if (!isPhiAuthorized(params.ctx)) {
			throw new Error(
				"UNAUTHORIZED: PHI decision rejected — role insufficient.",
			);
		}

		// Double-enforce legal acknowledgment at pipeline level before hitting service
		if (params.decision === "unblocked" && params.legalAcknowledged !== true) {
			throw new Error(
				"VALIDATION_ERROR: Legal acknowledgment required to unblock PHI.",
			);
		}

		if (params.decision === "blocked") {
			const record = await this.phiService.recordDecision(params.ctx, {
				documentId: params.documentId,
				decision: "blocked",
				reason: null,
				sessionId: params.sessionId,
				legalAcknowledged: false,
				legalAcknowledgedAt: null,
			});

			const decisionId = record.decisionId ?? null;

			await this.auditLog.logPhiDecision({
				tenantId: params.ctx.tenantId,
				sessionId: params.sessionId,
				userId: params.ctx.userId,
				decision: "blocked",
				documentId: params.documentId,
				phiDecisionId: decisionId ?? "",
			});

			return {
				textForAi: params.redactedText,
				originalText: params.originalText,
				detection: params.detection,
				path: "authorized_blocked",
				phiDecisionId: decisionId,
				adminAlerted: false,
			};
		}

		// Unblocked: full audit entry including legal acknowledgment fields
		const record = await this.phiService.recordDecision(params.ctx, {
			documentId: params.documentId,
			decision: "unblocked",
			reason: params.reason,
			sessionId: params.sessionId,
			passcode: params.passcode ?? undefined,
			legalAcknowledged: params.legalAcknowledged,
			legalAcknowledgedAt: params.legalAcknowledgedAt,
		});

		const decisionId = record.decisionId ?? null;

		// Log with full attestation metadata
		await this.auditLog.log({
			tenantId: params.ctx.tenantId,
			sessionId: params.sessionId,
			userId: params.ctx.userId,
			eventType: "PHI_LEGAL_ATTESTATION_SIGNED",
			metadata: {
				phiDecisionId: decisionId,
				documentId: params.documentId,
				legalAcknowledged: true,
				legalAcknowledgedAt: params.legalAcknowledgedAt,
				reason: params.reason,
			},
			ipAddress: null,
			userAgent: null,
		});

		await this.auditLog.logPhiDecision({
			tenantId: params.ctx.tenantId,
			sessionId: params.sessionId,
			userId: params.ctx.userId,
			decision: "unblocked",
			documentId: params.documentId,
			reason: params.reason ?? undefined,
			phiDecisionId: decisionId ?? "",
		});

		return {
			textForAi: params.originalText,
			originalText: params.originalText,
			detection: params.detection,
			path: "authorized_unblocked",
			phiDecisionId: decisionId,
			adminAlerted: false,
		};
	}

	private async _handleUnauthorized(
		params: {
			ctx: AuthorizationContext;
			documentId: string;
			fileName: string;
			sessionId: string;
			text: string;
			ipAddress?: string;
		},
		detection: PhiDetectionResult,
	): Promise<PhiPipelineResult> {
		const timestamp = new Date().toISOString();
		const detectedCategories = [
			...new Set(detection.spans.map((s) => s.category)),
		];

		this.adminAlerts
			.sendPhiUploadAlert({
				tenantId: params.ctx.tenantId,
				sessionId: params.sessionId,
				userId: params.ctx.userId,
				documentId: params.documentId,
				fileName: params.fileName,
				detectedCategories,
				timestamp,
				reason: "unauthorized_upload",
			})
			.catch((err) =>
				console.error("[PhiPipeline] Admin alert delivery failed:", err),
			);

		await this.auditLog.log({
			tenantId: params.ctx.tenantId,
			sessionId: params.sessionId,
			userId: params.ctx.userId,
			eventType: "PHI_DECISION_BLOCKED",
			metadata: {
				path: "unauthorized_auto_redacted",
				documentId: params.documentId,
				fileName: params.fileName,
				detectedCategories,
				autoRedacted: true,
				userRole: params.ctx.role,
				adminAlerted: true,
			},
			ipAddress: params.ipAddress ?? null,
			userAgent: null,
		});

		return {
			textForAi: detection.redactedText,
			originalText: params.text,
			detection,
			path: "unauthorized_auto_redacted",
			phiDecisionId: null,
			adminAlerted: true,
		};
	}
}
