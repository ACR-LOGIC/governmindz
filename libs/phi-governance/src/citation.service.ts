import type { Firestore } from "firebase-admin/firestore";
import type { AuditLogService } from "./audit-log.service";
import type {
	AiReasoningChain,
	AiToolCall,
	CitationRecord,
	CitationSource,
	CitationSourceType,
	CitationVisibilityPreference,
} from "./types";

const CITATIONS_COLLECTION = "ai_citations";
const PREFS_COLLECTION = "citation_preferences";

/**
 * CitationService
 *
 * Builds and persists a CitationRecord for EVERY AI output, regardless of
 * whether the user has chosen to display citations or not.
 *
 * Citation visibility is a per-session display preference (stored in
 * citation_preferences/{sessionId}). It controls whether the CitationPanel
 * is expanded or collapsed in the UI. The underlying CitationRecord is
 * always written and always available to admins.
 *
 * Source type coverage:
 *   phi_file           — encrypted PHI files accessed during this output
 *   uploaded_document  — non-PHI uploaded files referenced
 *   rag_chunk          — vector store retrieval results
 *   web_reference      — URLs the model referenced
 *   reasoning_step     — the model's own reasoning steps
 *   model_knowledge    — parametric knowledge (no retrievable source)
 *   tool_call          — named tool outputs
 *   prior_turn         — earlier messages in the conversation used as context
 */
export class CitationService {
	constructor(
		private readonly db: Firestore,
		private readonly auditLog: AuditLogService,
	) {}

	// ─── Build & persist ──────────────────────────────────────────────────────

	/**
	 * Build a CitationRecord from a completed AI output and persist it.
	 * Call this immediately after logAiOutput() in your orchestration layer.
	 * Returns the citationId.
	 */
	async buildAndPersist(params: {
		tenantId: string;
		sessionId: string;
		userId: string;
		messageId: string;
		auditLogId: string;
		model: string;
		reasoningChain: AiReasoningChain;
		/** PHI file IDs accessed during this output */
		phiFileIds: Array<{ fileId: string; fileName: string }>;
		/** Non-PHI uploaded document references */
		uploadedDocRefs: Array<{
			docId: string;
			docName: string;
			excerpt?: string;
		}>;
		/** RAG chunks retrieved */
		ragChunks: Array<{
			chunkId: string;
			sourceLabel: string;
			excerpt: string;
			score: number;
		}>;
		/** Web URLs referenced */
		webRefs: Array<{ url: string; title: string; excerpt?: string }>;
		/** Prior turn message IDs used as context */
		priorTurnIds: Array<{
			messageId: string;
			role: "user" | "assistant";
			summary: string;
		}>;
		containsPhi: boolean;
	}): Promise<string> {
		const sources: CitationSource[] = [];
		let idx = 1;

		// PHI files — humanAccessible always false
		for (const f of params.phiFileIds) {
			sources.push(
				this._source(
					idx++,
					"phi_file",
					`📄 ${f.fileName} (PHI Protected)`,
					{
						fileId: f.fileId,
						fileName: f.fileName,
						note: "Encrypted PHI file — content restricted to AI models only",
					},
					false,
				),
			);
		}

		// Uploaded documents (non-PHI)
		for (const d of params.uploadedDocRefs) {
			sources.push(
				this._source(
					idx++,
					"uploaded_document",
					`📎 ${d.docName}`,
					{
						docId: d.docId,
						docName: d.docName,
						...(d.excerpt ? { excerpt: d.excerpt } : {}),
					},
					true,
				),
			);
		}

		// RAG chunks
		for (const c of params.ragChunks) {
			sources.push(
				this._source(
					idx++,
					"rag_chunk",
					`🔍 ${c.sourceLabel}`,
					{
						chunkId: c.chunkId,
						sourceLabel: c.sourceLabel,
						excerpt: c.excerpt,
						relevanceScore: c.score,
					},
					true,
				),
			);
		}

		// Web references
		for (const w of params.webRefs) {
			sources.push(
				this._source(
					idx++,
					"web_reference",
					`🌐 ${w.title}`,
					{
						url: w.url,
						title: w.title,
						...(w.excerpt ? { excerpt: w.excerpt } : {}),
					},
					true,
				),
			);
		}

		// Tool calls from the reasoning chain
		for (const t of params.reasoningChain.toolCalls) {
			sources.push(this._sourceFromToolCall(idx++, t));
		}

		// Prior conversation turns
		for (const p of params.priorTurnIds) {
			sources.push(
				this._source(
					idx++,
					"prior_turn",
					`💬 Prior ${p.role === "user" ? "user message" : "AI response"}`,
					{
						messageId: p.messageId,
						role: p.role,
						summary: p.summary,
					},
					false,
				),
			);
		}

		// Reasoning steps — one citation source per step
		for (const step of params.reasoningChain.steps) {
			sources.push(
				this._source(
					idx++,
					"reasoning_step",
					`🧠 Reasoning step ${step.stepIndex + 1}: ${step.description}`,
					{
						stepIndex: step.stepIndex,
						description: step.description,
						intermediateConclusion: step.intermediateConclusion,
					},
					false,
				),
			);
		}

		// Model knowledge fallback — always present if no other sources exist
		if (sources.length === 0 || this._hasOnlyReasoningSteps(sources)) {
			sources.push(
				this._source(
					idx++,
					"model_knowledge",
					`🤖 ${params.model} model knowledge`,
					{
						model: params.model,
						note: "Generated from model parametric knowledge — no external source retrieved",
					},
					false,
				),
			);
		}

		const reasoningSummary = params.reasoningChain.steps.map(
			(s) =>
				`Step ${s.stepIndex + 1}: ${s.description}${
					s.intermediateConclusion ? ` → ${s.intermediateConclusion}` : ""
				}`,
		);

		const record: Omit<CitationRecord, "citationId"> = {
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			messageId: params.messageId,
			auditLogId: params.auditLogId,
			model: params.model,
			createdAt: new Date().toISOString(),
			sources,
			reasoningSummary,
			containsPhi: params.containsPhi,
		};

		const ref = await this.db.collection(CITATIONS_COLLECTION).add(record);

		// Log the citation generation event to the audit trail
		await this.auditLog.log({
			tenantId: params.tenantId,
			sessionId: params.sessionId,
			userId: params.userId,
			eventType: "CITATION_GENERATED",
			metadata: {
				citationId: ref.id,
				messageId: params.messageId,
				sourceCount: sources.length,
				containsPhi: params.containsPhi,
			},
			ipAddress: null,
			userAgent: null,
		});

		return ref.id;
	}

