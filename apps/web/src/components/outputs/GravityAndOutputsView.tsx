import React, { useEffect, useState } from "react";
import {
	Orbit,
	Cpu,
	ShieldCheck,
	Code2,
	Table2,
	Braces,
	FileText,
	Copy,
	Check,
	ArrowUpRight,
} from "lucide-react";
import { fetchGravitySummary } from "../../services/api";

interface SeatMetric {
	id: string;
	name: string;
	role: string;
	trustScore: number;
	latencyMs: number;
	domain: string;
	status: "converged" | "deliberating" | "challenged";
}

const SAMPLE_SEATS: SeatMetric[] = [
	{ id: "fact-checker", name: "Fact Checker", role: "Verification", trustScore: 0.94, latencyMs: 620, domain: "Evidence", status: "converged" },
	{ id: "cloud-arch", name: "Cloud Architect", role: "Systems Design", trustScore: 0.91, latencyMs: 840, domain: "Infrastructure", status: "converged" },
	{ id: "rival", name: "Rival Challenger", role: "Red Team", trustScore: 0.87, latencyMs: 710, domain: "Risk & Critique", status: "challenged" },
	{ id: "synthesizer", name: "Synthesizer", role: "Consensus", trustScore: 0.96, latencyMs: 530, domain: "Governance", status: "converged" },
	{ id: "context", name: "Context Agent", role: "Grounding", trustScore: 0.89, latencyMs: 490, domain: "Policy", status: "deliberating" },
];

const SAMPLE_JSON = {
	engine: "GovernMindz Gravity Engine",
	round: 3,
	convergenceScore: 0.92,
	quorumMet: true,
	seats: SAMPLE_SEATS.map((s) => ({ id: s.id, trust: s.trustScore, status: s.status })),
	auditChain: "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
};

const SAMPLE_CODE = `import { scoreCard, frameworkRegistry } from "@governmindz/model";
import { detectPhi } from "@governmindz/phi-governance/phi-detector";

const scan = detectPhi(userPrompt);
if (scan.hasPhi) {
  throw new Error(\`Blocked: \${scan.spans.length} sensitive spans detected\`);
}

const best = frameworkRegistry
  .map((card) => ({ card, score: scoreCard(card, scan.redactedText) }))
  .sort((a, b) => b.score - a.score)[0];`;

type OutputTab = "table" | "json" | "code" | "markdown";

