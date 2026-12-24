/**
 * PHI Decision Panel — React component
 *
 * Authorization gate behavior:
 *   - UNAUTHORIZED users: silent 'PHI Blocked' notice only. No hint the unblock
 *     option exists. Separate render branch — not a hidden/disabled element.
 *
 *   - AUTHORIZED users: full decision form. Selecting 'Don't block PHI' reveals:
 *       1. Mandatory justification reason (textarea)
 *       2. Legal attestation checkbox — must be checked before submit is enabled
 *       3. Session passcode creation (unique per session)
 *
 * Legal attestation:
 *   The checkbox renders the full PHI_LEGAL_ATTESTATION_TEXT verbatim.
 *   The user must read and check it; the submit button remains disabled until:
 *     - choice === 'unblocked'
 *     - reason is non-empty
 *     - legalAcknowledged === true
 *     - passcode >= 4 chars and matches confirm
 *   The attestation text + timestamp are passed to onDecision and stored
 *   server-side in the phi_decisions record for permanent auditability.
 */
import type React from "react";
import { useState } from "react";
import type { PhiSpan } from "./types";
import { PHI_LEGAL_ATTESTATION_TEXT } from "./types";

export interface PhiDecisionPanelProps {
	isAuthorized: boolean;
	detectedSpans: PhiSpan[];
	/**
	 * Called when the user submits a decision.
	 * For 'unblocked': reason, passcode, legalAcknowledged, and legalAcknowledgedAt are non-null.
	 * For 'blocked': all are null / false.
	 */
	onDecision: (
		decision: "blocked" | "unblocked",
		reason: string | null,
		passcode: string | null,
		legalAcknowledged: boolean,
		legalAcknowledgedAt: string | null,
	) => Promise<void>;
	isSubmitting?: boolean;
}

