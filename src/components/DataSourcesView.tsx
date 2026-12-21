import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Bell,
  Brain,
  CalendarDays,
  Check,
  Download,
  FileJson,
  FileText,
  HardDrive,
  Mail,
  MessageCircle,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  StickyNote,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type {
  MemoryCategory,
  MemoryItem,
  MemoryTrust,
  MorningBriefData,
  PriorityLevel,
  Reminder,
  SourcesSubTab,
  UltronSettings,
  UploadedDoc,
} from '../types';
import {
  filterReminders,
  getHostLabel,
  isSafeExternalUrl,
} from '../utils/ultronLogic';
import {
  exportFactsJsonl,
  MAX_FACTS_CAPACITY,
  MEMORY_FACTS_FILENAME,
} from '../lib/factStore';
import { getAccentInk } from './M3UI';

interface DataSourcesViewProps {
  subTab: SourcesSubTab;
  onSubTabChange: (t: SourcesSubTab) => void;
  reminders: Reminder[];
  memories: MemoryItem[];
  docs: UploadedDoc[];
  brief: MorningBriefData | null;
  briefLoading: boolean;
  briefError: string | null;
  settings: UltronSettings;
  accentColor: string;
  onAddReminder: (title: string, dueLabel: string, priority: PriorityLevel) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onAddMemory: (note: string, category: MemoryCategory) => void;
  onDeleteMemory: (id: string) => void;
  onSetMemoryTrust: (id: string, trust: MemoryTrust) => void;
  onPromoteReviewed: () => void;
  onImportMemories: (rawContent: string) => void;
  onAddDoc: (name: string, size: number, text: string) => void;
  onDeleteDoc: (id: string) => void;
  onGenerateBrief: (city: string) => void;
  onSpeakText: (text: string) => void;
}

const TABS: Array<{ id: SourcesSubTab; label: string }> = [
  { id: 'reminders', label: 'Reminders' },
  { id: 'memory', label: 'Memory' },
  { id: 'brief', label: 'Brief' },
  { id: 'docs', label: 'Docs' },
  { id: 'connectors', label: 'Connectors' },
];

const CONNECTORS = [
  {
    name: 'Gmail',
    desc: 'Read and draft messages with explicit approval before anything is sent.',
    scope: 'Mail sync',
    icon: Mail,
    tint: '#fb7185',
  },
  {
    name: 'Google Calendar',
    desc: 'Review upcoming events, blocks, and your daily agenda alongside reminders.',
    scope: 'Schedule read',
    icon: CalendarDays,
    tint: '#38bdf8',
  },
  {
    name: 'Telegram',
    desc: 'Send quick voice notes from mobile and receive concise spoken replies.',
    scope: 'Voice bridge',
    icon: MessageCircle,
    tint: '#a78bfa',
  },
  {
    name: 'Local Notes',
    desc: 'Private on-device context powered directly by the Memory Vault and Docs tabs.',
    scope: 'Offline vault',
    icon: StickyNote,
    tint: '#34d399',
  },
];

