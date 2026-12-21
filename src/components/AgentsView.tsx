import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Bot,
  Brain,
  Check,
  Clock,
  Copy,
  Layers,
  Loader2,
  Network,
  Pause,
  Pencil,
  Play,
  Plus,
  SearchCheck,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { AgentItem } from '../types';
import { getAccentInk } from './M3UI';

interface AgentsViewProps {
  agents: AgentItem[];
  runningAgentId: string | null;
  accentColor: string;
  onAddAgent: (name: string, description: string, schedule: string, prompt: string) => void;
  onEditAgent?: (
    id: string,
    patch: { name: string; description: string; schedule: string; prompt: string }
  ) => void;
  onToggleAgent: (id: string) => void;
  onRunAgent: (agent: AgentItem) => void;
  onDeleteAgent: (id: string) => void;
  onOpenTown?: () => void;
  onOpenLetta?: () => void;
  onOpenHindsight?: () => void;
  onOpenMnemos?: () => void;
  onOpenSynq?: () => void;
}

type FilterTab = 'all' | 'active' | 'paused';

const SCHEDULE_PRESETS = ['Daily · 9:00 AM', 'Weekdays · 8:30 AM', 'Hourly', 'On demand'];

export function AgentsView({
  agents,
  runningAgentId,
  accentColor,
  onAddAgent,
  onEditAgent,
  onToggleAgent,
  onRunAgent,
  onDeleteAgent,
  onOpenTown,
  onOpenLetta,
  onOpenHindsight,
  onOpenMnemos,
  onOpenSynq,
}: AgentsViewProps) {
  const accentInk = getAccentInk(accentColor);
  const secondaryColor = '#A78BFA';

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [schedule, setSchedule] = useState('Daily · 9:00 AM');
  const [prompt, setPrompt] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setDesc('');
    setSchedule('Daily · 9:00 AM');
    setPrompt('');
    setEditingId(null);
    setFormOpen(false);
  };

  const openCreate = () => {
    if (formOpen && editingId === null) {
      resetForm();
      return;
    }
    setEditingId(null);
    setName('');
    setDesc('');
    setSchedule('Daily · 9:00 AM');
    setPrompt('');
    setFormOpen(true);
  };

  const openEdit = (agent: AgentItem) => {
    setEditingId(agent.id);
    setName(agent.name);
    setDesc(agent.description);
    setSchedule(agent.schedule);
    setPrompt(agent.prompt);
    setFormOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    const cleanPatch = {
      name: name.trim(),
      description: desc.trim() || 'Custom autonomous workflow.',
      schedule: schedule.trim() || 'On demand',
      prompt: prompt.trim(),
    };
    if (editingId && onEditAgent) {
      onEditAgent(editingId, cleanPatch);
    } else {
      onAddAgent(cleanPatch.name, cleanPatch.description, cleanPatch.schedule, cleanPatch.prompt);
    }
    resetForm();
  };

  const handleCopyOutput = async (agentId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(agentId);
      window.setTimeout(() => setCopiedId((prev) => (prev === agentId ? null : prev)), 1600);
    } catch {
      // clipboard blocked
    }
  };

  const activeCount = agents.filter((a) => a.enabled).length;
  const pausedCount = agents.length - activeCount;
  const totalRuns = agents.reduce((sum, a) => sum + a.runCount, 0);
  const activeRatio = agents.length > 0 ? activeCount / agents.length : 0;

  const ringRadius = 21;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - activeRatio);

  const visibleAgents = useMemo(() => {
    if (filter === 'active') return agents.filter((a) => a.enabled);
    if (filter === 'paused') return agents.filter((a) => !a.enabled);
    return agents;
  }, [agents, filter]);

  const engines = [
    onOpenSynq && {
      id: 'synq',
      label: 'SYNQ',
      desc: 'Research & synthesis',
      icon: SearchCheck,
      tint: accentColor,
      onClick: onOpenSynq,
    },
    onOpenMnemos && {
      id: 'mnemos',
      label: 'Mnemos',
      desc: 'Graph memory',
      icon: Network,
      tint: secondaryColor,
      onClick: onOpenMnemos,
    },
    onOpenHindsight && {
      id: 'hindsight',
      label: 'Hindsight',
      desc: 'Reflective recall',
      icon: Layers,
      tint: '#38BDF8',
      onClick: onOpenHindsight,
    },
    onOpenLetta && {
      id: 'letta',
      label: 'Letta OS',
      desc: 'Core memory blocks',
      icon: Brain,
      tint: '#34D399',
      onClick: onOpenLetta,
    },
    onOpenTown && {
      id: 'town',
      label: 'Smallville',
      desc: 'Multi-agent town',
      icon: Users,
      tint: accentColor,
      onClick: onOpenTown,
    },
  ].filter(Boolean) as Array<{
    id: string;
    label: string;
    desc: string;
    icon: typeof SearchCheck;
    tint: string;
    onClick: () => void;
  }>;

  const filterTabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: agents.length },
    { id: 'active', label: 'Active', count: activeCount },
    { id: 'paused', label: 'Paused', count: pausedCount },
  ];

  return (
    <div className="m3-screen mx-auto w-full max-w-5xl space-y-6 px-4 py-4 sm:px-6 lg:py-7">
      {/* Ambient Obsidian Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] px-5 py-5 sm:px-7 sm:py-6"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 0%, ${accentColor}22 0%, transparent 48%), radial-gradient(circle at 92% 100%, rgba(167,139,250,0.14) 0%, transparent 46%)`,
        }}
      >
        {/* Subtle Node-Orbit Motif */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 180"
          className="pointer-events-none absolute -right-6 -top-8 hidden h-48 w-56 opacity-[0.16] sm:block"
        >
          <ellipse cx="120" cy="90" rx="84" ry="48" fill="none" stroke="white" strokeWidth="0.8" strokeDasharray="3 6" />
          <ellipse cx="120" cy="90" rx="48" ry="66" fill="none" stroke={accentColor} strokeWidth="0.8" />
          <circle cx="120" cy="90" r="5" fill={accentColor} />
          <circle cx="48" cy="70" r="3.5" fill="white" />
          <circle cx="188" cy="112" r="3.5" fill="#A78BFA" />
          <circle cx="128" cy="24" r="3" fill="white" />
          <line x1="120" y1="90" x2="48" y2="70" stroke="white" strokeWidth="0.6" strokeOpacity="0.4" />
          <line x1="120" y1="90" x2="188" y2="112" stroke="white" strokeWidth="0.6" strokeOpacity="0.4" />
        </svg>

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Agents
            </h1>
            <p className="mt-1 max-w-lg text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Autonomous routines, scheduled prompts, and specialized intelligence engines.
            </p>

            {/* Unboxed Live Fleet Metrics */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-400 tabular-nums">
              <span>
                Active <strong className="font-semibold text-white">{activeCount}</strong>
              </span>
              <span className="h-3 w-px bg-white/10" aria-hidden="true" />
              <span>
                Total <strong className="font-semibold text-white">{agents.length}</strong>
              </span>
              <span className="h-3 w-px bg-white/10" aria-hidden="true" />
              <span>
                Runs <strong className="font-semibold text-white">{totalRuns}</strong>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-4">
            {/* Compact SVG Readiness Ring */}
            {agents.length > 0 && (
              <div className="flex items-center gap-2.5">
                <svg viewBox="0 0 52 52" className="h-12 w-12 -rotate-90" aria-hidden="true">
                  <circle
                    cx="26"
                    cy="26"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="26"
                    cy="26"
                    r={ringRadius}
                    fill="none"
                    stroke={accentColor}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-[stroke-dashoffset] duration-500"
                  />
                </svg>
                <div className="hidden text-left sm:block">
                  <p className="font-mono text-sm font-bold tabular-nums text-white leading-tight">
                    {Math.round(activeRatio * 100)}%
                  </p>
                  <p className="text-[11px] text-zinc-400">Online</p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={openCreate}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl px-4 text-sm font-semibold transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              {formOpen && !editingId ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{formOpen && !editingId ? 'Close' : 'New agent'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Create / Edit Composer Sheet */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-[26px] border border-white/[0.1] bg-[#111117] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                {editingId ? 'Edit agent' : 'Create autonomous agent'}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Define what this routine should do whenever it runs.
              </p>
            </div>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Close form"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0B10] text-zinc-400 transition-colors hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="agent-name" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Agent name
              </label>
              <input
                id="agent-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Evening Recap"
                aria-label="Agent name"
                className="min-h-[46px] w-full rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="agent-schedule" className="mb-1.5 block text-xs font-medium text-zinc-400">
                Schedule
              </label>
              <input
                id="agent-schedule"
                type="text"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                placeholder="Daily · 9:00 AM"
                aria-label="Agent schedule"
                className="min-h-[46px] w-full rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SCHEDULE_PRESETS.map((preset) => {
              const active = schedule === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSchedule(preset)}
                  className={`min-h-[32px] rounded-xl border px-3 text-xs transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'border-white/[0.07] bg-[#0B0B10] text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={
                    active
                      ? { borderColor: `${accentColor}77`, backgroundColor: `${accentColor}1A` }
                      : undefined
                  }
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <div>
            <label htmlFor="agent-desc" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Short summary
            </label>
            <input
              id="agent-desc"
              type="text"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="What problem or check does this agent handle?"
              aria-label="Agent description"
              className="min-h-[46px] w-full rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="agent-prompt" className="mb-1.5 block text-xs font-medium text-zinc-400">
              Instruction prompt
            </label>
            <textarea
              id="agent-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Instruction executed when this agent runs…"
              aria-label="Agent prompt"
              className="w-full rounded-2xl border border-white/[0.08] bg-[#0B0B10] p-4 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={!name.trim() || !prompt.trim()}
              className="min-h-[46px] flex-1 sm:flex-none rounded-2xl px-6 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              {editingId ? 'Save changes' : 'Save agent'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[46px] rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-5 text-sm font-medium text-zinc-300 transition-colors hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Agent Fleet Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.07]">
          <h2 className="pb-2.5 font-display text-sm font-semibold text-white">Your agents</h2>

          {agents.length > 0 && (
            <nav aria-label="Filter agents" className="flex items-center gap-5">
              {filterTabs.map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`relative min-h-[38px] shrink-0 whitespace-nowrap pb-2 text-xs font-semibold transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className="ml-0.5 font-mono text-[11px] tabular-nums text-zinc-500">
                      {tab.count}
                    </span>
                    {active && (
                      <span
                        className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full"
                        style={{ backgroundColor: accentColor }}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {visibleAgents.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[26px] border border-dashed border-white/[0.12] bg-[#111117] px-6 py-12 text-center">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0B10]"
              style={{ color: accentColor }}
            >
              <Bot className="h-6 w-6" />
            </div>
            <p className="mt-4 font-display text-base font-semibold text-white">
              {agents.length === 0 ? 'No agents yet' : `No ${filter} agents`}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-400">
              {agents.length === 0
                ? 'Create an autonomous routine to run recurring prompts with a single tap.'
                : 'Switch filter tabs or create a new routine.'}
            </p>
            {agents.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-5 inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-5 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: accentColor, color: accentInk }}
              >
                <Plus className="h-4 w-4" />
                <span>Create first agent</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visibleAgents.map((agent, idx) => {
              const isRunning = runningAgentId === agent.id;
              return (
                <article
                  key={agent.id}
                  className="group flex flex-col rounded-[26px] border border-white/[0.08] bg-[#111117] p-5 transition-colors hover:border-white/[0.14]"
                >
                  {/* Card Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors"
                        style={{
                          backgroundColor: agent.enabled
                            ? `${accentColor}18`
                            : 'rgba(255,255,255,0.03)',
                          borderColor: agent.enabled
                            ? `${accentColor}44`
                            : 'rgba(255,255,255,0.08)',
                          color: agent.enabled ? accentColor : '#71717A',
                        }}
                      >
                        {isRunning ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Bot className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <h3 className="truncate font-display text-base font-semibold text-white">
                            {agent.name}
                          </h3>
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-zinc-400">
                          <Clock className="h-3 w-3 shrink-0 text-zinc-500" />
                          <span className="truncate">{agent.schedule}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {agent.runCount} {agent.runCount === 1 ? 'run' : 'runs'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 text-xs font-semibold ${
                        isRunning
                          ? 'text-amber-300'
                          : agent.enabled
                          ? 'text-emerald-400'
                          : 'text-zinc-500'
                      }`}
                    >
                      {isRunning ? 'Running…' : agent.enabled ? 'Active' : 'Paused'}
                    </span>
                  </div>

                  {/* Description */}
                  <p className="mt-3.5 text-sm leading-relaxed text-zinc-200">
                    {agent.description}
                  </p>

                  {/* Instruction Prompt Well */}
                  <div className="mt-3 rounded-2xl border border-white/[0.06] bg-[#0B0B10] px-3.5 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <Terminal className="h-3 w-3" />
                      <span>Instruction</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-300">
                      {agent.prompt}
                    </p>
                  </div>

                  {/* Last Output Console */}
                  {agent.lastOutput && (
                    <div className="mt-3 rounded-2xl border border-white/[0.07] bg-[#08080C] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-zinc-400">
                          Last output
                          {agent.lastRunAt
                            ? ` · ${new Date(agent.lastRunAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyOutput(agent.id, agent.lastOutput ?? '')}
                          aria-label={`Copy output from ${agent.name}`}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white cursor-pointer"
                        >
                          {copiedId === agent.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="ultron-scroll mt-2 max-h-52 overflow-y-auto pr-1 text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap">
                        {agent.lastOutput}
                      </p>
                    </div>
                  )}

                  {/* Equal-height Actions Footer */}
                  <div className="mt-auto flex items-center gap-2 pt-4">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => onRunAgent(agent)}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      style={{ backgroundColor: accentColor, color: accentInk }}
                    >
                      {isRunning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      ) : (
                        <Play className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{isRunning ? 'Running…' : 'Run now'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleAgent(agent.id)}
                      aria-label={agent.enabled ? `Pause ${agent.name}` : `Resume ${agent.name}`}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      {agent.enabled ? (
                        <Pause className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Play className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{agent.enabled ? 'Pause' : 'Resume'}</span>
                    </button>

                    {onEditAgent && (
                      <button
                        type="button"
                        onClick={() => openEdit(agent)}
                        aria-label={`Edit ${agent.name}`}
                        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0B10] text-zinc-400 transition-colors hover:border-white/20 hover:text-white cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeleteAgent(agent.id)}
                      aria-label={`Delete ${agent.name}`}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0B10] text-zinc-400 transition-colors hover:border-rose-500/35 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Specialized Memory & Research Engines */}
      {engines.length > 0 && (
        <section className="space-y-3.5 pt-1">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
            <h2 className="font-display text-sm font-semibold text-white">
              Memory & research engines
            </h2>
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {engines.length} linked
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {engines.map(({ id, label, desc: engineDesc, icon: Icon, tint, onClick }) => (
              <button
                key={id}
                type="button"
                onClick={onClick}
                className="group flex min-h-[76px] flex-col justify-between rounded-[22px] border border-white/[0.07] bg-[#111117] p-4 text-left transition-all hover:border-white/[0.18] hover:bg-[#171721] cursor-pointer"
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-[#0B0B10]"
                    style={{ color: tint }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-zinc-600 transition-colors group-hover:text-zinc-200" />
                </div>
                <div className="mt-3 min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{label}</p>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-400">{engineDesc}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
