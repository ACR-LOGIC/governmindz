import { afterEach, describe, expect, it, vi } from "vitest";
import {
	isSessionVerified,
	markSessionVerified,
	revokeSessionVerification,
} from "../second-factor-guard";

describe("second-factor-guard", () => {
	afterEach(() => {
		revokeSessionVerification("sess-test");
	});

	it("returns false before any verification", () => {
		expect(isSessionVerified("sess-test")).toBe(false);
	});

	it("returns true after marking verified", () => {
		markSessionVerified("sess-test", "user-1");
		expect(isSessionVerified("sess-test")).toBe(true);
	});

	it("returns false after revocation", () => {
		markSessionVerified("sess-test", "user-1");
		revokeSessionVerification("sess-test");
		expect(isSessionVerified("sess-test")).toBe(false);
	});

	it("returns false after timeout expires", () => {
		vi.useFakeTimers();
		markSessionVerified("sess-test", "user-1", 0);
		vi.advanceTimersByTime(1);
		expect(isSessionVerified("sess-test")).toBe(false);
		vi.useRealTimers();
	});
});