export const GravityAndOutputsView: React.FC = () => {
	const [seats, setSeats] = useState<SeatMetric[]>(SAMPLE_SEATS);
	const [sourceLabel, setSourceLabel] = useState<string>("baseline");
	const [round, setRound] = useState<number>(3);
	const [quorumMet, setQuorumMet] = useState<boolean>(true);
	const [selectedSeatId, setSelectedSeatId] = useState<string>(SAMPLE_SEATS[0].id);
	const [outputTab, setOutputTab] = useState<OutputTab>("table");
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		let cancelled = false;
		fetchGravitySummary()
			.then((data) => {
				if (cancelled || !data.seats?.length) return;
				setSeats(data.seats);
				setSourceLabel(data.source);
				setRound(data.round ?? 3);
				setQuorumMet(Boolean(data.quorumMet));
				setSelectedSeatId(data.seats[0].id);
			})
			.catch(() => {
				// keep baseline seats when offline
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const selectedSeat = seats.find((s) => s.id === selectedSeatId) ?? seats[0];
	const avgTrust = (seats.reduce((acc, s) => acc + s.trustScore, 0) / seats.length) * 100;
	const avgTrustRounded = Math.round(avgTrust);
	const liveJson = {
		...SAMPLE_JSON,
		source: sourceLabel,
		round,
		quorumMet,
		convergenceScore: Number((avgTrust / 100).toFixed(2)),
		seats: seats.map((s) => ({ id: s.id, trust: s.trustScore, status: s.status })),
	};

	const copyContent = async (text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopied(true);
			setTimeout(() => setCopied(false), 1600);
		} catch {
			// ignore
		}
	};

	return (
		<div className="h-full overflow-y-auto bg-[#070a13] text-slate-100 p-6">
			<div className="max-w-7xl mx-auto space-y-6">
				<div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#1e2842] pb-5">
					<div>
						<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
							<Orbit className="w-4 h-4" />
							<span>GovernMindz Gravity Engine &amp; Rich Outputs</span>
						</div>
						<h1 className="text-2xl font-bold mt-1">Consensus Orbit, Routing &amp; Output Renderers</h1>
						<p className="text-sm text-slate-400 mt-1">
							Ported from the Gravity, Orchestration, and Outputs modules with seat trust inspection and structured renderers.
						</p>
					</div>
					<div className="flex items-center gap-3 bg-[#0c1222] border border-[#1e2842] rounded-xl px-4 py-2 text-xs">
						<span className="text-slate-400">{sourceLabel === "baseline" ? "Baseline preview" : `Synced (${sourceLabel})`} • Mean Trust:</span>
						<span className="font-mono font-bold text-emerald-400">{avgTrust.toFixed(1)}%</span>
					</div>
				</div>

				{/* Gravity Orbit + Seat Trust Inspector */}
				<div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
					<div className="lg:col-span-7 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
						<div className="flex items-center justify-between mb-4">
							<h3 className="text-sm font-bold flex items-center gap-2">
								<Cpu className="w-4 h-4 text-indigo-400" />
								Seat Convergence Ring
							</h3>
							<span className="text-[11px] font-mono text-slate-400">
								Round {round} • {quorumMet ? "Quorum Met" : "Quorum Pending"}
							</span>
						</div>

						<div className="relative h-72 flex items-center justify-center rounded-xl bg-[#070a13] border border-[#1e2842] overflow-hidden">
							{/* Concentric rings */}
							<div className="w-56 h-56 rounded-full border border-indigo-500/20 flex items-center justify-center">
								<div className="w-36 h-36 rounded-full border border-teal-500/25 flex items-center justify-center">
									<div className="w-16 h-16 rounded-full bg-gradient-to-br from-indigo-500/30 to-teal-500/30 border border-teal-400/50 flex flex-col items-center justify-center shadow-lg shadow-indigo-950/50">
										<span className="text-sm font-bold font-mono text-white">{avgTrustRounded}%</span>
										<span className="text-[9px] uppercase text-teal-200">Consensus</span>
									</div>
								</div>
							</div>

							{/* Orbiting seat badges */}
							{seats.map((seat, idx) => {
								const angle = (idx / seats.length) * Math.PI * 2 - Math.PI / 2;
								const radius = seat.status === "converged" ? 96 : seat.status === "deliberating" ? 116 : 126;
								const x = Math.cos(angle) * radius;
								const y = Math.sin(angle) * radius;
								const active = seat.id === selectedSeat.id;
								return (
									<button
										key={seat.id}
										type="button"
										onClick={() => setSelectedSeatId(seat.id)}
										style={{ transform: `translate(${x}px, ${y}px)` }}
										className={`absolute px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all ${
											active
												? "bg-indigo-600 border-indigo-300 text-white shadow-lg shadow-indigo-950/60 scale-105"
												: seat.status === "converged"
													? "bg-[#111b33] border-emerald-500/40 text-emerald-200 hover:border-emerald-400"
													: seat.status === "challenged"
														? "bg-[#221622] border-amber-500/40 text-amber-200 hover:border-amber-400"
														: "bg-[#111a2e] border-slate-600 text-slate-200 hover:border-slate-400"
										}`}
									>
										{seat.name}
									</button>
								);
							})}
						</div>
					</div>

					{/* Seat Trust Card */}
					<div className="lg:col-span-5 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5 flex flex-col justify-between">
						<div>
							<div className="flex items-center justify-between">
								<span className="text-[10px] uppercase tracking-wider font-semibold text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-full">
									Seat Trust Card
								</span>
								<span className="text-xs capitalize text-emerald-300">{selectedSeat.status}</span>
							</div>
							<h2 className="text-xl font-bold mt-3">{selectedSeat.name}</h2>
							<p className="text-xs text-slate-400 mt-1">
								Role: <span className="text-slate-200">{selectedSeat.role}</span> • Domain:{" "}
								<span className="text-slate-200">{selectedSeat.domain}</span>
							</p>

							<div className="mt-5 space-y-3">
								<div>
									<div className="flex justify-between text-xs mb-1">
										<span className="text-slate-400">Trust Score</span>
										<span className="font-mono text-emerald-300">{Math.round(selectedSeat.trustScore * 100)}%</span>
									</div>
									<div className="h-2 rounded-full bg-[#12182b] overflow-hidden">
										<div
											className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all"
											style={{ width: `${selectedSeat.trustScore * 100}%` }}
										/>
									</div>
								</div>

								<div className="grid grid-cols-2 gap-3 pt-2">
									<div className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3">
										<div className="text-[10px] uppercase text-slate-400">Median Latency</div>
										<div className="text-sm font-mono font-bold text-slate-100 mt-1">{selectedSeat.latencyMs}ms</div>
									</div>
									<div className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3">
										<div className="text-[10px] uppercase text-slate-400">Route Policy</div>
										<div className="text-sm font-semibold text-teal-300 mt-1 flex items-center gap-1">
											Verified <ShieldCheck className="w-3.5 h-3.5" />
										</div>
									</div>
								</div>
							</div>
						</div>

						<div className="mt-5 pt-4 border-t border-[#1e2842] flex items-center justify-between text-xs text-slate-400">
							<span>Click any orbiting seat to inspect routing</span>
							<ArrowUpRight className="w-4 h-4 text-slate-500" />
						</div>
					</div>
				</div>

				{/* Rich Output Renderers */}
				<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-5">
					<div className="flex flex-wrap items-center justify-between gap-3 mb-4">
						<h3 className="text-sm font-bold">Rich Output Renderers</h3>
						<div className="flex items-center gap-1.5 bg-[#070a13] border border-[#1e2842] p-1 rounded-xl">
							{(
								[
									{ id: "table", label: "Data Table", icon: Table2 },
									{ id: "json", label: "JSON Viewer", icon: Braces },
									{ id: "code", label: "Code Block", icon: Code2 },
									{ id: "markdown", label: "Summary", icon: FileText },
								] as const
							).map(({ id, label, icon: Icon }) => (
								<button
									key={id}
									type="button"
									onClick={() => {
										setOutputTab(id);
										setCopied(false);
									}}
									className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
										outputTab === id ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"
									}`}
								>
									<Icon className="w-3.5 h-3.5" />
									{label}
								</button>
							))}
						</div>
					</div>

					{outputTab === "table" && (
						<div className="overflow-x-auto">
							<table className="w-full text-left text-xs">
								<thead>
									<tr className="border-b border-[#1e2842] text-slate-400">
										<th className="py-2 pr-4">Seat</th>
										<th className="py-2 pr-4">Role</th>
										<th className="py-2 pr-4">Domain</th>
										<th className="py-2 pr-4">Trust</th>
										<th className="py-2 pr-4">Latency</th>
										<th className="py-2">Status</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-[#1e2842]/60">
									{seats.map((s) => (
										<tr key={s.id} className="hover:bg-[#121a30]">
											<td className="py-2.5 pr-4 font-semibold text-slate-200">{s.name}</td>
											<td className="py-2.5 pr-4 text-slate-400">{s.role}</td>
											<td className="py-2.5 pr-4 text-slate-300">{s.domain}</td>
											<td className="py-2.5 pr-4 font-mono text-emerald-300">{Math.round(s.trustScore * 100)}%</td>
											<td className="py-2.5 pr-4 font-mono text-slate-300">{s.latencyMs}ms</td>
											<td className="py-2.5 capitalize text-indigo-300">{s.status}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}

					{outputTab === "json" && (
						<div className="relative">
							<button
								type="button"
								onClick={() => copyContent(JSON.stringify(liveJson, null, 2))}
								className="absolute right-3 top-3 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#12182b] border border-[#1e2842] text-[11px] text-slate-300"
							>
								{copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
								{copied ? "Copied" : "Copy"}
							</button>
							<pre className="bg-[#070a13] border border-[#1e2842] rounded-xl p-4 text-xs font-mono text-teal-200 overflow-x-auto">
								{JSON.stringify(liveJson, null, 2)}
							</pre>
						</div>
					)}

					{outputTab === "code" && (
						<div className="relative">
							<button
								type="button"
								onClick={() => copyContent(SAMPLE_CODE)}
								className="absolute right-3 top-3 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#12182b] border border-[#1e2842] text-[11px] text-slate-300"
							>
								{copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
								{copied ? "Copied" : "Copy"}
							</button>
							<pre className="bg-[#070a13] border border-[#1e2842] rounded-xl p-4 text-xs font-mono text-slate-200 overflow-x-auto">
								{SAMPLE_CODE}
							</pre>
						</div>
					)}

					{outputTab === "markdown" && (
						<div className="bg-[#070a13] border border-[#1e2842] rounded-xl p-4 space-y-2 text-sm text-slate-300">
							<h4 className="font-bold text-white">Executive Consensus Brief</h4>
							<p>
								{seats.length} specialist seats converged after <strong>{round} rounds</strong> with a weighted trust score of{" "}
								<strong className="text-emerald-300">{avgTrustRounded}%</strong>.
							</p>
							<ul className="list-disc pl-5 text-xs text-slate-400 space-y-1">
								<li>All evidence claims passed verification checks.</li>
								<li>Rival Challenger dissent logged and incorporated into mitigations.</li>
								<li>Ported Three.js/Recharts renderers remain archived in <code>apps/web/ported/features/Outputs/</code>.</li>
							</ul>
						</div>
					)}
				</div>
			</div>
		</div>
	);
};

export default GravityAndOutputsView;
