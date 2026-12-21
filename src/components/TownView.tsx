import { useMemo, useState, type FormEvent } from 'react';
import {
  Brain,
  CalendarClock,
  Download,
  FastForward,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Sun,
  Sunset,
  Moon,
  Sunrise,
  Volume2,
  X,
} from 'lucide-react';
import {
  exportTownSnapshot,
  formatClockShort,
  formatSimTime,
  getActivePlanBlock,
  getLocationName,
  retrieveTownMemories,
  shouldReflect,
  SMALLVILLE_LOCATIONS,
  type TownAgent,
  type TownLocation,
  type TownMemoryKind,
  type TownWorldState,
} from '../lib/generativeAgents';
import { getAccentInk } from './M3UI';

type InspectorTab = 'overview' | 'memory' | 'plan' | 'dialogue';

interface TownViewProps {
  world: TownWorldState;
  stepping: boolean;
  reflecting: boolean;
  planning: boolean;
  interviewing: boolean;
  autoRunning: boolean;
  error: string | null;
  accentColor: string;
  onStep: () => void;
  onToggleAutoRun: () => void;
  onReset: () => void;
  onInjectEvent: (locationId: string, text: string) => void;
  onTriggerReflect: (agentId: string) => void;
  onGeneratePlan: (agentId: string) => void;
  onAddObservation: (agentId: string, text: string, importance: number) => void;
  onInterviewAgent: (agentId: string, question: string) => void;
  onAddAgent: (agent: {
    name: string;
    role: string;
    traits: string;
    bio: string;
    homeLocationId: string;
    initialMemory: string;
  }) => void;
  onSpeakText: (text: string) => void;
}

const LOCATION_PALETTE: Record<
  TownLocation['kind'],
  { ground: string; roof: string; stroke: string; accent: string }
> = {
  cafe: { ground: '#241715', roof: '#361f1a', stroke: 'rgba(251,146,60,0.45)', accent: '#fb923c' },
  library: { ground: '#181629', roof: '#241f3f', stroke: 'rgba(167,139,250,0.45)', accent: '#a78bfa' },
  studio: { ground: '#12202b', roof: '#192d3d', stroke: 'rgba(56,189,248,0.45)', accent: '#38bdf8' },
  park: { ground: '#10231b', roof: '#143024', stroke: 'rgba(52,211,153,0.42)', accent: '#34d399' },
  home: { ground: '#191924', roof: '#242434', stroke: 'rgba(255,255,255,0.2)', accent: '#e4e4e7' },
  market: { ground: '#241d12', roof: '#362a16', stroke: 'rgba(251,191,36,0.45)', accent: '#fbbf24' },
};

const CUSTOM_COLORS = ['#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#c084fc'];

