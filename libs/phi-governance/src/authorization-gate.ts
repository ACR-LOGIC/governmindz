import type { AuthorizationContext } from "./types";
import { PHI_AUTHORIZED_ROLES } from "./types";

/**
 * Returns true if the user's role grants them PHI decision authority.
 * This is the first gate — unauthorized users never see the opt-out UI.
 */
export function isPhiAuthorized(ctx: AuthorizationContext): boolean {
	return (PHI_AUTHORIZED_ROLES as readonly string[]).includes(ctx.role);
}
