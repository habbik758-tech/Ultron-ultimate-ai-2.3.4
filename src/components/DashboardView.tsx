import { useEffect, useMemo, useState } from 'react';
import type {
  AgentItem,
  ChatMessage,
  LogEntry,
  MemoryItem,
  Reminder,
  UploadedDoc,
} from '../types';
import { formatTimeAgo } from '../utils/ultronLogic';
import { getExactNowMs } from '../lib/liveClock';

interface DashboardViewProps {
  messages: ChatMessage[];
  reminders: Reminder[];
  memories: MemoryItem[];
  agents: AgentItem[];
  docs: UploadedDoc[];
  logs: LogEntry[];
  accentColor: string;
}

type CategoryFilter = 'all' | LogEntry['category'];

const CATEGORY_COLOR: Record<LogEntry['category'], string> = {
  ai: '#a78bfa',
  instant: '#34d399',
  voice: '#38bdf8',
  tool: '#fbbf24',
  pilot: '#f472b6',
  workflow: '#818cf8',
  agent: '#fb923c',
  system: '#94a3b8',
};

const CATEGORY_LABEL: Record<LogEntry['category'], string> = {
  ai: 'AI',
  instant: 'Instant',
  voice: 'Voice',
  tool: 'Tool',
  pilot: 'Pilot',
  workflow: 'Workflow',
  agent: 'Agent',
  system: 'System',
};

function getTimeGreeting(ts: number): string {
  const hour = new Date(ts).getHours();
  if (hour < 5) return 'Quiet night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';
  return 'Late evening';
}

function getAmbientWash(ts: number, accentColor: string): string {
  const hour = new Date(ts).getHours();
  if (hour >= 5 && hour < 12) {
    return `radial-gradient(ellipse 60% 85% at 88% 0%, ${accentColor}24 0%, transparent 62%), radial-gradient(ellipse 45% 70% at 6% 100%, rgba(251,191,36,0.1) 0%, transparent 60%)`;
  }
  if (hour >= 12 && hour < 17) {
    return `radial-gradient(ellipse 60% 85% at 88% 0%, rgba(56,189,248,0.14) 0%, transparent 62%), radial-gradient(ellipse 45% 70% at 6% 100%, ${accentColor}1c 0%, transparent 60%)`;
  }
  if (hour >= 17 && hour < 21) {
    return `radial-gradient(ellipse 60% 85% at 88% 0%, rgba(244,114,182,0.14) 0%, transparent 62%), radial-gradient(ellipse 45% 70% at 6% 100%, ${accentColor}1e 0%, transparent 60%)`;
  }
  return `radial-gradient(ellipse 60% 85% at 88% 0%, rgba(129,140,248,0.16) 0%, transparent 62%), radial-gradient(ellipse 45% 70% at 6% 100%, ${accentColor}1a 0%, transparent 60%)`;
}