function getDayPhase(simTimeMin: number): {
  label: string;
  skyGlow: string;
  icon: typeof Sun;
} {
  const hour = Math.floor(((simTimeMin % 1440) + 1440) % 1440 / 60);
  if (hour >= 5 && hour < 9) {
    return { label: 'Dawn', skyGlow: 'rgba(251,146,60,0.18)', icon: Sunrise };
  }
  if (hour >= 9 && hour < 17) {
    return { label: 'Daylight', skyGlow: 'rgba(56,189,248,0.14)', icon: Sun };
  }
  if (hour >= 17 && hour < 21) {
    return { label: 'Golden dusk', skyGlow: 'rgba(244,114,182,0.15)', icon: Sunset };
  }
  return { label: 'Night', skyGlow: 'rgba(129,140,248,0.16)', icon: Moon };
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function TownView({
  world,
  stepping,
  reflecting,
  planning,
  interviewing,
  autoRunning,
  error,
  accentColor,
  onStep,
  onToggleAutoRun,
  onReset,
  onInjectEvent,
  onTriggerReflect,
  onGeneratePlan,
  onAddObservation,
  onInterviewAgent,
  onAddAgent,
  onSpeakText,
}: TownViewProps) {
  const [selectedAgentId, setSelectedAgentId] = useState<string>(world.agents[0]?.id ?? 'isabella');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('overview');
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | TownMemoryKind>('all');
  const [eventText, setEventText] = useState('');
  const [eventLoc, setEventLoc] = useState('hobbs_cafe');
  const [obsText, setObsText] = useState('');
  const [obsImp, setObsImp] = useState(6);
  const [question, setQuestion] = useState('');
  const [addingAgent, setAddingAgent] = useState(false);

  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newTraits, setNewTraits] = useState('curious, warm, inventive');
  const [newBio, setNewBio] = useState('');
  const [newHome, setNewHome] = useState('studio');
  const [newMemory, setNewMemory] = useState('');

  const ink = getAccentInk(accentColor);
  const phase = getDayPhase(world.simTimeMin);
  const PhaseIcon = phase.icon;

  const selectedAgent: TownAgent = useMemo(
    () => world.agents.find((a) => a.id === selectedAgentId) ?? world.agents[0],
    [world.agents, selectedAgentId]
  );

  const scoredMemories = useMemo(() => {
    if (!selectedAgent) return [];
    const base =
      kindFilter === 'all'
        ? selectedAgent.memories
        : selectedAgent.memories.filter((m) => m.kind === kindFilter);
    return retrieveTownMemories(base, query.trim(), world.simTimeMin, { topK: 40 });
  }, [selectedAgent, kindFilter, query, world.simTimeMin]);

  const activeBlock = selectedAgent ? getActivePlanBlock(selectedAgent, world.simTimeMin) : null;

  const agentDialogue = useMemo(() => {
    if (!selectedAgent) return [];
    return world.dialogue
      .filter((d) => d.speakerId === selectedAgent.id || d.listenerId === selectedAgent.id)
      .slice(-20)
      .reverse();
  }, [world.dialogue, selectedAgent]);

  const occupantsByLocation = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of world.agents) {
      map.set(a.currentLocationId, (map.get(a.currentLocationId) ?? 0) + 1);
    }
    return map;
  }, [world.agents]);

  const agentPositions = useMemo(() => {
    const counts = new Map<string, number>();
    return world.agents.map((agent) => {
      const loc =
        SMALLVILLE_LOCATIONS.find((l) => l.id === agent.currentLocationId) ?? SMALLVILLE_LOCATIONS[0];
      const idx = counts.get(loc.id) ?? 0;
      counts.set(loc.id, idx + 1);
      const offsetX = idx === 0 ? 0 : idx % 2 === 1 ? -6.5 : 6.5;
      const offsetY = idx < 2 ? 1.5 : 7;
      return {
        agent,
        x: Math.max(loc.x + 5.5, Math.min(loc.x + loc.w - 5.5, loc.x + loc.w / 2 + offsetX)),
        y: Math.max(loc.y + 9, Math.min(loc.y + loc.h - 6.5, loc.y + loc.h / 2 + offsetY)),
      };
    });
  }, [world.agents]);

  const handleEventSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!eventText.trim()) return;
    onInjectEvent(eventLoc, eventText.trim());
    setEventText('');
  };

  const handleObsSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!obsText.trim() || !selectedAgent) return;
    onAddObservation(selectedAgent.id, obsText.trim(), obsImp);
    setObsText('');
  };

  const handleInterviewSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !selectedAgent) return;
    onInterviewAgent(selectedAgent.id, question.trim());
    setQuestion('');
  };

  const handleCreateAgent = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newRole.trim()) return;
    onAddAgent({
      name: newName.trim(),
      role: newRole.trim(),
      traits: newTraits.trim() || 'curious, thoughtful',
      bio: newBio.trim() || `${newName.trim()} is a resident of Smallville.`,
      homeLocationId: newHome,
      initialMemory: newMemory.trim() || `Recently moved into ${getLocationName(newHome)} and eager to meet neighbors.`,
    });
    setNewName('');
    setNewRole('');
    setNewBio('');
    setNewMemory('');
    setAddingAgent(false);
  };

  const handleExport = () => {
    const blob = new Blob([exportTownSnapshot(world)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smallville-day${Math.floor(world.simTimeMin / 1440) + 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!selectedAgent) return null;

  const reflectReady = shouldReflect(selectedAgent);
  const reflectPct = Math.min(
    100,
    Math.round((selectedAgent.pendingImportance / Math.max(1, selectedAgent.reflectionThreshold)) * 100)
  );
  const ringR = 26;
  const ringCirc = 2 * Math.PI * ringR;
  const ringDash = (reflectPct / 100) * ringCirc;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:py-8 space-y-6">
      {/* Atmospheric Time-of-Day Header */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(ellipse 60% 90% at 15% 0%, ${phase.skyGlow} 0%, transparent 65%), radial-gradient(ellipse 50% 80% at 92% 100%, ${accentColor}12 0%, transparent 65%)`,
        }}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <PhaseIcon className="h-3.5 w-3.5" style={{ color: accentColor }} />
              <span>{phase.label}</span>
              <span className="text-zinc-600">·</span>
              <span className="font-mono tabular-nums">{formatSimTime(world.simTimeMin)}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
              Smallville Town
            </h1>
            <p className="text-xs text-zinc-400 tabular-nums">
              Tick {world.tickCount}
              <span className="mx-2 text-zinc-600">·</span>
              {world.agents.length} residents
              <span className="mx-2 text-zinc-600">·</span>
              {world.agents.reduce((s, a) => s + a.memories.length, 0)} memories
              <span className="mx-2 text-zinc-600">·</span>
              {world.dialogue.length} dialogue turns
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={stepping}
              onClick={onStep}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: ink }}
            >
              <FastForward className="h-3.5 w-3.5" />
              <span>{stepping ? 'Stepping…' : 'Step +30m'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoRun}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
            >
              {autoRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{autoRunning ? 'Pause' : 'Auto-run'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAddingAgent((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add resident</span>
            </button>

            <button
              type="button"
              onClick={handleExport}
              aria-label="Export town snapshot JSON"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09] hover:text-white cursor-pointer"
            >
              <Download className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onReset}
              aria-label="Reset Smallville town"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09] hover:text-rose-300 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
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

      {/* Add Resident Drawer */}
      {addingAgent && (
        <form
          onSubmit={handleCreateAgent}
          className="rounded-3xl border border-white/[0.1] bg-[#13131A] p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-white">Add generative resident</h2>
            <button
              type="button"
              onClick={() => setAddingAgent(false)}
              aria-label="Close form"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name (e.g. Arjun Mehta)"
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
            <input
              type="text"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              placeholder="Role (e.g. Architect)"
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
            <select
              value={newHome}
              onChange={(e) => setNewHome(e.target.value)}
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-sm text-white focus:border-white/35 focus:outline-none"
            >
              {SMALLVILLE_LOCATIONS.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  Start at {loc.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={newTraits}
              onChange={(e) => setNewTraits(e.target.value)}
              placeholder="Traits (comma separated)"
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
            <input
              type="text"
              value={newBio}
              onChange={(e) => setNewBio(e.target.value)}
              placeholder="Short bio"
              className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
          </div>
          <input
            type="text"
            value={newMemory}
            onChange={(e) => setNewMemory(e.target.value)}
            placeholder="Initial seed memory (e.g. Excited to sketch the new park pavilion.)"
            className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim() || !newRole.trim()}
            className="min-h-[44px] rounded-xl px-5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: accentColor, color: ink }}
          >
            Add to Smallville
          </button>
        </form>
      )}

      {/* Main Split: Illustrated Village Map + Living Chronicle Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Cartographic Map + Resident Strip + Event Broadcast */}
        <section className="lg:col-span-6 space-y-4">
          <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#101016] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-semibold text-white">Village map</h2>
                <p className="text-xs text-zinc-400">
                  Tap any resident marker to inspect their mind
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-zinc-500">
                {SMALLVILLE_LOCATIONS.length} districts
              </span>
            </div>

            {/* Illustrated Architectural Town SVG */}
            <div
              className="relative overflow-hidden rounded-2xl border border-white/[0.08] aspect-[16/11]"
              style={{
                background:
                  `radial-gradient(circle at 50% 48%, ${phase.skyGlow} 0%, transparent 65%), #090C0F`,
              }}
            >
              <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label="Smallville town map">
                <defs>
                  <pattern id="town-grid" width="8" height="8" patternUnits="userSpaceOnUse">
                    <path d="M 8 0 L 0 0 0 8" fill="none" stroke="rgba(255,255,255,0.03)" strokeWidth="0.25" />
                  </pattern>
                </defs>
                <rect width="100" height="100" fill="url(#town-grid)" />

                {/* Cobblestone Boulevards & Plaza Ring */}
                <path
                  d="M0 40 L100 40 M0 68 L100 68 M36 0 L36 100 M66 0 L66 100"
                  stroke="rgba(255,255,255,0.09)"
                  strokeWidth="3.2"
                  fill="none"
                />
                <path
                  d="M0 40 L100 40 M0 68 L100 68 M36 0 L36 100 M66 0 L66 100"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="0.35"
                  strokeDasharray="1.8 1.8"
                  fill="none"
                />

                {/* Central Roundabout Plaza */}
                <circle cx="36" cy="40" r="3" fill="#181822" stroke="rgba(255,255,255,0.18)" strokeWidth="0.35" />
                <circle cx="66" cy="40" r="3" fill="#181822" stroke="rgba(255,255,255,0.18)" strokeWidth="0.35" />

                {/* Districts & Architectural Rooftop Silhouettes */}
                {SMALLVILLE_LOCATIONS.map((loc) => {
                  const pal = LOCATION_PALETTE[loc.kind];
                  const occ = occupantsByLocation.get(loc.id) ?? 0;
                  const isFocused = selectedAgent.currentLocationId === loc.id;
                  return (
                    <g key={loc.id}>
                      {/* Ground parcel shadow */}
                      <rect
                        x={loc.x + 0.6}
                        y={loc.y + 0.8}
                        width={loc.w}
                        height={loc.h}
                        rx="3"
                        fill="rgba(0,0,0,0.45)"
                      />
                      {/* Parcel base */}
                      <rect
                        x={loc.x}
                        y={loc.y}
                        width={loc.w}
                        height={loc.h}
                        rx="3"
                        fill={pal.ground}
                        stroke={isFocused ? pal.accent : pal.stroke}
                        strokeWidth={isFocused ? '0.8' : '0.45'}
                      />
                      {/* Interior architectural hint */}
                      {loc.kind === 'park' ? (
                        <>
                          <ellipse cx={loc.x + loc.w * 0.56} cy={loc.y + loc.h * 0.62} rx="6" ry="3.6" fill="rgba(56,189,248,0.18)" stroke="rgba(56,189,248,0.42)" strokeWidth="0.3" />
                          <ellipse cx={loc.x + loc.w * 0.56} cy={loc.y + loc.h * 0.62} rx="3.4" ry="1.8" fill="none" stroke="rgba(186,230,253,0.28)" strokeWidth="0.22" />
                          <circle cx={loc.x + 4.5} cy={loc.y + 7.5} r="2.2" fill="rgba(52,211,153,0.24)" />
                          <circle cx={loc.x + loc.w - 4.2} cy={loc.y + 6.5} r="1.9" fill="rgba(52,211,153,0.2)" />
                          <circle cx={loc.x + 5.5} cy={loc.y + loc.h - 4.5} r="1.7" fill="rgba(52,211,153,0.18)" />
                        </>
                      ) : (
                        <>
                          <rect
                            x={loc.x + 2.2}
                            y={loc.y + 6.6}
                            width={loc.w - 4.4}
                            height={loc.h - 8.8}
                            rx="1.6"
                            fill={pal.roof}
                            stroke="rgba(255,255,255,0.06)"
                            strokeWidth="0.25"
                          />
                          {/* Striped cafe/market awning accent */}
                          {(loc.kind === 'cafe' || loc.kind === 'market') && (
                            <rect
                              x={loc.x + 2.2}
                              y={loc.y + 6.6}
                              width={loc.w - 4.4}
                              height="1.6"
                              rx="0.5"
                              fill={pal.accent}
                              fillOpacity="0.45"
                            />
                          )}
                        </>
                      )}

                      {/* District label + occupant count */}
                      <text
                        x={loc.x + 2.5}
                        y={loc.y + 4.4}
                        fill="rgba(244,244,246,0.9)"
                        fontSize="2.7"
                        fontWeight="600"
                      >
                        {loc.shortLabel}
                      </text>
                      {occ > 0 && (
                        <text
                          x={loc.x + loc.w - 2.4}
                          y={loc.y + 4.4}
                          textAnchor="end"
                          fill={pal.accent}
                          fontSize="2.4"
                          fontWeight="700"
                        >
                          {occ}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Residents */}
                {agentPositions.map(({ agent, x, y }, idx) => {
                  const active = agent.id === selectedAgent.id;
                  const initials = getInitials(agent.name);
                  const firstName = agent.name.split(' ')[0];
                  const color = agent.color || CUSTOM_COLORS[idx % CUSTOM_COLORS.length];
                  return (
                    <g
                      key={agent.id}
                      transform={`translate(${x} ${y})`}
                      className="cursor-pointer transition-transform duration-500"
                      onClick={() => setSelectedAgentId(agent.id)}
                    >
                      {active && (
                        <circle
                          r="6.6"
                          fill={color}
                          fillOpacity="0.14"
                          stroke={color}
                          strokeWidth="0.65"
                        />
                      )}
                      <circle r="4.3" fill="#0B0B10" stroke={color} strokeWidth="0.95" />
                      <text
                        y="1.15"
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize="2.7"
                        fontWeight="700"
                      >
                        {initials}
                      </text>
                      <text
                        y="7.1"
                        textAnchor="middle"
                        fill={active ? '#FFFFFF' : 'rgba(212,212,216,0.78)'}
                        fontSize="2.1"
                        fontWeight={active ? '700' : '500'}
                      >
                        {firstName}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Resident Cards Strip */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {world.agents.map((agent, idx) => {
                const active = agent.id === selectedAgent.id;
                const color = agent.color || CUSTOM_COLORS[idx % CUSTOM_COLORS.length];
                const pct = Math.min(
                  100,
                  Math.round((agent.pendingImportance / Math.max(1, agent.reflectionThreshold)) * 100)
                );
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => setSelectedAgentId(agent.id)}
                    className={`flex min-h-[62px] flex-col gap-2 rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-white/25 bg-white/[0.08]'
                        : 'border-white/[0.07] bg-[#14141B] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold text-white"
                        style={{ backgroundColor: `${color}28`, border: `1px solid ${color}` }}
                      >
                        {getInitials(agent.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">{agent.name}</p>
                        <p className="truncate text-[11px] text-zinc-400">
                          {getLocationName(agent.currentLocationId)}
                        </p>
                      </div>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Broadcast World Event */}
          <form
            onSubmit={handleEventSubmit}
            className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-3"
          >
            <div>
              <h2 className="text-sm font-display font-semibold text-white">Broadcast world event</h2>
              <p className="text-xs text-zinc-400">
                Drop news into any district and watch residents observe, remember, and react.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={eventLoc}
                onChange={(e) => setEventLoc(e.target.value)}
                aria-label="Event location"
                className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-xs text-white focus:border-white/35 focus:outline-none sm:w-44"
              >
                {SMALLVILLE_LOCATIONS.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={eventText}
                onChange={(e) => setEventText(e.target.value)}
                placeholder="e.g. Isabella invites everyone to a 5 PM party at Hobbs Cafe"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!eventText.trim()}
                className="min-h-[44px] rounded-xl px-4 text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: accentColor, color: ink }}
              >
                Broadcast
              </button>
            </div>
            {world.events.length > 0 && (
              <p className="text-[11px] text-zinc-500">
                Latest: {world.events[0].text} · {getLocationName(world.events[0].locationId)}
              </p>
            )}
          </form>
        </section>

        {/* Right: Resident Dossier & Living Chronicle */}
        <section className="lg:col-span-6 rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-5">
          {/* Portrait Medallion Header with Reflection Ring */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative h-16 w-16 shrink-0">
                <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
                  <circle cx="32" cy="32" r={ringR} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="3.5" />
                  <circle
                    cx="32"
                    cy="32"
                    r={ringR}
                    fill="none"
                    stroke={selectedAgent.color || accentColor}
                    strokeWidth="3.5"
                    strokeDasharray={`${ringDash} ${ringCirc}`}
                    strokeLinecap="round"
                    transform="rotate(-90 32 32)"
                  />
                </svg>
                <span
                  className="absolute inset-0 m-auto flex h-10 w-10 items-center justify-center rounded-full text-sm font-display font-bold text-white"
                  style={{ backgroundColor: `${selectedAgent.color || accentColor}30` }}
                >
                  {getInitials(selectedAgent.name)}
                </span>
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-display font-semibold text-white truncate">
                  {selectedAgent.name}
                </h2>
                <p className="text-xs text-zinc-400">
                  {selectedAgent.role} · Age {selectedAgent.age} · {getLocationName(selectedAgent.currentLocationId)}
                </p>
                <p className="mt-0.5 text-[11px] font-mono tabular-nums text-zinc-500">
                  Reflection {selectedAgent.pendingImportance}/{selectedAgent.reflectionThreshold} ({reflectPct}%)
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={reflecting || selectedAgent.memories.length < 2}
              onClick={() => onTriggerReflect(selectedAgent.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-4 text-xs font-medium text-zinc-100 hover:bg-white/[0.1] disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" style={{ color: reflectReady ? accentColor : undefined }} />
              <span>{reflecting ? 'Reflecting…' : 'Reflect'}</span>
            </button>
          </div>

          {/* Underline Inspector Tabs */}
          <nav
            aria-label="Resident inspector tabs"
            className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] ultron-scroll"
          >
            {([
              { id: 'overview', label: 'Interview', icon: MessageSquare },
              { id: 'memory', label: 'Memories', icon: Brain },
              { id: 'plan', label: 'Plan', icon: CalendarClock },
              { id: 'dialogue', label: 'Chronicle', icon: Sparkles },
            ] as Array<{ id: InspectorTab; label: string; icon: typeof Brain }>).map(({ id, label, icon: Icon }) => {
              const active = inspectorTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInspectorTab(id)}
                  className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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

          {/* Overview & Direct Interview */}
          {inspectorTab === 'overview' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="text-sm leading-relaxed text-zinc-200">{selectedAgent.bio}</p>
                <p className="text-xs text-zinc-400">
                  Traits · {selectedAgent.traits.split(',').map((t) => t.trim()).filter(Boolean).join(' · ')}
                </p>
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-4 space-y-1">
                <p className="text-[11px] text-zinc-500">Current activity</p>
                <p className="text-sm font-medium text-white">{selectedAgent.currentAction}</p>
              </div>

              {reflectReady && (
                <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-xs text-amber-200">
                  Reflection threshold reached — tap Reflect to synthesize higher-level insights.
                </div>
              )}

              <form onSubmit={handleInterviewSubmit} className="space-y-2.5 pt-1">
                <label htmlFor="town-interview" className="block text-xs font-medium text-zinc-200">
                  Interview {selectedAgent.name}
                </label>
                <p className="text-[11px] text-zinc-500">
                  Retrieves top memories by recency, importance, and relevance before answering.
                </p>
                <div className="flex gap-2">
                  <input
                    id="town-interview"
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={`Ask ${selectedAgent.name.split(' ')[0]} what they are planning…`}
                    className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!question.trim() || interviewing}
                    className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{interviewing ? 'Thinking…' : 'Ask'}</span>
                  </button>
                </div>
              </form>

              {agentDialogue.length > 0 && (
                <div className="border-t border-white/[0.07] pt-3 space-y-2.5 max-h-60 overflow-y-auto ultron-scroll pr-1">
                  {agentDialogue.slice(0, 6).map((entry) => (
                    <div key={entry.id} className="space-y-1 border-b border-white/[0.05] pb-2.5 last:border-none">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                        <span>
                          {entry.speakerName} → {entry.listenerName} · {formatSimTime(entry.timeMin)}
                        </span>
                        {entry.speakerId === selectedAgent.id && (
                          <button
                            type="button"
                            onClick={() => onSpeakText(entry.text)}
                            aria-label="Speak line"
                            className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-zinc-200">{entry.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Memory Stream with 3-Factor Visual Bars */}
          {inspectorTab === 'memory' && (
            <div className="space-y-3.5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Test retrieval query (e.g. coffee party)…"
                    className="min-h-[44px] w-full rounded-xl border border-white/12 bg-[#0B0B10] pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                </div>
                <select
                  value={kindFilter}
                  onChange={(e) => setKindFilter(e.target.value as 'all' | TownMemoryKind)}
                  aria-label="Filter memory kind"
                  className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-3 text-xs text-white focus:border-white/35 focus:outline-none"
                >
                  <option value="all">All kinds</option>
                  <option value="observation">Observations</option>
                  <option value="reflection">Reflections</option>
                  <option value="plan">Plans</option>
                  <option value="dialogue">Dialogue</option>
                </select>
              </div>

              <form onSubmit={handleObsSubmit} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={obsText}
                  onChange={(e) => setObsText(e.target.value)}
                  placeholder="Add observation to memory stream…"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/12 bg-[#0B0B10] px-3.5 text-xs text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={obsImp}
                    onChange={(e) => setObsImp(Number(e.target.value))}
                    aria-label="Importance score"
                    className="min-h-[44px] rounded-xl border border-white/12 bg-[#0B0B10] px-2.5 text-xs font-mono text-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>
                        Imp {n}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={!obsText.trim()}
                    className="min-h-[44px] rounded-xl px-4 text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor, color: ink }}
                  >
                    Add
                  </button>
                </div>
              </form>

              <ul className="space-y-2.5 max-h-[400px] overflow-y-auto ultron-scroll pr-1">
                {scoredMemories.map(({ memory, recency, importance, relevance, total }) => (
                  <li key={memory.id} className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span>
                        {memory.kind} · {formatSimTime(memory.createdAtMin)} · {getLocationName(memory.locationId)}
                      </span>
                      <span className="font-mono text-zinc-200 tabular-nums">
                        Total {total.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-100">{memory.description}</p>
                    <div className="grid grid-cols-3 gap-2 text-[10px] font-mono tabular-nums text-zinc-400">
                      <div className="space-y-1">
                        <div className="flex justify-between"><span>Recency</span><span>{recency.toFixed(2)}</span></div>
                        <div className="h-1 rounded-full bg-white/[0.07] overflow-hidden">
                          <div className="h-full rounded-full bg-sky-400" style={{ width: `${Math.min(100, Math.round(recency * 100))}%` }} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between"><span>Importance</span><span>{importance.toFixed(2)}</span></div>
                        <div className="h-1 rounded-full bg-white/[0.07] overflow-hidden">
                          <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.min(100, Math.round(importance * 100))}%` }} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between"><span>Relevance</span><span>{relevance.toFixed(2)}</span></div>
                        <div className="h-1 rounded-full bg-white/[0.07] overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.min(100, Math.round(relevance * 100))}%` }} />
                        </div>
                      </div>
                    </div>
                    {memory.evidenceIds && memory.evidenceIds.length > 0 && (
                      <p className="text-[11px] font-mono text-zinc-500">
                        Cited: {memory.evidenceIds.join(', ')}
                      </p>
                    )}
                  </li>
                ))}
                {scoredMemories.length === 0 && (
                  <li className="py-6 text-center text-xs text-zinc-500">No memories match this filter.</li>
                )}
              </ul>
            </div>
          )}

          {/* Vertical Day Plan Timeline */}
          {inspectorTab === 'plan' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-400">
                  Daily schedule across Smallville districts
                </p>
                <button
                  type="button"
                  disabled={planning}
                  onClick={() => onGeneratePlan(selectedAgent.id)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: accentColor, color: ink }}
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>{planning ? 'Planning…' : 'Replan day'}</span>
                </button>
              </div>
              <ol className="relative space-y-2.5 before:absolute before:left-[88px] before:top-3 before:bottom-3 before:w-px before:bg-white/[0.08]">
                {selectedAgent.plan.map((block) => {
                  const isActive = activeBlock?.id === block.id;
                  return (
                    <li
                      key={block.id}
                      className={`relative flex items-start gap-4 rounded-2xl border p-3.5 ${
                        isActive
                          ? 'border-white/25 bg-white/[0.06]'
                          : 'border-white/[0.06] bg-[#0B0B10]'
                      }`}
                    >
                      <span className="w-[70px] shrink-0 text-[11px] font-mono tabular-nums text-zinc-400 leading-tight pt-0.5">
                        {formatClockShort(block.startMin)}
                        <br />
                        <span className="text-zinc-600">{formatClockShort(block.startMin + block.durationMin)}</span>
                      </span>
                      <span
                        className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-[#0B0B10]"
                        style={{ backgroundColor: isActive ? accentColor : 'rgba(255,255,255,0.28)' }}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-medium text-white">{block.activity}</p>
                        <p className={`text-[11px] ${isActive ? 'text-emerald-400 font-medium' : 'text-zinc-500'}`}>
                          {isActive ? 'Active now · ' : ''}
                          {getLocationName(block.locationId)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Town-Wide Chronicle */}
          {inspectorTab === 'dialogue' && (
            <ul className="space-y-2.5 max-h-[440px] overflow-y-auto ultron-scroll pr-1">
              {[...world.dialogue].reverse().map((entry) => (
                <li key={entry.id} className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span>
                      <strong className="text-zinc-200 font-medium">{entry.speakerName}</strong> → {entry.listenerName} · {getLocationName(entry.locationId)} · {formatSimTime(entry.timeMin)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSpeakText(entry.text)}
                      aria-label="Read aloud"
                      className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-200">{entry.text}</p>
                </li>
              ))}
              {world.dialogue.length === 0 && (
                <li className="py-6 text-center text-xs text-zinc-500">
                  No conversations recorded yet. Step the town or interview a resident.
                </li>
              )}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
