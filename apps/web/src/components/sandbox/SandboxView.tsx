import React, { useEffect, useState } from "react";
import {
	Terminal,
	Play,
	CheckCircle2,
	Clock,
	Users,
	ShieldAlert,
	ThumbsUp,
	ThumbsDown,
	Activity,
} from "lucide-react";
import { fetchSandboxSession, sendSandboxAction } from "../../services/api";

const PHASES = [
	{ id: "intake", label: "Intake", desc: "Scope & policy gate" },
	{ id: "deliberate", label: "Deliberation", desc: "Multi-agent rounds" },
	{ id: "challenge", label: "Challenge", desc: "Rival red-team" },
	{ id: "vote", label: "Consensus Vote", desc: "Weighted quorum" },
	{ id: "approve", label: "Human Gate", desc: "Approval & export" },
] as const;

const PARTICIPANTS = [
	{ name: "Synthesizer", role: "Chair", vote: "approve", confidence: 95 },
	{ name: "Fact Checker", role: "Verifier", vote: "approve", confidence: 93 },
	{ name: "Cloud Architect", role: "Design", vote: "approve", confidence: 89 },
	{ name: "Rival Challenger", role: "Red Team", vote: "conditional", confidence: 78 },
];

const INITIAL_LOGS = [
	"[sandbox] Session initialized (policy: zero-trust, dlp: enabled)",
	"[phase:intake] Prompt scanned — 0 PHI/PII spans flagged",
	"[phase:deliberate] Round 1 started across 4 specialist seats",
	"[phase:challenge] Rival Challenger flagged rollback latency risk",
	"[phase:vote] Quorum reached (3 approve, 1 conditional)",
];

