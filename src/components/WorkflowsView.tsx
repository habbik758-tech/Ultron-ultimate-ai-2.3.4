import { useMemo, useState } from 'react';
import {
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  GitBranch,
  Layers,
  Loader2,
  Play,
  Plus,
  Repeat,
  ShieldCheck,
  Trash2,
  Volume2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  executionStages,
  GITHUB_CI_WORKFLOWS,
  parseWorkflowToml,
  type WorkflowDefinition,
  type WorkflowNodeType,
  type WorkflowRunResult,
  type WorkflowStepResult,
} from '../lib/workflowEngine';
import { getAccentInk } from './M3UI';

interface WorkflowsViewProps {
  workflows: WorkflowDefinition[];
  runs: WorkflowRunResult[];
  running: boolean;
  error: string | null;
  accentColor: string;
  onRunWorkflow: (wf: WorkflowDefinition, input: string) => void;
  onAddWorkflow: (wf: WorkflowDefinition) => void;
  onDeleteWorkflow: (id: string) => void;
  onSpeakText: (text: string) => void;
}

const SAMPLE_TOML = `[workflow]
name = "Quick Summary Flow"
description = "Draft and enforce a concise length gate."

[[workflow.nodes]]
id = "draft"
type = "agent"
label = "Draft Notes"
agent = "simple"
prompt = "Summarize the topic in 3 short bullet points."

[[workflow.nodes]]
id = "gate"
type = "condition"
label = "Length Gate"
condition_expr = "min_len:20"

[[workflow.edges]]
source = "draft"
target = "gate"`;

const NODE_TYPE_STYLE: Record<WorkflowNodeType, { label: string; color: string }> = {
  agent: { label: 'Agent', color: '#a78bfa' },
  tool: { label: 'Tool', color: '#38bdf8' },
  condition: { label: 'Gate', color: '#fbbf24' },
  transform: { label: 'Transform', color: '#34d399' },
  parallel: { label: 'Parallel', color: '#fb7185' },
  loop: { label: 'Loop', color: '#f472b6' },
};

function NodeIcon({ type, fallback }: { type: WorkflowNodeType; fallback: string }) {
  const color = NODE_TYPE_STYLE[type]?.color ?? fallback;
  if (type === 'tool') return <Wrench className="h-4 w-4 shrink-0" style={{ color }} />;
  if (type === 'condition') return <ShieldCheck className="h-4 w-4 shrink-0" style={{ color }} />;
  if (type === 'transform') return <Layers className="h-4 w-4 shrink-0" style={{ color }} />;
  if (type === 'loop') return <Repeat className="h-4 w-4 shrink-0" style={{ color }} />;
  return <GitBranch className="h-4 w-4 shrink-0" style={{ color }} />;
}

/** Compact SVG silhouette showing a workflow's real stage topology */
function MiniDagPreview({
  wf,
  accentColor,
}: {
  wf: WorkflowDefinition;
  accentColor: string;
}) {
  const stages = useMemo(() => {
    try {
      return executionStages(wf);
    } catch {
      return [];
    }
  }, [wf]);

  const width = 120;
  const height = 40;
  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const cols = Math.max(1, stages.length);
    stages.forEach((stage, cIdx) => {
      const x = cols === 1 ? width / 2 : 12 + (cIdx / (cols - 1)) * (width - 24);
      const rows = stage.length;
      stage.forEach((nid, rIdx) => {
        const y = rows === 1 ? height / 2 : 9 + (rIdx / (rows - 1)) * (height - 18);
        map.set(nid, { x, y });
      });
    });
    return map;
  }, [stages]);

  if (stages.length === 0) return null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-10 w-28 shrink-0"
      aria-hidden="true"
    >
      {wf.edges.map((edge, idx) => {
        const a = positions.get(edge.source);
        const b = positions.get(edge.target);
        if (!a || !b) return null;
        const midX = (a.x + b.x) / 2;
        return (
          <path
            key={`${edge.source}-${edge.target}-${idx}`}
            d={`M ${a.x} ${a.y} C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y}`}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1.25"
          />
        );
      })}
      {wf.nodes.map((node) => {
        const p = positions.get(node.id);
        if (!p) return null;
        const color = NODE_TYPE_STYLE[node.nodeType]?.color ?? accentColor;
        return (
          <circle
            key={node.id}
            cx={p.x}
            cy={p.y}
            r="3.2"
            fill={color}
            stroke="#0B0B10"
            strokeWidth="1.2"
          />
        );
      })}
    </svg>
  );
}

