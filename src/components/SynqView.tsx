import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  Play,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  buildResearchPlan,
  computeSynqStats,
  SYNQ_AGENT_META,
  type SynqAgentName,
  type SynqReasoningMode,
  type SynqResearchPlan,
  type SynqRunRecord,
  type SynqWorkspaceState,
} from '../lib/synqEngine';
import { isSafeExternalUrl } from '../utils/ultronLogic';
import { getAccentInk } from './M3UI';

interface SynqViewProps {
  workspace: SynqWorkspaceState;
  running: boolean;
  error: string | null;
  hasDocs: boolean;
  accentColor: string;
  onRunResearch: (params: {
    query: string;
    agents?: SynqAgentName[];
    reasoningMode?: SynqReasoningMode;
  }) => void;
  onSelectRun: (runId: string) => void;
  onDeleteRun: (runId: string) => void;
  onSpeakText: (text: string) => void;
}

type InspectorTab = 'report' | 'evidence' | 'eval' | 'memory';

const EXAMPLE_QUERIES = [
  'Compare GraphRAG vs hybrid BM25 vector RAG for mobile AI memory',
  'Fix 429 rate-limit stalls and calculate 12000 * 0.0004 + 2.5 latency budget',
  'Best persistent memory architecture for autonomous voice agents',
];

const ALL_AGENTS: SynqAgentName[] = [
  'research_agent',
  'knowledge_agent',
  'github_agent',
  'graphrag_agent',
  'arxiv_agent',
  'websearch_agent',
  'math_agent',
];

const AGENT_SHORT_LABELS: Record<SynqAgentName, string> = {
  research_agent: 'Research',
  knowledge_agent: 'Knowledge',
  github_agent: 'GitHub',
  graphrag_agent: 'GraphRAG',
  arxiv_agent: 'arXiv',
  websearch_agent: 'Web',
  math_agent: 'Math',
};

function MetricRadial({
  value,
  max = 1,
  color,
}: {
  value: number | null;
  max?: number;
  color: string;
}) {
  const ratio = value === null ? 0 : Math.max(0, Math.min(1, value / Math.max(0.0001, max)));
  const r = 16;
  const circ = 2 * Math.PI * r;
  const dash = circ * ratio;
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" className="shrink-0" aria-hidden="true">
      <circle cx="21" cy="21" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
      <circle
        cx="21"
        cy="21"
        r={r}
        fill="none"
        stroke={value === null ? 'rgba(255,255,255,0.16)' : color}
        strokeWidth="3"
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 21 21)"
      />
    </svg>
  );
}

