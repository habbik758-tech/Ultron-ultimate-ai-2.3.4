import { useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  Brain,
  Check,
  Clock,
  Crosshair,
  FileText,
  Newspaper,
  Play,
  SkipForward,
  Square,
} from 'lucide-react';
import type { PilotSession, PilotStep } from '../types';
import { getAccentInk } from './M3UI';

interface PilotViewProps {
  session: PilotSession | null;
  loading: boolean;
  error: string | null;
  accentColor: string;
  onPlanGoal: (goal: string) => void;
  onApproveStep: (step: PilotStep) => void;
  onSkipStep: (stepId: string) => void;
  onStopSession: () => void;
}

const PILOT_PRESETS = [
  {
    label: 'Evening study',
    goal: 'Plan my evening study routine with reminders and a focus timer',
  },
  {
    label: 'Morning health',
    goal: 'Organize a quick morning health checklist for tomorrow',
  },
  {
    label: 'Monthly bills',
    goal: 'Prepare reminders for paying monthly bills and saving receipts',
  },
];

const KIND_META: Record<PilotStep['kind'], { label: string; color: string; icon: typeof Bell }> = {
  reminder: { label: 'Reminder', color: '#fbbf24', icon: Bell },
  memory: { label: 'Memory', color: '#34d399', icon: Brain },
  timer: { label: 'Timer', color: '#38bdf8', icon: Clock },
  brief: { label: 'Brief', color: '#a78bfa', icon: Newspaper },
  note: { label: 'Note', color: '#e4e4e7', icon: FileText },
};

