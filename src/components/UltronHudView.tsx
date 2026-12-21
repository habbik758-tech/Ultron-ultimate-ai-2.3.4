import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  AudioLines,
  Bell,
  Crosshair,
  Database,
  Eye,
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  Send,
  Sparkles,
  Square,
  UserRound,
  Volume2,
  X,
} from 'lucide-react';
import {
  ACCENTS,
  type ActiveTimer,
  type ChatMessage,
  type LogEntry,
  type MorningBriefData,
  type PendingAction,
  type Reminder,
  type SourcesSubTab,
  type StudioMode,
  type TabId,
  type UltronSettings,
} from '../types';
import type { OrbState } from '../lib/orbStates';
import { formatCountdown, formatTimeAgo } from '../utils/ultronLogic';
import { UltronCoreStage } from './UltronCoreStage';
import { ActionApprovalCard } from './ActionApprovalCard';
import { getAccentInk, getGreeting, M3Card, M3SectionLabel } from './M3UI';
import { getExactNowMs, onLiveClockSync } from '../lib/liveClock';

interface UltronHudViewProps {
  orbState: OrbState;
  audioLevel: number;
  interimText: string;
  voiceError: string | null;
  demoActive: boolean;
  demoStateLabel: OrbState;
  lastAssistantMessage: ChatMessage | null;
  pendingActions: PendingAction[];
  reminders: Reminder[];
  memoryCount: number;
  trustedMemoryCount: number;
  voiceChatActive: boolean;
  wakeListening?: boolean;
  wakeArmed?: boolean;
  recentLogs: LogEntry[];
  brief: MorningBriefData | null;
  settings: UltronSettings;
  activeTimer: ActiveTimer | null;
  isSending: boolean;
  onCorePress: () => void;
  onToggleVoiceChat: () => void;
  onSendMessage: (text: string) => void;
  onApproveAction: (action: PendingAction) => void;
  onRejectAction: (actionId: string) => void;
  onSpeakText: (text: string) => void;
  onToggleLook: () => void;
  onToggleWakeMode: () => void;
  onToggleDemo: () => void;
  onDemoLabel: (state: OrbState) => void;
  onToggleTimer: () => void;
  onClearTimer: () => void;
  onNavigate: (tab: TabId, subTab?: SourcesSubTab) => void;
  onOpenStudio?: (mode: StudioMode, starterPrompt?: string) => void;
}

const STATE_LABEL: Record<OrbState, string> = {
  idle: 'Ready · Tap orb to speak',
  wake: 'Wake word detected',
  listen: 'Listening…',
  easy: 'Thinking · Fast',
  normal: 'Thinking · Balanced',
  hard: 'Thinking · Deep',
  tool: 'Preparing tool action',
  speak: 'Speaking',
  success: 'Done',
  error: 'Needs attention',
};

