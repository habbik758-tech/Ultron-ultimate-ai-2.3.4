import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  Layers,
  Network,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  buildEntityGraph,
  exportHindsightBankJson,
  NETWORK_META,
  recallTemprRrf,
  type HindsightBank,
  type HindsightDisposition,
  type HindsightFact,
  type HindsightNetwork,
  type HindsightWorkspaceState,
} from '../lib/hindsightEngine';
import { getAccentInk } from './M3UI';

type OpTab = 'retain' | 'recall' | 'reflect';

interface HindsightViewProps {
  workspace: HindsightWorkspaceState;
  retaining: boolean;
  reflecting: boolean;
  embeddingId: string | null;
  recalling: boolean;
  queryEmbedding: number[] | null;
  error: string | null;
  accentColor: string;
  onSelectBank: (bankId: string) => void;
  onCreateBank: (name: string, background: string) => void;
  onDeleteBank: (bankId: string) => void;
  onUpdateDisposition: (bankId: string, patch: Partial<HindsightDisposition>) => void;
  onRetain: (bankId: string, content: string, context: string) => void;
  onDeleteFact: (bankId: string, factId: string) => void;
  onEmbedFact: (bankId: string, fact: HindsightFact) => void;
  onPrepareQueryEmbed: (query: string) => void;
  onReflect: (bankId: string, query: string, networks: HindsightNetwork[]) => void;
  onImportBank: (rawJson: string) => void;
  onSpeakText: (text: string) => void;
}

const NETWORK_ORDER: HindsightNetwork[] = ['world', 'experience', 'observation', 'opinion'];

const NETWORK_COLOR: Record<HindsightNetwork, string> = {
  world: '#38bdf8',
  experience: '#34d399',
  observation: '#a78bfa',
  opinion: '#fbbf24',
};

const RETAIN_SAMPLES = [
  'Yesterday I fixed a WebSocket bug by disabling HMR in Vite preview. I think keeping dev configs minimal prevents random disconnects.',
  'User said they prefer concise Hinglish answers on mobile and dislike robotic browser speech.',
];

const REFLECT_SAMPLES = [
  'What lessons did we learn from past quota errors?',
  'Which engineering beliefs do we hold strongly right now?',
];

