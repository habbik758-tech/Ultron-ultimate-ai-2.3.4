import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  Download,
  Edit3,
  GitMerge,
  Moon,
  Plus,
  RefreshCw,
  Search,
  ShieldOff,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  AFFECTIVE_PRESETS,
  computeSurprisal,
  DEFAULT_MNEMOS_FLAGS,
  exportMnemosJson,
  isSuppressedByTombstone,
  recallMnemos,
  type AffectivePresetKey,
  type MnemosEngram,
  type MnemosFlags,
  type MnemosKind,
  type MnemosScope,
  type MnemosWorkspaceState,
} from '../lib/mnemosEngine';
import { getAccentInk } from './M3UI';

export interface ReconsolidationEvaluation {
  verdict: 'new' | 'supersede' | 'merge' | 'conflict';
  targetId: string | null;
  kind: MnemosKind;
  surprisal: number;
  valence: number;
  arousal: number;
  reasoning: string;
  mergedContent: string;
  tags: string[];
  suggestedLinkIds: string[];
  originalContent: string;
}

interface MnemosViewProps {
  workspace: MnemosWorkspaceState;
  reconsolidating: boolean;
  sleeping: boolean;
  handoffLoading: boolean;
  embeddingId: string | null;
  queryEmbedding: number[] | null;
  error: string | null;
  accentColor: string;
  onSelectScope: (scope: MnemosScope) => void;
  onUpdateFlags: (patch: Partial<MnemosFlags>) => void;
  onUpdateAffect: (preset: AffectivePresetKey, valence?: number, arousal?: number) => void;
  onStoreEngram: (input: {
    scope: MnemosScope;
    kind: MnemosKind;
    content: string;
    source: string;
    tags: string[];
    surprisal?: number;
    valence?: number;
    arousal?: number;
    linkIds?: string[];
  }) => { ok: boolean; reason?: string };
  onEvaluateReconsolidation: (content: string, scope: MnemosScope) => Promise<ReconsolidationEvaluation | null>;
  onApplyReconsolidation: (ev: ReconsolidationEvaluation, scope: MnemosScope, source: string) => void;
  onCorrectEngram: (
    engramId: string,
    expectedVersion: number,
    newContent: string,
    reason: string
  ) => { ok: boolean; error?: string };
  onForgetEngram: (engramId: string, reason: string) => void;
  onRemoveTombstone: (tombstoneId: string) => void;
  onRecordRecallPlasticity: (hitIds: string[]) => void;
  onEmbedEngram: (engram: MnemosEngram) => void;
  onPrepareQueryEmbed: (query: string) => void;
  onRunSleep: (scope: MnemosScope) => void;
  onGenerateHandoff: (scope: MnemosScope) => void;
  onUpdateHandoffSummary: (scope: MnemosScope, summary: string) => void;
  onImportJson: (raw: string) => void;
  onSpeakText: (text: string) => void;
}

type SurfaceTab = 'recall' | 'capture' | 'handoff' | 'journal';

const SCOPES: Array<{ id: MnemosScope; label: string }> = [
  { id: 'project', label: 'Project' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'global', label: 'Global' },
];

const KINDS: MnemosKind[] = ['fact', 'decision', 'incident', 'architecture', 'preference', 'reflection'];

const KIND_COLOR: Record<MnemosKind, string> = {
  fact: '#38bdf8',
  decision: '#a78bfa',
  incident: '#fb7185',
  architecture: '#34d399',
  preference: '#fbbf24',
  reflection: '#c084fc',
};

