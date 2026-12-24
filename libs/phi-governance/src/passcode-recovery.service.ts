import * as crypto from "node:crypto";
import * as bcrypt from "bcryptjs";
import type { Firestore } from "firebase-admin/firestore";
import {
	MAX_PASSCODE_ATTEMPTS,
	type PasscodeAttemptRecord,
	TEMP_CODE_TTL_MS,
	type TempCodeRecord,
} from "./types";

const ATTEMPTS_COLLECTION = "phi_passcode_attempts";
const TEMP_CODES_COLLECTION = "phi_temp_codes";
const SESSIONS_COLLECTION = "sessions";
const PHI_DECISIONS_COLLECTION = "phi_decisions";
const BCRYPT_ROUNDS = 12;

/** Characters used in temp code generation — unambiguous alphanumeric */
const TEMP_CODE_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TEMP_CODE_LENGTH = 8;

/**
 * Notification interface — wire to your preferred delivery provider.
 * Firebase Extensions (Trigger Email / Twilio SMS) or any HTTP-callable function.
 */
export interface NotificationService {
	sendTempCode(params: {
		userId: string;
		tenantId: string;
		sessionId: string;
		rawCode: string;
		channel: "sms" | "email";
		/** Phone or email address to send to */
		destination: string;
		expiresAt: string;
	}): Promise<void>;
}

export class PasscodeRecoveryService {
	constructor(
		private readonly db: Firestore,
		private readonly notifications: NotificationService,
	) {}

	// ─── Attempt tracking ──────────────────────────────────────────────────────

	/**
	 * Record a failed passcode attempt.
	 * Returns the updated attempt record, including whether the session is now locked.
	 */
	async recordFailedAttempt(sessionId: string): Promise<PasscodeAttemptRecord> {
		const ref = this.db.collection(ATTEMPTS_COLLECTION).doc(sessionId);
		const snap = await ref.get();

		const existing: PasscodeAttemptRecord = snap.exists
			? (snap.data() as PasscodeAttemptRecord)
			: {
					sessionId,
					failCount: 0,
					locked: false,
					lockedAt: null,
					lastAttemptAt: null,
				};

		const newFailCount = existing.failCount + 1;
		const nowLocked = newFailCount >= MAX_PASSCODE_ATTEMPTS;

		const updated: PasscodeAttemptRecord = {
			sessionId,
			failCount: newFailCount,
			locked: nowLocked,
			lockedAt: nowLocked ? new Date().toISOString() : existing.lockedAt,
			lastAttemptAt: new Date().toISOString(),
		};

		await ref.set(updated);
		return updated;
	}

	/** Returns true if the session is currently locked due to too many failures */
	async isSessionLocked(sessionId: string): Promise<boolean> {
		const snap = await this.db
			.collection(ATTEMPTS_COLLECTION)
			.doc(sessionId)
			.get();
		if (!snap.exists) return false;
		return (snap.data() as PasscodeAttemptRecord).locked === true;
	}

	/** Reset attempt counter after successful passcode entry or recovery completion */
	async resetAttempts(sessionId: string): Promise<void> {
		await this.db
			.collection(ATTEMPTS_COLLECTION)
			.doc(sessionId)
			.set({
				sessionId,
				failCount: 0,
				locked: false,
				lockedAt: null,
				lastAttemptAt: null,
			} satisfies PasscodeAttemptRecord);
	}

	// ─── Temp code generation & delivery ──────────────────────────────────────

	/**
	 * Generate a cryptographically random temp code, hash it, store it,
	 * and deliver the raw code to the user via SMS or email.
	 *
	 * Only one active temp code is allowed per session at a time
	 * (previous code is overwritten).
	 */
	async issueTempCode(
		sessionId: string,
		userId: string,
		tenantId: string,
		channel: "sms" | "email",
		destination: string,
	): Promise<void> {
		const rawCode = this._generateTempCode();
		const codeHash = this._hashTempCode(rawCode);
		const expiresAt = new Date(Date.now() + TEMP_CODE_TTL_MS).toISOString();
		const createdAt = new Date().toISOString();

		const record: TempCodeRecord = {
			sessionId,
			userId,
			codeHash,
			expiresAt,
			used: false,
			createdAt,
		};

		// Overwrite any existing temp code for this session
		await this.db.collection(TEMP_CODES_COLLECTION).doc(sessionId).set(record);

		// Deliver raw code — never persisted after this point
		await this.notifications.sendTempCode({
			userId,
			tenantId,
			sessionId,
			rawCode,
			channel,
			destination,
			expiresAt,
		});
	}

	/**
	 * Verify a submitted temp code against the stored hash.
	 *
	 * Returns:
	 *   'valid'   — code matches, not expired, not used
	 *   'expired' — code exists but TTL passed
	 *   'used'    — code was already consumed
	 *   'invalid' — no match or no record found
	 */
	async verifyTempCode(
		sessionId: string,
		submittedCode: string,
	): Promise<"valid" | "expired" | "used" | "invalid"> {
		const snap = await this.db
			.collection(TEMP_CODES_COLLECTION)
			.doc(sessionId)
			.get();
		if (!snap.exists) return "invalid";

		const record = snap.data() as TempCodeRecord;

		if (record.used) return "used";
		if (new Date(record.expiresAt) < new Date()) return "expired";

		const submittedHash = this._hashTempCode(
			submittedCode.toUpperCase().trim(),
		);
		if (submittedHash !== record.codeHash) return "invalid";

		// Mark as used — single-use enforcement
		await this.db
			.collection(TEMP_CODES_COLLECTION)
			.doc(sessionId)
			.update({ used: true });

		return "valid";
	}

	// ─── Passcode reset (after full recovery flow) ─────────────────────────────

	/**
	 * Replace the session's passcode with a newly created one.
	 * Called after the full recovery flow completes:
	 *   temp code verified → account password verified → new passcode submitted.
	 *
	 * Updates both:
	 *   - sessions/{sessionId}.passcodeHash
	 *   - phi_decisions/{phiDecisionId}.passcodeHash
	 */
	async resetPasscode(
		sessionId: string,
		phiDecisionId: string,
		newRawPasscode: string,
	): Promise<void> {
		if (!newRawPasscode || newRawPasscode.trim().length < 4) {
			throw new Error(
				"VALIDATION_ERROR: New passcode must be at least 4 characters.",
			);
		}

		const newHash = await bcrypt.hash(newRawPasscode, BCRYPT_ROUNDS);

		const batch = this.db.batch();

		batch.update(this.db.collection(SESSIONS_COLLECTION).doc(sessionId), {
			passcodeHash: newHash,
		});

		batch.update(
			this.db.collection(PHI_DECISIONS_COLLECTION).doc(phiDecisionId),
			{ passcodeHash: newHash },
		);

		await batch.commit();

		// Clear lockout record now that recovery is complete
		await this.resetAttempts(sessionId);
	}

	// ─── Internal helpers ──────────────────────────────────────────────────────

	private _generateTempCode(): string {
		const bytes = crypto.randomBytes(TEMP_CODE_LENGTH);
		return Array.from(bytes)
			.map((b) => TEMP_CODE_CHARSET[b % TEMP_CODE_CHARSET.length])
			.join("");
	}

	private _hashTempCode(raw: string): string {
		return crypto.createHash("sha256").update(raw).digest("hex");
	}
}
