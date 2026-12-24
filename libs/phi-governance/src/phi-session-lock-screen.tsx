/**
 * PhiSessionLockScreen — React component
 *
 * Handles all 4 states of the PHI session passcode flow:
 *
 *   normal     → passcode entry (up to 4 attempts before lockout)
 *   locked     → locked notice + "Forgot passcode?" → triggers temp code delivery
 *   recovering → temp code entry (15-min expiry, single-use)
 *                → then account password re-entry
 *   resetting  → create + confirm new passcode
 *
 * Wiring:
 *   - onSubmitPasscode: verifies against bcrypt hash via PhiGovernanceService
 *   - onRequestTempCode: calls PasscodeRecoveryService.issueTempCode()
 *   - onSubmitTempCode: calls PasscodeRecoveryService.verifyTempCode()
 *   - onSubmitAccountPassword: calls Firebase Auth reauthenticateWithCredential()
 *   - onSubmitNewPasscode: calls PasscodeRecoveryService.resetPasscode()
 */
import type React from "react";
import { useState } from "react";
import type { PhiRecoveryState } from "./types";
import { MAX_PASSCODE_ATTEMPTS } from "./types";

export interface PhiSessionLockScreenProps {
	sessionId: string;
	remainingAttempts: number;
	recoveryState: PhiRecoveryState;
	isSubmitting?: boolean;
	/** Error message to display, if any */
	error?: string | null;
	/** Which channel will be used to deliver the temp code */
	recoveryChannel?: "sms" | "email";
	/** Masked destination, e.g. '***-***-1234' or 'j***@example.com' */
	maskedDestination?: string;
	onSubmitPasscode: (passcode: string) => Promise<void>;
	onRequestTempCode: () => Promise<void>;
	onSubmitTempCode: (code: string) => Promise<void>;
	onSubmitAccountPassword: (password: string) => Promise<void>;
	onSubmitNewPasscode: (newPasscode: string) => Promise<void>;
}