export function UltronHudView({
  orbState,
  audioLevel,
  interimText,
  voiceError,
  demoActive,
  demoStateLabel,
  lastAssistantMessage,
  pendingActions,
  reminders,
  memoryCount,
  trustedMemoryCount,
  voiceChatActive,
  wakeListening = false,
  wakeArmed = false,
  recentLogs,
  brief,
  settings,
  activeTimer,
  isSending,
  onCorePress,
  onToggleVoiceChat,
  onSendMessage,
  onApproveAction,
  onRejectAction,
  onSpeakText,
  onToggleLook,
  onToggleWakeMode,
  onToggleDemo,
  onDemoLabel,
  onToggleTimer,
  onClearTimer,
  onNavigate,
  onOpenStudio,
}: UltronHudViewProps) {
  const [draft, setDraft] = useState('');
  const accentColor = ACCENTS[settings.accent]?.c ?? '#ff2a1f';
  const accentInk = getAccentInk(accentColor);
  const secondaryColor = '#A78BFA';
  const activeReminders = reminders.filter((r) => !r.done);
  const effectiveState = demoActive ? demoStateLabel : orbState;

  const avgLatency = (() => {
    const vals = recentLogs
      .filter((l) => typeof l.latencyMs === 'number')
      .map((l) => l.latencyMs as number);
    if (vals.length === 0) return null;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  })();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || isSending) return;
    setDraft('');
    onSendMessage(clean);
  };

  const [greeting, setGreeting] = useState<string>(() => getGreeting());

  useEffect(() => {
    let active = true;
    let timerId: number | undefined;

    const refresh = () => {
      if (!active) return;
      const next = getGreeting();
      setGreeting((prev) => (prev === next ? prev : next));
    };

    const scheduleNextMinute = () => {
      const delay = Math.max(500, 60_000 - (getExactNowMs() % 60_000) + 50);
      timerId = window.setTimeout(() => {
        refresh();
        scheduleNextMinute();
      }, delay);
    };

    refresh();
    scheduleNextMinute();

    const unsubscribeSync = onLiveClockSync(refresh);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      if (timerId !== undefined) window.clearTimeout(timerId);
      unsubscribeSync();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const greetingText =
    settings.userName && settings.userName !== 'Friend'
      ? `${greeting}, ${settings.userName}`
      : `${greeting}, ${settings.callMe || 'sir'}`;

  const statusLine = demoActive
    ? `Demo · ${STATE_LABEL[demoStateLabel]}`
    : voiceChatActive
    ? orbState === 'listen'
      ? 'Live voice chat · Listening'
      : orbState === 'speak'
      ? 'Speaking · Tap orb to interrupt'
      : orbState === 'easy' || orbState === 'normal' || orbState === 'hard'
      ? 'Thinking…'
      : 'Live voice chat ready'
    : wakeArmed
    ? `“${settings.wakeWord}” heard · Speak now`
    : wakeListening && orbState === 'listen'
    ? `Listening for “${settings.wakeWord}”`
    : settings.handsFreeWake && orbState === 'idle'
    ? `Wake word paused · Tap orb to resume`
    : STATE_LABEL[orbState];

  return (
    <div className="m3-screen mx-auto w-full max-w-[1320px] px-4 py-4 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
        {/* Desktop Left Rail: Recent Activity & Reminders */}
        <aside className="hidden lg:block lg:col-span-3 space-y-4">
          <M3Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-white">Recent activity</h2>
              <button
                type="button"
                onClick={() => onNavigate('logs')}
                className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                All logs
              </button>
            </div>
            {recentLogs.length === 0 ? (
              <p className="mt-3 text-xs text-[#A1A1AA]">No commands run yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {recentLogs.slice(-5).reverse().map((entry) => (
                  <li key={entry.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-xs text-white/90 line-clamp-2">{entry.message}</p>
                    <p className="mt-1 font-mono text-[10px] text-[#A1A1AA]">
                      {formatTimeAgo(entry.timestamp)} · {entry.category}
                      {entry.latencyMs ? ` · ${entry.latencyMs}ms` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </M3Card>

          <M3Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-white">Reminders</h2>
              <button
                type="button"
                onClick={() => onNavigate('sources', 'reminders')}
                className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                {activeReminders.length} active
              </button>
            </div>
            {activeReminders.length === 0 ? (
              <p className="mt-3 text-xs text-[#A1A1AA]">All caught up.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {activeReminders.slice(0, 4).map((r) => (
                  <li key={r.id}>
                    <p className="text-xs font-medium text-white truncate">{r.title}</p>
                    <p className="text-[11px] text-[#A1A1AA]">{r.dueLabel}</p>
                  </li>
                ))}
              </ul>
            )}
          </M3Card>
        </aside>

        {/* Center Hero Dashboard & Animated AI Orb */}
        <section className="space-y-4 lg:col-span-6">
          {/* Clean Greeting Row */}
          <div className="flex items-end justify-between gap-4 px-1">
            <div className="min-w-0">
              <h1 className="text-2xl font-display font-bold tracking-tight text-white truncate">
                {greetingText}
              </h1>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                {settings.language} · {settings.mode} · {ACCENTS[settings.accent].label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="shrink-0 min-h-[36px] rounded-xl px-3 text-xs font-medium text-[#A1A1AA] bg-[#141419] border border-white/[0.06] hover:text-white transition-colors cursor-pointer"
            >
              {settings.city}
            </button>
          </div>

          {/* Active Countdown Timer */}
          {activeTimer && (
            <M3Card className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs text-[#A1A1AA] truncate">{activeTimer.label}</p>
                <p className="font-mono text-xl font-bold text-white tabular-nums">
                  {formatCountdown(activeTimer.remainingSeconds)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleTimer}
                  aria-label={activeTimer.running ? 'Pause timer' : 'Resume timer'}
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#141419] border border-white/[0.08] text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  {activeTimer.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={onClearTimer}
                  aria-label="Clear timer"
                  className="flex h-11 w-11 items-center justify-center rounded-2xl text-[#A1A1AA] hover:bg-white/[0.06] hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </M3Card>
          )}

          {/* Hero Orb Stage Card */}
          <div className="relative overflow-hidden rounded-[28px] border border-white/[0.06] bg-[#141419] px-4 py-6 sm:px-6 sm:py-8">
            <div className="relative flex flex-col items-center">
              <div className="relative flex items-center justify-center py-2">
                {/* Soft radial ambient glow behind orb (no CSS blur filter — prevents Android Chrome rectangular tile clipping) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    background: `radial-gradient(circle closest-side, color-mix(in srgb, ${accentColor} 18%, transparent) 0%, color-mix(in srgb, ${accentColor} 7%, transparent) 44%, transparent 74%)`,
                  }}
                />
                <div className="relative z-10">
                  <UltronCoreStage
                    look={settings.look}
                    orbStyle={settings.orbStyle}
                    state={effectiveState}
                    audioLevel={audioLevel}
                    accentColor={accentColor}
                    demoActive={demoActive}
                    size={224}
                    onPress={onCorePress}
                    onDemoStateLabel={onDemoLabel}
                  />
                </div>
              </div>

              <p className="mt-3 text-center text-sm font-semibold text-white" role="status">
                {statusLine}
              </p>

              {interimText && (
                <p
                  className="mt-2 max-w-md text-center text-sm leading-relaxed text-[#E4E4E7]"
                  aria-live="polite"
                >
                  “{interimText}”
                </p>
              )}

              {voiceError && (
                <p className="mt-3 max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-center text-xs text-rose-200">
                  {voiceError}
                </p>
              )}

              {/* Equal-Height Primary Voice Controls */}
              <div className="mt-6 grid w-full max-w-md grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onToggleVoiceChat}
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: voiceChatActive ? '#EF4444' : accentColor,
                    color: voiceChatActive ? '#FFFFFF' : accentInk,
                  }}
                >
                  <AudioLines className="h-4 w-4 shrink-0" />
                  <span>{voiceChatActive ? 'End voice' : 'Voice chat'}</span>
                </button>

                <button
                  type="button"
                  onClick={onCorePress}
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#191920] px-4 text-sm font-semibold text-white hover:bg-[#22222B] transition-colors active:scale-[0.98] cursor-pointer whitespace-nowrap"
                >
                  {orbState === 'listen' ? (
                    <>
                      <MicOff className="h-4 w-4 shrink-0" />
                      <span>Stop mic</span>
                    </>
                  ) : orbState === 'speak' ? (
                    <>
                      <Square className="h-4 w-4 shrink-0" />
                      <span>Interrupt</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4 shrink-0" />
                      <span>Tap to speak</span>
                    </>
                  )}
                </button>
              </div>

              {/* Command Bar Inside Hero Card */}
              <form onSubmit={handleSubmit} className="mt-4 flex w-full max-w-md items-center gap-2">
                <label htmlFor="hud-command-input" className="sr-only">
                  Ask Ultron anything
                </label>
                <input
                  id="hud-command-input"
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask Ultron or type a command…"
                  className="min-h-[48px] flex-1 rounded-2xl border border-white/[0.08] bg-[#09090B] px-4 text-sm text-white placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || isSending}
                  aria-label="Send command"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl disabled:opacity-40 transition-transform active:scale-[0.96] cursor-pointer"
                  style={{ backgroundColor: accentColor, color: accentInk }}
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>

          {/* 2-Tile Shortcut Strip (Chat · Draft & Code) */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="ou-rise flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#111116] px-2 py-3.5 text-center transition-all hover:border-sky-400/40 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
              style={{ animationDelay: '60ms' }}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                <MessageSquare className="h-4 w-4" />
              </span>
              <span className="mt-2 text-xs font-semibold text-white">Chat</span>
              <span className="mt-0.5 text-[10px] leading-tight text-[#A1A1AA]">Instant answers</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenStudio ? onOpenStudio('write') : onNavigate('studio')
              }
              className="ou-rise flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#111116] px-2 py-3.5 text-center transition-all hover:border-emerald-400/40 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
              style={{ animationDelay: '180ms' }}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <FileText className="h-4 w-4" />
              </span>
              <span className="mt-2 text-xs font-semibold text-white">Draft &amp; Code</span>
              <span className="mt-0.5 text-[10px] leading-tight text-[#A1A1AA]">Notes &amp; scripts</span>
            </button>
          </div>

          {/* Pending Action Approval Cards */}
          {pendingActions.length > 0 && (
            <div className="space-y-3">
              {pendingActions.map((act) => (
                <ActionApprovalCard
                  key={act.id}
                  action={act}
                  accentColor={accentColor}
                  onApprove={onApproveAction}
                  onReject={onRejectAction}
                />
              ))}
            </div>
          )}

          {/* Latest Reply Card */}
          {lastAssistantMessage && (
            <M3Card className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#A1A1AA]">
                    {lastAssistantMessage.instant
                      ? 'Instant command · 0ms'
                      : lastAssistantMessage.latencyMs
                      ? `Ultron · ${lastAssistantMessage.latencyMs}ms`
                      : 'Latest reply'}
                  </p>
                  <p
                    className={`mt-1.5 max-h-60 overflow-y-auto pr-1 text-sm leading-relaxed whitespace-pre-wrap ultron-scroll ${
                      lastAssistantMessage.error ? 'text-rose-300' : 'text-white'
                    }`}
                  >
                    {lastAssistantMessage.text}
                  </p>
                </div>
                {!lastAssistantMessage.error && (
                  <button
                    type="button"
                    onClick={() => onSpeakText(lastAssistantMessage.text)}
                    aria-label="Read reply aloud"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#141419] text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-3 flex justify-end border-t border-white/[0.06] pt-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('chat')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold transition-opacity hover:opacity-80 cursor-pointer"
                  style={{ color: accentColor }}
                >
                  <span>Open conversation</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </M3Card>
          )}

          {/* Quick Actions 2x2 Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <M3SectionLabel>Quick actions</M3SectionLabel>
              <button
                type="button"
                onClick={() => onNavigate('quickactions')}
                className="inline-flex items-center gap-1 text-xs font-semibold hover:opacity-80 cursor-pointer"
                style={{ color: accentColor }}
              >
                <span>See all</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('vision')}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#191920] px-4 py-3 text-left transition-colors hover:bg-[#202029] active:scale-[0.98] cursor-pointer"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: `${secondaryColor}1F`, color: secondaryColor }}
                >
                  <Eye className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">Vision</p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">Scan & OCR</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('pilot')}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#191920] px-4 py-3 text-left transition-colors hover:bg-[#202029] active:scale-[0.98] cursor-pointer"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}
                >
                  <Crosshair className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">Pilot mode</p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">Plan goals</p>
                </div>
              </button>

              <button
                type="button"
                onClick={onToggleWakeMode}
                aria-pressed={settings.handsFreeWake}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors active:scale-[0.98] cursor-pointer"
                style={{
                  backgroundColor: settings.handsFreeWake ? `${accentColor}14` : '#191920',
                  borderColor: settings.handsFreeWake
                    ? `${accentColor}55`
                    : 'rgba(255,255,255,0.06)',
                }}
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                  style={{
                    backgroundColor: settings.handsFreeWake
                      ? `${accentColor}26`
                      : 'rgba(255,255,255,0.06)',
                    color: settings.handsFreeWake ? accentColor : '#FFFFFF',
                  }}
                >
                  <Radio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    Wake word
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    “{settings.wakeWord}” · {settings.handsFreeWake ? 'On' : 'Off'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={onToggleLook}
                className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-white/[0.06] bg-[#191920] px-4 py-3 text-left transition-colors hover:bg-[#202029] active:scale-[0.98] cursor-pointer"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/[0.06] text-white">
                  <UserRound className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {settings.look === 'orb' ? 'Humanoid' : 'Neural orb'}
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">Switch look</p>
                </div>
              </button>
            </div>
          </div>

          {/* Mobile Glance Strip (Reminders & Memory) */}
          <div className="grid grid-cols-2 gap-3 lg:hidden">
            <button
              type="button"
              onClick={() => onNavigate('sources', 'reminders')}
              className="flex flex-col items-start rounded-3xl border border-white/[0.06] bg-[#191920] p-4 text-left hover:bg-[#202029] transition-colors cursor-pointer"
            >
              <Bell className="h-4 w-4" style={{ color: accentColor }} />
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                {activeReminders.length}
              </p>
              <p className="text-xs text-[#A1A1AA]">Active reminders</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sources', 'memory')}
              className="flex flex-col items-start rounded-3xl border border-white/[0.06] bg-[#191920] p-4 text-left hover:bg-[#202029] transition-colors cursor-pointer"
            >
              <Database className="h-4 w-4" style={{ color: secondaryColor }} />
              <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                {trustedMemoryCount}/{memoryCount}
              </p>
              <p className="text-xs text-[#A1A1AA]">Trusted facts</p>
            </button>
          </div>
        </section>

        {/* Right Column: Overview, Instant Commands & Morning Brief */}
        <aside className="space-y-4 lg:col-span-3">
          <M3Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-white">Morning brief</h2>
              <button
                type="button"
                onClick={() => onNavigate('sources', 'brief')}
                className="text-xs font-medium cursor-pointer"
                style={{ color: accentColor }}
              >
                {brief ? 'Open' : 'Generate'}
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA] line-clamp-3">
              {brief ? brief.brief : `Daily focus & brief for ${settings.city}.`}
            </p>
          </M3Card>

          <M3Card className="p-4">
            <h2 className="text-xs font-display font-semibold text-white">Instant commands</h2>
            <div className="mt-3 space-y-2">
              {[
                'humanoid mode',
                '5 minute ka timer lagao',
                'time kya hua',
                '12 + 30',
              ].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => onSendMessage(cmd)}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-white/[0.06] bg-[#141419] px-3.5 text-left text-xs text-white/90 hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="truncate">{cmd}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
                </button>
              ))}
            </div>
          </M3Card>

          <M3Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-white">Assistant summary</h2>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Dashboard
              </button>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[#A1A1AA]">Orb style</dt>
                <dd className="mt-0.5 font-mono text-white capitalize">{settings.orbStyle}</dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">Avg latency</dt>
                <dd className="mt-0.5 font-mono text-white tabular-nums">
                  {avgLatency !== null ? `${avgLatency}ms` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">Reminders</dt>
                <dd className="mt-0.5 font-mono text-white tabular-nums">
                  {activeReminders.length} active
                </dd>
              </div>
              <div>
                <dt className="text-[#A1A1AA]">Memory</dt>
                <dd className="mt-0.5 font-mono text-white tabular-nums">
                  {trustedMemoryCount}/{memoryCount}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={onToggleDemo}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#141419] text-xs font-medium text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" style={{ color: secondaryColor }} />
              <span>{demoActive ? 'Stop orb preview' : 'Preview 10 orb states'}</span>
            </button>
          </M3Card>
        </aside>
      </div>
    </div>
  );
}
