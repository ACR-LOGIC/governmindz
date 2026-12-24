import type { PhiGovernanceService } from "./phi-governance.service";
import type { SecondFactorVerification } from "./types";

/** Default session timeout: 15 minutes of inactivity re-triggers passcode prompt */
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1_000;

/**
 * In-memory verification state (per-process).
 * For multi-instance deployments: replace with Redis or Firebase RTDB.
 */
const verificationStore = new Map<string, SecondFactorVerification>();

/**
 * Record a successful passcode verification for a session.
 * Call this ONLY after `PhiGovernanceService.verifySessionPasscode()` returns true.
 */
export function markSessionVerified(
	sessionId: string,
	userId: string,
	timeoutMs = DEFAULT_TIMEOUT_MS,
): void {
	verificationStore.set(sessionId, {
		sessionId,
		userId,
		verifiedAt: new Date().toISOString(),
		timeoutMs,
	});
}

/**
 * Returns true if the session has a valid, non-expired passcode verification.
 */
export function isSessionVerified(sessionId: string): boolean {
	const rec = verificationStore.get(sessionId);
	if (!rec?.verifiedAt) return false;
	const elapsed = Date.now() - new Date(rec.verifiedAt).getTime();
	return elapsed < rec.timeoutMs;
}

/**
 * Invalidate a session's passcode verification (logout, timeout, explicit revoke).
 */
export function revokeSessionVerification(sessionId: string): void {
	verificationStore.delete(sessionId);
}

/**
 * Express/Cloud Run middleware factory.
 * Guards any route that returns session content where requiresAuth may be true.
 *
 * Flow:
 *   1. Check if session has requiresAuth === true (Firestore lookup)
 *   2. If not required → pass through
 *   3. If required → check in-memory verification store
 *   4. If verified and not expired → pass through
 *   5. Otherwise → 403 PASSCODE_REQUIRED
 *
 * @example
 *   router.get('/sessions/:id/output', requireSessionPasscode(phiService), handler)
 */
export function requireSessionPasscode(phiService: PhiGovernanceService) {
	return async (
		req: { params: Record<string, string> },
		res: { status: (n: number) => { json: (b: unknown) => void } },
		next: () => void,
	) => {
		const sessionId: string = req.params.sessionId ?? req.params.id ?? "";
		if (!sessionId) return next();

		const flags = await phiService.getSessionFlags(sessionId);
		if (!flags.requiresAuth) return next();

		if (!isSessionVerified(sessionId)) {
			res.status(403).json({
				error: "PASSCODE_REQUIRED",
				message:
					"This session contains unblocked PHI. Enter the passcode you created when you authorized this session.",
				sessionId,
			});
			return;
		}

		next();
	};
}
