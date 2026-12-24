/**
 * CitationPanel — React component
 *
 * Renders the citation page for a single AI output.
 *
 * Visibility behavior:
 *   - When citationsVisible === true: panel renders expanded
 *   - When citationsVisible === false: panel renders as a collapsed toggle
 *   - In BOTH cases the citation data is present in the DOM (for accessibility
 *     and admin tooling) — just visually hidden when collapsed
 *   - The toggle calls onToggleVisibility which persists the preference
 *     to citation_preferences/{sessionId} via CitationService
 *
 * PHI file sources:
 *   - Rendered with a lock icon and "PHI Protected" badge
 *   - No link, no download, no preview
 *   - Tooltip: "This file is encrypted and accessible to AI models only"
 *
 * All other sources:
 *   - Grouped by sourceType
 *   - Excerpt shown if available
 *   - Relevance score shown for RAG chunks
 *   - Reasoning steps shown in order with intermediate conclusions
 */
import type React from "react";
import { useState } from "react";
import type {
	CitationRecord,
	CitationSource,
	CitationSourceType,
} from "./types";

export interface CitationPanelProps {
	citation: CitationRecord;
	citationsVisible: boolean;
	onToggleVisibility: (visible: boolean) => void;
}

const SOURCE_TYPE_LABELS: Record<CitationSourceType, string> = {
	phi_file: "PHI Files",
	uploaded_document: "Uploaded Documents",
	rag_chunk: "Knowledge Base",
	web_reference: "Web References",
	reasoning_step: "AI Reasoning Path",
	model_knowledge: "Model Knowledge",
	tool_call: "Tool Calls",
	prior_turn: "Conversation Context",
};

const SOURCE_TYPE_ORDER: CitationSourceType[] = [
	"phi_file",
	"uploaded_document",
	"rag_chunk",
	"web_reference",
	"tool_call",
	"prior_turn",
	"reasoning_step",
	"model_knowledge",
];

export const CitationPanel: React.FC<CitationPanelProps> = ({
	citation,
	citationsVisible,
	onToggleVisibility,
}) => {
	const [expandedGroups, setExpandedGroups] = useState<Set<CitationSourceType>>(
		new Set(SOURCE_TYPE_ORDER),
	);

	const toggleGroup = (type: CitationSourceType) => {
		setExpandedGroups((prev) => {
			const next = new Set(prev);
			next.has(type) ? next.delete(type) : next.add(type);
			return next;
		});
	};

	// Group sources by type, preserving defined order
	const grouped = SOURCE_TYPE_ORDER.reduce<
		Map<CitationSourceType, CitationSource[]>
	>((map, type) => {
		const items = citation.sources.filter((s) => s.sourceType === type);
		if (items.length > 0) map.set(type, items);
		return map;
	}, new Map());

	return (
		<div
			className="citation-panel"
			data-phi={citation.containsPhi ? "true" : "false"}
		>
			{/* ── Header with toggle ─────────────────────────────────────────── */}
			<div className="citation-panel__header">
				<button
					type="button"
					className="citation-panel__toggle"
					onClick={() => onToggleVisibility(!citationsVisible)}
					aria-expanded={citationsVisible}
					aria-controls="citation-panel-body"
				>
					<span className="citation-panel__toggle-icon" aria-hidden="true">
						{citationsVisible ? "▾" : "▸"}
					</span>
					<span className="citation-panel__title">
						Citations ({citation.sources.length})
					</span>
					{citation.containsPhi && (
						<span className="citation-panel__phi-badge">🔒 PHI</span>
					)}
					<span className="citation-panel__model">{citation.model}</span>
				</button>
			</div>

			{/* ── Body — always in DOM, hidden via aria-hidden + CSS when collapsed */}
			<div
				id="citation-panel-body"
				className={`citation-panel__body${
					citationsVisible ? "" : " citation-panel__body--hidden"
				}`}
				aria-hidden={!citationsVisible}
			>
				{[...grouped.entries()].map(([type, sources]) => (
					<div key={type} className="citation-group">
						{/* Group header */}
						<button
							type="button"
							className="citation-group__header"
							onClick={() => toggleGroup(type)}
							aria-expanded={expandedGroups.has(type)}
						>
							<span aria-hidden="true">
								{expandedGroups.has(type) ? "▾" : "▸"}
							</span>
							<span className="citation-group__label">
								{SOURCE_TYPE_LABELS[type]}
							</span>
							<span className="citation-group__count">({sources.length})</span>
						</button>

						{expandedGroups.has(type) && (
							<ul className="citation-group__list">
								{sources.map((source) => (
									<li key={source.index} className="citation-source">
										<CitationSourceItem source={source} />
									</li>
								))}
							</ul>
						)}
					</div>
				))}

				{/* Reasoning summary footer */}
				{citation.reasoningSummary.length > 0 && (
					<details className="citation-reasoning">
						<summary>
							View full AI reasoning path ({citation.reasoningSummary.length}{" "}
							steps)
						</summary>
						<ol className="citation-reasoning__steps">
							{citation.reasoningSummary.map((step, i) => (
								<li key={i} className="citation-reasoning__step">
									{step}
								</li>
							))}
						</ol>
					</details>
				)}
			</div>
		</div>
	);
};

