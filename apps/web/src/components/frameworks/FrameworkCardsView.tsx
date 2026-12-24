import React, { useEffect, useMemo, useState } from "react";
import {
	Layers,
	Sparkles,
	Search,
	ShieldCheck,
	Code2,
	CheckCircle2,
	Tag,
	ArrowRight,
} from "lucide-react";
import {
	frameworkRegistry,
	scoreCard,
	type FrameworkCard,
} from "@governmindz/model";
import { fetchFrameworkCards } from "../../services/api";

export const FrameworkCardsView: React.FC = () => {
	const [cards, setCards] = useState<FrameworkCard[]>(frameworkRegistry);
	const [isLive, setIsLive] = useState<boolean>(false);
	const [selectedId, setSelectedId] = useState<string>(frameworkRegistry[0]?.id ?? "");
	const [topicInput, setTopicInput] = useState<string>("");
	const [categoryFilter, setCategoryFilter] = useState<string>("all");

	useEffect(() => {
		let cancelled = false;
		fetchFrameworkCards()
			.then((data) => {
				if (cancelled || !Array.isArray(data.cards) || data.cards.length === 0) return;
				setCards(data.cards);
				setIsLive(true);
				setSelectedId((prev) => (data.cards.some((c) => c.id === prev) ? prev : data.cards[0].id));
			})
			.catch(() => {
				// stay on static frameworkRegistry when backend is offline
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const categories = useMemo(
		() => ["all", ...Array.from(new Set(cards.map((c) => c.category)))],
		[cards],
	);

	const rankedCards = useMemo(() => {
		const filtered =
			categoryFilter === "all"
				? cards
				: cards.filter((c) => c.category === categoryFilter);
		return filtered
			.map((card) => ({
				card,
				relevance: topicInput.trim() ? scoreCard(card, topicInput) : 0,
			}))
			.sort((a, b) => b.relevance - a.relevance || b.card.priority - a.card.priority);
	}, [cards, categoryFilter, topicInput]);

	const activeCard: FrameworkCard | undefined =
		cards.find((c) => c.id === selectedId) ?? rankedCards[0]?.card;

	return (
		<div className="h-full overflow-y-auto bg-[#070a13] text-slate-100 p-6">
			<div className="max-w-7xl mx-auto space-y-6">
				<div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#1e2842] pb-5">
					<div>
						<div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-400">
							<Layers className="w-4 h-4" />
							<span>GovernMindz Reasoning Library</span>
						</div>
						<h1 className="text-2xl font-bold mt-1">Framework Cards &amp; Orchestrator</h1>
						<p className="text-sm text-slate-400 mt-1">
							Structured reasoning templates powered by <code className="text-teal-300">@governmindz/model</code> and{" "}
							<code className="text-teal-300">@governmindz/orchestrator</code>.
						</p>
					</div>
					<div className="flex items-center gap-2 text-xs bg-[#0f1629] border border-[#1e2842] rounded-xl px-3 py-2">
						<CheckCircle2 className={`w-4 h-4 ${isLive ? "text-emerald-400" : "text-amber-400"}`} />
						<span>{isLive ? "Live API synced" : "Offline library"} • {cards.length} cards</span>
					</div>
				</div>

				{/* Selector Bar */}
				<div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#0c1222] border border-[#1e2842] rounded-2xl p-4">
					<div className="md:col-span-2 relative">
						<Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
						<input
							type="text"
							value={topicInput}
							onChange={(e) => setTopicInput(e.target.value)}
							placeholder="Test auto-selector with a debate topic (e.g., 'root cause of API latency spikes')..."
							className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#12182b] border border-[#1e2842] text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500"
						/>
					</div>
					<div className="flex items-center gap-2 overflow-x-auto">
						{categories.map((cat) => (
							<button
								key={cat}
								type="button"
								onClick={() => setCategoryFilter(cat)}
								className={`px-3 py-2 rounded-xl text-xs font-semibold capitalize whitespace-nowrap border transition-colors ${
									categoryFilter === cat
										? "bg-teal-500/15 border-teal-500/40 text-teal-300"
										: "bg-[#12182b] border-[#1e2842] text-slate-400 hover:text-slate-200"
								}`}
							>
								{cat}
							</button>
						))}
					</div>
				</div>

				<div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
					{/* Card List */}
					<div className="lg:col-span-5 space-y-3">
						{rankedCards.map(({ card, relevance }) => {
							const selected = activeCard?.id === card.id;
							return (
								<button
									key={card.id}
									type="button"
									onClick={() => setSelectedId(card.id)}
									className={`w-full text-left rounded-2xl p-4 border transition-all ${
										selected
											? "bg-[#111a31] border-teal-500/60 shadow-lg shadow-teal-950/30"
											: "bg-[#0c1222] border-[#1e2842] hover:border-[#2e3e66]"
									}`}
								>
									<div className="flex items-start justify-between gap-3">
										<div>
											<h3 className="font-bold text-slate-100 flex items-center gap-2">
												{card.name}
												{selected && <ArrowRight className="w-3.5 h-3.5 text-teal-400" />}
											</h3>
											<p className="text-xs text-slate-400 mt-1 line-clamp-2">{card.description}</p>
										</div>
										<span className="text-[11px] font-mono px-2 py-1 rounded-lg bg-[#16203a] text-teal-300 shrink-0">
											{topicInput.trim() ? `+${relevance} match` : `p${card.priority}`}
										</span>
									</div>
									<div className="flex flex-wrap gap-1.5 mt-3">
										<span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20">
											{card.phase}
										</span>
										<span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
											{card.category}
										</span>
										{card.tags.slice(0, 3).map((tag) => (
											<span
												key={tag}
												className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-300 flex items-center gap-1"
											>
												<Tag className="w-2.5 h-2.5" />
												{tag}
											</span>
										))}
									</div>
								</button>
							);
						})}
					</div>

					{/* Active Card Inspector */}
					<div className="lg:col-span-7">
						{activeCard ? (
							<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-6 space-y-5">
								<div className="flex items-start justify-between gap-4">
									<div>
										<div className="flex items-center gap-2 text-xs text-teal-400 font-semibold">
											<Sparkles className="w-3.5 h-3.5" />
											<span>v{activeCard.promptVersion}</span>
											<span className="text-slate-600">•</span>
											<span className="font-mono text-slate-400">{activeCard.id}</span>
										</div>
										<h2 className="text-xl font-bold mt-1">{activeCard.name}</h2>
										<p className="text-sm text-slate-300 mt-1">{activeCard.description}</p>
									</div>
								</div>

								<div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
									<div className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3">
										<div className="text-[10px] uppercase text-slate-400">Phase</div>
										<div className="text-xs font-semibold text-amber-300 mt-1 capitalize">{activeCard.phase}</div>
									</div>
									<div className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3">
										<div className="text-[10px] uppercase text-slate-400">Evidence</div>
										<div className="text-xs font-semibold mt-1 text-slate-200">
											{activeCard.guardrails.requireEvidence ? "Required" : "Optional"}
										</div>
									</div>
									<div className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3">
										<div className="text-[10px] uppercase text-slate-400">Counterarg</div>
										<div className="text-xs font-semibold mt-1 text-slate-200">
											{activeCard.guardrails.requireCounterargument ? "Required" : "Optional"}
										</div>
									</div>
									<div className="bg-[#12182b] border border-[#1e2842] rounded-xl p-3">
										<div className="text-[10px] uppercase text-slate-400">Output Schema</div>
										<div className="text-xs font-mono mt-1 text-teal-300 truncate">
											{activeCard.output.schemaName}
										</div>
									</div>
								</div>

								{activeCard.scoringHints.length > 0 && (
									<div>
										<h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2 mb-2">
											<ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
											Judge Scoring Hints
										</h4>
										<div className="space-y-2">
											{activeCard.scoringHints.map((hint) => (
												<div
													key={hint.criterion}
													className="flex items-center justify-between gap-4 bg-[#12182b] border border-[#1e2842] rounded-xl px-3 py-2 text-xs"
												>
													<div>
														<div className="font-semibold text-slate-200">{hint.criterion}</div>
														{hint.description && <div className="text-slate-400 mt-0.5">{hint.description}</div>}
													</div>
													<span className="font-mono text-emerald-300 shrink-0">
														{Math.round(hint.weight * 100)}%
													</span>
												</div>
											))}
										</div>
									</div>
								)}

								<div>
									<h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2 mb-2">
										<Code2 className="w-3.5 h-3.5 text-teal-400" />
										Prompt Template
									</h4>
									<pre className="bg-[#070a13] border border-[#1e2842] rounded-xl p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-72 whitespace-pre-wrap">
										{activeCard.template.template}
									</pre>
								</div>
							</div>
						) : (
							<div className="bg-[#0c1222] border border-[#1e2842] rounded-2xl p-12 text-center text-slate-400 text-sm">
								Select a framework card to inspect its template, guardrails, and scoring hints.
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
};

export default FrameworkCardsView;
