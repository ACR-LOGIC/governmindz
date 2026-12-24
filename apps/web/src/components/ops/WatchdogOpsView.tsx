import React, { useEffect, useState } from "react";
import {
	Radar,
	AlertTriangle,
	ShieldCheck,
	Activity,
	Wrench,
	DollarSign,
	GitBranch,
	CheckCircle2,
} from "lucide-react";
import { acknowledgeOpsAlert, fetchOpsOverview, fetchSystemWiring } from "../../services/api";

const DISAGREEMENTS = [
	{ id: "dis-1", topic: "Database sharding vs read-replicas", seats: "Cloud Architect vs Rival Challenger", delta: 0.42, severity: "medium", status: "resolved" },
	{ id: "dis-2", topic: "PHI auto-redact threshold strictness", seats: "Fact Checker vs Synthesizer", delta: 0.61, severity: "high", status: "escalated" },
	{ id: "dis-3", topic: "Fallback model latency budget", seats: "Context Agent vs Cloud Architect", delta: 0.24, severity: "low", status: "monitoring" },
];

const WATCHDOG_ALERTS = [
	{ id: "wd-1", source: "A.N.D.R.E.S. Trust Engine", message: "All active debate seats operating within policy envelope.", level: "ok", time: "2m ago" },
	{ id: "wd-2", source: "ElviAI Watchdog", message: "Divergence spike detected on PHI threshold policy (delta 0.61).", level: "warn", time: "14m ago" },
	{ id: "wd-3", source: "Boundary Enforcer", message: "Zero cross-tenant escape attempts recorded in last 24h.", level: "ok", time: "1h ago" },
];

const GATEWAY_TOOLS = [
	{ name: "approval.tools.ts", desc: "Human-in-the-loop write-back approval gates", status: "staged" },
	{ name: "gateway.tools.ts", desc: "Core gateway introspection & policy tools", status: "staged" },
	{ name: "infra.tools.ts", desc: "Infrastructure health & readiness checks", status: "staged" },
	{ name: "repo.tools.ts", desc: "Repository inspection & governance diffs", status: "staged" },
	{ name: "risk.tools.ts", desc: "Dynamic risk scoring & escalation helpers", status: "staged" },
	{ name: "roundtable.tools.ts", desc: "Multi-agent deliberation & quorum tools", status: "staged" },
	{ name: "workspace.tools.ts", desc: "Scoped workspace file & context tools", status: "staged" },
];