// ─── Individual source item ────────────────────────────────────────────────

const CitationSourceItem: React.FC<{ source: CitationSource }> = ({
	source,
}) => {
	const isPhiFile = source.sourceType === "phi_file";
	const isReasoningStep = source.sourceType === "reasoning_step";

	return (
		<div
			className={`citation-source__item${
				isPhiFile ? " citation-source__item--phi" : ""
			}`}
		>
			{/* Index badge */}
			<span className="citation-source__index">[{source.index}]</span>

			{/* Label */}
			{isPhiFile ? (
				<span
					className="citation-source__label citation-source__label--protected"
					title="This file is encrypted and accessible to AI models only"
				>
					🔒 {source.label}
					<span className="citation-source__phi-badge">
						PHI Protected — AI access only
					</span>
				</span>
			) : source.humanAccessible && source.detail.url ? (
				<a
					className="citation-source__label citation-source__label--link"
					href={source.detail.url as string}
					target="_blank"
					rel="noopener noreferrer"
				>
					{source.label}
				</a>
			) : (
				<span className="citation-source__label">{source.label}</span>
			)}

			{/* Excerpt / detail */}
			{source.detail.excerpt && (
				<blockquote className="citation-source__excerpt">
					{source.detail.excerpt as string}
				</blockquote>
			)}

			{/* RAG relevance score */}
			{source.sourceType === "rag_chunk" &&
				source.detail.relevanceScore != null && (
					<span className="citation-source__score">
						Relevance:{" "}
						{((source.detail.relevanceScore as number) * 100).toFixed(0)}%
					</span>
				)}

			{/* Reasoning step intermediate conclusion */}
			{isReasoningStep && source.detail.intermediateConclusion && (
				<p className="citation-source__conclusion">
					→ {source.detail.intermediateConclusion as string}
				</p>
			)}

			{/* Tool call output summary */}
			{source.sourceType === "tool_call" && (
				<p className="citation-source__tool-summary">
					{source.detail.outputSummary as string}
				</p>
			)}
		</div>
	);
};

/**
 * useCitationVisibility — React hook
 *
 * Reads/writes the citation visibility preference for a session.
 * Defaults to visible (true) on first render.
 *
 * @example
 *   const { visible, toggle } = useCitationVisibility(sessionId, userId, citationService);
 */
export function useCitationVisibility(
	_sessionId: string,
	_userId: string,
	initialVisible = true,
	onToggle?: (visible: boolean) => Promise<void>,
): { visible: boolean; toggle: () => void } {
	const [visible, setVisible] = useState(initialVisible);

	const toggle = () => {
		const next = !visible;
		setVisible(next);
		onToggle?.(next);
	};

	return { visible, toggle };
}
