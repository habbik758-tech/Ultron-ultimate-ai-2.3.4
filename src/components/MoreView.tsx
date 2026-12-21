import {
  Activity,
  Brain,
  Compass,
  Crosshair,
  Database,
  GitBranch,
  Layers,
  Network,
  Paintbrush,
  PlugZap,
  ScrollText,
  SearchCheck,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  Zap,
} from 'lucide-react';
import type { SourcesSubTab, TabId, UltronSettings } from '../types';
import { M3Card, M3ListRow, M3SectionLabel } from './M3UI';
import { PWAInstallButton } from './PWAInstallButton';

interface MoreViewProps {
  activeTab: TabId;
  accentColor: string;
  settings: UltronSettings;
  memoryCount: number;
  activeReminderCount: number;
  logCount: number;
  demoActive: boolean;
  onNavigate: (tab: TabId, subTab?: SourcesSubTab) => void;
  onOpenTour: () => void;
  onOpenSetup?: () => void;
  onOpenPermissionsDialog?: () => void;
  onToggleDemo: () => void;
}

export function MoreView({
  activeTab,
  accentColor,
  settings,
  memoryCount,
  activeReminderCount,
  logCount,
  demoActive,
  onNavigate,
  onOpenTour,
  onOpenSetup,
  onOpenPermissionsDialog,
  onToggleDemo,
}: MoreViewProps) {
  const secondaryTint = '#A78BFA';

  const researchItems: Array<{
    id: TabId;
    label: string;
    desc: string;
    icon: typeof SearchCheck;
    tint: string;
  }> = [
    {
      id: 'synq',
      label: 'SYNQ research',
      desc: '7-agent deep research, GitHub & arXiv synthesis',
      icon: SearchCheck,
      tint: accentColor,
    },
    {
      id: 'mnemos',
      label: 'Mnemos vault',
      desc: 'Scoped memory, tombstones, handoffs & recall',
      icon: Network,
      tint: secondaryTint,
    },
    {
      id: 'hindsight',
      label: 'Hindsight banks',
      desc: 'Retain, TEMPR+RRF recall & reflect banks',
      icon: Layers,
      tint: secondaryTint,
    },
    {
      id: 'letta',
      label: 'Letta OS',
      desc: 'Stateful memory blocks, sleep-time & .af files',
      icon: Brain,
      tint: secondaryTint,
    },
    {
      id: 'town',
      label: 'Smallville town',
      desc: 'Generative agents with plans & reflection',
      icon: Users,
      tint: accentColor,
    },
  ];

  const toolItems: Array<{
    id: TabId;
    label: string;
    desc: string;
    icon: typeof Crosshair;
    subTab?: SourcesSubTab;
    trailing?: string;
  }> = [
    {
      id: 'sources',
      label: 'Data sources',
      desc: 'Reminders, Memory Vault, Morning Brief & Docs',
      icon: Database,
      trailing: `${activeReminderCount} · ${memoryCount}`,
    },
    {
      id: 'workflows',
      label: 'Workflows',
      desc: 'Parallel DAG pipelines & TOML import',
      icon: GitBranch,
    },
    {
      id: 'pilot',
      label: 'Pilot mode',
      desc: 'Multi-step goal planner with approvals',
      icon: Crosshair,
    },
    {
      id: 'dashboard',
      label: 'Dashboard',
      desc: 'Latency charts, reminders & local stats',
      icon: Activity,
    },
  ];

  const systemItems: Array<{
    id: TabId;
    label: string;
    desc: string;
    icon: typeof SettingsIcon;
    trailing?: string;
  }> = [
    {
      id: 'settings',
      label: 'Settings',
      desc: 'Voice FX, wake word, accents, persona & mic',
      icon: SettingsIcon,
      trailing: settings.language,
    },
    {
      id: 'logs',
      label: 'Activity logs',
      desc: 'Live trace events and JSON export',
      icon: ScrollText,
      trailing: String(logCount),
    },
    {
      id: 'started',
      label: 'Get started',
      desc: 'Feature guide and quick setup checklist',
      icon: Compass,
    },
  ];

  return (
    <div className="m3-screen mx-auto w-full max-w-4xl px-4 py-4 sm:px-6 lg:py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4 pt-1">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-3xl border border-white/[0.08] bg-[#191920] p-2">
          <img
            src="/openultron/ultron-logo.png"
            alt="OpenUltron"
            className="h-full w-full object-contain"
          />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-display font-bold tracking-tight text-white">
            More
          </h1>
          <p className="mt-0.5 text-xs text-[#A1A1AA] truncate">
            {settings.userName || 'Friend'} · {settings.city} · Wake “{settings.wakeWord}”
          </p>
        </div>
      </div>

      {/* Quick Summary Strip */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onNavigate('sources', 'reminders')}
          className="flex min-h-[72px] flex-col items-start justify-center rounded-2xl border border-white/[0.06] bg-[#191920] p-4 text-left transition-colors hover:bg-[#1E1E27] cursor-pointer"
        >
          <span className="font-mono text-lg font-bold text-white tabular-nums">
            {activeReminderCount}
          </span>
          <span className="mt-0.5 text-[11px] text-[#A1A1AA]">Reminders</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('sources', 'memory')}
          className="flex min-h-[72px] flex-col items-start justify-center rounded-2xl border border-white/[0.06] bg-[#191920] p-4 text-left transition-colors hover:bg-[#1E1E27] cursor-pointer"
        >
          <span className="font-mono text-lg font-bold text-white tabular-nums">
            {memoryCount}
          </span>
          <span className="mt-0.5 text-[11px] text-[#A1A1AA]">Memories</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('logs')}
          className="flex min-h-[72px] flex-col items-start justify-center rounded-2xl border border-white/[0.06] bg-[#191920] p-4 text-left transition-colors hover:bg-[#1E1E27] cursor-pointer"
        >
          <span className="font-mono text-lg font-bold text-white tabular-nums">
            {logCount}
          </span>
          <span className="mt-0.5 text-[11px] text-[#A1A1AA]">Events</span>
        </button>
      </div>

      {/* Studio, Quick Actions & Profile */}
      <section className="space-y-2">
        <M3SectionLabel>Studio &amp; profile</M3SectionLabel>
        <M3Card className="overflow-hidden divide-y divide-white/[0.06]">
          <M3ListRow
            active={activeTab === 'quickactions'}
            accentColor={accentColor}
            icon={<Zap className="h-5 w-5" style={{ color: accentColor }} />}
            iconBg={`${accentColor}1A`}
            title="Command Deck"
            subtitle="Live voice launch, Website Forge & Code"
            onClick={() => onNavigate('quickactions')}
          />
          <M3ListRow
            active={activeTab === 'studio'}
            accentColor={accentColor}
            icon={<Paintbrush className="h-5 w-5 text-sky-300" />}
            iconBg="rgba(56,189,248,0.16)"
            title="Create Studio"
            subtitle="Notes, code writer & HTML website builder"
            onClick={() => onNavigate('studio')}
          />
          <M3ListRow
            active={activeTab === 'account'}
            accentColor={accentColor}
            icon={<UserRound className="h-5 w-5 text-emerald-300" />}
            iconBg="rgba(52,211,153,0.16)"
            title="Operator Pass"
            subtitle="Local identity badge, sign in & synced name"
            onClick={() => onNavigate('account')}
          />
          <M3ListRow
            active={activeTab === 'connections'}
            accentColor={accentColor}
            icon={<PlugZap className="h-5 w-5 text-cyan-300" />}
            iconBg="rgba(34,211,238,0.16)"
            title="Engine status"
            subtitle="Live latency ping, Gemini, TTS & local vault"
            onClick={() => onNavigate('connections')}
          />
        </M3Card>
      </section>

      {/* System & Preferences */}
      <section className="space-y-2">
        <M3SectionLabel>Settings & system</M3SectionLabel>
        <M3Card className="overflow-hidden divide-y divide-white/[0.06]">
          {systemItems.map(({ id, label, desc, icon: Icon, trailing }) => (
            <M3ListRow
              key={id}
              active={activeTab === id}
              accentColor={accentColor}
              icon={<Icon className="h-5 w-5" style={{ color: accentColor }} />}
              iconBg={`${accentColor}1A`}
              title={label}
              subtitle={desc}
              trailing={
                trailing ? (
                  <span className="font-mono text-xs text-[#A1A1AA] shrink-0">
                    {trailing}
                  </span>
                ) : undefined
              }
              onClick={() => onNavigate(id)}
            />
          ))}
        </M3Card>
      </section>

      {/* Memory, Research & Autonomous Engines */}
      <section className="space-y-2">
        <M3SectionLabel>Memory & research</M3SectionLabel>
        <M3Card className="overflow-hidden divide-y divide-white/[0.06]">
          {researchItems.map(({ id, label, desc, icon: Icon, tint }) => (
            <M3ListRow
              key={id}
              active={activeTab === id}
              accentColor={accentColor}
              icon={<Icon className="h-5 w-5" style={{ color: tint }} />}
              iconBg={`${tint}1A`}
              title={label}
              subtitle={desc}
              onClick={() => onNavigate(id)}
            />
          ))}
        </M3Card>
      </section>

      {/* Automation & Data Tools */}
      <section className="space-y-2">
        <M3SectionLabel>Workflows & data</M3SectionLabel>
        <M3Card className="overflow-hidden divide-y divide-white/[0.06]">
          {toolItems.map(({ id, label, desc, icon: Icon, subTab, trailing }) => (
            <M3ListRow
              key={id}
              active={activeTab === id}
              accentColor={accentColor}
              icon={<Icon className="h-5 w-5 text-white/90" />}
              iconBg="rgba(255,255,255,0.06)"
              title={label}
              subtitle={desc}
              trailing={
                trailing ? (
                  <span className="font-mono text-xs text-[#A1A1AA] shrink-0 tabular-nums">
                    {trailing}
                  </span>
                ) : undefined
              }
              onClick={() => onNavigate(id, subTab)}
            />
          ))}
        </M3Card>
      </section>

      {/* Interactive Tour & Utilities */}
      <section className="space-y-2">
        <M3SectionLabel>Explore</M3SectionLabel>
        <M3Card className="overflow-hidden divide-y divide-white/[0.06]">
          <M3ListRow
            icon={<Compass className="h-5 w-5" style={{ color: accentColor }} />}
            iconBg={`${accentColor}1A`}
            title="Guided tour"
            subtitle="Walk through voice, vision, memory & safety"
            onClick={onOpenTour}
          />
          {onOpenSetup && (
            <M3ListRow
              icon={<Sparkles className="h-5 w-5" style={{ color: accentColor }} />}
              iconBg={`${accentColor}1A`}
              title="First-open setup"
              subtitle="Replay the 4-page neural orb intro & permissions"
              onClick={onOpenSetup}
            />
          )}
          {onOpenPermissionsDialog && (
            <M3ListRow
              icon={<ShieldCheck className="h-5 w-5 text-emerald-300" />}
              iconBg="rgba(16,185,129,0.16)"
              title="Quick actions permission"
              subtitle="Manage voice shortcut launch confirmation"
              onClick={onOpenPermissionsDialog}
            />
          )}
          <M3ListRow
            icon={<Sparkles className="h-5 w-5" style={{ color: secondaryTint }} />}
            iconBg={`${secondaryTint}1A`}
            title={demoActive ? 'Stop 10-state orb preview' : 'Preview 10 orb states'}
            subtitle="Cycle through idle, listening, thinking & speaking"
            onClick={onToggleDemo}
          />
        </M3Card>
      </section>

      {/* Install App (PWA) */}
      <div className="pt-1 pb-2">
        <PWAInstallButton />
      </div>
    </div>
  );
}