export function MnemosView({
  workspace,
  reconsolidating,
  sleeping,
  handoffLoading,
  embeddingId,
  queryEmbedding,
  error,
  accentColor,
  onSelectScope,
  onUpdateFlags,
  onUpdateAffect,
  onStoreEngram,
  onEvaluateReconsolidation,
  onApplyReconsolidation,
  onCorrectEngram,
  onForgetEngram,
  onRemoveTombstone,
  onRecordRecallPlasticity,
  onEmbedEngram,
  onPrepareQueryEmbed,
  onRunSleep,
  onGenerateHandoff,
  onUpdateHandoffSummary,
  onImportJson,
  onSpeakText,
}: MnemosViewProps) {
  const [surface, setSurface] = useState<SurfaceTab>('recall');
  const [query, setQuery] = useState('');
  const [includeGlobal, setIncludeGlobal] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [capContent, setCapContent] = useState('');
  const [capKind, setCapKind] = useState<MnemosKind>('fact');
  const [capSource, setCapSource] = useState('manual-note');
  const [capTags, setCapTags] = useState('');
  const [capMessage, setCapMessage] = useState<string | null>(null);
  const [pendingEval, setPendingEval] = useState<ReconsolidationEvaluation | null>(null);

  const [editing, setEditing] = useState<MnemosEngram | null>(null);
  const [editText, setEditText] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [editingHandoff, setEditingHandoff] = useState(false);
  const [handoffDraft, setHandoffDraft] = useState('');

  const fileRef = useRef<HTMLInputElement | null>(null);
  const ink = getAccentInk(accentColor);

  const activeScopeEngrams = useMemo(
    () =>
      workspace.engrams.filter(
        (e) =>
          !e.suppressed &&
          !e.supersededBy &&
          (e.scope === workspace.activeScope || (includeGlobal && e.scope === 'global'))
      ),
    [includeGlobal, workspace.activeScope, workspace.engrams]
  );

  const totalLinks = useMemo(
    () => activeScopeEngrams.reduce((acc, e) => acc + e.links.length, 0),
    [activeScopeEngrams]
  );

  const recallResult = useMemo(
    () =>
      recallMnemos(workspace, query, {
        scope: workspace.activeScope,
        includeGlobal: workspace.activeScope === 'global' ? false : includeGlobal,
        queryEmbedding,
        limit: 12,
      }),
    [includeGlobal, query, queryEmbedding, workspace]
  );

  const displayedHits = useMemo(() => {
    if (!selectedNodeId) return recallResult.hits;
    return recallResult.hits.filter(
      (h) => h.engram.id === selectedNodeId || h.viaSpreadFrom === selectedNodeId
    );
  }, [recallResult.hits, selectedNodeId]);

  const liveSurprisal = useMemo(() => {
    if (!capContent.trim()) return 0;
    return computeSurprisal(capContent, workspace.engrams, workspace.activeScope);
  }, [capContent, workspace.activeScope, workspace.engrams]);

  const suppressedPreview = useMemo(() => {
    if (!capContent.trim()) return null;
    return isSuppressedByTombstone(workspace.tombstones, capContent, workspace.activeScope);
  }, [capContent, workspace.activeScope, workspace.tombstones]);

  const graphLayout = useMemo(() => {
    const nodes = activeScopeEngrams.slice(0, 12);
    const cx = 180;
    const cy = 122;
    const rx = nodes.length <= 3 ? 64 : 112;
    const ry = nodes.length <= 3 ? 50 : 78;
    const positions = new Map<string, { x: number; y: number }>();
    nodes.forEach((n, idx) => {
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
      positions.set(n.id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      });
    });
    const edges: Array<{ x1: number; y1: number; x2: number; y2: number; weight: number; fromId: string; toId: string }> = [];
    const seen = new Set<string>();
    for (const n of nodes) {
      const from = positions.get(n.id);
      if (!from) continue;
      for (const l of n.links) {
        const to = positions.get(l.targetId);
        if (!to) continue;
        const key = [n.id, l.targetId].sort().join('::');
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, weight: l.weight, fromId: n.id, toId: l.targetId });
      }
    }
    return { nodes, positions, edges };
  }, [activeScopeEngrams]);

  const enabledFlagsCount = useMemo(
    () =>
      [
        workspace.flags.surprisalGating,
        workspace.flags.affectiveRouting,
        workspace.flags.spreadingActivation,
        workspace.flags.reconsolidation,
        workspace.flags.recallGatedPlasticity,
      ].filter(Boolean).length,
    [workspace.flags]
  );

  const handleExport = () => {
    const json = exportMnemosJson(workspace);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mnemos-${workspace.activeScope}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCaptureSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCapMessage(null);
    const text = capContent.trim();
    if (text.length < 4) return;

    if (workspace.flags.reconsolidation) {
      const ev = await onEvaluateReconsolidation(text, workspace.activeScope);
      if (ev) {
        setPendingEval(ev);
        return;
      }
    }

    const tags = capTags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 5);
    const res = onStoreEngram({
      scope: workspace.activeScope,
      kind: capKind,
      content: text,
      source: capSource.trim() || 'manual-note',
      tags,
    });
    if (res.ok) {
      setCapContent('');
      setCapTags('');
      setCapMessage('Stored in active scope.');
    } else {
      setCapMessage(res.reason || 'Skipped by memory gate.');
    }
  };

  const handleSaveCorrection = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = onCorrectEngram(editing.id, editing.version, editText, editReason.trim() || 'Updated fact');
    if (!res.ok) {
      setEditError(res.error || 'Could not apply correction.');
      return;
    }
    setEditing(null);
    setEditError(null);
  };

  const currentHandoff = workspace.handoffs[workspace.activeScope];
  const scopeJournal = workspace.journal.filter((j) => j.scope === workspace.activeScope || j.scope === 'global');

  const toggleAllBiomimetic = (enabled: boolean) => {
    onUpdateFlags({
      surprisalGating: enabled,
      affectiveRouting: enabled,
      spreadingActivation: enabled,
      reconsolidation: enabled,
      recallGatedPlasticity: enabled,
    });
  };

  // Map valence [-1..1] & arousal [0..1] into SVG compass coordinates
  const affectX = 24 + ((Math.max(-1, Math.min(1, workspace.currentAffect.valence)) + 1) / 2) * 192;
  const affectY = 128 - Math.max(0, Math.min(1, workspace.currentAffect.arousal)) * 104;

  const flagList = [
    { key: 'surprisalGating' as const, label: 'Surprisal gate', desc: 'Skip low-novelty noise' },
    { key: 'affectiveRouting' as const, label: 'Affective routing', desc: 'Weight by live state' },
    { key: 'spreadingActivation' as const, label: 'Spread links', desc: 'Traverse connected traces' },
    { key: 'reconsolidation' as const, label: 'Reconsolidation', desc: 'AI merge/conflict check' },
    { key: 'recallGatedPlasticity' as const, label: 'Recall plasticity', desc: 'Strengthen used memories' },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:py-8 space-y-6">
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />

      {/* Vault Header */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(ellipse 55% 90% at 10% 0%, rgba(167,139,250,0.16) 0%, transparent 62%), radial-gradient(ellipse 45% 75% at 95% 100%, ${accentColor}16 0%, transparent 60%)`,
        }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-zinc-400">Biomimetic continuity vault</p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
              Mnemos Vault
            </h1>
            <p className="text-xs text-zinc-400 tabular-nums">
              {activeScopeEngrams.length} active engrams
              <span className="mx-2 text-zinc-600">·</span>
              {totalLinks} associative links
              <span className="mx-2 text-zinc-600">·</span>
              {workspace.tombstones.length} tombstones
              <span className="mx-2 text-zinc-600">·</span>
              {enabledFlagsCount}/5 biomimetic active
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Inline Scope Segmented Switcher */}
            <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#09090D] p-1">
              {SCOPES.map((s) => {
                const active = workspace.activeScope === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedNodeId(null);
                      onSelectScope(s.id);
                    }}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={sleeping || activeScopeEngrams.length === 0}
              onClick={() => onRunSleep(workspace.activeScope)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-45 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: ink }}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>{sleeping ? 'Consolidating…' : 'Sleep upkeep'}</span>
            </button>

            <button
              type="button"
              onClick={handleExport}
              aria-label="Export Mnemos JSON"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label="Import Mnemos JSON"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import</span>
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Signature Instrument Deck: Constellation Map + Affective Compass */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        {/* Associative Engram Constellation */}
        <section className="lg:col-span-7 flex flex-col rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold text-white">Engram constellation</h2>
              <p className="text-[11px] text-zinc-400">
                Select a memory node to isolate its linked cluster in Recall
              </p>
            </div>
            <div className="flex items-center gap-3">
              {workspace.activeScope !== 'global' && (
                <label className="inline-flex min-h-[36px] items-center gap-2 text-[11px] text-zinc-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={includeGlobal}
                    onChange={(e) => setIncludeGlobal(e.target.checked)}
                    className="h-3.5 w-3.5"
                    style={{ accentColor }}
                  />
                  <span>Include global</span>
                </label>
              )}
              {selectedNodeId && (
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="text-[11px] font-medium hover:underline cursor-pointer"
                  style={{ color: accentColor }}
                >
                  Clear filter
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-[230px] rounded-2xl border border-white/[0.06] bg-[#08080C] overflow-hidden">
            <svg viewBox="0 0 360 244" className="h-full w-full" role="img" aria-label="Associative memory constellation">
              {/* Orbital reference rings */}
              <ellipse cx="180" cy="122" rx="54" ry="38" fill="none" stroke="rgba(255,255,255,0.04)" strokeDasharray="3 4" />
              <ellipse cx="180" cy="122" rx="112" ry="78" fill="none" stroke="rgba(255,255,255,0.06)" />
              <ellipse cx="180" cy="122" rx="146" ry="102" fill="none" stroke="rgba(255,255,255,0.03)" />

              {graphLayout.edges.map((edge, i) => {
                const active = selectedNodeId && (edge.fromId === selectedNodeId || edge.toId === selectedNodeId);
                return (
                  <line
                    key={i}
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    stroke={active ? accentColor : 'rgba(255,255,255,0.16)'}
                    strokeOpacity={selectedNodeId && !active ? 0.2 : 0.85}
                    strokeWidth={active ? 2.4 : Math.max(0.9, edge.weight * 1.8)}
                  />
                );
              })}

              {graphLayout.nodes.length === 0 && (
                <text x="180" y="126" textAnchor="middle" fill="#71717a" fontSize="11">
                  Capture engrams in this scope to form associative links
                </text>
              )}

              {graphLayout.nodes.map((node) => {
                const pos = graphLayout.positions.get(node.id);
                if (!pos) return null;
                const isSelected = selectedNodeId === node.id;
                const baseColor = KIND_COLOR[node.kind] || '#a78bfa';
                const shortLabel = node.tags[0] || node.kind;
                return (
                  <g
                    key={node.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedNodeId((prev) => (prev === node.id ? null : node.id))}
                  >
                    {isSelected && (
                      <circle cx={pos.x} cy={pos.y} r="18" fill={accentColor} fillOpacity="0.14" stroke={accentColor} strokeWidth="1" />
                    )}
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={isSelected ? 11 : 6.5 + Math.min(4, node.strength * 2.5)}
                      fill={isSelected ? accentColor : baseColor}
                      fillOpacity={selectedNodeId && !isSelected ? 0.38 : 0.92}
                      stroke="#08080C"
                      strokeWidth="2"
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 22}
                      textAnchor="middle"
                      fill={isSelected ? '#ffffff' : '#a1a1aa'}
                      fontSize="9.5"
                      fontWeight={isSelected ? '600' : '400'}
                    >
                      {shortLabel.slice(0, 13)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400">
            {KINDS.map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 capitalize">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: KIND_COLOR[k] }} />
                <span>{k}</span>
              </span>
            ))}
          </div>
        </section>

        {/* Operational Affective Compass */}
        <section className="lg:col-span-5 flex flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold text-white">Affective compass</h2>
              <p className="text-[11px] text-zinc-400">
                Valence × Arousal state weighting recall priority
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
              V {workspace.currentAffect.valence.toFixed(2)} · A {workspace.currentAffect.arousal.toFixed(2)}
            </span>
          </div>

          <div className="rounded-2xl border border-white/[0.06] bg-[#08080C] p-2">
            <svg viewBox="0 0 240 150" className="w-full h-36" role="img" aria-label="Valence and arousal coordinate plot">
              <line x1="120" y1="16" x2="120" y2="136" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <line x1="20" y1="76" x2="220" y2="76" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x="120" y="13" textAnchor="middle" fill="#71717a" fontSize="8">High arousal</text>
              <text x="120" y="146" textAnchor="middle" fill="#71717a" fontSize="8">Calm</text>
              <text x="16" y="79" textAnchor="start" fill="#71717a" fontSize="8">Critical</text>
              <text x="224" y="79" textAnchor="end" fill="#71717a" fontSize="8">Positive</text>
              <circle cx={affectX} cy={affectY} r="14" fill={accentColor} fillOpacity="0.16" />
              <circle cx={affectX} cy={affectY} r="5.5" fill={accentColor} stroke="#08080C" strokeWidth="2" />
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(AFFECTIVE_PRESETS) as AffectivePresetKey[]).map((key) => {
              const p = AFFECTIVE_PRESETS[key];
              const active = workspace.currentAffect.preset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onUpdateAffect(key)}
                  className={`min-h-[42px] rounded-xl border px-3 text-left text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-white/25 bg-white/[0.1] text-white'
                      : 'border-white/[0.06] bg-[#0B0B10] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Biomimetic Module Toggle Strip */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">Biomimetic modules</h2>
            <p className="text-[11px] text-zinc-500">
              Opt in individually to compare cognitive retrieval against plain explicit recall.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => toggleAllBiomimetic(enabledFlagsCount < 5)}
              className="min-h-[38px] text-xs font-medium hover:underline cursor-pointer whitespace-nowrap"
              style={{ color: accentColor }}
            >
              {enabledFlagsCount < 5 ? 'Enable all' : 'Baseline only'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateFlags({ ...DEFAULT_MNEMOS_FLAGS })}
              className="min-h-[38px] text-xs text-zinc-500 hover:text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              Reset defaults
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {flagList.map((item) => {
            const on = workspace.flags[item.key];
            return (
              <label
                key={item.key}
                className={`flex min-h-[62px] items-start justify-between gap-2.5 rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  on
                    ? 'border-white/20 bg-white/[0.06]'
                    : 'border-white/[0.06] bg-[#0B0B10] hover:border-white/[0.14]'
                }`}
              >
                <div className="min-w-0">
                  <p className={`text-xs font-medium ${on ? 'text-white' : 'text-zinc-300'}`}>{item.label}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500 leading-snug">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => onUpdateFlags({ [item.key]: e.target.checked })}
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{ accentColor }}
                />
              </label>
            );
          })}
        </div>

        {workspace.flags.surprisalGating && (
          <div className="flex flex-wrap items-center gap-4 border-t border-white/[0.06] pt-3 text-xs">
            <span className="text-zinc-400">Surprisal novelty gate threshold</span>
            <input
              type="range"
              min={0.1}
              max={0.85}
              step={0.05}
              value={workspace.flags.surprisalThreshold}
              onChange={(e) => onUpdateFlags({ surprisalThreshold: Number(e.target.value) })}
              className="flex-1 min-w-[160px] max-w-xs cursor-pointer"
              style={{ accentColor }}
            />
            <span className="font-mono tabular-nums text-white">{workspace.flags.surprisalThreshold.toFixed(2)}</span>
          </div>
        )}
      </section>

      {/* Continuity Surface Tabs */}
      <section className="space-y-4">
        <nav
          aria-label="Mnemos continuity tabs"
          className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] ultron-scroll"
        >
          {[
            { id: 'recall' as const, label: 'Recall' },
            { id: 'capture' as const, label: 'Capture' },
            { id: 'handoff' as const, label: 'Handoff' },
            { id: 'journal' as const, label: 'Journal & Tombstones' },
          ].map((tab) => {
            const active = surface === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSurface(tab.id)}
                className={`relative min-h-[46px] shrink-0 px-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>{tab.label}</span>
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

        {surface === 'recall' && (
          <div className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Recall decisions, incidents, preferences…"
                  aria-label="Recall query"
                  className="min-h-[46px] w-full rounded-xl border border-white/12 bg-[#0B0B10] pl-10 pr-3 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!query.trim()}
                onClick={() => {
                  onPrepareQueryEmbed(query);
                  if (workspace.flags.recallGatedPlasticity && displayedHits.length > 0) {
                    onRecordRecallPlasticity(displayedHits.slice(0, 3).map((h) => h.engram.id));
                  }
                }}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-4 text-xs font-medium text-zinc-100 hover:bg-white/[0.1] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Activity className="h-4 w-4" />
                <span>{queryEmbedding ? 'Vector active' : 'Embed query'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 tabular-nums">
              <span>
                {displayedHits.length} result(s) · {recallResult.suppressedCount} suppressed by tombstones
              </span>
              {workspace.flags.spreadingActivation && (
                <span>Spreading activation · {recallResult.activatedIds.length} seed(s)</span>
              )}
            </div>

            {displayedHits.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-500">
                No matching engrams in this scope. Try clearing the search or switching scopes.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {displayedHits.map((hit) => {
                  const e = hit.engram;
                  const kindColor = KIND_COLOR[e.kind] || accentColor;
                  const sum = Math.max(0.01, hit.lexical + hit.semantic + hit.affect + hit.spread);
                  return (
                    <article
                      key={e.id}
                      className="flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                          <span className="truncate">
                            <span className="font-medium capitalize" style={{ color: kindColor }}>{e.kind}</span>
                            {' · '}
                            {e.scope} · v{e.version} · {e.source}
                          </span>
                          <span className="font-mono tabular-nums text-white shrink-0">
                            {hit.score.toFixed(2)}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-zinc-100">{e.content}</p>
                        {/* Stacked 4-Signal Relevance Strip */}
                        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]" title={`L ${hit.lexical.toFixed(2)} · S ${hit.semantic.toFixed(2)} · A ${hit.affect.toFixed(2)} · Sp ${hit.spread.toFixed(2)}`}>
                          <div style={{ width: `${(hit.lexical / sum) * 100}%`, backgroundColor: '#38bdf8' }} />
                          <div style={{ width: `${(hit.semantic / sum) * 100}%`, backgroundColor: '#a78bfa' }} />
                          <div style={{ width: `${(hit.affect / sum) * 100}%`, backgroundColor: '#fbbf24' }} />
                          <div style={{ width: `${(hit.spread / sum) * 100}%`, backgroundColor: '#34d399' }} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2.5">
                        <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                          Str {e.strength.toFixed(2)} · Surp {e.surprisal.toFixed(2)} · ×{e.recallCount}
                          {e.embedding ? ' · Vec' : ''}
                          {hit.viaSpreadFrom ? ' · Linked' : ''}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onSpeakText(e.content)}
                            aria-label="Speak engram"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={embeddingId === e.id}
                            onClick={() => onEmbedEngram(e)}
                            aria-label="Embed engram"
                            className="min-h-[38px] rounded-lg px-2 text-[11px] text-zinc-300 hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
                          >
                            {embeddingId === e.id ? '…' : e.embedding ? 'Re-embed' : 'Embed'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(e);
                              setEditText(e.content);
                              setEditReason('');
                              setEditError(null);
                            }}
                            aria-label="Correct engram"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onForgetEngram(e.id, 'Manually suppressed')}
                            aria-label="Forget and suppress engram"
                            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-500 hover:bg-white/[0.08] hover:text-rose-400 cursor-pointer"
                          >
                            <ShieldOff className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {surface === 'capture' && (
          <form onSubmit={(e) => void handleCaptureSubmit(e)} className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-display font-semibold text-white">
                Capture engram ({workspace.activeScope})
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Explicit scoped memory with provenance, live surprisal novelty check, and reconsolidation preview.
              </p>
            </div>

            <textarea
              rows={4}
              value={capContent}
              onChange={(e) => {
                setCapContent(e.target.value);
                setCapMessage(null);
              }}
              placeholder="Write a durable decision, incident fix, architecture rule, or user preference…"
              className="w-full rounded-2xl border border-white/12 bg-[#0B0B10] p-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />

            {capContent.trim() && (
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-3.5 space-y-2 text-xs tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={suppressedPreview ? 'text-rose-400 font-medium' : 'text-zinc-300'}>
                    {suppressedPreview
                      ? `Blocked by tombstone: "${suppressedPreview.reason}"`
                      : `Estimated surprisal: ${liveSurprisal.toFixed(2)} ${
                          workspace.flags.surprisalGating
                            ? liveSurprisal >= workspace.flags.surprisalThreshold
                              ? '· Passes gate'
                              : `· Below threshold (${workspace.flags.surprisalThreshold.toFixed(2)})`
                            : '· Gate off'
                        }`}
                  </span>
                </div>
                {!suppressedPreview && (
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full transition-[width] duration-150"
                      style={{
                        width: `${Math.min(100, Math.round(liveSurprisal * 100))}%`,
                        backgroundColor:
                          workspace.flags.surprisalGating && liveSurprisal < workspace.flags.surprisalThreshold
                            ? '#f59e0b'
                            : accentColor,
                      }}
                    />
                    {workspace.flags.surprisalGating && (
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white"
                        style={{ left: `${Math.min(99, Math.round(workspace.flags.surprisalThreshold * 100))}%` }}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={capKind}
                onChange={(e) => setCapKind(e.target.value as MnemosKind)}
                aria-label="Engram kind"
                className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-sm text-white focus:outline-none"
              >
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={capSource}
                onChange={(e) => setCapSource(e.target.value)}
                placeholder="Source (e.g. voice-fix)"
                aria-label="Source provenance"
                className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-sm text-white focus:outline-none"
              />
              <input
                type="text"
                value={capTags}
                onChange={(e) => setCapTags(e.target.value)}
                placeholder="Tags (comma-separated)"
                aria-label="Tags"
                className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-sm text-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={reconsolidating || capContent.trim().length < 4 || Boolean(suppressedPreview)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-5 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                style={{ backgroundColor: accentColor, color: ink }}
              >
                <Plus className="h-4 w-4" />
                <span>
                  {reconsolidating
                    ? 'Evaluating…'
                    : workspace.flags.reconsolidation
                    ? 'Evaluate & store'
                    : 'Store engram'}
                </span>
              </button>
              <button
                type="button"
                disabled={reconsolidating || capContent.trim().length < 4}
                onClick={async () => {
                  const ev = await onEvaluateReconsolidation(capContent.trim(), workspace.activeScope);
                  if (ev) setPendingEval(ev);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-zinc-200 hover:bg-white/[0.09] disabled:opacity-45 cursor-pointer"
              >
                <GitMerge className="h-4 w-4" />
                <span>Preview reconsolidation</span>
              </button>
            </div>

            {capMessage && <p className="text-xs text-zinc-300">{capMessage}</p>}

            {pendingEval && (
              <div className="rounded-2xl border border-white/15 bg-[#0B0B10] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Reconsolidation verdict: {pendingEval.verdict}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    surprisal {pendingEval.surprisal.toFixed(2)} · V {pendingEval.valence.toFixed(2)} · A {pendingEval.arousal.toFixed(2)}
                  </span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">{pendingEval.reasoning}</p>
                <p className="rounded-xl border border-white/[0.08] bg-[#14141B] p-3 text-xs text-zinc-100">
                  {pendingEval.mergedContent}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyReconsolidation(pendingEval, workspace.activeScope, capSource.trim() || 'reconsolidated');
                      setPendingEval(null);
                      setCapContent('');
                      setCapTags('');
                      setCapMessage(`Applied (${pendingEval.verdict}).`);
                    }}
                    className="min-h-[42px] rounded-xl px-4 text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    Apply {pendingEval.verdict}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingEval(null)}
                    className="min-h-[42px] rounded-xl border border-white/12 px-4 text-xs text-zinc-300 hover:bg-white/[0.06] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {surface === 'handoff' && (
          <div className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-semibold text-white">
                  Session handoff ({workspace.activeScope})
                </h2>
                <p className="text-[11px] text-zinc-500">
                  Updated {new Date(currentHandoff.updatedAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSpeakText(currentHandoff.summary)}
                  aria-label="Speak handoff"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.09] cursor-pointer"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={handoffLoading}
                  onClick={() => onGenerateHandoff(workspace.activeScope)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: accentColor, color: ink }}
                >
                  <RefreshCw className={`h-4 w-4 ${handoffLoading ? 'animate-spin' : ''}`} />
                  <span>{handoffLoading ? 'Refreshing…' : 'Refresh handoff'}</span>
                </button>
              </div>
            </div>

            {editingHandoff ? (
              <div className="space-y-2.5">
                <textarea
                  rows={4}
                  value={handoffDraft}
                  onChange={(e) => setHandoffDraft(e.target.value)}
                  className="w-full rounded-xl border border-white/12 bg-[#0B0B10] p-3 text-sm text-white focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateHandoffSummary(workspace.activeScope, handoffDraft.trim());
                      setEditingHandoff(false);
                    }}
                    className="min-h-[42px] rounded-xl px-4 text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    Save summary
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingHandoff(false)}
                    className="min-h-[42px] rounded-xl border border-white/12 px-4 text-xs text-zinc-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-5 space-y-2">
                <p className="text-sm leading-relaxed text-zinc-100">{currentHandoff.summary}</p>
                <button
                  type="button"
                  onClick={() => {
                    setHandoffDraft(currentHandoff.summary);
                    setEditingHandoff(true);
                  }}
                  className="text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: accentColor }}
                >
                  Edit summary
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-white">Active priorities</h3>
                <ul className="space-y-1.5 text-xs text-zinc-400 leading-relaxed">
                  {currentHandoff.activePriorities.length === 0 ? (
                    <li>None recorded yet.</li>
                  ) : (
                    currentHandoff.activePriorities.map((p, idx) => <li key={idx}>· {p}</li>)
                  )}
                </ul>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-white">Open questions</h3>
                <ul className="space-y-1.5 text-xs text-zinc-400 leading-relaxed">
                  {currentHandoff.openQuestions.length === 0 ? (
                    <li>No open questions.</li>
                  ) : (
                    currentHandoff.openQuestions.map((q, idx) => <li key={idx}>· {q}</li>)
                  )}
                </ul>
              </div>
            </div>
          </div>
        )}

        {surface === 'journal' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
              <h2 className="text-sm font-display font-semibold text-white">Episodic journal</h2>
              <ul className="divide-y divide-white/[0.06]">
                {scopeJournal.slice(0, 20).map((entry) => (
                  <li key={entry.id} className="py-3 text-xs space-y-0.5">
                    <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                      {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {entry.action} · {entry.scope}
                    </span>
                    <p className="text-zinc-200 leading-relaxed">{entry.summary}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
              <div>
                <h2 className="text-sm font-display font-semibold text-white">
                  Forget tombstones ({workspace.tombstones.length})
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Matching memories stay suppressed across recalls and JSON replay imports.
                </p>
              </div>
              {workspace.tombstones.length === 0 ? (
                <p className="py-6 text-xs text-zinc-500">No suppressed memories.</p>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {workspace.tombstones.map((t) => (
                    <li key={t.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0 text-xs space-y-0.5">
                        <p className="text-zinc-200 truncate">{t.preview}</p>
                        <p className="text-zinc-500 font-mono text-[11px]">
                          {t.scope} · {t.reason} · {t.fingerprint}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveTombstone(t.id)}
                        aria-label="Lift suppression tombstone"
                        className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </section>

      {/* Expected-Version Correction Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleSaveCorrection}
            className="max-h-[88dvh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-3xl border border-white/12 bg-[#13131A] p-5 ultron-scroll"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-white">
                Correct engram (expected v{editing.version})
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close correction modal"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={4}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="w-full rounded-xl border border-white/12 bg-[#0B0B10] p-3 text-sm text-white focus:outline-none"
            />
            <input
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Reason for revision (supersedes prior version)"
              className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-sm text-white focus:outline-none"
            />
            {editError && <p className="text-xs text-rose-400">{editError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-h-[44px] rounded-xl border border-white/12 px-4 text-xs text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl px-5 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: accentColor, color: ink }}
              >
                Save v{editing.version + 1}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