export const PhiDecisionPanel: React.FC<PhiDecisionPanelProps> = ({
	isAuthorized,
	detectedSpans,
	onDecision,
	isSubmitting = false,
}) => {
	const [choice, setChoice] = useState<"blocked" | "unblocked" | null>(null);
	const [reason, setReason] = useState("");
	const [legalAcknowledged, setLegalAcknowledged] = useState(false);
	const [legalAcknowledgedAt, setLegalAcknowledgedAt] = useState<string | null>(
		null,
	);
	const [passcode, setPasscode] = useState("");
	const [passcodeConfirm, setPasscodeConfirm] = useState("");
	const [showPasscode, setShowPasscode] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const handleLegalCheck = (checked: boolean) => {
		setLegalAcknowledged(checked);
		setLegalAcknowledgedAt(checked ? new Date().toISOString() : null);
	};

	// Submit is only enabled when ALL unblocked conditions are satisfied
	const canSubmit =
		choice === "blocked" ||
		(choice === "unblocked" &&
			reason.trim().length > 0 &&
			legalAcknowledged &&
			passcode.trim().length >= 4 &&
			passcode === passcodeConfirm);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);

		if (!choice) {
			setError("Please make a selection.");
			return;
		}

		if (choice === "unblocked") {
			if (reason.trim().length === 0) {
				setError("A justification reason is required.");
				return;
			}
			if (!legalAcknowledged) {
				setError(
					"You must read and acknowledge the legal statement before proceeding.",
				);
				return;
			}
			if (passcode.trim().length < 4) {
				setError("Passcode must be at least 4 characters.");
				return;
			}
			if (passcode !== passcodeConfirm) {
				setError("Passcodes do not match.");
				return;
			}
		}

		await onDecision(
			choice,
			choice === "unblocked" ? reason.trim() : null,
			choice === "unblocked" ? passcode : null,
			choice === "unblocked" ? legalAcknowledged : false,
			choice === "unblocked" ? legalAcknowledgedAt : null,
		);
	};

	// ─── Unauthorized: silent block notice ─────────────────────────────────────────
	if (!isAuthorized) {
		return (
			<div
				className="phi-decision-panel phi-decision-panel--blocked"
				role="status"
			>
				<span className="phi-blocked-icon" aria-hidden="true">
					🔒
				</span>
				<p>
					<strong>PHI Detected.</strong> This document contains Protected Health
					Information. It will be processed with PHI redacted.
				</p>
			</div>
		);
	}

	// ─── Authorized: full decision form ──────────────────────────────────────
	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="phi-decision-title"
			className="phi-decision-panel"
		>
			<h2 id="phi-decision-title">⚠️ Protected Health Information Detected</h2>

			<p className="phi-summary">
				{detectedSpans.length} PHI span{detectedSpans.length !== 1 ? "s" : ""}{" "}
				identified (
				{[...new Set(detectedSpans.map((s) => s.category))].join(", ")}).
			</p>

			<form onSubmit={handleSubmit}>
				<fieldset>
					<legend>How should this document be processed?</legend>

					<label className="phi-option">
						<input
							type="radio"
							name="phi-decision"
							value="blocked"
							checked={choice === "blocked"}
							onChange={() => {
								setChoice("blocked");
								setReason("");
								setLegalAcknowledged(false);
								setLegalAcknowledgedAt(null);
								setPasscode("");
								setPasscodeConfirm("");
							}}
						/>
						<span>
							<strong>Block PHI (recommended)</strong> — Process with PHI
							redacted.
						</span>
					</label>

					<label className="phi-option">
						<input
							type="radio"
							name="phi-decision"
							value="unblocked"
							checked={choice === "unblocked"}
							onChange={() => setChoice("unblocked")}
						/>
						<span>
							<strong>Don't block PHI</strong> — Process with PHI included.
							Requires a justification, a legal acknowledgment, and a session
							passcode.
						</span>
					</label>
				</fieldset>

				{choice === "unblocked" && (
					<div className="phi-unblock-fields">
						{/* Step 1: Justification reason */}
						<div className="phi-field">
							<label htmlFor="phi-reason">
								Justification <span aria-hidden="true">*</span>
							</label>
							<textarea
								id="phi-reason"
								value={reason}
								onChange={(e) => setReason(e.target.value)}
								rows={3}
								placeholder="Why must PHI remain unredacted for accurate output?"
								required
								aria-required="true"
							/>
							<small>Recorded in the audit trail and visible to admins.</small>
						</div>

						{/* Step 2: Legal attestation checkbox */}
						<div className="phi-field phi-field--attestation">
							<section
								className="phi-attestation-text"
								aria-label="Legal attestation statement"
							>
								<p className="phi-attestation-label">
									<strong>📜 Legal Acknowledgment — Required</strong>
								</p>
								<blockquote className="phi-attestation-statement">
									{PHI_LEGAL_ATTESTATION_TEXT}
								</blockquote>
							</section>

							<label
								className={`phi-attestation-checkbox${
									legalAcknowledged ? " phi-attestation-checkbox--checked" : ""
								}`}
								htmlFor="phi-legal-ack"
							>
								<input
									id="phi-legal-ack"
									type="checkbox"
									checked={legalAcknowledged}
									onChange={(e) => handleLegalCheck(e.target.checked)}
									aria-required="true"
									aria-describedby="phi-legal-ack-desc"
								/>
								<span id="phi-legal-ack-desc">
									I have read the above statement and I acknowledge and agree to
									its terms. I understand this acknowledgment is legally binding
									and permanently recorded.
								</span>
							</label>

							{legalAcknowledged && legalAcknowledgedAt && (
								<p className="phi-attestation-timestamp" aria-live="polite">
									✓ Acknowledged at{" "}
									{new Date(legalAcknowledgedAt).toLocaleTimeString([], {
										hour: "2-digit",
										minute: "2-digit",
										second: "2-digit",
									})}
								</p>
							)}
						</div>

						{/* Step 3: Session passcode creation */}
						<div className="phi-field">
							<label htmlFor="phi-passcode">
								Create a session passcode <span aria-hidden="true">*</span>
							</label>
							<div className="phi-passcode-input">
								<input
									id="phi-passcode"
									type={showPasscode ? "text" : "password"}
									value={passcode}
									onChange={(e) => setPasscode(e.target.value)}
									minLength={4}
									required
									aria-required="true"
									autoComplete="new-password"
									placeholder="Create a passcode (min 4 characters)"
								/>
								<button
									type="button"
									className="phi-passcode-toggle"
									onClick={() => setShowPasscode((v) => !v)}
									aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
								>
									{showPasscode ? "Hide" : "Show"}
								</button>
							</div>
						</div>

						<div className="phi-field">
							<label htmlFor="phi-passcode-confirm">
								Confirm passcode <span aria-hidden="true">*</span>
							</label>
							<input
								id="phi-passcode-confirm"
								type={showPasscode ? "text" : "password"}
								value={passcodeConfirm}
								onChange={(e) => setPasscodeConfirm(e.target.value)}
								required
								aria-required="true"
								autoComplete="new-password"
								placeholder="Re-enter your passcode"
							/>
							<small>
								This passcode is unique to this session. Store it safely — it
								cannot be recovered without completing the full recovery flow.
							</small>
						</div>
					</div>
				)}

				{error && (
					<p className="phi-error" role="alert">
						{error}
					</p>
				)}

				<div className="phi-actions">
					<button
						type="submit"
						disabled={isSubmitting || !canSubmit}
						aria-disabled={isSubmitting || !canSubmit}
						title={
							choice === "unblocked" && !legalAcknowledged
								? "You must acknowledge the legal statement before proceeding"
								: undefined
						}
					>
						{isSubmitting ? "Saving…" : "Confirm"}
					</button>

					{choice === "unblocked" && !legalAcknowledged && (
						<p className="phi-actions__hint" aria-live="polite">
							Check the legal acknowledgment above to enable this button.
						</p>
					)}
				</div>
			</form>
		</div>
	);
};