export function PilotView({
  session,
  loading,
  error,
  accentColor,
  onPlanGoal,
  onApproveStep,
  onSkipStep,
  onStopSession,
}: PilotViewProps) {
  const [goal, setGoal] = useState('');
  const accInk = getAccentInk(accentColor);

  const stats = useMemo(() => {
    const steps = session?.steps ?? [];
    const total = steps.length;
    const approved = steps.filter((s) => s.status === 'approved').length;
    const skipped = steps.filter((s) => s.status === 'skipped' || s.status === 'stopped').length;
    const pending = steps.filter((s) => s.status === 'pending').length;
    const progressPct = total > 0 ? Math.round(((approved + skipped) / total) * 100) : 0;
    return { total, approved, skipped, pending, progressPct };
  }, [session]);

  const statusText = loading
    ? 'Planning route'
    : session
    ? session.active
      ? 'Awaiting approval'
      : 'Halted'
    : 'Standby';

  const ringRadius = 32;
  const ringCirc = 2 * Math.PI * ringRadius;
  const approvedArc = stats.total > 0 ? (stats.approved / stats.total) * ringCirc : 0;
  const skippedArc = stats.total > 0 ? (stats.skipped / stats.total) * ringCirc : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = goal.trim();
    if (!clean || loading) return;
    onPlanGoal(clean);
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      {/* Flight-Deck Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 0%, ${accentColor}26 0%, transparent 50%), radial-gradient(circle at 92% 100%, rgba(52, 211, 153, 0.12) 0%, transparent 45%)`,
        }}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 max-w-xl">
            <p className="text-xs font-medium text-zinc-400">
              Guided action flight deck · {statusText}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Pilot mode
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Breaks any goal into sequential mobile actions with explicit approval before every single step. Press Stop or Esc twice to halt immediately.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-4">
            {session && (
              <div className="flex items-center gap-3.5">
                <div className="relative flex h-20 w-20 items-center justify-center">
                  <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
                    <circle
                      cx="40"
                      cy="40"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="6"
                    />
                    {approvedArc > 0 && (
                      <circle
                        cx="40"
                        cy="40"
                        r={ringRadius}
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={`${approvedArc} ${ringCirc}`}
                        className="transition-all duration-500"
                      />
                    )}
                    {skippedArc > 0 && (
                      <circle
                        cx="40"
                        cy="40"
                        r={ringRadius}
                        fill="none"
                        stroke="#52525b"
                        strokeWidth="6"
                        strokeDasharray={`${skippedArc} ${ringCirc}`}
                        strokeDashoffset={-approvedArc}
                        className="transition-all duration-500"
                      />
                    )}
                  </svg>
                  <span className="absolute font-mono text-xs font-semibold tabular-nums text-white">
                    {stats.progressPct}%
                  </span>
                </div>
                <div className="text-xs text-zinc-400 tabular-nums">
                  <p className="font-mono text-base font-semibold text-white">
                    {stats.approved}/{stats.total}
                  </p>
                  <p>approved</p>
                </div>
              </div>
            )}

            {session?.active && (
              <button
                type="button"
                onClick={onStopSession}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 cursor-pointer whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop pilot</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Pre-flight Goal Composer */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label
              htmlFor="pilot-goal-input"
              className="block font-display text-base font-semibold text-white"
            >
              Mission goal
            </label>
            <p className="mt-0.5 text-xs text-zinc-400">
              Describe what you want organized across reminders, memories, timers, and morning briefs.
            </p>
          </div>
        </div>

        <textarea
          id="pilot-goal-input"
          rows={3}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="e.g. Plan my Sunday reset with 2 reminders and a 25 minute cleanup timer"
          className="mt-4 w-full rounded-2xl border border-white/[0.1] bg-[#0B0B10] p-4 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
        />

        {/* Numbered Quick-Launch Presets */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {PILOT_PRESETS.map((preset, idx) => {
            const active = goal.trim() === preset.goal;
            return (
              <button
                key={preset.goal}
                type="button"
                onClick={() => setGoal(preset.goal)}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-white/25 bg-white/[0.07]'
                    : 'border-white/[0.06] bg-[#0B0B10] hover:border-white/[0.15] hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span
                    className="text-xs font-medium"
                    style={active ? { color: accentColor } : { color: '#a1a1aa' }}
                  >
                    {preset.label}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                  {preset.goal}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={!goal.trim() || loading}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl px-5 text-sm font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: accentColor, color: accInk }}
          >
            <Crosshair className="h-4 w-4" />
            <span>{loading ? 'Planning steps…' : 'Plan steps'}</span>
          </button>

          {session?.active && (
            <button
              type="button"
              onClick={onStopSession}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 text-sm font-medium text-rose-200 hover:bg-rose-500/20 cursor-pointer whitespace-nowrap"
            >
              <Square className="h-4 w-4" />
              <span>Halt session</span>
            </button>
          )}
        </div>

        {error && (
          <p className="mt-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </p>
        )}
      </form>

      {/* Sequential Flight-Plan Timeline */}
      {session && (
        <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 sm:p-6">
          <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs text-zinc-400">Active flight plan</p>
              <h2 className="mt-0.5 font-display text-lg font-semibold text-white">
                {session.goal}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-4 text-xs text-zinc-400 tabular-nums">
              <span className="text-emerald-300">{stats.approved} approved</span>
              <span>{stats.pending} pending</span>
              {stats.skipped > 0 && <span className="text-zinc-500">{stats.skipped} skipped</span>}
            </div>
          </div>

          {session.steps.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Crosshair className="h-7 w-7 text-zinc-600" />
              <p className="mt-2.5 text-sm font-medium text-zinc-300">
                No steps generated for this goal
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Try describing a specific reminder, timer, or checklist item.
              </p>
            </div>
          ) : (
            <ol className="relative mt-5 space-y-4">
              {session.steps.map((step, idx) => {
                const isLast = idx === session.steps.length - 1;
                const kindMeta = KIND_META[step.kind];
                const KindIcon = kindMeta.icon;
                const isApproved = step.status === 'approved';
                const isMuted = step.status === 'skipped' || step.status === 'stopped';
                const isPending = step.status === 'pending';

                return (
                  <li key={step.id} className="relative flex gap-3.5 sm:gap-4">
                    {/* Vertical Spine + Status Medallion */}
                    <div className="relative flex flex-col items-center">
                      <div
                        className={`relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-mono font-semibold tabular-nums transition-colors ${
                          isApproved
                            ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                            : isMuted
                            ? 'border-white/[0.08] bg-[#0B0B10] text-zinc-500'
                            : 'bg-[#0B0B10] text-white'
                        }`}
                        style={
                          isPending && session.active
                            ? { borderColor: accentColor, color: accentColor }
                            : undefined
                        }
                      >
                        {isApproved ? (
                          <Check className="h-4 w-4" />
                        ) : isMuted ? (
                          <SkipForward className="h-3.5 w-3.5" />
                        ) : (
                          String(idx + 1).padStart(2, '0')
                        )}
                      </div>
                      {!isLast && (
                        <div
                          className={`mt-1 w-px flex-1 ${
                            isApproved ? 'bg-emerald-400/35' : 'bg-white/[0.09]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    {/* Step Content Well */}
                    <div
                      className={`min-w-0 flex-1 rounded-2xl border p-4 transition-colors ${
                        isPending && session.active
                          ? 'border-white/[0.12] bg-[#14141D]'
                          : 'border-white/[0.06] bg-[#0B0B10]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
                          <KindIcon className="h-3.5 w-3.5 shrink-0" style={{ color: kindMeta.color }} />
                          <span>{kindMeta.label}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            Step {String(idx + 1).padStart(2, '0')}
                          </span>
                        </div>
                        <span
                          className={`text-xs font-medium capitalize shrink-0 ${
                            isApproved
                              ? 'text-emerald-300'
                              : isMuted
                              ? 'text-zinc-500'
                              : 'text-amber-300'
                          }`}
                        >
                          {step.status}
                        </span>
                      </div>

                      <h3
                        className={`mt-1.5 font-display text-sm font-semibold ${
                          isMuted ? 'text-zinc-400' : 'text-white'
                        }`}
                      >
                        {step.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                        {step.detail}
                      </p>

                      {isPending && session.active && (
                        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                          <button
                            type="button"
                            onClick={() => onApproveStep(step)}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer whitespace-nowrap"
                            style={{ backgroundColor: accentColor, color: accInk }}
                          >
                            {step.kind === 'note' ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <Play className="h-4 w-4" />
                            )}
                            <span>Approve & run</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSkipStep(step.id)}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-4 text-xs font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            <SkipForward className="h-4 w-4" />
                            <span>Skip</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