export function SynqView({
  workspace,
  running,
  error,
  hasDocs,
  accentColor,
  onRunResearch,
  onSelectRun,
  onDeleteRun,
  onSpeakText,
}: SynqViewProps) {
  const [query, setQuery] = useState('');
  const [planOpen, setPlanOpen] = useState(false);
  const [planDraft, setPlanDraft] = useState<SynqResearchPlan | null>(null);
  const [selectedAgents, setSelectedAgents] = useState<SynqAgentName[]>([]);
  const [reasoningMode, setReasoningMode] = useState<SynqReasoningMode>('tot_debate');
  const [tab, setTab] = useState<InspectorTab>('report');

  const ink = getAccentInk(accentColor);
  const stats = useMemo(() => computeSynqStats(workspace.runs), [workspace.runs]);
  const activeRun: SynqRunRecord | null = useMemo(
    () => workspace.runs.find((r) => r.id === workspace.activeRunId) ?? workspace.runs[0] ?? null,
    [workspace.activeRunId, workspace.runs]
  );

  const handleOpenPlan = () => {
    const q = query.trim();
    if (!q) return;
    const plan = buildResearchPlan(q, { hasDocs });
    setPlanDraft(plan);
    setSelectedAgents(plan.selectedAgents);
    setReasoningMode(plan.reasoningMode);
    setPlanOpen(true);
  };

  const handleToggleAgent = (agent: SynqAgentName) => {
    setSelectedAgents((prev) =>
      prev.includes(agent) ? (prev.length > 1 ? prev.filter((a) => a !== agent) : prev) : [...prev, agent]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q || running) return;
    onRunResearch({
      query: q,
      agents: planOpen ? selectedAgents : undefined,
      reasoningMode: planOpen ? reasoningMode : undefined,
    });
    setPlanOpen(false);
  };

  const downloadText = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxTiming = useMemo(() => {
    if (!activeRun) return 1;
    return Math.max(1, ...Object.values(activeRun.nodeTimingsMs));
  }, [activeRun]);

  const activeAgentSet = useMemo(() => {
    if (planOpen && selectedAgents.length > 0) return new Set<SynqAgentName>(selectedAgents);
    if (activeRun) return new Set<SynqAgentName>(activeRun.plan.selectedAgents);
    return new Set<SynqAgentName>(ALL_AGENTS);
  }, [activeRun, planOpen, selectedAgents]);

  const agentStatusMap = useMemo(() => {
    const map = new Map<string, { status: string; count: number; ms: number }>();
    if (!activeRun) return map;
    for (const tc of activeRun.toolCalls) {
      map.set(tc.agent, { status: tc.status, count: tc.resultCount, ms: tc.latencyMs });
    }
    return map;
  }, [activeRun]);

  const compressionRatio = useMemo(() => {
    if (!activeRun || activeRun.contextStats.rawChars <= 0) return 0;
    return Math.max(
      0,
      Math.min(
        100,
        Math.round((activeRun.contextStats.selectedChars / activeRun.contextStats.rawChars) * 100)
      )
    );
  }, [activeRun]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:py-8 space-y-6">
      {/* Editorial Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-7"
        style={{
          backgroundImage: `radial-gradient(ellipse 65% 80% at 88% 0%, ${accentColor}1f 0%, transparent 62%), radial-gradient(ellipse 40% 60% at 8% 100%, rgba(167,139,250,0.08) 0%, transparent 60%)`,
        }}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-zinc-400">
              Multi-agent synthesis studio
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
              SYNQ Research
            </h1>
            <p className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-xl">
              Dispatch seven specialist researchers in parallel, fuse cross-source evidence, debate pro and con branches, and audit every claim before it reaches memory.
            </p>
            <p className="mt-3 text-xs text-zinc-400 tabular-nums">
              {stats.totalRuns} run{stats.totalRuns === 1 ? '' : 's'}
              <span className="mx-2 text-zinc-600">·</span>
              {Math.round(stats.verificationPassRate * 100)}% verified
              <span className="mx-2 text-zinc-600">·</span>
              {Math.round(stats.realInferenceRate * 100)}% live model
              <span className="mx-2 text-zinc-600">·</span>
              {workspace.memories.length} linked memor{workspace.memories.length === 1 ? 'y' : 'ies'}
            </p>
          </div>

          {activeRun && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => downloadText(`${activeRun.id}.md`, activeRun.markdownReport, 'text/markdown')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export .md</span>
              </button>
              <button
                type="button"
                onClick={() => downloadText(`${activeRun.id}.json`, JSON.stringify(activeRun, null, 2), 'application/json')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export .json</span>
              </button>
            </div>
          )}
        </div>

        {/* Interactive 7-Agent Dispatch Pipeline Track */}
        <div className="mt-6 border-t border-white/[0.07] pt-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[11px] font-medium text-zinc-400">
              {planOpen ? 'Custom agent roster — toggle below' : activeRun ? 'Last run dispatch roster' : 'Parallel specialist roster'}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {activeAgentSet.size}/7 active
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {ALL_AGENTS.map((agent, idx) => {
              const selected = activeAgentSet.has(agent);
              const meta = agentStatusMap.get(agent);
              const ok = meta?.status === 'ok';
              return (
                <button
                  key={agent}
                  type="button"
                  onClick={() => {
                    if (planOpen) {
                      handleToggleAgent(agent);
                    } else if (query.trim()) {
                      handleOpenPlan();
                    }
                  }}
                  title={SYNQ_AGENT_META[agent].label}
                  className={`group flex min-h-[54px] flex-col justify-between rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-white/20 bg-white/[0.06] text-white'
                      : 'border-white/[0.06] bg-[#0B0B10]/60 text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums text-zinc-500">
                    <span>0{idx + 1}</span>
                    {meta && !planOpen && (
                      <span className={ok ? 'text-emerald-400' : meta.status === 'error' ? 'text-rose-400' : 'text-zinc-500'}>
                        {meta.count} hit{meta.count === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-medium truncate">{AGENT_SHORT_LABELS[agent]}</span>
                    <span
                      className="h-1.5 w-3 rounded-full shrink-0 transition-colors"
                      style={{
                        backgroundColor: selected ? accentColor : 'rgba(255,255,255,0.1)',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Command Bar Query Composer */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-white/[0.08] bg-[#13131A] p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask a technical comparison, architecture, or quantitative research question…"
            aria-label="Research query"
            className="min-h-[50px] flex-1 rounded-2xl border border-white/[0.1] bg-[#09090D] px-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
          />
          <button
            type="button"
            disabled={!query.trim() || running}
            onClick={handleOpenPlan}
            className="inline-flex min-h-[50px] items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.09] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Plan mode</span>
          </button>
          <button
            type="submit"
            disabled={!query.trim() || running}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl px-6 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-45 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: accentColor, color: ink }}
          >
            <Play className="h-4 w-4" />
            <span>{running ? 'Researching…' : 'Run research'}</span>
          </button>
        </div>

        {/* Curated Prompt Suggestions */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {EXAMPLE_QUERIES.map((ex, i) => (
            <button
              key={ex}
              type="button"
              onClick={() => setQuery(ex)}
              className="flex min-h-[44px] items-start gap-2.5 rounded-xl border border-white/[0.06] bg-[#0B0B10] px-3 py-2.5 text-left text-[11px] leading-snug text-zinc-400 transition-colors hover:border-white/[0.16] hover:text-zinc-100 cursor-pointer"
            >
              <span className="font-mono text-[10px] text-zinc-600 mt-0.5 shrink-0">0{i + 1}</span>
              <span className="line-clamp-2">{ex}</span>
            </button>
          ))}
        </div>

        {planOpen && planDraft && (
          <div className="rounded-2xl border border-white/[0.1] bg-[#09090D] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-white font-medium">
                <GitBranch className="h-4 w-4" style={{ color: accentColor }} />
                <span>Adaptive plan</span>
                <span className="text-zinc-500 font-normal">· Intent: {planDraft.intent.intent}</span>
              </div>
              <div className="flex gap-1 rounded-xl bg-white/[0.05] p-1">
                {(['direct', 'tot_debate'] as SynqReasoningMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setReasoningMode(mode)}
                    className={`min-h-[34px] rounded-lg px-3 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      reasoningMode === mode ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {mode === 'direct' ? 'Direct reasoning' : 'ToT + Debate'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ALL_AGENTS.map((a) => {
                const checked = selectedAgents.includes(a);
                return (
                  <label
                    key={a}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3 text-xs transition-colors cursor-pointer ${
                      checked
                        ? 'border-white/25 bg-white/[0.07] text-white'
                        : 'border-white/[0.07] bg-[#13131A] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleAgent(a)}
                      className="h-4 w-4 shrink-0"
                      style={{ accentColor }}
                    />
                    <span className="truncate">{SYNQ_AGENT_META[a].label}</span>
                  </label>
                );
              })}
            </div>

            {planDraft.clarifyQuestions.length > 0 && (
              <p className="text-[11px] text-zinc-400">
                Clarify hints: {planDraft.clarifyQuestions.join(' · ')}
              </p>
            )}
          </div>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Full-Width Aggregate KPI Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.07] lg:grid-cols-4">
        {[
          {
            label: 'Completion rate',
            value: `${Math.round(stats.completionRate * 100)}%`,
            sub: `${stats.totalRuns} recorded`,
          },
          {
            label: 'Avg faithfulness',
            value: stats.avgFaithfulness !== null ? stats.avgFaithfulness.toFixed(2) : '—',
            sub: 'Claim overlap score',
          },
          {
            label: 'Avg latency',
            value: `${stats.avgLatencyMs}ms`,
            sub: 'End-to-end pipeline',
          },
          {
            label: 'Cumulative cost',
            value: `$${stats.totalCostUsd.toFixed(4)}`,
            sub: 'Tracked token spend',
          },
        ].map((item) => (
          <div key={item.label} className="bg-[#111117] px-4 py-4 sm:px-5">
            <p className="text-[11px] text-zinc-400">{item.label}</p>
            <p className="mt-1 text-2xl font-display font-semibold tracking-tight text-white tabular-nums">
              {item.value}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Main Split: Dossier Shelf + Editorial Report Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <aside className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-display font-semibold text-white">Research dossiers</h2>
            <span className="text-xs font-mono tabular-nums text-zinc-500">{workspace.runs.length}</span>
          </div>

          {workspace.runs.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#111117] p-6 text-xs text-zinc-500 leading-relaxed">
              No research runs yet. Enter a technical question above or pick one of the curated prompts to generate your first dossier.
            </div>
          ) : (
            <ul className="space-y-2">
              {workspace.runs.map((run) => {
                const selected = activeRun?.id === run.id;
                const confPct = Math.round(run.reflection.confidence * 100);
                return (
                  <li
                    key={run.id}
                    className={`rounded-2xl border transition-colors ${
                      selected
                        ? 'border-white/20 bg-[#181822]'
                        : 'border-white/[0.06] bg-[#111117] hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-start gap-2 p-3.5">
                      <button
                        type="button"
                        onClick={() => onSelectRun(run.id)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 tabular-nums">
                          <span className="truncate">{run.plan.intent.intent}</span>
                          <span className="font-mono shrink-0">{confPct}%</span>
                        </div>
                        <p className={`mt-1 text-xs font-medium leading-snug line-clamp-2 ${selected ? 'text-white' : 'text-zinc-300'}`}>
                          {run.query}
                        </p>
                        <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full transition-[width] duration-300"
                            style={{
                              width: `${confPct}%`,
                              backgroundColor: selected ? accentColor : 'rgba(255,255,255,0.28)',
                            }}
                          />
                        </div>
                        <p className="mt-1.5 text-[11px] text-zinc-500 tabular-nums">
                          {run.fusedKnowledge.totalEvidence} evidence · {run.verification.passed ? 'Verified' : 'Needs review'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRun(run.id)}
                        aria-label="Delete run and linked memories"
                        className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-white/[0.07] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="lg:col-span-8 space-y-5 min-w-0">
          {/* Clean Underline Tabs */}
          <nav
            aria-label="SYNQ inspector tabs"
            className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] ultron-scroll"
          >
            {[
              { id: 'report' as const, label: 'Report' },
              { id: 'evidence' as const, label: 'Evidence' },
              { id: 'eval' as const, label: 'Eval & Trace' },
              { id: 'memory' as const, label: 'Memory' },
            ].map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative min-h-[46px] shrink-0 px-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{item.label}</span>
                  {active && (
                    <span
                      className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full"
                      style={{ backgroundColor: accentColor }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {!activeRun && tab !== 'memory' ? (
            <div className="rounded-3xl border border-white/[0.07] bg-[#111117] px-6 py-12 text-center space-y-2">
              <h3 className="text-base font-display font-semibold text-white">Ready to synthesize</h3>
              <p className="mx-auto max-w-md text-xs text-zinc-400 leading-relaxed">
                Launch a research query to spin up concurrent specialist agents, fuse overlapping sources, run optional Tree-of-Thought debate, and inspect eight real evaluation scores.
              </p>
            </div>
          ) : (
            <>
              {tab === 'report' && activeRun && (
                <article className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 sm:p-7 space-y-6">
                  {/* Editorial Dossier Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-5">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-[11px] text-zinc-400 tabular-nums">
                        {activeRun.plan.intent.intent}
                        <span className="mx-1.5 text-zinc-600">·</span>
                        {activeRun.plan.reasoningMode === 'tot_debate' ? 'ToT + Debate' : 'Direct reasoning'}
                        <span className="mx-1.5 text-zinc-600">·</span>
                        {activeRun.reasoning.modelUsed}
                      </p>
                      <h2 className="text-xl sm:text-2xl font-display font-semibold tracking-tight text-white leading-snug">
                        {activeRun.query}
                      </h2>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right tabular-nums">
                        <p className="text-[10px] text-zinc-500">Confidence</p>
                        <p className="text-lg font-display font-bold text-white">
                          {Math.round(activeRun.reflection.confidence * 100)}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSpeakText(`${activeRun.reasoning.summary} ${activeRun.reasoning.recommendation}`)}
                        aria-label="Speak report summary"
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
                      >
                        <Volume2 className="h-4 w-4" />
                        <span>Speak</span>
                      </button>
                    </div>
                  </div>

                  {/* Executive Summary */}
                  <section className="space-y-2 max-w-3xl">
                    <h3 className="text-xs font-medium text-zinc-400">Executive summary</h3>
                    <p className="text-[15px] leading-relaxed text-zinc-100">{activeRun.reasoning.summary}</p>
                  </section>

                  {/* Recommendation Surface */}
                  <section
                    className="rounded-2xl border border-white/[0.08] p-5 space-y-1.5"
                    style={{
                      backgroundImage: `linear-gradient(135deg, ${accentColor}14 0%, rgba(255,255,255,0.02) 100%)`,
                    }}
                  >
                    <h3 className="text-xs font-semibold" style={{ color: accentColor }}>
                      Recommended path
                    </h3>
                    <p className="text-sm leading-relaxed text-white">{activeRun.reasoning.recommendation}</p>
                  </section>

                  {/* Debate Triptych */}
                  {activeRun.reasoning.debateNotes && (
                    <section className="space-y-2.5">
                      <h3 className="text-xs font-medium text-zinc-400">Deliberation branches</h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-2">
                          <div className="h-0.5 w-8 rounded-full bg-emerald-400" />
                          <p className="text-xs font-semibold text-emerald-400">Pro branch</p>
                          <p className="text-xs leading-relaxed text-zinc-300">{activeRun.reasoning.debateNotes.pro}</p>
                        </div>
                        <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-2">
                          <div className="h-0.5 w-8 rounded-full bg-amber-400" />
                          <p className="text-xs font-semibold text-amber-400">Con branch</p>
                          <p className="text-xs leading-relaxed text-zinc-300">{activeRun.reasoning.debateNotes.con}</p>
                        </div>
                        <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-2">
                          <div className="h-0.5 w-8 rounded-full" style={{ backgroundColor: accentColor }} />
                          <p className="text-xs font-semibold text-white">Synthesis</p>
                          <p className="text-xs leading-relaxed text-zinc-300">{activeRun.reasoning.debateNotes.synthesis}</p>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Comparison Matrix */}
                  {activeRun.reasoning.comparisonPoints.length > 0 && (
                    <section className="space-y-2.5 overflow-x-auto ultron-scroll">
                      <h3 className="text-xs font-medium text-zinc-400">Comparison matrix</h3>
                      <table className="w-full min-w-[540px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-white/[0.08] text-zinc-400">
                            <th className="py-2.5 pr-4 font-medium">Subject</th>
                            <th className="py-2.5 pr-4 font-medium">Strengths</th>
                            <th className="py-2.5 pr-4 font-medium">Tradeoffs</th>
                            <th className="py-2.5 font-medium">Best for</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                          {activeRun.reasoning.comparisonPoints.map((p, idx) => (
                            <tr key={idx} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-4 font-semibold text-white whitespace-nowrap">{p.subject}</td>
                              <td className="py-3 pr-4 leading-relaxed">{p.strengths}</td>
                              <td className="py-3 pr-4 text-zinc-400 leading-relaxed">{p.tradeoffs}</td>
                              <td className="py-3 leading-relaxed">{p.bestFor}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  )}

                  {/* Claim Verification Ledger */}
                  <section className="space-y-2.5 border-t border-white/[0.07] pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-zinc-400">Claim verification audit</h3>
                      <span
                        className={`text-xs font-medium ${
                          activeRun.verification.passed ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {activeRun.verification.passed ? 'Passed' : 'Needs review'} · {activeRun.verification.method}
                      </span>
                    </div>
                    <ul className="divide-y divide-white/[0.06]">
                      {activeRun.verification.checks.map((c, idx) => {
                        const pct = Math.max(4, Math.min(100, Math.round(c.overlapScore * 100)));
                        const barColor =
                          c.status === 'supported' ? '#34d399' : c.status === 'partial' ? '#fbbf24' : '#fb7185';
                        return (
                          <li key={idx} className="py-3 space-y-2 text-xs">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-zinc-200 leading-relaxed">{c.claim}</p>
                              <span
                                className="shrink-0 font-mono tabular-nums font-medium"
                                style={{ color: barColor }}
                              >
                                {c.status} {c.overlapScore.toFixed(2)}
                              </span>
                            </div>
                            <div className="h-1 w-full max-w-xs overflow-hidden rounded-full bg-white/[0.06]">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${pct}%`, backgroundColor: barColor }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>

                  {(activeRun.reflection.signals.length > 0 || activeRun.reflection.gaps.length > 0) && (
                    <div className="border-t border-white/[0.07] pt-4 text-xs text-zinc-400 space-y-1.5">
                      {activeRun.reflection.signals.map((s, i) => (
                        <p key={`s${i}`} className="flex items-center gap-2 text-zinc-300">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                          <span>{s}</span>
                        </p>
                      ))}
                      {activeRun.reflection.gaps.map((g, i) => (
                        <p key={`g${i}`} className="text-zinc-400">Gap · {g}</p>
                      ))}
                    </div>
                  )}
                </article>
              )}

              {tab === 'evidence' && activeRun && (
                <div className="space-y-4">
                  {/* Context Selection Visual Bar */}
                  <div className="rounded-2xl border border-white/[0.08] bg-[#111117] p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-white">Context budget compression</span>
                      <span className="font-mono tabular-nums text-zinc-400">
                        {activeRun.contextStats.selectedCount}/{activeRun.contextStats.totalAvailable} items · ~{activeRun.contextStats.estimatedTokensSaved} tokens saved
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{ width: `${compressionRatio}%`, backgroundColor: accentColor }}
                      />
                    </div>
                    <p className="text-[11px] text-zinc-500 tabular-nums">
                      Sent {activeRun.contextStats.selectedChars.toLocaleString()} of {activeRun.contextStats.rawChars.toLocaleString()} chars to reasoning ({compressionRatio}%). Verification inspected the full un-truncated pool.
                    </p>
                  </div>

                  {activeRun.fusedKnowledge.clusters.map((cluster) => (
                    <section key={cluster.label} className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                        <h3 className="text-sm font-display font-semibold text-white">{cluster.label}</h3>
                        <span className="text-[11px] text-zinc-400">
                          {cluster.sources.join(', ')}
                          {cluster.crossSourceAgreement ? ' · cross-source agreement' : ''}
                          {cluster.contradiction ? ' · tradeoff detected' : ''}
                        </span>
                      </div>
                      <ul className="divide-y divide-white/[0.06]">
                        {cluster.evidence.map((ev) => (
                          <li key={ev.id} className="py-3 text-xs space-y-1.5">
                            <div className="flex items-start justify-between gap-3">
                              <span className="font-medium text-white">{ev.sourceTitle}</span>
                              {ev.sourceUrl && isSafeExternalUrl(ev.sourceUrl) && (
                                <a
                                  href={ev.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex shrink-0 items-center gap-1 text-zinc-400 hover:text-white"
                                >
                                  <span>Source</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                            <p className="text-zinc-300 leading-relaxed">{ev.claim}</p>
                            <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                              {ev.agent} · {ev.tool} · rel {ev.relevanceScore.toFixed(2)} · conf {ev.confidence.toFixed(2)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}

              {tab === 'eval' && activeRun && (
                <div className="space-y-4">
                  <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
                    <h2 className="text-sm font-display font-semibold text-white">Evaluation scorecard</h2>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs tabular-nums">
                      {[
                        { label: 'Faithfulness', val: activeRun.evalScores.faithfulness, fmt: (v: number | null) => v === null ? 'n/a' : v.toFixed(2), max: 1 },
                        { label: 'Hallucination', val: activeRun.evalScores.hallucinationRate, fmt: (v: number | null) => v === null ? 'n/a' : v.toFixed(2), max: 1 },
                        { label: 'Citation acc.', val: activeRun.evalScores.citationAccuracy, fmt: (v: number | null) => v === null ? 'n/a' : v.toFixed(2), max: 1 },
                        { label: 'Retrieval (heur.)', val: activeRun.evalScores.retrievalQuality, fmt: (v: number | null) => v === null ? 'n/a' : String(v), max: 1 },
                        { label: 'Planning eff.', val: activeRun.evalScores.planningEfficiency, fmt: (v: number | null) => v === null ? 'n/a' : String(v), max: 1 },
                        { label: 'Tool usage', val: activeRun.evalScores.toolUsageQuality, fmt: (v: number | null) => v === null ? 'n/a' : String(v), max: 1 },
                      ].map((m) => (
                        <div key={m.label} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3">
                          <MetricRadial value={m.val} max={m.max} color={accentColor} />
                          <div className="min-w-0">
                            <p className="text-[11px] text-zinc-500 truncate">{m.label}</p>
                            <p className="text-base font-display font-semibold text-white">{m.fmt(m.val)}</p>
                          </div>
                        </div>
                      ))}
                      <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3 flex flex-col justify-center">
                        <p className="text-[11px] text-zinc-500">Tokens (in / out)</p>
                        <p className="mt-0.5 text-sm font-mono font-semibold text-white">
                          {activeRun.evalScores.totalInputTokens} / {activeRun.evalScores.totalOutputTokens}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3 flex flex-col justify-center">
                        <p className="text-[11px] text-zinc-500">Total latency</p>
                        <p className="mt-0.5 text-base font-display font-semibold text-white">
                          {activeRun.evalScores.latencyMs}ms
                        </p>
                      </div>
                    </div>
                    <div className="border-t border-white/[0.06] pt-3 space-y-1 text-[11px] text-zinc-400">
                      <p>{activeRun.evalBreakdown.faithfulnessNote}</p>
                      <p>{activeRun.evalBreakdown.retrievalNote}</p>
                      <p>{activeRun.evalBreakdown.planningNote}</p>
                      <p>{activeRun.evalBreakdown.toolUsageNote}</p>
                    </div>
                  </section>

                  <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
                    <h2 className="text-sm font-display font-semibold text-white">Pipeline latency waterfall</h2>
                    <div className="space-y-2.5">
                      {Object.entries(activeRun.nodeTimingsMs).map(([node, ms]) => (
                        <div key={node} className="flex items-center gap-3 text-xs tabular-nums">
                          <span className="w-28 shrink-0 text-zinc-400 truncate">{node}</span>
                          <div className="h-2.5 flex-1 rounded-full bg-white/[0.06] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-[width] duration-300"
                              style={{
                                width: `${Math.max(4, Math.round((ms / maxTiming) * 100))}%`,
                                backgroundColor: accentColor,
                              }}
                            />
                          </div>
                          <span className="w-16 text-right font-mono text-zinc-200">{ms}ms</span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 overflow-x-auto ultron-scroll">
                    <h2 className="text-sm font-display font-semibold text-white">ToolRegistry trace (redacted)</h2>
                    <table className="mt-3 w-full min-w-[480px] text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-zinc-400">
                          <th className="py-2 pr-3 font-medium">Agent</th>
                          <th className="py-2 pr-3 font-medium">Tool</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium text-right">Items</th>
                          <th className="py-2 font-medium text-right">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05] text-zinc-200">
                        {activeRun.toolCalls.map((tc) => (
                          <tr key={tc.id} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 pr-3">{tc.agent}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-300">{tc.tool}</td>
                            <td className={`py-2.5 pr-3 font-medium ${tc.status === 'ok' ? 'text-emerald-400' : tc.status === 'error' ? 'text-rose-400' : 'text-zinc-400'}`}>
                              {tc.status}
                            </td>
                            <td className="py-2.5 pr-3 text-right">{tc.resultCount}</td>
                            <td className="py-2.5 font-mono text-right">{tc.latencyMs}ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                </div>
              )}

              {tab === 'memory' && (
                <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-display font-semibold text-white">
                      Semantic memory ({workspace.memories.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      Each takeaway remains linked to its source run — deleting a run cascades and removes its memory.
                    </p>
                  </div>
                  {workspace.memories.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">No semantic memories stored yet.</p>
                  ) : (
                    <ul className="divide-y divide-white/[0.06]">
                      {workspace.memories.map((mem) => (
                        <li key={mem.id} className="py-3.5 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-500 tabular-nums">
                            <span>{mem.topic} · {mem.runId}</span>
                            <span className="font-mono">{Math.round(mem.confidence * 100)}% conf</span>
                          </div>
                          <p className="text-sm leading-relaxed text-zinc-100">{mem.takeaway}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