export const WatchdogOpsView: React.FC = () => {
	const [acknowledged, setAcknowledged] = useState<string[]>([]);
	const [trustIndex, setTrustIndex] = useState<number>(94.2);
	const [tools, setTools] = useState(GATEWAY_TOOLS);
	const [alerts, setAlerts] = useState(WATCHDOG_ALERTS.map((a) => ({ ...a, acknowledged: false })));
	const [disagreements, setDisagreements] = useState(DISAGREEMENTS);
	const [phiScansCount, setPhiScansCount] = useState<number>(0);
	const [wiringLibs, setWiringLibs] = useState<Array<{ name: string; present: boolean; wiredIntoRuntime: boolean }>>([]);
	const [wiringEndpointsCount, setWiringEndpointsCount] = useState<number>(0);
	const [isLive, setIsLive] = useState<boolean>(false);

	useEffect(() => {
		let cancelled = false;
		fetchSystemWiring()
			.then((w) => {
				if (cancelled) return;
				setWiringLibs(w.libs ?? []);
				setWiringEndpointsCount(w.endpoints?.length ?? 0);
				setIsLive(true);
			})
			.catch(() => {
				// fallback to static defaults
			});
		fetchOpsOverview()
			.then((data) => {
				if (cancelled) return;
				setIsLive(true);
				setTrustIndex(data.trustIndex);
				if (data.tools?.length) setTools(data.tools);
				if (data.alerts?.length) {
					setAlerts(data.alerts);
					setAcknowledged(data.alerts.filter((a) => a.acknowledged).map((a) => a.id));
				}
				if (data.disagreements?.length) setDisagreements(data.disagreements);
				setPhiScansCount(data.phiScansCount ?? 0);
			})
			.catch(() => {
				// fallback to static defaults
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const ackAlert = (id: string) => {
		setAcknowledged((prev) => (prev.includes(id) ? prev : [...prev, id]));
		void acknowledgeOpsAlert(id).catch(() => {
			// keep optimistic UI state
		});
	};

	return (
		<div className="h-full overflow-y-auto bg-[#070a13] text-slate-100 p-6">
			<div className="max-w-7xl mx-auto space-y-6">
				<div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#1e2842] pb-5">
					<div>
						<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
							<Radar className="w-4 h-4" />
							<span>GovernMindz Supervisor &amp; Ops</span>
						</div>
						<h1 className="text-2xl font-bold mt-1">Watchdog, Disagreements &amp; Gateway Tools</h1>
						<p className="text-sm text-slate-400 mt-1">
							Wave-2 ported modules from <code className="text-cyan-300">apps/gateway/ported/services/</code> and{" "}
							<code className="text-cyan-300">apps/gateway/ported/tools/</code>.
						</p>
					</div>
					<div className="flex items-center gap-2 text-xs px-3 py-2 rounded-xl bg-[#0c1222] border border-[#1e2842]">
						<ShieldCheck className={`w-4 h-4 ${isLive ? "text-emerald-400" : "text-amber-400"}`} />
						<span>{isLive ? "Live API synced" : "Local preview"} • Trust Envelope: Nominal</span>
					</div>
				</div>

				{/* KPI Strip */}
				<div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
							<span>Trust Index</span>
							<ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
						</div>
						<div className="text-xl font-bold text-emerald-300 mt-1">{trustIndex.toFixed(1)}%</div>
					</div>
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
							<span>PHI Audit Scans</span>
							<AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
						</div>
						<div className="text-xl font-bold text-amber-300 mt-1">{phiScansCount} logged</div>
					</div>
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
							<span>Est. Token FinOps</span>
							<DollarSign className="w-3.5 h-3.5 text-cyan-400" />
						</div>
						<div className="text-xl font-bold text-cyan-300 mt-1">$4.82 / 24h</div>
					</div>
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
						<div className="flex items-center justify-between text-[11px] uppercase text-slate-400">
							<span>Staged Gateway Tools</span>
							<Wrench className="w-3.5 h-3.5 text-indigo-400" />
						</div>
						<div className="text-xl font-bold text-indigo-300 mt-1">{tools.length}</div>
					</div>
				</div>

				<div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
					{/* Disagreement Monitor */}
					<div className="lg:col-span-7 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
						<h3 className="text-sm font-bold flex items-center gap-2 mb-4">
							<GitBranch className="w-4 h-4 text-amber-400" />
							Agent Disagreement Monitor
						</h3>
						<div className="space-y-3">
							{disagreements.map((d) => (
								<div key={d.id} className="bg-[#12182b] border border-[#1e2842] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
									<div>
										<div className="text-xs font-bold text-slate-100">{d.topic}</div>
										<div className="text-[11px] text-slate-400 mt-0.5">{d.seats}</div>
									</div>
									<div className="flex items-center gap-2 shrink-0">
										<span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#070a13] border border-[#1e2842] text-slate-300">
											Δ {d.delta.toFixed(2)}
										</span>
										<span
											className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full border ${
												d.severity === "high"
													? "bg-red-500/15 border-red-500/30 text-red-300"
													: d.severity === "medium"
														? "bg-amber-500/15 border-amber-500/30 text-amber-300"
														: "bg-slate-700/40 border-slate-600 text-slate-300"
											}`}
										>
											{d.status}
										</span>
									</div>
								</div>
							))}
						</div>
					</div>

					{/* Watchdog Alerts */}
					<div className="lg:col-span-5 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
						<h3 className="text-sm font-bold flex items-center gap-2 mb-4">
							<Activity className="w-4 h-4 text-cyan-400" />
							Watchdog Feed
						</h3>
						<div className="space-y-2.5">
							{alerts.map((a) => {
								const isAck = acknowledged.includes(a.id);
								return (
									<div key={a.id} className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3.5 space-y-1.5">
										<div className="flex items-center justify-between text-[11px]">
											<span className="font-semibold text-cyan-300">{a.source}</span>
											<span className="text-slate-500">{a.time}</span>
										</div>
										<p className="text-xs text-slate-300">{a.message}</p>
										{a.level === "warn" && (
											<button
												type="button"
												disabled={isAck}
												onClick={() => ackAlert(a.id)}
												className={`text-[11px] font-semibold flex items-center gap-1 pt-1 ${
													isAck
														? "text-slate-400 cursor-default"
														: "text-emerald-400 hover:text-emerald-300"
												}`}
											>
												<CheckCircle2 className="w-3.5 h-3.5" />
												{isAck ? "Acknowledged" : "Acknowledge alert"}
											</button>
										)}
									</div>
								);
							})}
						</div>
					</div>
				</div>

				{/* Live System Wiring Matrix */}
				{wiringLibs.length > 0 && (
					<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
						<div className="flex flex-wrap items-center justify-between gap-2 mb-4">
							<h3 className="text-sm font-bold flex items-center gap-2">
								<ShieldCheck className="w-4 h-4 text-emerald-400" />
								Live System Wiring Matrix
							</h3>
							<span className="text-[11px] font-mono text-slate-400">
								{wiringLibs.filter((l) => l.wiredIntoRuntime).length}/{wiringLibs.length} libs wired • {wiringEndpointsCount} endpoints
							</span>
						</div>
						<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
							{wiringLibs.map((lib) => (
								<div
									key={lib.name}
									className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
										lib.wiredIntoRuntime
											? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
											: "bg-[#12182b] border-[#1e2842] text-slate-400"
									}`}
								>
									<code className="truncate text-[11px]">{lib.name}</code>
									<span className="text-[9px] uppercase font-bold shrink-0">
										{lib.wiredIntoRuntime ? "wired" : lib.present ? "staged" : "missing"}
									</span>
								</div>
							))}
						</div>
					</div>
				)}

				{/* Ported Gateway Tools */}
				<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
					<h3 className="text-sm font-bold flex items-center gap-2 mb-4">
						<Wrench className="w-4 h-4 text-indigo-400" />
						Ported Gateway Toolset (<code className="text-xs font-normal text-slate-400">apps/gateway/ported/tools/</code>)
					</h3>
					<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
						{tools.map((t) => (
							<div key={t.name} className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3.5">
								<div className="flex items-center justify-between gap-2">
									<code className="text-xs font-semibold text-indigo-300">{t.name}</code>
									<span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
										{t.status}
									</span>
								</div>
								<p className="text-[11px] text-slate-400 mt-1.5">{t.desc}</p>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
};

export default WatchdogOpsView;
