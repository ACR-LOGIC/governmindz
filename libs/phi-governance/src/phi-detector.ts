import type { PhiCategory, PhiDetectionResult, PhiSpan } from "./types";

/**
 * Regex patterns for common PHI categories.
 * These are intentionally conservative — false-positive rate is preferred
 * over false-negative rate for a healthcare context.
 */
const PHI_PATTERNS: Array<{ category: PhiCategory; pattern: RegExp }> = [
	// SSN: 123-45-6789 or 123456789
	{ category: "SSN", pattern: /\b(?:\d{3}-\d{2}-\d{4}|\d{9})\b/g },
	// Date of birth — common US formats
	{
		category: "DOB",
		pattern:
			/\b(?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])[/-](?:19|20)\d{2}\b/g,
	},
	// Medical Record Number: MRN followed by digits
	{ category: "MRN", pattern: /\bMRN[:\s#]*[A-Z0-9]{5,12}\b/gi },
	// US phone numbers
	{
		category: "PHONE",
		pattern:
			/\b(?:\+?1[-.\s]?)?\(?([2-9]\d{2})\)?[-.\s]?([2-9]\d{2})[-.\s]?(\d{4})\b/g,
	},
	// Email
	{
		category: "EMAIL",
		pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z]{2,}\b/gi,
	},
	// Insurance / member ID — common prefixes
	{
		category: "INSURANCE_ID",
		pattern: /\b(?:INS|MEM|POL|GRP)[:\s#]*[A-Z0-9]{6,15}\b/gi,
	},
	// Address: numbered street
	{
		category: "ADDRESS",
		pattern:
			/\b\d{1,5}\s+[A-Za-z0-9\s]{3,30}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct)\b/gi,
	},
];

/**
 * Simple name-plus-diagnosis heuristic.
 * Detects patterns like "Patient John Smith, diagnosed with" or
 * "John Smith (DOB ..." adjacent to a clinical keyword.
 */
const NAME_DIAGNOSIS_PATTERN =
	/\b(?:patient|pt\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})(?:[,\s]+(?:diagnosed with|dx:|hx:|history of|presenting with))/gi;

function buildRedactedText(text: string, spans: PhiSpan[]): string {
	// Sort by start descending so we can splice without offset drift
	const sorted = [...spans].sort((a, b) => b.start - a.start);
	let result = text;
	for (const span of sorted) {
		result =
			result.slice(0, span.start) +
			`[PHI:${span.category}]` +
			result.slice(span.end);
	}
	return result;
}

/**
 * Scan `text` for PHI spans using pattern matching.
 * Returns flagged spans + a redacted copy of the text.
 *
 * NOTE: For production use, augment with a medical NER model
 * (e.g. AWS Comprehend Medical, Google Healthcare NLP API, or a
 * locally-hosted model via the existing AI orchestration layer).
 */
export function detectPhi(text: string): PhiDetectionResult {
	const spans: PhiSpan[] = [];

	for (const { category, pattern } of PHI_PATTERNS) {
		// Reset stateful regex
		pattern.lastIndex = 0;
		let match = pattern.exec(text);
		while (match !== null) {
			spans.push({
				start: match.index,
				end: match.index + match[0].length,
				category,
				text: match[0],
				confidence: 0.9,
			});
			match = pattern.exec(text);
		}
	}

	// Name + diagnosis heuristic
	NAME_DIAGNOSIS_PATTERN.lastIndex = 0;
	let match = NAME_DIAGNOSIS_PATTERN.exec(text);
	while (match !== null) {
		spans.push({
			start: match.index,
			end: match.index + match[0].length,
			category: "NAME_WITH_DIAGNOSIS",
			text: match[0],
			confidence: 0.75,
		});
		match = NAME_DIAGNOSIS_PATTERN.exec(text);
	}

	// De-duplicate overlapping spans (keep highest confidence)
	const deduped = deduplicateSpans(spans);

	return {
		hasPhi: deduped.length > 0,
		spans: deduped,
		redactedText: buildRedactedText(text, deduped),
	};
}

function deduplicateSpans(spans: PhiSpan[]): PhiSpan[] {
	if (spans.length === 0) return [];
	const sorted = [...spans].sort(
		(a, b) => a.start - b.start || b.confidence - a.confidence,
	);
	const result: PhiSpan[] = [sorted[0]];
	for (let i = 1; i < sorted.length; i++) {
		const prev = result[result.length - 1];
		const curr = sorted[i];
		// Skip if fully overlapping
		if (curr.start < prev.end) continue;
		result.push(curr);
	}
	return result;
}