/** Wide interactive SVG topology diagram connecting stages horizontally */
function WorkflowGraphDiagram({
  wf,
  stages,
  stepByNodeId,
  accentColor,
}: {
  wf: WorkflowDefinition;
  stages: string[][];
  stepByNodeId: Map<string, WorkflowStepResult>;
  accentColor: string;
}) {
  const maxRows = Math.max(1, ...stages.map((s) => s.length));
  const vbWidth = Math.max(520, stages.length * 168);
  const vbHeight = Math.max(132, maxRows * 52 + 24);

  const layout = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const cols = Math.max(1, stages.length);
    const padX = 82;
    const usableW = vbWidth - padX * 2;
    stages.forEach((stage, cIdx) => {
      const x = cols === 1 ? vbWidth / 2 : padX + (cIdx / (cols - 1)) * usableW;
      const rows = stage.length;
      const padY = 30;
      const usableH = vbHeight - padY * 2;
      stage.forEach((nid, rIdx) => {
        const y = rows === 1 ? vbHeight / 2 : padY + (rIdx / (rows - 1)) * usableH;
        map.set(nid, { x, y });
      });
    });
    return map;
  }, [stages, vbWidth, vbHeight]);

  if (stages.length === 0) return null;

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#0B0B10] px-2 py-3 ultron-scroll">
      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="mx-auto block h-auto min-w-[460px] w-full"
        role="img"
        aria-label={`Pipeline graph for ${wf.name}`}
      >
        <defs>
          <linearGradient id="wf-edge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.65" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.28)" />
          </linearGradient>
        </defs>

        {/* Stage lane guide lines */}
        {stages.map((stage, cIdx) => {
          const firstPos = layout.get(stage[0]);
          if (!firstPos) return null;
          return (
            <g key={`lane-${cIdx}`}>
              <line
                x1={firstPos.x}
                y1={14}
                x2={firstPos.x}
                y2={vbHeight - 10}
                stroke="rgba(255,255,255,0.05)"
                strokeDasharray="3 4"
              />
              <text
                x={firstPos.x}
                y={12}
                textAnchor="middle"
                fill="rgba(161,161,170,0.75)"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                S{cIdx + 1}
              </text>
            </g>
          );
        })}

        {/* Edges */}
        {wf.edges.map((edge, idx) => {
          const a = layout.get(edge.source);
          const b = layout.get(edge.target);
          if (!a || !b) return null;
          const x1 = a.x + 56;
          const x2 = b.x - 56;
          const midX = (x1 + x2) / 2;
          const done = stepByNodeId.get(edge.source)?.success;
          return (
            <path
              key={`${edge.source}-${edge.target}-${idx}`}
              d={`M ${x1} ${a.y} C ${midX} ${a.y}, ${midX} ${b.y}, ${x2} ${b.y}`}
              fill="none"
              stroke={done ? 'url(#wf-edge-grad)' : 'rgba(255,255,255,0.16)'}
              strokeWidth={done ? 2 : 1.4}
            />
          );
        })}

        {/* Nodes */}
        {wf.nodes.map((node) => {
          const p = layout.get(node.id);
          if (!p) return null;
          const step = stepByNodeId.get(node.id);
          const color = NODE_TYPE_STYLE[node.nodeType]?.color ?? accentColor;
          const stroke = step
            ? step.success
              ? 'rgba(52,211,153,0.6)'
              : 'rgba(251,113,133,0.6)'
            : 'rgba(255,255,255,0.12)';
          const label = node.label.length > 15 ? `${node.label.slice(0, 14)}…` : node.label;
          return (
            <g key={node.id} transform={`translate(${p.x - 56}, ${p.y - 16})`}>
              <rect
                width="112"
                height="32"
                rx="10"
                fill="#14141B"
                stroke={stroke}
                strokeWidth="1.2"
              />
              <circle cx="13" cy="16" r="4" fill={color} />
              <text
                x="23"
                y="19.5"
                fill="#f4f4f5"
                fontSize="10"
                fontFamily="DM Sans, sans-serif"
                fontWeight="500"
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function WorkflowsView({
  workflows,
  runs,
  running,
  error,
  accentColor,
  onRunWorkflow,
  onAddWorkflow,
  onDeleteWorkflow,
  onSpeakText,
}: WorkflowsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(() => workflows[0]?.id ?? '');
  const [input, setInput] = useState('OpenUltron local-first voice AI roadmap');
  const [showImport, setShowImport] = useState(false);
  const [tomlText, setTomlText] = useState(SAMPLE_TOML);
  const [tomlError, setTomlError] = useState<string | null>(null);
  const [showCiList, setShowCiList] = useState(false);
  const [expandedStep, setExpandedStep] = useState<string | null>(null);

  const accInk = getAccentInk(accentColor);

  const selected = useMemo(
    () => workflows.find((w) => w.id === selectedId) ?? workflows[0],
    [workflows, selectedId]
  );

  const stages = useMemo(() => {
    if (!selected) return [];
    try {
      return executionStages(selected);
    } catch {
      return [];
    }
  }, [selected]);

  const latestRunForSelected = useMemo(
    () => runs.find((r) => r.workflowId === selected?.id) ?? null,
    [runs, selected]
  );

  const stepByNodeId = useMemo(() => {
    const map = new Map<string, WorkflowStepResult>();
    for (const s of latestRunForSelected?.steps ?? []) {
      map.set(s.nodeId, s);
    }
    return map;
  }, [latestRunForSelected]);

  const maxStepMs = useMemo(() => {
    const steps = latestRunForSelected?.steps ?? [];
    return Math.max(1, ...steps.map((s) => s.durationMs));
  }, [latestRunForSelected]);

  const parallelStageCount = useMemo(
    () => stages.filter((s) => s.length > 1).length,
    [stages]
  );

  const handleImportToml = () => {
    setTomlError(null);
    const parsed = parseWorkflowToml(tomlText);
    if (parsed.error || !parsed.workflow) {
      setTomlError(parsed.error || 'Could not parse workflow TOML.');
      return;
    }
    onAddWorkflow(parsed.workflow);
    setSelectedId(parsed.workflow.id);
    setShowImport(false);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      {/* Studio Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(circle at 14% 0%, ${accentColor}22 0%, transparent 48%), radial-gradient(circle at 90% 95%, rgba(167, 139, 250, 0.14) 0%, transparent 46%)`,
        }}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-xl">
            <p className="text-xs font-medium text-zinc-400">Multi-stage pipeline engine</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Workflows
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Orchestrate parallel agent steps, tool lookups, transforms, and quality gates across directed graphs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-5 border-t border-white/[0.07] pt-3 sm:border-t-0 sm:pt-0">
              <div>
                <p className="text-xs text-zinc-500">Templates</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-white">
                  {workflows.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Stages</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-violet-300">
                  {stages.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Total runs</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-300">
                  {runs.length}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowImport((v) => !v)}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#0B0B10] px-4 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/[0.07] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" style={{ color: accentColor }} />
              <span>{showImport ? 'Close TOML' : 'Import TOML'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* TOML Importer Drawer */}
      {showImport && (
        <section className="rounded-3xl border border-white/[0.1] bg-[#111117] p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Import TOML workflow
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Paste any <span className="font-mono text-zinc-300">[[workflow.nodes]]</span> and{' '}
                <span className="font-mono text-zinc-300">[[workflow.edges]]</span> graph supporting agent, tool, condition, and transform nodes.
              </p>
            </div>
            <Code2 className="h-5 w-5 shrink-0 text-zinc-400" />
          </div>
          <textarea
            value={tomlText}
            onChange={(e) => setTomlText(e.target.value)}
            rows={10}
            aria-label="Workflow TOML definition"
            className="mt-4 w-full rounded-2xl border border-white/[0.1] bg-[#0B0B10] p-3.5 font-mono text-xs leading-relaxed text-zinc-100 outline-none focus:border-white/30"
          />
          {tomlError && (
            <p className="mt-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {tomlError}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="min-h-[42px] rounded-xl border border-white/[0.1] px-4 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportToml}
              className="min-h-[42px] rounded-xl px-4 text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: accentColor, color: accInk }}
            >
              Validate & Add
            </button>
          </div>
        </section>
      )}

      {/* Template Gallery */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {workflows.map((wf) => {
          const active = wf.id === selected?.id;
          let stageCount = 0;
          try {
            stageCount = executionStages(wf).length;
          } catch {
            stageCount = 0;
          }
          return (
            <button
              key={wf.id}
              type="button"
              onClick={() => setSelectedId(wf.id)}
              className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#14141D]'
                  : 'border-white/[0.07] bg-[#111117] hover:bg-white/[0.04]'
              }`}
              style={
                active
                  ? {
                      borderColor: `${accentColor}88`,
                      backgroundImage: `radial-gradient(circle at 100% 0%, ${accentColor}16 0%, transparent 55%)`,
                    }
                  : undefined
              }
            >
              <div className="flex w-full items-start justify-between gap-2">
                <p className="font-display text-sm font-semibold text-white">{wf.name}</p>
                {!wf.builtIn && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Delete ${wf.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteWorkflow(wf.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.stopPropagation();
                        onDeleteWorkflow(wf.id);
                      }
                    }}
                    className="rounded-lg p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>

              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                {wf.description}
              </p>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {wf.nodes.length} nodes · {stageCount} stages
                </span>
                <MiniDagPreview wf={wf} accentColor={accentColor} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Workflow Studio Canvas */}
      {selected && (
        <section className="space-y-5 rounded-3xl border border-white/[0.08] bg-[#111117] p-5 sm:p-6">
          {/* Runner Bar */}
          <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-end">
            <label className="flex-1">
              <span className="text-xs font-medium text-zinc-400">Workflow input</span>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Enter a topic, goal, or code snippet…"
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/30"
              />
            </label>
            <button
              type="button"
              disabled={running}
              onClick={() => onRunWorkflow(selected, input)}
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-opacity disabled:opacity-60 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: accInk }}
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Running stages…</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>Run workflow</span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Graph Topology Overview */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-white">{selected.name}</h2>
                <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                  {stages.length} execution stages · {parallelStageCount} parallel · {selected.edges.length} edges
                </p>
              </div>
              {latestRunForSelected && (
                <p className="font-mono text-xs tabular-nums text-zinc-400">
                  Last run {(latestRunForSelected.totalDurationMs / 1000).toFixed(1)}s
                  {latestRunForSelected.modelUsed ? ` · ${latestRunForSelected.modelUsed}` : ''}
                </p>
              )}
            </div>

            <WorkflowGraphDiagram
              wf={selected}
              stages={stages}
              stepByNodeId={stepByNodeId}
              accentColor={accentColor}
            />
          </div>

          {/* Connected Stage Execution Lanes */}
          <div className="space-y-2">
            {stages.map((stageNodeIds, idx) => {
              const isParallel = stageNodeIds.length > 1;
              return (
                <div key={idx}>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5 sm:p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="font-mono text-xs text-zinc-300 tabular-nums">
                        Stage {String(idx + 1).padStart(2, '0')}
                        <span className="text-zinc-500">
                          {' · '}
                          {isParallel ? `${stageNodeIds.length} parallel branches` : 'Sequential step'}
                        </span>
                      </p>
                    </div>

                    <div
                      className={`grid gap-3 ${
                        stageNodeIds.length >= 3
                          ? 'grid-cols-1 md:grid-cols-3'
                          : stageNodeIds.length === 2
                          ? 'grid-cols-1 md:grid-cols-2'
                          : 'grid-cols-1'
                      }`}
                    >
                      {stageNodeIds.map((nid) => {
                        const node = selected.nodes.find((n) => n.id === nid);
                        if (!node) return null;
                        const step = stepByNodeId.get(nid);
                        const isExpanded = expandedStep === nid;
                        const meta = NODE_TYPE_STYLE[node.nodeType];
                        const durationPct = step
                          ? Math.max(8, Math.round((step.durationMs / maxStepMs) * 100))
                          : 0;

                        return (
                          <div
                            key={nid}
                            className="rounded-xl border border-white/[0.08] bg-[#14141C] p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <div
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-[#0B0B10]"
                                >
                                  <NodeIcon type={node.nodeType} fallback={accentColor} />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-white">
                                    {node.label}
                                  </p>
                                  <p className="font-mono text-[11px] text-zinc-500">
                                    {meta?.label ?? node.nodeType} · {node.id}
                                  </p>
                                </div>
                              </div>
                              {step ? (
                                step.success ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                ) : (
                                  <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                                )
                              ) : running ? (
                                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-500" />
                              ) : null}
                            </div>

                            {step && (
                              <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-2.5">
                                <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                                  <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                      width: `${durationPct}%`,
                                      backgroundColor: step.success
                                        ? meta?.color ?? accentColor
                                        : '#fb7185',
                                    }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setExpandedStep(isExpanded ? null : nid)}
                                  className="flex w-full items-center justify-between text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
                                >
                                  <span className="font-mono tabular-nums">{step.durationMs}ms</span>
                                  <span className="inline-flex items-center gap-1">
                                    {isExpanded ? 'Hide output' : 'View output'}
                                    {isExpanded ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                </button>
                                {isExpanded && (
                                  <p className="rounded-xl bg-[#0B0B10] p-3 text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap">
                                    {step.output}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {idx < stages.length - 1 && (
                    <div className="flex justify-center py-1" aria-hidden="true">
                      <ArrowDown className="h-4 w-4 text-zinc-600" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Final Output Sheet */}
          {latestRunForSelected && (
            <div
              className="rounded-2xl border border-white/[0.1] bg-[#14141D] p-5"
              style={{
                backgroundImage: `radial-gradient(circle at 100% 0%, ${accentColor}12 0%, transparent 50%)`,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Final workflow output
                  </h3>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-zinc-400">
                    {latestRunForSelected.steps.filter((s) => s.success).length}/{latestRunForSelected.steps.length} steps succeeded
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSpeakText(latestRunForSelected.finalOutput)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="h-4 w-4" style={{ color: accentColor }} />
                  <span>Speak with Ultron voice</span>
                </button>
              </div>
              <p className="mt-3.5 max-w-3xl text-sm leading-relaxed text-zinc-100 whitespace-pre-wrap">
                {latestRunForSelected.finalOutput}
              </p>
            </div>
          )}
        </section>
      )}

      {/* Upstream CI/CD Pipelines Reference */}
      <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5">
        <button
          type="button"
          onClick={() => setShowCiList((v) => !v)}
          className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div>
            <h2 className="font-display text-sm font-semibold text-white">
              OpenUltron CI/CD workflows
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              {GITHUB_CI_WORKFLOWS.length} automation pipelines in .github/workflows
            </p>
          </div>
          {showCiList ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
        </button>

        {showCiList && (
          <ul className="mt-4 divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {GITHUB_CI_WORKFLOWS.map((ci) => (
              <li
                key={ci.file}
                className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-mono text-xs text-zinc-200">{ci.file}</span>
                <span className="text-xs text-zinc-400">{ci.purpose}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
