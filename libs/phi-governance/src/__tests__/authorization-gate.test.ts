import { describe, expect, it } from "vitest";
import { isPhiAuthorized } from "../authorization-gate";

describe("isPhiAuthorized", () => {
	it.each(["admin", "owner", "phi_reviewer"])(
		"grants access to role: %s",
		(role) => {
			expect(isPhiAuthorized({ userId: "u1", role, tenantId: "t1" })).toBe(
				true,
			);
		},
	);

	it.each(["viewer", "analyst", "guest", "support"])(
		"denies access to role: %s",
		(role) => {
			expect(isPhiAuthorized({ userId: "u1", role, tenantId: "t1" })).toBe(
				false,
			);
		},
	);
});