const PRIORITY_META: Record<PriorityLevel, { label: string; dot: string }> = {
  high: { label: 'High', dot: '#fb7185' },
  normal: { label: 'Normal', dot: '#fbbf24' },
  low: { label: 'Low', dot: '#71717a' },
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(1, bytes)} B`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getDocExtension(name: string): string {
  const parts = name.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'txt';
}

export function DataSourcesView({
  subTab,
  onSubTabChange,
  reminders,
  memories,
  docs,
  brief,
  briefLoading,
  briefError,
  settings,
  accentColor,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onAddMemory,
  onDeleteMemory,
  onSetMemoryTrust,
  onPromoteReviewed,
  onImportMemories,
  onAddDoc,
  onDeleteDoc,
  onGenerateBrief,
  onSpeakText,
}: DataSourcesViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const memImportRef = useRef<HTMLInputElement | null>(null);
  const [remTitle, setRemTitle] = useState('');
  const [remDue, setRemDue] = useState('Today · 6:00 PM');
  const [remPriority, setRemPriority] = useState<PriorityLevel>('normal');
  const [remFilter, setRemFilter] = useState<'all' | 'active' | 'done'>('all');

  const [memNote, setMemNote] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('preference');
  const [memQuery, setMemQuery] = useState('');
  const [memTrustFilter, setMemTrustFilter] = useState<'all' | MemoryTrust>('all');

  const [cityInput, setCityInput] = useState(settings.city);
  const [docError, setDocError] = useState<string | null>(null);

  const accInk = getAccentInk(accentColor);

  const activeReminders = useMemo(() => reminders.filter((r) => !r.done).length, [reminders]);
  const doneReminders = reminders.length - activeReminders;
  const remCompletion = reminders.length > 0 ? Math.round((doneReminders / reminders.length) * 100) : 0;

  const visibleReminders = filterReminders(reminders, remFilter);
  const visibleMemories = memories.filter((m) => {
    const matchesTrust = memTrustFilter === 'all' || m.trust === memTrustFilter;
    const text = m.text || m.note;
    const matchesQuery = !memQuery.trim() || text.toLowerCase().includes(memQuery.toLowerCase());
    return matchesTrust && matchesQuery;
  });

  const trustedCount = memories.filter((m) => m.trust === 'trusted').length;
  const reviewedCount = memories.filter((m) => m.trust === 'reviewed').length;
  const autoCount = memories.filter((m) => m.trust === 'auto').length;
  const totalDocsKb = useMemo(
    () => docs.reduce((sum, d) => sum + Math.max(1, Math.round(d.size / 1024)), 0),
    [docs]
  );

  const compositionTotal = Math.max(1, reminders.length + memories.length + docs.length);
  const remShare = (reminders.length / compositionTotal) * 100;
  const memShare = (memories.length / compositionTotal) * 100;
  const docShare = (docs.length / compositionTotal) * 100;

  const trustTotal = Math.max(1, memories.length);
  const capacityPct = Math.min(100, Math.round((memories.length / MAX_FACTS_CAPACITY) * 100));

  const ringRadius = 26;
  const ringCirc = 2 * Math.PI * ringRadius;
  const remDashOffset = ringCirc - (remCompletion / 100) * ringCirc;

  const handleRemSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    onAddReminder(remTitle, remDue, remPriority);
    setRemTitle('');
  };

  const handleMemSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!memNote.trim()) return;
    onAddMemory(memNote, memCategory);
    setMemNote('');
  };

  const handleDocUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocError(null);
    if (file.size > 200_000) {
      setDocError('Please upload text files smaller than 200 KB for local browser storage.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text.trim()) {
        setDocError('File appears empty.');
        return;
      }
      onAddDoc(file.name, file.size, text.slice(0, 6000));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportMemories = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'openultron-memory-vault.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJsonl = () => {
    const jsonl = exportFactsJsonl(memories);
    const blob = new Blob([jsonl + (jsonl ? '\n' : '')], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = MEMORY_FACTS_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonlFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportMemories(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const tabCount = (id: SourcesSubTab): string | null => {
    if (id === 'reminders') return String(activeReminders);
    if (id === 'memory') return String(memories.length);
    if (id === 'docs') return String(docs.length);
    if (id === 'brief') return brief ? 'Ready' : null;
    if (id === 'connectors') return '1/4';
    return null;
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      {/* Editorial Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 0%, ${accentColor}24 0%, transparent 48%), radial-gradient(circle at 92% 100%, rgba(56, 189, 248, 0.12) 0%, transparent 46%)`,
        }}
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-xl">
            <p className="text-xs font-medium text-zinc-400">Knowledge & context hub</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Data sources
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Reminders, durable facts, morning briefings, and private local documents that ground every reply.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-white/[0.07] pt-4 sm:grid-cols-4 lg:border-t-0 lg:pt-0">
            <div>
              <p className="text-xs text-zinc-500">Active tasks</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-white">
                {activeReminders}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Vault facts</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-300">
                {memories.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Indexed docs</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-sky-300">
                {docs.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Brief status</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-zinc-200">
                {brief ? 'Live' : 'Idle'}
              </p>
            </div>
          </div>
        </div>

        {/* Context Composition Bar */}
        <div className="mt-5 border-t border-white/[0.07] pt-4">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full transition-all duration-500"
              style={{ width: `${remShare}%`, backgroundColor: accentColor }}
            />
            <div
              className="h-full bg-emerald-400 transition-all duration-500"
              style={{ width: `${memShare}%` }}
            />
            <div
              className="h-full bg-sky-400 transition-all duration-500"
              style={{ width: `${docShare}%` }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentColor }} />
              <span className="tabular-nums">{reminders.length} reminders</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="tabular-nums">{memories.length} memory facts</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              <span className="tabular-nums">{docs.length} local docs ({totalDocsKb} KB)</span>
            </span>
          </div>
        </div>

        {/* Underline Sub-tab Bar */}
        <nav
          role="tablist"
          aria-label="Data source sections"
          className="mt-5 flex gap-5 overflow-x-auto border-t border-white/[0.07] pt-1 ultron-scroll"
        >
          {TABS.map((t) => {
            const active = subTab === t.id;
            const count = tabCount(t.id);
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubTabChange(t.id)}
                className={`relative flex min-h-[44px] shrink-0 items-center gap-2 px-0.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>{t.label}</span>
                {count && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-zinc-200' : 'text-zinc-500'
                    }`}
                  >
                    {count}
                  </span>
                )}
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full"
                    style={{ backgroundColor: accentColor }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* REMINDERS */}
      {subTab === 'reminders' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Composer + Completion Ring */}
          <div className="space-y-4 lg:col-span-5">
            <div className="flex items-center gap-4 rounded-3xl border border-white/[0.07] bg-[#111117] p-5">
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
                  <circle
                    cx="32"
                    cy="32"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r={ringRadius}
                    fill="none"
                    stroke={accentColor}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={remDashOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <span className="absolute font-mono text-xs font-semibold tabular-nums text-white">
                  {remCompletion}%
                </span>
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-white">Task cadence</h2>
                <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                  {activeReminders} active · {doneReminders} completed
                </p>
              </div>
            </div>

            <form
              onSubmit={handleRemSubmit}
              className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4" style={{ color: accentColor }} />
                <h2 className="font-display text-sm font-semibold text-white">New reminder</h2>
              </div>

              <div>
                <label htmlFor="rem-title-input" className="block text-xs text-zinc-400">
                  Task
                </label>
                <input
                  id="rem-title-input"
                  type="text"
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Call dentist, review notes, pay bill"
                  aria-label="Reminder title"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="rem-due-input" className="block text-xs text-zinc-400">
                  When
                </label>
                <input
                  id="rem-due-input"
                  type="text"
                  value={remDue}
                  onChange={(e) => setRemDue(e.target.value)}
                  aria-label="Reminder due time"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-sm text-white focus:border-white/30 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="rem-priority-select" className="block text-xs text-zinc-400">
                  Priority
                </label>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(['low', 'normal', 'high'] as const).map((level) => {
                    const selected = remPriority === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setRemPriority(level)}
                        className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-white/25 bg-white/[0.09] text-white'
                            : 'border-white/[0.07] bg-[#0B0B10] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: PRIORITY_META[level].dot }}
                        />
                        <span>{PRIORITY_META[level].label}</span>
                      </button>
                    );
                  })}
                </div>
                <select
                  id="rem-priority-select"
                  value={remPriority}
                  onChange={(e) => setRemPriority(e.target.value as PriorityLevel)}
                  aria-label="Reminder priority"
                  className="sr-only"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={!remTitle.trim()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-opacity disabled:opacity-40 cursor-pointer"
                style={{ backgroundColor: accentColor, color: accInk }}
              >
                <Plus className="h-4 w-4" />
                <span>Save reminder</span>
              </button>
            </form>
          </div>

          {/* Checklist Ledger */}
          <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Reminder queue</h2>
                <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                  Showing {visibleReminders.length} of {reminders.length}
                </p>
              </div>
              <div className="flex gap-1 rounded-xl bg-[#0B0B10] p-1 border border-white/[0.06]">
                {(['all', 'active', 'done'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRemFilter(f)}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-medium capitalize transition-colors cursor-pointer ${
                      remFilter === f ? 'bg-white/[0.12] text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {visibleReminders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Bell className="h-7 w-7 text-zinc-600" />
                <p className="mt-2.5 text-sm font-medium text-zinc-300">No reminders here</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Add a new task or switch filters to view other items.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {visibleReminders.map((r) => (
                  <li
                    key={r.id}
                    className="group flex items-center gap-3.5 py-3.5 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleReminder(r.id)}
                      aria-label={r.done ? `Mark "${r.title}" active` : `Mark "${r.title}" complete`}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                        r.done
                          ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                          : 'border-white/20 bg-transparent text-transparent hover:border-white/45'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium ${
                          r.done ? 'line-through text-zinc-500' : 'text-zinc-100'
                        }`}
                      >
                        {r.title}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500">
                        <span>{r.dueLabel}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 capitalize">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: PRIORITY_META[r.priority].dot }}
                          />
                          {r.priority}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(r.id)}
                      aria-label={`Delete reminder "${r.title}"`}
                      className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-rose-400 cursor-pointer"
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

      {/* MEMORY (LocalFactStore) */}
      {subTab === 'memory' && (
        <div className="space-y-5">
          {/* Trust Distribution + Capacity Overview */}
          <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-emerald-400" />
                  <h2 className="font-display text-base font-semibold text-white">LocalFactStore</h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Stores durable context in{' '}
                  <span className="font-mono text-zinc-300">{MEMORY_FACTS_FILENAME}</span> format with keyword, recency, and trust-tier retrieval.
                </p>
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="font-mono text-lg font-semibold tabular-nums text-white">
                  {memories.length}
                  <span className="text-zinc-500">/{MAX_FACTS_CAPACITY}</span>
                </p>
                <p className="text-xs text-zinc-500 tabular-nums">{capacityPct}% vault capacity</p>
              </div>
            </div>

            {/* Proportional Trust Tier Bar */}
            <div className="mt-5">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full bg-emerald-400 transition-all duration-500"
                  style={{ width: `${(trustedCount / trustTotal) * 100}%` }}
                />
                <div
                  className="h-full bg-amber-300 transition-all duration-500"
                  style={{ width: `${(reviewedCount / trustTotal) * 100}%` }}
                />
                <div
                  className="h-full bg-zinc-500 transition-all duration-500"
                  style={{ width: `${(autoCount / trustTotal) * 100}%` }}
                />
              </div>
              <div className="mt-3 grid grid-cols-3 divide-x divide-white/[0.07]">
                <div className="pr-3">
                  <p className="text-xs text-zinc-400">Trusted</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-300">
                    {trustedCount}
                  </p>
                </div>
                <div className="px-3">
                  <p className="text-xs text-zinc-400">Reviewed</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-300">
                    {reviewedCount}
                  </p>
                </div>
                <div className="pl-3">
                  <p className="text-xs text-zinc-400">Auto</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-zinc-200">
                    {autoCount}
                  </p>
                </div>
              </div>
            </div>

            {/* Add fact form */}
            <form onSubmit={handleMemSubmit} className="mt-5 border-t border-white/[0.07] pt-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <input
                  type="text"
                  value={memNote}
                  onChange={(e) => setMemNote(e.target.value)}
                  placeholder="Save a durable preference, routine, or fact as trusted…"
                  aria-label="Memory note"
                  className="min-h-[44px] rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-sm text-white placeholder:text-zinc-500 sm:col-span-9 focus:border-white/30 focus:outline-none"
                />
                <select
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                  aria-label="Memory category"
                  className="min-h-[44px] rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3 text-sm text-white sm:col-span-3 focus:border-white/30 focus:outline-none"
                >
                  <option value="preference">Preference</option>
                  <option value="fact">Fact</option>
                  <option value="work">Work</option>
                  <option value="personal">Personal</option>
                </select>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={!memNote.trim()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: accentColor, color: accInk }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Save trusted fact</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJsonl}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSONL</span>
                </button>
                <button
                  type="button"
                  onClick={() => memImportRef.current?.click()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import JSONL</span>
                </button>
                <input
                  ref={memImportRef}
                  type="file"
                  accept=".jsonl,.ndjson,.json,application/json,text/plain"
                  onChange={handleImportJsonlFile}
                  className="hidden"
                  aria-label="Import memory_facts.jsonl file"
                />
                <button
                  type="button"
                  onClick={handleExportMemories}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-transparent px-3 text-xs text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200 cursor-pointer whitespace-nowrap"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  <span>JSON</span>
                </button>
                {reviewedCount > 0 && (
                  <button
                    type="button"
                    onClick={onPromoteReviewed}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3.5 text-xs font-medium text-emerald-200 hover:bg-emerald-400/20 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span className="tabular-nums">Promote reviewed ({reviewedCount})</span>
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Searchable Ledger */}
          <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={memQuery}
                  onChange={(e) => setMemQuery(e.target.value)}
                  placeholder="Search vault facts…"
                  aria-label="Search memories"
                  className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#0B0B10] pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                />
              </div>
              <div className="flex gap-1 overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0B0B10] p-1 ultron-scroll">
                {(['all', 'trusted', 'reviewed', 'auto'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setMemTrustFilter(tier)}
                    className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      memTrustFilter === tier
                        ? 'bg-white/[0.12] text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tier}
                  </button>
                ))}
              </div>
            </div>

            {visibleMemories.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Brain className="h-7 w-7 text-zinc-600" />
                <p className="mt-2.5 text-sm font-medium text-zinc-300">No facts match this filter</p>
                <p className="mt-1 text-xs text-zinc-500">Clear your search query or choose another trust tier.</p>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-white/[0.06]">
                {visibleMemories.map((m) => {
                  const trustColor =
                    m.trust === 'trusted'
                      ? 'text-emerald-300'
                      : m.trust === 'reviewed'
                      ? 'text-amber-300'
                      : 'text-zinc-400';
                  return (
                    <li key={m.id} className="flex items-start justify-between gap-3 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-relaxed text-zinc-100">{m.text || m.note}</p>
                        <p className="mt-1 text-xs text-zinc-500">
                          <span className={`font-medium capitalize ${trustColor}`}>{m.trust}</span>
                          {' · '}
                          <span className="capitalize">{m.category}</span>
                          {' · '}
                          <span className="font-mono">{m.source}</span>
                          {' · '}
                          <span className="tabular-nums">
                            {new Date((m.created_at || m.createdAt / 1000) * 1000).toLocaleDateString()}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {m.trust !== 'trusted' && (
                          <button
                            type="button"
                            onClick={() => onSetMemoryTrust(m.id, 'trusted')}
                            aria-label={`Mark "${m.text || m.note}" as trusted`}
                            title="Promote to trusted"
                            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-2.5 text-xs font-medium text-emerald-300 hover:bg-emerald-400/20 cursor-pointer whitespace-nowrap"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Trust</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteMemory(m.id)}
                          aria-label={`Delete memory "${m.text || m.note}"`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-white/[0.06] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* BRIEF */}
      {subTab === 'brief' && (
        <section
          className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111117] p-5 sm:p-7"
          style={{
            backgroundImage: `radial-gradient(circle at 88% 10%, rgba(56, 189, 248, 0.14) 0%, transparent 45%), radial-gradient(circle at 8% 100%, ${accentColor}16 0%, transparent 42%)`,
          }}
        >
          <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end">
            <div className="flex-1">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <Newspaper className="h-3.5 w-3.5 text-sky-300" />
                <span>Morning edition</span>
              </div>
              <label htmlFor="sources-brief-city" className="mt-2 block text-xs text-zinc-400">
                Location
              </label>
              <input
                id="sources-brief-city"
                type="text"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-sm text-white focus:border-white/30 focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={briefLoading}
              onClick={() => onGenerateBrief(cityInput.trim() || settings.city)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: accentColor, color: accInk }}
            >
              <RefreshCw className={`h-4 w-4 ${briefLoading ? 'animate-spin' : ''}`} />
              <span>{briefLoading ? 'Generating…' : brief ? 'Refresh brief' : 'Generate brief'}</span>
            </button>
          </div>

          {briefError && (
            <p className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {briefError}
            </p>
          )}

          {brief ? (
            <article className="mt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">{brief.city}</h2>
                  <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                    Updated {new Date(brief.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {brief.liveSearchUsed === false ? ' · Focus brief (offline web)' : ' · Grounded briefing'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSpeakText(brief.brief)}
                  aria-label="Read brief aloud"
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.08] cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="h-4 w-4" style={{ color: accentColor }} />
                  <span>Read aloud</span>
                </button>
              </div>

              <div className="mt-5 max-w-3xl text-[15px] leading-7 text-zinc-100 whitespace-pre-wrap">
                {brief.brief}
              </div>

              {brief.sources.length > 0 && (
                <div className="mt-6 border-t border-white/[0.07] pt-4">
                  <p className="text-xs font-medium text-zinc-400">Sources</p>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {brief.sources
                      .filter((s) => isSafeExternalUrl(s.url))
                      .map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0B0B10] px-3.5 py-2.5 text-xs text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
                        >
                          <span className="truncate">
                            {src.title ? src.title.slice(0, 42) : getHostLabel(src.url)}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-white" />
                        </a>
                      ))}
                  </div>
                </div>
              )}
            </article>
          ) : (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Newspaper className="h-8 w-8 text-zinc-600" />
              <p className="mt-3 font-display text-base font-semibold text-zinc-200">
                Ready for your briefing
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-400">
                Generate a concise local summary combining your city, weather context, and top focus points.
              </p>
            </div>
          )}
        </section>
      )}

      {/* DOCS */}
      {subTab === 'docs' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.json,text/plain,text/markdown,application/json"
              onChange={handleDocUpload}
              className="hidden"
              aria-label="Upload local text document"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group flex w-full flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.18] bg-[#111117] p-8 text-center transition-colors hover:border-white/35 hover:bg-white/[0.03] cursor-pointer"
            >
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl transition-transform group-hover:-translate-y-0.5"
                style={{ backgroundColor: `${accentColor}20`, color: accentColor }}
              >
                <Upload className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-display text-base font-semibold text-white">
                Upload local document
              </h2>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-400">
                Drop in <span className="font-mono text-zinc-300">.txt</span>,{' '}
                <span className="font-mono text-zinc-300">.md</span>, or{' '}
                <span className="font-mono text-zinc-300">.json</span> files up to 200 KB. Stored privately in your browser.
              </p>
              <span
                className="mt-5 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
                style={{ backgroundColor: accentColor, color: accInk }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Choose file</span>
              </span>
            </button>
            {docError && (
              <p className="mt-3 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                {docError}
              </p>
            )}
          </div>

          <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3.5">
              <div>
                <h2 className="font-display text-base font-semibold text-white">Indexed library</h2>
                <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                  {docs.length} files · {totalDocsKb} KB local context
                </p>
              </div>
              <HardDrive className="h-4 w-4 text-sky-300" />
            </div>

            {docs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <FileText className="h-7 w-7 text-zinc-600" />
                <p className="mt-2.5 text-sm font-medium text-zinc-300">No documents indexed yet</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Uploaded notes become searchable context for answers.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {docs.map((d) => {
                  const ext = getDocExtension(d.name);
                  const isJson = ext === 'json';
                  return (
                    <li key={d.id} className="flex items-start gap-3.5 py-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0B10] text-sky-300">
                        {isJson ? <FileJson className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-medium text-zinc-100">{d.name}</p>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                            {formatFileSize(d.size)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500">
                          {d.text.slice(0, 140)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteDoc(d.id)}
                        aria-label={`Delete document "${d.name}"`}
                        className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-white/[0.06] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* CONNECTORS */}
      {subTab === 'connectors' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {CONNECTORS.map(({ name, desc, scope, icon: Icon, tint }) => {
            const builtIn = name === 'Local Notes';
            return (
              <article
                key={name}
                className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-[#111117] p-5 sm:p-6"
                style={{
                  backgroundImage: builtIn
                    ? 'radial-gradient(circle at 100% 0%, rgba(52, 211, 153, 0.14) 0%, transparent 52%)'
                    : `radial-gradient(circle at 100% 0%, ${tint}12 0%, transparent 52%)`,
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0B0B10]"
                    style={{ color: tint }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      builtIn ? 'text-emerald-300' : 'text-zinc-500'
                    }`}
                  >
                    {builtIn ? 'Built in' : 'Not connected'}
                  </span>
                </div>

                <h2 className="mt-4 font-display text-base font-semibold text-white">{name}</h2>
                <p className="mt-0.5 text-xs text-zinc-500">{scope}</p>
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">{desc}</p>

                <div className="mt-4 border-t border-white/[0.06] pt-3 text-xs text-zinc-500">
                  {builtIn
                    ? 'Active on this device with zero external permissions.'
                    : 'External account linking requires desktop OAuth configuration from the full OpenUltron repo.'}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