	// ─── Retrieval ────────────────────────────────────────────────────────────

	/** Get a citation record by ID */
	async getCitation(citationId: string): Promise<CitationRecord | null> {
		const snap = await this.db
			.collection(CITATIONS_COLLECTION)
			.doc(citationId)
			.get();
		if (!snap.exists) return null;
		return {
			citationId: snap.id,
			...(snap.data() as Omit<CitationRecord, "citationId">),
		};
	}

	/** Get the citation for a specific message */
	async getCitationForMessage(
		tenantId: string,
		sessionId: string,
		messageId: string,
	): Promise<CitationRecord | null> {
		const snap = await this.db
			.collection(CITATIONS_COLLECTION)
			.where("tenantId", "==", tenantId)
			.where("sessionId", "==", sessionId)
			.where("messageId", "==", messageId)
			.limit(1)
			.get();
		if (snap.empty) return null;
		const doc = snap.docs[0];
		return {
			citationId: doc.id,
			...(doc.data() as Omit<CitationRecord, "citationId">),
		};
	}

	/** Get all citations for a session, newest first */
	async getSessionCitations(
		tenantId: string,
		sessionId: string,
		limit = 100,
	): Promise<CitationRecord[]> {
		const snap = await this.db
			.collection(CITATIONS_COLLECTION)
			.where("tenantId", "==", tenantId)
			.where("sessionId", "==", sessionId)
			.orderBy("createdAt", "desc")
			.limit(limit)
			.get();
		return snap.docs.map((doc) => ({
			citationId: doc.id,
			...(doc.data() as Omit<CitationRecord, "citationId">),
		}));
	}

	// ─── Visibility preference ────────────────────────────────────────────────

	/**
	 * Get the user's citation visibility preference for a session.
	 * Defaults to visible (true) if no preference has been set.
	 */
	async getVisibilityPreference(
		sessionId: string,
		userId: string,
	): Promise<CitationVisibilityPreference> {
		const snap = await this.db
			.collection(PREFS_COLLECTION)
			.doc(sessionId)
			.get();
		if (!snap.exists) {
			return {
				sessionId,
				userId,
				citationsVisible: true, // default: visible
				updatedAt: new Date().toISOString(),
			};
		}
		return snap.data() as CitationVisibilityPreference;
	}

	/**
	 * Set the user's citation visibility preference.
	 * This is a display preference only — it does NOT affect whether
	 * citations are generated or stored.
	 */
	async setVisibilityPreference(
		sessionId: string,
		userId: string,
		visible: boolean,
	): Promise<void> {
		const pref: CitationVisibilityPreference = {
			sessionId,
			userId,
			citationsVisible: visible,
			updatedAt: new Date().toISOString(),
		};
		await this.db.collection(PREFS_COLLECTION).doc(sessionId).set(pref);
	}

	// ─── Internal helpers ─────────────────────────────────────────────────────

	private _source(
		index: number,
		sourceType: CitationSourceType,
		label: string,
		detail: Record<string, unknown>,
		humanAccessible: boolean,
		outputSpans: Array<{ start: number; end: number }> | null = null,
	): CitationSource {
		return { index, sourceType, label, detail, humanAccessible, outputSpans };
	}

	private _sourceFromToolCall(
		index: number,
		toolCall: AiToolCall,
	): CitationSource {
		return this._source(
			index,
			"tool_call",
			`🔧 Tool: ${toolCall.toolName}`,
			{
				toolName: toolCall.toolName,
				input: toolCall.input,
				outputSummary: toolCall.outputSummary,
				calledAt: toolCall.calledAt,
			},
			false,
		);
	}

	private _hasOnlyReasoningSteps(sources: CitationSource[]): boolean {
		return sources.every((s) => s.sourceType === "reasoning_step");
	}
}
