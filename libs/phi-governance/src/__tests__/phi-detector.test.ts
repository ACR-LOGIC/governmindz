import { describe, expect, it } from "vitest";
import { detectPhi } from "../phi-detector";

describe("detectPhi", () => {
	it("detects SSN", () => {
		const result = detectPhi("Patient SSN is 123-45-6789.");
		expect(result.hasPhi).toBe(true);
		expect(result.spans.some((s) => s.category === "SSN")).toBe(true);
	});

	it("detects DOB", () => {
		const result = detectPhi("DOB: 03/15/1985");
		expect(result.hasPhi).toBe(true);
		expect(result.spans.some((s) => s.category === "DOB")).toBe(true);
	});

	it("detects email", () => {
		const result = detectPhi("Contact: john.doe@example.com");
		expect(result.hasPhi).toBe(true);
		expect(result.spans.some((s) => s.category === "EMAIL")).toBe(true);
	});

	it("returns redacted text", () => {
		const result = detectPhi("SSN: 123-45-6789");
		expect(result.redactedText).toContain("[PHI:SSN]");
		expect(result.redactedText).not.toContain("123-45-6789");
	});

	it("returns empty spans for clean text", () => {
		const result = detectPhi("The patient presented with chest pain.");
		expect(result.hasPhi).toBe(false);
		expect(result.spans).toHaveLength(0);
	});

	it("deduplicates overlapping spans", () => {
		// Construct a string that could match multiple patterns in the same region
		const text = "Call 555-867-5309 for more info.";
		const result = detectPhi(text);
		// Verify no two spans overlap
		for (let i = 0; i < result.spans.length - 1; i++) {
			expect(result.spans[i].end).toBeLessThanOrEqual(
				result.spans[i + 1].start,
			);
		}
	});
});
