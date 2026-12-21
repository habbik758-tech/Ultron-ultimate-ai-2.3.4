import {
  ArrowUpRight,
  Camera,
  Code2,
  Crosshair,
  Globe,
  Mic,
  Workflow,
} from 'lucide-react';
import type { StudioMode, TabId } from '../types';
import { getAccentInk } from './M3UI';

interface QuickActionsViewProps {
  accentColor: string;
  onOpenStudio: (mode: StudioMode, starterPrompt?: string) => void;
  onStartVoiceChat: () => void;
  onNavigate: (tab: TabId) => void;
}

export function QuickActionsView({
  accentColor,
  onOpenStudio,
  onStartVoiceChat,
  onNavigate,
}: QuickActionsViewProps) {
  const accentInk = getAccentInk(accentColor);

  return (
    <div className="m3-screen mx-auto w-full max-w-4xl px-4 py-4 sm:px-6 lg:py-8 space-y-6">
      <div className="ou-rise px-0.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#A1A1AA]">
          Command Deck
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
          Launch a task
        </h1>
      </div>

      {/* Hero Live Voice Launch Banner */}
      <button
        type="button"
        onClick={onStartVoiceChat}
        className="ou-rise group relative flex w-full items-center justify-between gap-4 overflow-hidden rounded-[28px] border border-white/[0.1] bg-[#111116] p-5 text-left transition-all hover:border-white/20 active:scale-[0.99] cursor-pointer"
        style={{ animationDelay: '60ms' }}
      >
        <span
          aria-hidden="true"
          className="ou-scan pointer-events-none absolute inset-x-0 h-16 opacity-15"
          style={{
            background: `linear-gradient(180deg, transparent, ${accentColor}, transparent)`,
          }}
        />
        <div className="relative flex items-center gap-4 min-w-0">
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
            <span
              aria-hidden="true"
              className="ou-ripple absolute inset-0 rounded-2xl border"
              style={{ borderColor: `${accentColor}66` }}
            />
            <span
              className="relative flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              <Mic className="h-6 w-6" />
            </span>
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-bold text-white">
              Start live voice session
            </p>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Speak naturally in Hinglish, English, or Hindi
            </p>
          </div>
        </div>
        <div className="relative hidden sm:flex h-9 items-center gap-1 pr-2" aria-hidden="true">
          {[0.45, 0.9, 0.65, 1, 0.55].map((s, i) => (
            <span
              key={i}
              className="ou-eq-bar w-1 rounded-full"
              style={{
                height: `${Math.round(s * 28)}px`,
                backgroundColor: i % 2 === 0 ? accentColor : '#38BDF8',
                animationDelay: `${i * 110}ms`,
              }}
            />
          ))}
        </div>
      </button>

      {/* Creation Deck */}
      <section className="space-y-3">
        <h2 className="px-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#A1A1AA]">
          Create
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onOpenStudio('website', 'modern rooftop cafe landing page')}
            className="ou-rise group flex min-h-[144px] flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#141419] p-5 text-left transition-all hover:border-sky-400/40 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
            style={{ animationDelay: '120ms' }}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-300">
                <Globe className="h-5 w-5" />
              </span>
              <ArrowUpRight className="h-5 w-5 text-[#71717A] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
            </div>
            <div className="mt-4">
              <p className="font-display text-lg font-bold text-white">Website Forge</p>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                Turn one sentence into a live, responsive HTML site.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenStudio('write', 'Write a clean React countdown timer component')}
            className="ou-rise group flex min-h-[144px] flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#141419] p-5 text-left transition-all hover:border-emerald-400/40 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
            style={{ animationDelay: '180ms' }}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
                <Code2 className="h-5 w-5" />
              </span>
              <ArrowUpRight className="h-4 w-4 text-[#71717A] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
            </div>
            <div className="mt-4">
              <p className="font-display text-lg font-bold text-white">Draft &amp; Code</p>
              <p className="mt-1 text-xs text-[#A1A1AA]">Emails, scripts, notes &amp; clean code.</p>
            </div>
          </button>
        </div>
      </section>

      {/* Understand & Automate */}
      <section className="space-y-3">
        <h2 className="px-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#A1A1AA]">
          Understand &amp; Automate
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            {
              tab: 'vision' as TabId,
              title: 'Visual Scan',
              desc: 'OCR, compare & inspect',
              icon: Camera,
              tint: '#38BDF8',
              delay: '220ms',
            },
            {
              tab: 'pilot' as TabId,
              title: 'Pilot Mode',
              desc: 'Step-by-step goal plan',
              icon: Crosshair,
              tint: accentColor,
              delay: '260ms',
            },
            {
              tab: 'workflows' as TabId,
              title: 'Workflows',
              desc: 'Run DAG pipelines',
              icon: Workflow,
              tint: '#34D399',
              delay: '300ms',
            },
          ].map(({ tab, title, desc, icon: Icon, tint, delay }) => (
            <button
              key={tab}
              type="button"
              onClick={() => onNavigate(tab)}
              className="ou-rise group flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-[#141419] p-4 text-left transition-all hover:border-white/20 hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
              style={{ animationDelay: delay }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${tint}1F`, color: tint }}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{title}</p>
                <p className="text-[11px] text-[#A1A1AA] truncate">{desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
