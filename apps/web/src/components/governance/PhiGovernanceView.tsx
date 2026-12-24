import React, { useMemo, useState } from "react";
import {
	ShieldAlert,
	ShieldCheck,
	Eye,
	EyeOff,
	FileWarning,
	Copy,
	Check,
	Lock,
} from "lucide-react";
import { detectPhi } from "@governmindz/phi-governance/phi-detector";
import type { PhiCategory } from "@governmindz/phi-governance/types";
import { fetchPhiAuditLog, scanPhiServer } from "../../services/api";

const SAMPLE_TEXT =
	"Patient John Smith, diagnosed with hypertension. DOB: 04/12/1982, MRN: AB123456, SSN: 123-45-6789. Contact: (555) 234-5678 or john.smith@example.com. Policy POL99887766. Lives at 742 Evergreen Terrace Street.";

const CATEGORY_COLORS: Record<PhiCategory | string, string> = {
	SSN: "bg-red-500/15 text-red-300 border-red-500/30",
	DOB: "bg-amber-500/15 text-amber-300 border-amber-500/30",
	MRN: "bg-purple-500/15 text-purple-300 border-purple-500/30",
	PHONE: "bg-blue-500/15 text-blue-300 border-blue-500/30",
	EMAIL: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
	INSURANCE_ID: "bg-pink-500/15 text-pink-300 border-pink-500/30",
	ADDRESS: "bg-orange-500/15 text-orange-300 border-orange-500/30",
	NAME_WITH_DIAGNOSIS: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export const PhiGovernanceView: React.FC = () => {
	const [input, setInput] = useState<string>(SAMPLE_TEXT);
	const [showRedacted, setShowRedacted] = useState<boolean>(true);
	const [copied, setCopied] = useState<boolean>(false);
	const [auditCount, setAuditCount] = useState<number>(0);
	const [loggingAudit, setLoggingAudit] = useState<boolean>(false);
	const [auditNotice, setAuditNotice] = useState<{ kind: "ok" | "warn"; text: string } | null>(null);

	const result = useMemo(() => detectPhi(input), [input]);

	React.useEffect(() => {
		let cancelled = false;
		fetchPhiAuditLog()
			.then((data) => {
				if (!cancelled) setAuditCount(data.entries?.length ?? 0);
			})
			.catch(() => {
				// offline preview
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const handleLogAudit = async () => {
		setLoggingAudit(true);
		setAuditNotice(null);
		try {
			await scanPhiServer(input);
			const log = await fetchPhiAuditLog();
			setAuditCount(log.entries?.length ?? 0);
			setAuditNotice({ kind: "ok", text: "Audit scan logged to server." });
		} catch {
			setAuditNotice({ kind: "warn", text: "Offline preview — server audit endpoint unreachable." });
		} finally {
			setLoggingAudit(false);
		}
	};

	const categoryCounts = useMemo(() => {
		const counts: Record<string, number> = {};
		for (const span of result.spans) {
			counts[span.category] = (counts[span.category] ?? 0) + 1;
		}
		return Object.entries(counts).sort((a, b) => b[1] - a[1]);
	}, [result.spans]);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(result.redactedText);
			setCopied(true);
			setTimeout(() => setCopied(false), 1800);
		} catch {
			// clipboard unavailable
		}
	};

	return (
		<div className="h-full overflow-y-auto bg-[#070a13] text-slate-100 p-6">
			<div className="max-w-7xl mx-auto space-y-6">
				<div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#1e2842] pb-5">
					<div>
						<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-400">
							<Lock className="w-4 h-4" />
							<span>GovernMindz Compliance &amp; DLP</span>
						</div>
						<h1 className="text-2xl font-bold mt-1">PHI Governance &amp; Redaction Scanner</h1>
						<p className="text-sm text-slate-400 mt-1">
							Live client-side detection powered by <code className="text-rose-300">@governmindz/phi-governance</code>.
							Scan prompts, evidence, or transcripts before dispatching to models.
						</p>
					</div>
					<div
						className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${
							result.hasPhi
								? "bg-red-500/10 border-red-500/30 text-red-300"
								: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
						}`}
					>
						{result.hasPhi ? (
							<>
								<ShieldAlert className="w-4 h-4" />
								<span>{result.spans.length} PHI/PII spans detected</span>
							</>
						) : (
							<>
								<ShieldCheck className="w-4 h-4" />
								<span>Clean — no PHI detected</span>
							</>
						)}
					</div>
				</div>

				{/* KPI Strip */}
				<div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="text-[11px] uppercase tracking-wider text-slate-400">Status</div>
						<div className={`text-lg font-bold mt-1 ${result.hasPhi ? "text-red-400" : "text-emerald-400"}`}>
							{result.hasPhi ? "Flagged" : "Clear"}
						</div>
					</div>
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="text-[11px] uppercase tracking-wider text-slate-400">Total Spans</div>
						<div className="text-lg font-bold mt-1 text-slate-100">{result.spans.length}</div>
					</div>
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="text-[11px] uppercase tracking-wider text-slate-400">Categories Hit</div>
						<div className="text-lg font-bold mt-1 text-amber-300">{categoryCounts.length}</div>
					</div>
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="text-[11px] uppercase tracking-wider text-slate-400">Input Length</div>
						<div className="text-lg font-bold mt-1 text-teal-300">{input.length} chars</div>
					</div>
				</div>

				{/* Split Scanner */}
				<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4 flex flex-col">
						<div className="flex items-center justify-between mb-3">
							<h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Source Text</h3>
							<button
								type="button"
								onClick={() => setInput(SAMPLE_TEXT)}
								className="text-[11px] text-teal-400 hover:text-teal-300"
							>
								Load sample
							</button>
						</div>
						<textarea
							value={input}
							onChange={(e) => setInput(e.target.value)}
							rows={9}
							placeholder="Paste text to scan for SSN, DOB, MRN, phone, email, insurance ID, address..."
							className="w-full flex-1 rounded-xl bg-[#070a13] border border-[#1e2842] p-3 text-sm text-slate-200 font-mono focus:outline-none focus:border-teal-500 resize-none"
						/>
					</div>

					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4 flex flex-col">
						<div className="flex items-center justify-between mb-3">
							<h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
								{showRedacted ? "Redacted Preview" : "Raw Preview"}
							</h3>
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() => setShowRedacted((v) => !v)}
									className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-[#12182b] border border-[#1e2842] text-slate-300 hover:text-white"
								>
									{showRedacted ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
									{showRedacted ? "Show Raw" : "Show Redacted"}
								</button>
								<button
									type="button"
									onClick={handleLogAudit}
									disabled={loggingAudit}
									className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
								>
									<Lock className="w-3.5 h-3.5" />
									{loggingAudit ? "Logging…" : `Log Audit (${auditCount})`}
								</button>
								<button
									type="button"
									onClick={handleCopy}
									className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-teal-500/15 border border-teal-500/30 text-teal-300 hover:bg-teal-500/25"
								>
									{copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
									{copied ? "Copied" : "Copy Safe"}
								</button>
							</div>
						</div>
						<pre className="flex-1 rounded-xl bg-[#070a13] border border-[#1e2842] p-3 text-sm text-slate-200 font-mono whitespace-pre-wrap overflow-y-auto">
							{showRedacted ? result.redactedText : input}
						</pre>
						{auditNotice && (
							<div
								className={`mt-2 text-[11px] px-2.5 py-1.5 rounded-lg border ${
									auditNotice.kind === "ok"
										? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
										: "bg-amber-500/10 border-amber-500/30 text-amber-300"
								}`}
							>
								{auditNotice.text}
							</div>
						)}
					</div>
				</div>

				{/* Findings Table */}
				<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
					<div className="flex items-center justify-between mb-4">
						<h3 className="text-sm font-bold flex items-center gap-2">
							<FileWarning className="w-4 h-4 text-amber-400" />
							Detected Spans
						</h3>
						<div className="flex flex-wrap gap-1.5">
							{categoryCounts.map(([cat, count]) => (
								<span
									key={cat}
									className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${CATEGORY_COLORS[cat] ?? "bg-slate-800 text-slate-300 border-slate-700"}`}
								>
									{cat}: {count}
								</span>
							))}
						</div>
					</div>
					{result.spans.length === 0 ? (
						<p className="text-xs text-slate-400 py-4 text-center">No sensitive entities matched.</p>
					) : (
						<div className="overflow-x-auto">
							<table className="w-full text-left text-xs">
								<thead>
									<tr className="border-b border-[#1e2842] text-slate-400">
										<th className="py-2 pr-4">Category</th>
										<th className="py-2 pr-4">Matched Value</th>
										<th className="py-2 pr-4">Range</th>
										<th className="py-2">Confidence</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-[#1e2842]/60">
									{result.spans.map((span, idx) => (
										<tr key={`${span.category}-${span.start}-${idx}`}>
											<td className="py-2 pr-4">
												<span
													className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${CATEGORY_COLORS[span.category] ?? "bg-slate-800 text-slate-300 border-slate-700"}`}
												>
													{span.category}
												</span>
											</td>
											<td className="py-2 pr-4 font-mono text-slate-200">{showRedacted ? `•••• (${span.text.length} chars)` : span.text}</td>
											<td className="py-2 pr-4 font-mono text-slate-400">
												{span.start}–{span.end}
											</td>
											<td className="py-2 font-mono text-emerald-300">{Math.round(span.confidence * 100)}%</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</div>
			</div>
		</div>
	);
};

export default PhiGovernanceView;