export const PhiSessionLockScreen: React.FC<PhiSessionLockScreenProps> = ({
	remainingAttempts,
	recoveryState,
	isSubmitting = false,
	error,
	recoveryChannel = "email",
	maskedDestination = "",
	onSubmitPasscode,
	onRequestTempCode,
	onSubmitTempCode,
	onSubmitAccountPassword,
	onSubmitNewPasscode,
}) => {
	const [passcode, setPasscode] = useState("");
	const [tempCode, setTempCode] = useState("");
	const [accountPassword, setAccountPassword] = useState("");
	const [newPasscode, setNewPasscode] = useState("");
	const [newPasscodeConfirm, setNewPasscodeConfirm] = useState("");
	const [showNew, setShowNew] = useState(false);
	const [localError, setLocalError] = useState<string | null>(null);

	const displayError = error ?? localError;

	// ─── State: normal — passcode entry ────────────────────────────────────────
	if (recoveryState === "normal") {
		return (
			<div
				className="phi-lock-screen"
				role="dialog"
				aria-labelledby="phi-lock-title"
			>
				<div className="phi-lock-icon" aria-hidden="true">
					🔐
				</div>
				<h2 id="phi-lock-title">Session Passcode Required</h2>
				<p>
					This session contains unblocked PHI. Enter the passcode you created
					when you authorized it.
				</p>

				<form
					onSubmit={async (e) => {
						e.preventDefault();
						setLocalError(null);
						await onSubmitPasscode(passcode);
						setPasscode("");
					}}
				>
					<label htmlFor="phi-lock-passcode">Passcode</label>
					<input
						id="phi-lock-passcode"
						type="password"
						value={passcode}
						onChange={(e) => setPasscode(e.target.value)}
						autoComplete="current-password"
						required
					/>

					{remainingAttempts < MAX_PASSCODE_ATTEMPTS && (
						<p className="phi-lock-warning" role="alert">
							{remainingAttempts} attempt{remainingAttempts !== 1 ? "s" : ""}{" "}
							remaining before this session is locked.
						</p>
					)}

					{displayError && (
						<p className="phi-lock-error" role="alert">
							{displayError}
						</p>
					)}

					<button type="submit" disabled={isSubmitting}>
						{isSubmitting ? "Verifying…" : "Unlock Session"}
					</button>
				</form>
			</div>
		);
	}

	// ─── State: locked — too many failed attempts ───────────────────────────────
	if (recoveryState === "locked") {
		return (
			<div
				className="phi-lock-screen phi-lock-screen--locked"
				role="dialog"
				aria-labelledby="phi-locked-title"
			>
				<div className="phi-lock-icon" aria-hidden="true">
					🚫
				</div>
				<h2 id="phi-locked-title">Session Locked</h2>
				<p>
					This session has been locked after {MAX_PASSCODE_ATTEMPTS} failed
					passcode attempts.
				</p>
				<p>
					To regain access, request a temporary recovery code to be sent to your
					registered{" "}
					{recoveryChannel === "sms" ? "phone number" : "email address"}.
				</p>

				{displayError && (
					<p className="phi-lock-error" role="alert">
						{displayError}
					</p>
				)}

				<button
					type="button"
					onClick={async () => {
						await onRequestTempCode();
					}}
					disabled={isSubmitting}
				>
					{isSubmitting
						? "Sending…"
						: `Send recovery code to my ${recoveryChannel === "sms" ? "phone" : "email"}`}
				</button>
			</div>
		);
	}

	// ─── State: recovering — temp code + account password ──────────────────────
	if (recoveryState === "recovering") {
		return (
			<div
				className="phi-lock-screen phi-lock-screen--recovering"
				role="dialog"
				aria-labelledby="phi-recover-title"
			>
				<div className="phi-lock-icon" aria-hidden="true">
					📩
				</div>
				<h2 id="phi-recover-title">Enter Recovery Code</h2>
				<p>
					A temporary recovery code was sent to{" "}
					<strong>{maskedDestination}</strong>. It expires in 15 minutes and can
					only be used once.
				</p>

				<form
					onSubmit={async (e) => {
						e.preventDefault();
						setLocalError(null);
						if (tempCode.trim().length === 0) {
							setLocalError("Enter the recovery code from your message.");
							return;
						}
						if (accountPassword.trim().length === 0) {
							setLocalError("Enter your account password to continue.");
							return;
						}
						// Step 1: verify temp code
						await onSubmitTempCode(tempCode.trim().toUpperCase());
						// Step 2: verify account password (called in sequence by the parent)
						await onSubmitAccountPassword(accountPassword);
						setTempCode("");
						setAccountPassword("");
					}}
				>
					<div className="phi-field">
						<label htmlFor="phi-temp-code">Recovery code</label>
						<input
							id="phi-temp-code"
							type="text"
							value={tempCode}
							onChange={(e) => setTempCode(e.target.value.toUpperCase())}
							placeholder="XXXXXXXX"
							maxLength={8}
							autoComplete="one-time-code"
							required
						/>
					</div>

					<div className="phi-field">
						<label htmlFor="phi-account-password">Account password</label>
						<input
							id="phi-account-password"
							type="password"
							value={accountPassword}
							onChange={(e) => setAccountPassword(e.target.value)}
							autoComplete="current-password"
							placeholder="Your account login password"
							required
						/>
					</div>

					{displayError && (
						<p className="phi-lock-error" role="alert">
							{displayError}
						</p>
					)}

					<button type="submit" disabled={isSubmitting}>
						{isSubmitting ? "Verifying…" : "Continue"}
					</button>
				</form>
			</div>
		);
	}

	// ─── State: resetting — create new passcode ─────────────────────────────────
	return (
		<div
			className="phi-lock-screen phi-lock-screen--resetting"
			role="dialog"
			aria-labelledby="phi-reset-title"
		>
			<div className="phi-lock-icon" aria-hidden="true">
				🔑
			</div>
			<h2 id="phi-reset-title">Create a New Session Passcode</h2>
			<p>
				Recovery verified. Create a new passcode for this session. You'll need
				it each time you access this session's conversation history.
			</p>

			<form
				onSubmit={async (e) => {
					e.preventDefault();
					setLocalError(null);
					if (newPasscode.trim().length < 4) {
						setLocalError("Passcode must be at least 4 characters.");
						return;
					}
					if (newPasscode !== newPasscodeConfirm) {
						setLocalError("Passcodes do not match.");
						return;
					}
					await onSubmitNewPasscode(newPasscode);
				}}
			>
				<div className="phi-field">
					<label htmlFor="phi-new-passcode">
						New passcode <span aria-hidden="true">*</span>
					</label>
					<div className="phi-passcode-input">
						<input
							id="phi-new-passcode"
							type={showNew ? "text" : "password"}
							value={newPasscode}
							onChange={(e) => setNewPasscode(e.target.value)}
							minLength={4}
							autoComplete="new-password"
							required
						/>
						<button
							type="button"
							onClick={() => setShowNew((v) => !v)}
							aria-label={showNew ? "Hide passcode" : "Show passcode"}
						>
							{showNew ? "Hide" : "Show"}
						</button>
					</div>
				</div>

				<div className="phi-field">
					<label htmlFor="phi-new-passcode-confirm">
						Confirm new passcode <span aria-hidden="true">*</span>
					</label>
					<input
						id="phi-new-passcode-confirm"
						type={showNew ? "text" : "password"}
						value={newPasscodeConfirm}
						onChange={(e) => setNewPasscodeConfirm(e.target.value)}
						autoComplete="new-password"
						required
					/>
					<small>
						Store this passcode safely. It cannot be recovered again without
						repeating this process.
					</small>
				</div>

				{displayError && (
					<p className="phi-lock-error" role="alert">
						{displayError}
					</p>
				)}

				<button type="submit" disabled={isSubmitting}>
					{isSubmitting ? "Saving…" : "Set New Passcode & Unlock Session"}
				</button>
			</form>
		</div>
	);
};