export const SandboxView: React.FC = () => {
	const [activePhase, setActivePhase] = useState<string>("vote");
	const [logs, setLogs] = useState<string[]>(INITIAL_LOGS);
	const [decision, setDecision] = useState<"pending" | "approved" | "rejected">("pending");
	const [isLive, setIsLive] = useState<boolean>(false);
	const [busy, setBusy] = useState<boolean>(false);

	useEffect(() => {
		let cancelled = false;
		fetchSandboxSession()
			.then((state) => {
				if (cancelled) return;
				setActivePhase(state.activePhase);
				setDecision(state.decision);
				setLogs(state.logs);
				setIsLive(true);
			})
			.catch(() => {
				// fallback to local initial state when backend is offline
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const appendLog = (msg: string) => {
		setLogs((prev) => [...prev, msg]);
	};

	const handleRunPhase = (phaseId: string, label: string) => {
		if (busy) return;
		setBusy(true);
		setActivePhase(phaseId);
		sendSandboxAction({ action: "phase", phase: phaseId })
			.then((s) => {
				setLogs(s.logs);
				setIsLive(true);
			})
			.catch(() => {
				setIsLive(false);
				appendLog(`[phase:${phaseId}] Switched workspace to ${label} (local)`);
			})
			.finally(() => setBusy(false));
	};

	const handleDecision = (next: "approved" | "rejected") => {
		if (busy) return;
		setBusy(true);
		setDecision(next);
		setActivePhase("approve");
		sendSandboxAction({ action: "decision", decision: next })
			.then((s) => {
				setLogs(s.logs);
				setIsLive(true);
			})
			.catch(() => {
				setIsLive(false);
				appendLog(`[human-gate] Proposal ${next.toUpperCase()} by operator (local)`);
			})
			.finally(() => setBusy(false));
	};

	const handleSimulate = () => {
		if (busy) return;
		setBusy(true);
		sendSandboxAction({ action: "simulate" })
			.then((s) => {
				setLogs(s.logs);
				setIsLive(true);
			})
			.catch(() => {
				setIsLive(false);
				appendLog(`[sim] Consensus check executed at ${new Date().toLocaleTimeString()} — OK (local)`);
			})
			.finally(() => setBusy(false));
	};

	const handleReset = () => {
		if (busy) return;
		setBusy(true);
		setDecision("pending");
		setActivePhase("intake");
		sendSandboxAction({ action: "reset" })
			.then((s) => {
				setLogs(s.logs);
				setIsLive(true);
			})
			.catch(() => {
				setIsLive(false);
				appendLog(`[sandbox] Decision reset by operator (local)`);
			})
			.finally(() => setBusy(false));
	};

	return (
		<div className="h-full overflow-y-auto bg-[#070a13] text-slate-100 p-6">
			<div className="max-w-7xl mx-auto space-y-6">
				<div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#1e2842] pb-5">
					<div>
						<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
							<Terminal className="w-4 h-4" />
							<span>GovernMindz Isolated Sandbox</span>
						</div>
						<h1 className="text-2xl font-bold mt-1">Multi-Agent Sandbox Workspace</h1>
						<p className="text-sm text-slate-400 mt-1">
							Interactive phase rail, participant consensus, human approval gate, and terminal stream. Backed by ported services in{" "}
							<code className="text-amber-300">apps/gateway/ported/services/Sandbox*.ts</code>.
						</p>
					</div>
					<div className="flex items-center gap-2 text-xs px-3 py-2 rounded-xl bg-[#0c1222] border border-[#1e2842]">
						<Activity className={`w-4 h-4 ${isLive ? "text-emerald-400" : "text-amber-400"}`} />
						<span>{isLive ? "Live API synced" : "Local preview"} • Pulse 88.8%</span>
					</div>
				</div>

				{/* Phase Rail */}
				<div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
					{PHASES.map((phase, idx) => {
						const active = phase.id === activePhase;
						const currentIdx = PHASES.findIndex((p) => p.id === activePhase);
						const completed = idx < currentIdx;
						return (
							<button
								key={phase.id}
								type="button"
								disabled={busy}
								onClick={() => handleRunPhase(phase.id, phase.label)}
								className={`text-left rounded-xl p-3 border transition-all ${
									active
										? "bg-amber-500/15 border-amber-500/50 text-amber-200"
										: completed
											? "bg-[#0c1526] border-emerald-500/30 text-emerald-200"
											: "bg-[#0c1222] border-[#1e2842] text-slate-400 hover:border-[#2e3e66]"
								}`}
							>
								<div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold">
									<span>0{idx + 1}</span>
									{completed ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Clock className="w-3.5 h-3.5 opacity-60" />}
								</div>
								<div className="text-xs font-bold mt-1">{phase.label}</div>
								<div className="text-[11px] opacity-75 mt-0.5">{phase.desc}</div>
							</button>
						);
					})}
				</div>

				<div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
					{/* Participants + Voting */}
					<div className="lg:col-span-5 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5 space-y-4">
						<div className="flex items-center justify-between">
							<h3 className="text-sm font-bold flex items-center gap-2">
								<Users className="w-4 h-4 text-teal-400" />
								Sandbox Participants
							</h3>
							<span className="text-[11px] text-slate-400">{PARTICIPANTS.length} active</span>
						</div>

						<div className="space-y-2.5">
							{PARTICIPANTS.map((p) => (
								<div
									key={p.name}
									className="flex items-center justify-between bg-[#12182b] border border-[#1e2842] rounded-xl px-3.5 py-2.5"
								>
									<div>
										<div className="text-xs font-bold text-slate-100">{p.name}</div>
										<div className="text-[11px] text-slate-400">{p.role}</div>
									</div>
									<div className="text-right">
										<div
											className={`text-[10px] font-semibold uppercase ${
												p.vote === "approve" ? "text-emerald-300" : "text-amber-300"
											}`}
										>
											{p.vote}
										</div>
										<div className="text-[11px] font-mono text-slate-400">{p.confidence}%</div>
									</div>
								</div>
							))}
						</div>

						{/* Human Approval Gate */}
						<div className="pt-3 border-t border-[#1e2842] space-y-3">
							<div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
								<ShieldAlert className="w-4 h-4" />
								<span>Human-in-the-Loop Approval Gate</span>
							</div>
							{decision === "pending" ? (
								<div className="flex gap-2">
									<button
										type="button"
										disabled={busy}
										onClick={() => handleDecision("approved")}
										className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold hover:bg-emerald-500/30"
									>
										<ThumbsUp className="w-3.5 h-3.5" />
										Approve Run
									</button>
									<button
										type="button"
										disabled={busy}
										onClick={() => handleDecision("rejected")}
										className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-bold hover:bg-red-500/25"
									>
										<ThumbsDown className="w-3.5 h-3.5" />
										Request Revision
									</button>
								</div>
							) : (
								<div className="flex items-center justify-between gap-2">
									<div
										className={`flex-1 text-xs font-semibold px-3 py-2 rounded-xl border ${
											decision === "approved"
												? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
												: "bg-red-500/10 border-red-500/30 text-red-300"
										}`}
									>
										Decision recorded: {decision.toUpperCase()}
									</div>
									<button
										type="button"
										disabled={busy}
										onClick={handleReset}
										className="text-[11px] px-2.5 py-2 rounded-xl bg-[#12182b] border border-[#1e2842] text-slate-300 hover:text-white"
									>
										Reset
									</button>
								</div>
							)}
						</div>
					</div>

					{/* Terminal Panel */}
					<div className="lg:col-span-7 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5 flex flex-col">
						<div className="flex items-center justify-between mb-3">
							<h3 className="text-sm font-bold flex items-center gap-2">
								<Terminal className="w-4 h-4 text-amber-400" />
								Execution Terminal
							</h3>
							<button
								type="button"
								disabled={busy}
								onClick={handleSimulate}
								className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold hover:bg-amber-500/25 disabled:opacity-50"
							>
								<Play className="w-3 h-3" />
								Simulate Check
							</button>
						</div>
						<div className="flex-1 bg-[#05070e] border border-[#1e2842] rounded-xl p-4 font-mono text-xs text-slate-300 space-y-1.5 overflow-y-auto min-h-[260px]">
							{logs.map((line, i) => (
								<div key={`${i}-${line.slice(0, 12)}`} className="leading-relaxed">
									<span className="text-slate-600 mr-2">{String(i + 1).padStart(2, "0")}</span>
									<span className={line.includes("APPROVED") ? "text-emerald-300" : line.includes("REJECTED") ? "text-red-300" : ""}>
										{line}
									</span>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
};

export default SandboxView;
