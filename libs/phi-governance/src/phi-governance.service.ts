import * as bcrypt from "bcryptjs";
import type { Firestore, Timestamp } from "firebase-admin/firestore";
import { isPhiAuthorized } from "./authorization-gate";
import {
	type AuthorizationContext,
	PHI_LEGAL_ATTESTATION_TEXT,
	type PhiDecision,
	type PhiDecisionAdminView,
	type PhiDecisionRecord,
	type PhiSessionFlags,
} from "./types";

const PHI_DECISIONS_COLLECTION = "phi_decisions";
const SESSIONS_COLLECTION = "sessions";
const BCRYPT_ROUNDS = 12;

export class PhiGovernanceService {
	constructor(private readonly db: Firestore) {}

	/**
	 * Record a PHI decision.
	 *
	 * For 'unblocked', ALL of the following must be true or the call throws:
	 *   - reason: non-empty, non-whitespace
	 *   - passcode: >= 4 characters (hashed before storage)
	 *   - legalAcknowledged: must be exactly true
	 *
	 * The verbatim attestation text is stored alongside the decision so future
	 * audits know exactly what statement the user agreed to.
	 */
	async recordDecision(
		ctx: AuthorizationContext,
		params: {
			documentId: string;
			decision: PhiDecision;
			reason: string | null;
			sessionId: string;
			passcode?: string;
			legalAcknowledged?: boolean;
			legalAcknowledgedAt?: string | null;
		},
	): Promise<PhiDecisionRecord> {
		if (!isPhiAuthorized(ctx)) {
			throw new Error("UNAUTHORIZED: User role does not permit PHI decisions.");
		}

		if (params.decision === "unblocked") {
			if (!params.reason || params.reason.trim().length === 0) {
				throw new Error(
					"VALIDATION_ERROR: A non-empty reason is required when unblocking PHI.",
				);
			}
			if (!params.passcode || params.passcode.trim().length < 4) {
				throw new Error(
					"VALIDATION_ERROR: A passcode of at least 4 characters is required when unblocking PHI.",
				);
			}
			if (params.legalAcknowledged !== true) {
				throw new Error(
					"VALIDATION_ERROR: Legal acknowledgment is required before PHI can be unblocked. " +
						"The user must explicitly accept the attestation statement.",
				);
			}
		}

		const passcodeHash =
			params.decision === "unblocked" && params.passcode
				? await bcrypt.hash(params.passcode, BCRYPT_ROUNDS)
				: null;

		const isUnblocked = params.decision === "unblocked";

		const record: Omit<PhiDecisionRecord, "decisionId"> = {
			userId: ctx.userId,
			tenantId: ctx.tenantId,
			documentId: params.documentId,
			decision: params.decision,
			reason: isUnblocked ? params.reason?.trim() : null,
			timestamp: new Date() as unknown as Timestamp,
			sessionId: params.sessionId,
			passcodeHash,
			legalAcknowledged: !!isUnblocked,
			legalAcknowledgedAt: isUnblocked
				? (params.legalAcknowledgedAt ?? new Date().toISOString())
				: null,
			// Store verbatim attestation text in effect at time of decision
			legalAttestationText: isUnblocked ? PHI_LEGAL_ATTESTATION_TEXT : null,
		};

		const docRef = await this.db
			.collection(PHI_DECISIONS_COLLECTION)
			.add(record);
		const saved: PhiDecisionRecord = { ...record, decisionId: docRef.id };

		if (params.decision === "unblocked") {
			const sessionFlags: PhiSessionFlags = {
				requiresAuth: true,
				phiDecisionId: docRef.id,
				passcodeHash,
			};
			await this.db
				.collection(SESSIONS_COLLECTION)
				.doc(params.sessionId)
				.set(sessionFlags, { merge: true });
		}

		return saved;
	}

	async verifySessionPasscode(
		sessionId: string,
		submittedPasscode: string,
	): Promise<boolean> {
		const flags = await this.getSessionFlags(sessionId);
		if (!flags.requiresAuth || !flags.passcodeHash) return false;
		return bcrypt.compare(submittedPasscode, flags.passcodeHash);
	}

	async getSessionFlags(sessionId: string): Promise<PhiSessionFlags> {
		const snap = await this.db
			.collection(SESSIONS_COLLECTION)
			.doc(sessionId)
			.get();
		if (!snap.exists) {
			return { requiresAuth: false, phiDecisionId: null, passcodeHash: null };
		}
		const data = snap.data() ?? {};
		return {
			requiresAuth: Boolean(data.requiresAuth),
			phiDecisionId: data.phiDecisionId ?? null,
			passcodeHash: data.passcodeHash ?? null,
		};
	}

	async listUnblockDecisions(
		ctx: AuthorizationContext,
		limit = 50,
	): Promise<PhiDecisionAdminView[]> {
		if (!isPhiAuthorized(ctx)) {
			throw new Error("UNAUTHORIZED: Insufficient role to view PHI decisions.");
		}
		const snap = await this.db
			.collection(PHI_DECISIONS_COLLECTION)
			.where("tenantId", "==", ctx.tenantId)
			.where("decision", "==", "unblocked")
			.orderBy("timestamp", "desc")
			.limit(limit)
			.get();
		return snap.docs.map((doc) => ({
			decisionId: doc.id,
			...(doc.data() as Omit<PhiDecisionRecord, "decisionId">),
		}));
	}
}