function formatRelative(ts: number, nowTs: number): string {
  const diffSec = Math.max(0, Math.floor((nowTs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return formatTimeAgo(ts);
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function DashboardView({
  messages,
  reminders,
  memories,
  agents,
  docs,
  logs,
  accentColor,
}: DashboardViewProps) {
  // Silent exact-second real-time clock aligned to server-synced second boundary (no clock displayed in UI)
  const [nowTs, setNowTs] = useState<number>(() => getExactNowMs());
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  useEffect(() => {
    let timerId: number | undefined;
    let active = true;

    const scheduleNextTick = () => {
      const delay = 1000 - (getExactNowMs() % 1000);
      timerId = window.setTimeout(() => {
        if (!active) return;
        setNowTs(getExactNowMs());
        scheduleNextTick();
      }, delay);
    };

    scheduleNextTick();
    return () => {
      active = false;
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, []);

  const aiLogs = useMemo(
    () => logs.filter((l) => l.category === 'ai' && typeof l.latencyMs === 'number'),
    [logs]
  );
  const recentAi = useMemo(() => aiLogs.slice(-14), [aiLogs]);
  const instantCount = useMemo(() => logs.filter((l) => l.category === 'instant').length, [logs]);

  const avgLatency = useMemo(
    () =>
      aiLogs.length > 0
        ? Math.round(aiLogs.reduce((sum, l) => sum + (l.latencyMs ?? 0), 0) / aiLogs.length)
        : 0,
    [aiLogs]
  );
  const minLatency = useMemo(
    () => (aiLogs.length > 0 ? Math.min(...aiLogs.map((l) => l.latencyMs ?? 0)) : 0),
    [aiLogs]
  );
  const maxLatency = useMemo(
    () => (aiLogs.length > 0 ? Math.max(...aiLogs.map((l) => l.latencyMs ?? 0)) : 0),
    [aiLogs]
  );

  const completedReminders = useMemo(() => reminders.filter((r) => r.done).length, [reminders]);
  const pendingReminders = reminders.length - completedReminders;
  const remPct = reminders.length > 0 ? Math.round((completedReminders / reminders.length) * 100) : 0;

  const userMsgCount = useMemo(() => messages.filter((m) => m.role === 'user').length, [messages]);
  const assistantMsgCount = messages.length - userMsgCount;

  const knowledgeTotal = Math.max(1, reminders.length + memories.length + docs.length);
  const activeAgentCount = useMemo(() => agents.filter((a) => a.enabled).length, [agents]);
  const maxAgentRuns = useMemo(() => Math.max(1, ...agents.map((a) => a.runCount)), [agents]);

  // SVG Donut Breakdown of Event Categories
  const categoryBreakdown = useMemo(() => {
    const map = new Map<LogEntry['category'], number>();
    for (const l of logs) {
      map.set(l.category, (map.get(l.category) ?? 0) + 1);
    }
    const items = Array.from(map.entries())
      .map(([category, count]) => ({
        category,
        count,
        label: CATEGORY_LABEL[category],
        color: CATEGORY_COLOR[category],
      }))
      .sort((a, b) => b.count - a.count);

    const total = Math.max(1, logs.length);
    const radius = 44;
    const circ = 2 * Math.PI * radius;
    let offset = 0;
    const segments = items.map((item) => {
      const fraction = item.count / total;
      const length = fraction * circ;
      const seg = { ...item, pct: Math.round(fraction * 100), length, offset };
      offset += length;
      return seg;
    });
    return { items, segments, circ, total: logs.length };
  }, [logs]);

  // SVG Smooth Latency Area Chart Geometry
  const chart = useMemo(() => {
    const w = 520;
    const h = 176;
    const padX = 20;
    const padY = 20;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;
    const ceiling = Math.max(800, maxLatency * 1.15);

    const points = recentAi.map((entry, idx) => {
      const x =
        recentAi.length <= 1
          ? w / 2
          : padX + (idx / (recentAi.length - 1)) * innerW;
      const val = entry.latencyMs ?? 0;
      const y = padY + innerH - (val / ceiling) * innerH;
      return { x, y, val, entry };
    });

    const linePath = points
      .map((p, i) => (i === 0 ? `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}` : `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`))
      .join(' ');

    const areaPath =
      points.length >= 2
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(h - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(h - padY).toFixed(1)} Z`
        : '';

    const avgY = avgLatency > 0 ? padY + innerH - (avgLatency / ceiling) * innerH : null;

    return { w, h, padX, padY, points, linePath, areaPath, avgY, ceiling };
  }, [avgLatency, maxLatency, recentAi]);

  const activePoint =
    selectedPointIdx !== null && chart.points[selectedPointIdx]
      ? chart.points[selectedPointIdx]
      : chart.points.length > 0
      ? chart.points[chart.points.length - 1]
      : null;

  const availableCategories = useMemo<CategoryFilter[]>(
    () => ['all', ...categoryBreakdown.items.slice(0, 4).map((i) => i.category)],
    [categoryBreakdown.items]
  );

  const filteredLogs = useMemo(() => {
    const source = categoryFilter === 'all' ? logs : logs.filter((l) => l.category === categoryFilter);
    return source.slice(-10).reverse();
  }, [categoryFilter, logs]);

  const ringR = 46;
  const ringCirc = 2 * Math.PI * ringR;
  const ringDash = (remPct / 100) * ringCirc;

  const kpis = [
    {
      label: 'Conversations',
      value: String(messages.length),
      sub: `${userMsgCount} sent · ${assistantMsgCount} replies`,
    },
    {
      label: 'Instant commands',
      value: String(instantCount),
      sub: logs.length > 0 ? `${Math.round((instantCount / logs.length) * 100)}% of events` : '0ms local path',
    },
    {
      label: 'Avg AI latency',
      value: avgLatency ? `${avgLatency}ms` : '—',
      sub: aiLogs.length > 0 ? `${minLatency}–${maxLatency}ms range` : 'No AI calls yet',
    },
    {
      label: 'Knowledge vault',
      value: String(memories.length + docs.length),
      sub: `${memories.length} memories · ${docs.length} docs`,
    },
  ];

  return (
    <div className="m3-screen mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:py-8 space-y-6">
      {/* Editorial Asymmetric Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-7"
        style={{ backgroundImage: getAmbientWash(nowTs, accentColor) }}
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-zinc-400">
                {getTimeGreeting(nowTs)}
                <span className="mx-2 text-zinc-600">·</span>
                {activeAgentCount}/{agents.length} agents active
              </p>
              <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight text-white">
                Command Dashboard
              </h1>
              <p className="max-w-xl text-sm text-zinc-400 leading-relaxed">
                Private snapshot of your conversations, local instant commands, assistant response speed, and active knowledge base.
              </p>
            </div>

            {/* Knowledge Composition Proportional Bar */}
            <div className="max-w-md space-y-2 pt-1">
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.07] gap-0.5">
                <div
                  className="h-full rounded-l-full transition-all duration-300"
                  style={{ width: `${(reminders.length / knowledgeTotal) * 100}%`, backgroundColor: accentColor }}
                />
                <div
                  className="h-full transition-all duration-300"
                  style={{ width: `${(memories.length / knowledgeTotal) * 100}%`, backgroundColor: '#a78bfa' }}
                />
                <div
                  className="h-full rounded-r-full transition-all duration-300"
                  style={{ width: `${(docs.length / knowledgeTotal) * 100}%`, backgroundColor: '#38bdf8' }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentColor }} />
                  <span>{reminders.length} reminders</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#a78bfa]" />
                  <span>{memories.length} memories</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#38bdf8]" />
                  <span>{docs.length} docs</span>
                </span>
              </div>
            </div>
          </div>

          {/* Precision Completion Gauge */}
          <div className="lg:col-span-4 flex items-center gap-5 lg:justify-end">
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 112 112" className="h-full w-full" aria-label={`Reminder completion ${remPct}%`}>
                <circle
                  cx="56"
                  cy="56"
                  r={ringR}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="8"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={ringR}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth="8"
                  strokeDasharray={`${ringDash} ${ringCirc}`}
                  strokeLinecap="round"
                  transform="rotate(-90 56 56)"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                <span className="text-xl font-display font-bold text-white">{remPct}%</span>
                <span className="text-[10px] text-zinc-400">done</span>
              </div>
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-display font-semibold text-white">Reminders</p>
              <p className="text-zinc-400 tabular-nums">{completedReminders} completed</p>
              <p className="text-zinc-500 tabular-nums">{pendingReminders} remaining</p>
            </div>
          </div>
        </div>
      </header>

      {/* Seamless Hairline KPI Matrix */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.07] lg:grid-cols-4">
        {kpis.map((item) => (
          <div key={item.label} className="bg-[#111117] px-4 py-4 sm:px-5 sm:py-5">
            <p className="text-xs text-zinc-400">{item.label}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-nums">
              {item.value}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* 2-Column Analytical Deck */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        {/* Latency Spline Area Chart */}
        <section className="lg:col-span-7 flex flex-col rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-semibold text-white">Reply latency trend</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Measured end-to-end across latest AI responses
              </p>
            </div>
            {activePoint && (
              <div className="text-right tabular-nums">
                <p className="font-mono text-sm font-semibold text-white">
                  {activePoint.val}ms
                </p>
                <p className="text-[11px] text-zinc-500">
                  {formatRelative(activePoint.entry.timestamp, nowTs)}
                </p>
              </div>
            )}
          </div>

          {recentAi.length === 0 ? (
            <div className="flex flex-1 min-h-[180px] flex-col items-center justify-center rounded-2xl border border-white/[0.06] bg-[#0B0B10] px-4 text-center">
              <p className="text-sm text-zinc-300">No AI calls recorded yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Send a message to Ultron to chart real reply speeds here.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3">
              <svg
                viewBox={`0 0 ${chart.w} ${chart.h}`}
                className="h-44 w-full overflow-visible"
                role="img"
                aria-label="AI reply latency trend chart"
              >
                <defs>
                  <linearGradient id="dash-lat-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
                    <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
                  </linearGradient>
                </defs>

                {/* Reference lines */}
                {[0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = chart.padY + (chart.h - chart.padY * 2) * (1 - frac);
                  return (
                    <line
                      key={frac}
                      x1={chart.padX}
                      x2={chart.w - chart.padX}
                      y1={y}
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray="3 4"
                    />
                  );
                })}

                {/* Average benchmark line */}
                {chart.avgY !== null && (
                  <g>
                    <line
                      x1={chart.padX}
                      x2={chart.w - chart.padX}
                      y1={chart.avgY}
                      y2={chart.avgY}
                      stroke="rgba(255,255,255,0.22)"
                      strokeDasharray="5 5"
                    />
                    <text
                      x={chart.w - chart.padX}
                      y={chart.avgY - 5}
                      textAnchor="end"
                      fill="#a1a1aa"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      avg {avgLatency}ms
                    </text>
                  </g>
                )}

                {chart.areaPath && (
                  <path d={chart.areaPath} fill="url(#dash-lat-grad)" />
                )}
                {chart.linePath && (
                  <path
                    d={chart.linePath}
                    fill="none"
                    stroke={accentColor}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {chart.points.map((pt, idx) => {
                  const isActive =
                    selectedPointIdx === idx ||
                    (selectedPointIdx === null && idx === chart.points.length - 1);
                  return (
                    <g
                      key={pt.entry.id}
                      className="cursor-pointer"
                      onClick={() => setSelectedPointIdx(idx)}
                      onMouseEnter={() => setSelectedPointIdx(idx)}
                    >
                      <circle cx={pt.x} cy={pt.y} r="12" fill="transparent" />
                      {isActive && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r="7"
                          fill={accentColor}
                          fillOpacity="0.2"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 4.2 : 3}
                        fill={isActive ? accentColor : '#0B0B10'}
                        stroke={accentColor}
                        strokeWidth="2"
                      />
                    </g>
                  );
                })}
              </svg>
              {activePoint && (
                <p className="mt-2 truncate px-1 text-[11px] text-zinc-400">
                  {activePoint.entry.message}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Event Mix Donut & Agents Roster */}
        <section className="lg:col-span-5 flex flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-display font-semibold text-white">Event mix</h2>
            <div className="flex items-center gap-5">
              <div className="relative h-28 w-28 shrink-0">
                <svg viewBox="0 0 112 112" className="h-full w-full" aria-label="Event category breakdown">
                  <circle
                    cx="56"
                    cy="56"
                    r="44"
                    fill="none"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="10"
                  />
                  {categoryBreakdown.segments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="56"
                      cy="56"
                      r="44"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="10"
                      strokeDasharray={`${seg.length} ${categoryBreakdown.circ}`}
                      strokeDashoffset={-seg.offset}
                      transform="rotate(-90 56 56)"
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                  <span className="text-lg font-display font-bold text-white">{categoryBreakdown.total}</span>
                  <span className="text-[10px] text-zinc-500">events</span>
                </div>
              </div>

              <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
                {categoryBreakdown.items.length === 0 ? (
                  <li className="text-zinc-500">No events yet.</li>
                ) : (
                  categoryBreakdown.items.slice(0, 5).map((item) => (
                    <li key={item.category} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0 text-zinc-300">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                        {item.count}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>

          <div className="border-t border-white/[0.07] pt-4 space-y-3">
            <h3 className="text-sm font-display font-semibold text-white">Agents</h3>
            <ul className="space-y-2.5">
              {agents.map((a) => {
                const widthPct = Math.max(a.runCount > 0 ? 8 : 0, Math.round((a.runCount / maxAgentRuns) * 100));
                return (
                  <li key={a.id} className="flex items-center gap-3 text-xs">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold text-white"
                      style={{
                        backgroundColor: a.enabled ? `${accentColor}26` : 'rgba(255,255,255,0.06)',
                        color: a.enabled ? accentColor : '#71717a',
                      }}
                    >
                      {getInitials(a.name)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-white">{a.name}</span>
                        <span className="font-mono text-[11px] tabular-nums text-zinc-400 shrink-0">
                          {a.enabled ? 'Active' : 'Paused'} · {a.runCount}
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor: a.enabled ? accentColor : 'rgba(255,255,255,0.2)',
                          }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      </div>

      {/* Recent Activity Chronicle */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#111117] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-display font-semibold text-white">Recent activity</h2>
          {availableCategories.length > 1 && (
            <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-[#0B0B10] p-1 ultron-scroll">
              {availableCategories.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`min-h-[36px] shrink-0 rounded-lg px-3 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'bg-white/[0.14] text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {cat === 'all' ? 'All' : CATEGORY_LABEL[cat]}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {filteredLogs.length === 0 ? (
          <p className="py-8 text-center text-sm text-zinc-500">No events logged yet.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {filteredLogs.map((l) => (
              <li
                key={l.id}
                className="flex flex-col gap-1.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: CATEGORY_COLOR[l.category] }}
                  />
                  <span className="w-16 shrink-0 text-zinc-400 capitalize">
                    {CATEGORY_LABEL[l.category]}
                  </span>
                  <span className="text-zinc-100 truncate sm:whitespace-normal">
                    {l.message}
                  </span>
                </div>
                <div className="flex items-center gap-4 pl-5 sm:pl-0 shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
                  <span>{formatRelative(l.timestamp, nowTs)}</span>
                  <span className="w-14 text-right text-zinc-200">
                    {l.latencyMs ? `${l.latencyMs}ms` : '0ms'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