export function HindsightView({
  workspace,
  retaining,
  reflecting,
  embeddingId,
  recalling,
  queryEmbedding,
  error,
  accentColor,
  onSelectBank,
  onCreateBank,
  onDeleteBank,
  onUpdateDisposition,
  onRetain,
  onDeleteFact,
  onEmbedFact,
  onPrepareQueryEmbed,
  onReflect,
  onImportBank,
  onSpeakText,
}: HindsightViewProps) {
  const bank: HindsightBank =
    workspace.banks.find((b) => b.id === workspace.activeBankId) ?? workspace.banks[0];

  const [opTab, setOpTab] = useState<OpTab>('retain');
  const [networkFilter, setNetworkFilter] = useState<'all' | HindsightNetwork>('all');
  const [creatingBank, setCreatingBank] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [newBankBg, setNewBankBg] = useState('');

  const [retainText, setRetainText] = useState('');
  const [retainContext, setRetainContext] = useState('');
  const [recallQuery, setRecallQuery] = useState('');
  const [tokenBudget, setTokenBudget] = useState(1200);
  const [reflectQuery, setReflectQuery] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ink = getAccentInk(accentColor);

  const counts = useMemo(() => {
    const map: Record<HindsightNetwork, number> = {
      world: 0,
      experience: 0,
      observation: 0,
      opinion: 0,
    };
    for (const f of bank.facts) map[f.network] += 1;
    return map;
  }, [bank.facts]);

  const graph = useMemo(() => buildEntityGraph(bank.facts), [bank.facts]);

  const filteredFacts = useMemo(() => {
    if (networkFilter === 'all') return bank.facts;
    return bank.facts.filter((f) => f.network === networkFilter);
  }, [bank.facts, networkFilter]);

  const recallHits = useMemo(
    () =>
      recallTemprRrf(bank.facts, recallQuery, {
        topK: 10,
        maxTokens: tokenBudget,
        networks: networkFilter === 'all' ? undefined : [networkFilter],
        queryEmbedding: recallQuery.trim() ? queryEmbedding : null,
      }),
    [bank.facts, networkFilter, queryEmbedding, recallQuery, tokenBudget]
  );

  const graphPositions = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>();
    const total = graph.nodes.length;
    if (total === 0) return pos;
    const cx = 170;
    const cy = 116;
    const rx = total <= 4 ? 80 : 118;
    const ry = total <= 4 ? 60 : 78;
    graph.nodes.forEach((node, idx) => {
      const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
      pos.set(node.id, {
        x: Math.round(cx + Math.cos(angle) * rx),
        y: Math.round(cy + Math.sin(angle) * ry),
      });
    });
    return pos;
  }, [graph.nodes]);

  // Live CARA Disposition Triangle coordinates
  const radarPoints = useMemo(() => {
    const cx = 110;
    const cy = 78;
    const maxR = 54;
    const sk = bank.disposition.skepticism / 5;
    const lit = bank.disposition.literalism / 5;
    const emp = bank.disposition.empathy / 5;
    const pt = (angleDeg: number, ratio: number) => {
      const rad = ((angleDeg - 90) * Math.PI) / 180;
      return `${Math.round(cx + Math.cos(rad) * maxR * ratio)},${Math.round(cy + Math.sin(rad) * maxR * ratio)}`;
    };
    return {
      outer: [pt(0, 1), pt(120, 1), pt(240, 1)].join(' '),
      mid: [pt(0, 0.5), pt(120, 0.5), pt(240, 0.5)].join(' '),
      value: [pt(0, sk), pt(120, lit), pt(240, emp)].join(' '),
    };
  }, [bank.disposition]);

  const handleExport = () => {
    const content = exportHindsightBankJson(bank);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bank.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'hindsight_bank'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onImportBank(reader.result);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCreateBankSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newBankName.trim()) return;
    onCreateBank(newBankName.trim(), newBankBg.trim());
    setNewBankName('');
    setNewBankBg('');
    setCreatingBank(false);
  };

  const handleRetainSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!retainText.trim() || retaining) return;
    onRetain(bank.id, retainText.trim(), retainContext.trim());
    setRetainText('');
    setRetainContext('');
  };

  const handleRecallSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!recallQuery.trim()) return;
    onPrepareQueryEmbed(recallQuery.trim());
  };

  const handleReflectSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!reflectQuery.trim() || reflecting) return;
    onReflect(
      bank.id,
      reflectQuery.trim(),
      networkFilter === 'all' ? NETWORK_ORDER : [networkFilter]
    );
    setReflectQuery('');
  };

  const embeddedCount = bank.facts.filter((f) => Boolean(f.embedding?.length)).length;
  const totalFacts = Math.max(1, bank.facts.length);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:py-8 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Editorial Studio Header */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(ellipse 60% 90% at 88% 0%, rgba(56,189,248,0.14) 0%, transparent 62%), radial-gradient(ellipse 50% 80% at 8% 100%, ${accentColor}16 0%, transparent 60%)`,
        }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-zinc-400">Four-network memory studio</p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
              Hindsight Banks
            </h1>
            <p className="text-xs text-zinc-400 tabular-nums">
              {bank.facts.length} facts
              <span className="mx-2 text-zinc-600">·</span>
              {embeddedCount} embedded
              <span className="mx-2 text-zinc-600">·</span>
              {graph.nodes.length} entities
              <span className="mx-2 text-zinc-600">·</span>
              {bank.reflections.length} reflections
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export bank</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatingBank((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: ink }}
            >
              <Plus className="h-4 w-4" />
              <span>{creatingBank ? 'Close' : 'New bank'}</span>
            </button>
          </div>
        </div>

        {/* Bank Switcher Strip */}
        <div className="mt-5 flex items-center gap-2 overflow-x-auto border-t border-white/[0.07] pt-4 pb-1 ultron-scroll">
          {workspace.banks.map((b) => {
            const active = b.id === bank.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBank(b.id)}
                className={`inline-flex min-h-[46px] shrink-0 items-center gap-2.5 rounded-2xl border px-4 text-left transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-white/25 bg-white/[0.09] text-white'
                    : 'border-white/[0.07] bg-[#0B0B10]/80 text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Layers className="h-3.5 w-3.5 shrink-0" style={active ? { color: accentColor } : undefined} />
                <span className="text-xs font-medium">{b.name}</span>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500">{b.facts.length}</span>
              </button>
            );
          })}
          {workspace.banks.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteBank(bank.id)}
              aria-label={`Delete ${bank.name}`}
              className="flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center rounded-2xl text-zinc-500 hover:bg-white/[0.06] hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {creatingBank && (
        <form
          onSubmit={handleCreateBankSubmit}
          className="rounded-3xl border border-white/[0.1] bg-[#13131A] p-5 space-y-3"
        >
          <h2 className="text-sm font-display font-semibold text-white">Create isolated memory bank</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={newBankName}
              onChange={(e) => setNewBankName(e.target.value)}
              placeholder="Bank name (e.g. Support Agent)"
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white focus:border-white/35 focus:outline-none"
            />
            <input
              type="text"
              value={newBankBg}
              onChange={(e) => setNewBankBg(e.target.value)}
              placeholder="Background / domain purpose"
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white focus:border-white/35 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!newBankName.trim()}
            className="min-h-[44px] rounded-xl px-5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: accentColor, color: ink }}
          >
            Create bank
          </button>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Interactive 4-Network Index Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => setNetworkFilter('all')}
          className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
            networkFilter === 'all'
              ? 'border-white/25 bg-[#181822]'
              : 'border-white/[0.06] bg-[#111117] hover:border-white/[0.14]'
          }`}
        >
          <span className="text-[11px] text-zinc-400">All networks</span>
          <span className="mt-1 text-2xl font-display font-bold text-white tabular-nums">{bank.facts.length}</span>
          <div className="mt-2 h-1 w-full rounded-full" style={{ backgroundColor: accentColor }} />
        </button>
        {NETWORK_ORDER.map((net) => {
          const active = networkFilter === net;
          const color = NETWORK_COLOR[net];
          const pct = Math.round((counts[net] / totalFacts) * 100);
          return (
            <button
              key={net}
              type="button"
              onClick={() => setNetworkFilter(net)}
              className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                active
                  ? 'border-white/25 bg-[#181822]'
                  : 'border-white/[0.06] bg-[#111117] hover:border-white/[0.14]'
              }`}
            >
              <span className="text-[11px] text-zinc-400 truncate">{NETWORK_META[net].label}</span>
              <span className="mt-1 text-2xl font-display font-bold text-white tabular-nums">{counts[net]}</span>
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div className="h-full rounded-full" style={{ width: `${Math.max(4, pct)}%`, backgroundColor: color }} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Entity Graph & CARA Radar | Retain / Recall / Reflect Workbench */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr] lg:items-start">
        <aside className="space-y-4">
          {/* Interactive Entity Constellation */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Network className="h-4 w-4 text-zinc-400" />
                <h2 className="text-sm font-display font-semibold text-white">Entity constellation</h2>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                {graph.nodes.length} · {graph.edges.length}
              </span>
            </div>
            {graph.nodes.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500">Retain facts to grow the entity graph.</p>
            ) : (
              <>
                <svg
                  viewBox="0 0 340 232"
                  className="h-56 w-full rounded-2xl border border-white/[0.06] bg-[#08080C]"
                  role="img"
                  aria-label="Entity co-occurrence graph"
                >
                  <ellipse cx="170" cy="116" rx="118" ry="78" fill="none" stroke="rgba(255,255,255,0.04)" strokeDasharray="3 4" />
                  {graph.edges.map((edge) => {
                    const a = graphPositions.get(edge.source);
                    const b = graphPositions.get(edge.target);
                    if (!a || !b) return null;
                    return (
                      <line
                        key={`${edge.source}-${edge.target}`}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke="rgba(255,255,255,0.18)"
                        strokeWidth={Math.min(3, 0.8 + edge.weight * 0.6)}
                      />
                    );
                  })}
                  {graph.nodes.map((node) => {
                    const p = graphPositions.get(node.id);
                    if (!p) return null;
                    const r = Math.min(12, 5.5 + node.count * 1.6);
                    return (
                      <g
                        key={node.id}
                        className="cursor-pointer"
                        onClick={() => {
                          setRecallQuery(node.id);
                          setOpTab('recall');
                        }}
                      >
                        <circle cx={p.x} cy={p.y} r={r + 4} fill={accentColor} fillOpacity="0.12" />
                        <circle cx={p.x} cy={p.y} r={r} fill={accentColor} stroke="#08080C" strokeWidth="1.5" />
                        <text
                          x={p.x}
                          y={p.y + r + 12}
                          textAnchor="middle"
                          fontSize="9.5"
                          fill="#d4d4d8"
                        >
                          {node.id.slice(0, 14)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <p className="text-[11px] text-zinc-500">Tap any entity node to run TEMPR Recall.</p>
              </>
            )}
          </section>

          {/* CARA Disposition Triangle Instrument */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-display font-semibold text-white">Disposition (CARA)</h2>
              <p className="text-[11px] text-zinc-500">Shapes how Reflect weighs evidence and tone.</p>
            </div>

            <div className="flex justify-center rounded-2xl border border-white/[0.06] bg-[#08080C] py-2">
              <svg viewBox="0 0 220 144" className="h-36 w-full max-w-[220px]" role="img" aria-label="CARA disposition radar triangle">
                <polygon points={radarPoints.outer} fill="none" stroke="rgba(255,255,255,0.1)" />
                <polygon points={radarPoints.mid} fill="none" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <polygon points={radarPoints.value} fill={accentColor} fillOpacity="0.22" stroke={accentColor} strokeWidth="2" />
                <text x="110" y="16" textAnchor="middle" fill="#a1a1aa" fontSize="9">Skepticism</text>
                <text x="174" y="122" textAnchor="middle" fill="#a1a1aa" fontSize="9">Literalism</text>
                <text x="46" y="122" textAnchor="middle" fill="#a1a1aa" fontSize="9">Empathy</text>
              </svg>
            </div>

            <div className="space-y-3">
              {(
                [
                  { key: 'skepticism', label: 'Skepticism' },
                  { key: 'literalism', label: 'Literalism' },
                  { key: 'empathy', label: 'Empathy' },
                ] as Array<{ key: keyof HindsightDisposition; label: string }>
              ).map(({ key, label }) => (
                <label key={key} className="block">
                  <div className="flex items-center justify-between text-xs text-zinc-300">
                    <span>{label}</span>
                    <span className="font-mono tabular-nums text-white">{bank.disposition[key]}/5</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={bank.disposition[key]}
                    onChange={(e) =>
                      onUpdateDisposition(bank.id, { [key]: Number(e.target.value) })
                    }
                    className="mt-1.5 w-full cursor-pointer"
                    style={{ accentColor }}
                  />
                </label>
              ))}
            </div>
          </section>
        </aside>

        {/* Right Main Area: Retain / Recall / Reflect */}
        <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-5 min-w-0">
          <nav
            role="tablist"
            aria-label="Hindsight operations"
            className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] ultron-scroll"
          >
            {(
              [
                { id: 'retain', label: 'Retain', icon: Plus },
                { id: 'recall', label: 'Recall (TEMPR)', icon: Search },
                { id: 'reflect', label: 'Reflect', icon: Sparkles },
              ] as Array<{ id: OpTab; label: string; icon: typeof Plus }>
            ).map(({ id, label, icon: Icon }) => {
              const active = opTab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setOpTab(id)}
                  className={`relative inline-flex min-h-[46px] shrink-0 items-center gap-1.5 px-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" style={active ? { color: accentColor } : undefined} />
                  <span>{label}</span>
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

          {/* RETAIN */}
          {opTab === 'retain' && (
            <div className="space-y-5">
              <form onSubmit={handleRetainSubmit} className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4">
                <p className="text-xs text-zinc-300">
                  Ingest a note, conversation, or lesson — Hindsight extracts atomic facts, entities, and networks.
                </p>
                <textarea
                  rows={3}
                  value={retainText}
                  onChange={(e) => setRetainText(e.target.value)}
                  placeholder="Paste text, user correction, or lesson learned…"
                  className="w-full rounded-xl border border-white/10 bg-[#13131A] p-3 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                />
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={retainContext}
                    onChange={(e) => setRetainContext(e.target.value)}
                    placeholder="Context label (optional, e.g. debug log)"
                    className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#13131A] px-3.5 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={retaining || !retainText.trim()}
                    className="min-h-[44px] rounded-xl px-5 text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    {retaining ? 'Extracting…' : 'Retain facts'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {RETAIN_SAMPLES.map((s, idx) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRetainText(s)}
                      className="min-h-[36px] rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Load sample 0{idx + 1}
                    </button>
                  ))}
                </div>
              </form>

              <div className="space-y-2.5">
                {filteredFacts.length === 0 ? (
                  <p className="py-10 text-center text-xs text-zinc-500">No facts in this network yet.</p>
                ) : (
                  filteredFacts.map((fact) => {
                    const netColor = NETWORK_COLOR[fact.network];
                    return (
                      <article
                        key={fact.id}
                        className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                          <span className="truncate">
                            <span className="font-medium" style={{ color: netColor }}>{NETWORK_META[fact.network].short}</span>
                            {fact.context ? ` · ${fact.context}` : ''}
                            {fact.network === 'opinion' ? ` · ${Math.round(fact.confidence * 100)}% conf` : ''}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={embeddingId === fact.id}
                              onClick={() => onEmbedFact(bank.id, fact)}
                              className="min-h-[34px] rounded-lg px-2.5 text-[11px] text-zinc-300 hover:bg-white/[0.07] cursor-pointer"
                            >
                              {embeddingId === fact.id
                                ? 'Indexing…'
                                : fact.embedding?.length
                                ? 'Embedded'
                                : 'Embed'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteFact(bank.id, fact.id)}
                              aria-label="Delete fact"
                              className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-500 hover:bg-white/[0.07] hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-sm leading-relaxed text-zinc-100">{fact.text}</p>
                        {fact.network === 'opinion' && (
                          <div className="h-1 w-full max-w-[200px] overflow-hidden rounded-full bg-white/[0.08]">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.round(fact.confidence * 100)}%`, backgroundColor: netColor }}
                            />
                          </div>
                        )}
                        {fact.entities.length > 0 && (
                          <p className="text-[11px] text-zinc-500">
                            Entities · {fact.entities.join(' · ')}
                          </p>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* RECALL (TEMPR + RRF) */}
          {opTab === 'recall' && (
            <div className="space-y-4">
              <form onSubmit={handleRecallSubmit} className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={recallQuery}
                    onChange={(e) => setRecallQuery(e.target.value)}
                    placeholder="Query (e.g. quota errors yesterday, voice trust)…"
                    className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#13131A] px-3.5 text-sm text-white focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={recalling || !recallQuery.trim()}
                    className="min-h-[44px] rounded-xl px-4 text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    {recalling ? 'Embedding…' : 'Vector boost'}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 text-xs text-zinc-400">
                  <span>
                    Token budget · <strong className="font-mono tabular-nums text-white">{tokenBudget}</strong>
                  </span>
                  <input
                    type="range"
                    min={150}
                    max={2500}
                    step={50}
                    value={tokenBudget}
                    onChange={(e) => setTokenBudget(Number(e.target.value))}
                    className="w-44 cursor-pointer"
                    style={{ accentColor }}
                  />
                </div>
              </form>

              <div className="space-y-2.5">
                {recallHits.map(({ fact, channels, approxTokens }) => {
                  const rankCells = [
                    { label: 'Semantic', rank: channels.semanticRank, color: '#a78bfa' },
                    { label: 'BM25', rank: channels.bm25Rank, color: '#38bdf8' },
                    { label: 'Graph', rank: channels.graphRank, color: '#34d399' },
                    { label: 'Temporal', rank: channels.temporalRank, color: '#fbbf24' },
                  ];
                  return (
                    <article
                      key={fact.id}
                      className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-400">
                        <span>
                          <span style={{ color: NETWORK_COLOR[fact.network] }}>{NETWORK_META[fact.network].short}</span>
                          {' · '}
                          RRF {channels.rrfScore} · ~{approxTokens} tok
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-zinc-100">{fact.text}</p>
                      <div className="grid grid-cols-4 gap-2 pt-1">
                        {rankCells.map((rc) => (
                          <div key={rc.label} className="space-y-1 text-[10px] font-mono tabular-nums">
                            <div className="flex justify-between text-zinc-500">
                              <span>{rc.label}</span>
                              <span className={rc.rank ? 'text-zinc-200' : 'text-zinc-600'}>
                                {rc.rank ? `#${rc.rank}` : '—'}
                              </span>
                            </div>
                            <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                              {rc.rank && (
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(18, 100 - (rc.rank - 1) * 18)}%`,
                                    backgroundColor: rc.color,
                                  }}
                                />
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* REFLECT (CARA) */}
          {opTab === 'reflect' && (
            <div className="space-y-4">
              <form onSubmit={handleReflectSubmit} className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4">
                <p className="text-xs text-zinc-400">
                  Synthesizes TEMPR-recalled facts with Disposition ({bank.disposition.skepticism}/5 skepticism ·{' '}
                  {bank.disposition.literalism}/5 literalism · {bank.disposition.empathy}/5 empathy).
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={reflectQuery}
                    onChange={(e) => setReflectQuery(e.target.value)}
                    placeholder="Ask a question to reflect across your memory bank…"
                    className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#13131A] px-3.5 text-sm text-white focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={reflecting || !reflectQuery.trim()}
                    className="min-h-[44px] rounded-xl px-5 text-xs font-semibold disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    {reflecting ? 'Reflecting…' : 'Reflect'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {REFLECT_SAMPLES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={reflecting}
                      onClick={() => onReflect(bank.id, q, NETWORK_ORDER)}
                      className="min-h-[36px] rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </form>

              <div className="space-y-3">
                {bank.reflections.length === 0 ? (
                  <p className="py-10 text-center text-xs text-zinc-500">
                    Run a reflection to synthesize insights and update opinions.
                  </p>
                ) : (
                  bank.reflections.map((ref) => (
                    <article
                      key={ref.id}
                      className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 border-b border-white/[0.06] pb-2.5">
                        <span className="truncate font-medium text-white">{ref.query}</span>
                        <span className="font-mono tabular-nums shrink-0 text-zinc-500">
                          {ref.citedIds.length} cited · {ref.opinionsUpdated} opinion(s)
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-zinc-100 whitespace-pre-wrap">
                        {ref.answer}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-zinc-500">
                        <span>
                          Skepticism {ref.disposition.skepticism} · Literalism {ref.disposition.literalism} · Empathy {ref.disposition.empathy}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSpeakText(ref.answer)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 text-zinc-400 hover:text-white cursor-pointer"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          <span>Speak</span>
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
