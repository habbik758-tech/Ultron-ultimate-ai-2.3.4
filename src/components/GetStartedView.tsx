import {
  Apple,
  CheckCircle2,
  Compass,
  ExternalLink,
  Monitor,
  Smartphone,
  Terminal,
  Volume2,
} from 'lucide-react';
import type { SourcesSubTab, TabId } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface GetStartedViewProps {
  accentColor: string;
  onNavigate: (tab: TabId, subTab?: SourcesSubTab) => void;
  onOpenTour: () => void;
  onTestVoice: () => void;
}

const GITHUB_RELEASES = 'https://github.com/codeWithNitish01/OpenUltron/releases/latest';

const REPO_MODULES: Array<{
  area: string;
  items: string;
  status: 'Included in PWA' | 'PC Python only';
  note: string;
}> = [
  {
    area: 'UltronPage + Orb v3 + 10 States',
    items: 'orbStates.ts, neuralOrb.ts, neuralSphere.ts, .jv-rings',
    status: 'Included in PWA',
    note: 'WebGL2 dust orb, classic filament fallback, 10-state tour, 7 accents.',
  },
  {
    area: 'Sentinel Humanoid Mode',
    items: 'SentinelHologram.tsx (offline-safe canvas bust)',
    status: 'Included in PWA',
    note: 'Replaces external CDN GLB so it works offline without broken downloads.',
  },
  {
    area: 'Ultron Signature Voice DSP',
    items: 'ultron_voice.py → ultronVoiceFx.ts + /api/ultron/speak',
    status: 'Included in PWA',
    note: 'Exact 118 Hz comb, 21 ms doubling, 260 Hz LP, 46 Hz ring mod + Hinglish detection.',
  },
  {
    area: 'Chat, Slash Palette & Echo Guard',
    items: 'ChatPage.tsx, ChatCommandPalette, echo.ts, ConversationList',
    status: 'Included in PWA',
    note: 'Multi-thread history, / commands, markdown formatting, echo/barge-in guards.',
  },
  {
    area: 'Pilot, Vision, Agents, Dashboard, Sources, Logs',
    items: 'AgentsPage, DashboardPage, DataSourcesPage, LogsPage, VisionMode',
    status: 'Included in PWA',
    note: 'Approval-gated Pilot steps, single-frame Vision, local docs, trace logs, latency charts.',
  },
  {
    area: 'SystemPulse, UltronTour & GetStarted',
    items: 'SystemPulse.tsx, UltronTour.tsx, GetStartedPage.tsx',
    status: 'Included in PWA',
    note: 'Top pulse indicator, 6-step interactive tour, and honest module inventory.',
  },
  {
    area: 'DAG Workflow Engine & CI/CD Reference',
    items: 'src/ultron/workflow/ → workflowEngine.ts + /api/ultron/workflow + WorkflowsView',
    status: 'Included in PWA',
    note: 'Parallel execution stages, safe conditions, transforms, TOML import & 14 GitHub Actions listed.',
  },
  {
    area: 'Generative Agents (Smallville)',
    items: 'joonspk-research/generative_agents → generativeAgents.ts + /api/ultron/sim/* + TownView',
    status: 'Included in PWA',
    note: 'Memory stream (recency + importance + relevance), reflection synthesis, daily planning, live map & resident interviews.',
  },
  {
    area: 'Letta (MemGPT) Stateful Agent OS',
    items: 'letta-ai/letta → lettaEngine.ts + /api/ultron/letta/* + LettaView',
    status: 'Included in PWA',
    note: 'Core Memory blocks, Recall & Archival DB (hybrid gemini-embedding-2 + lexical), heartbeat tool loop, Sleep-Time consolidation, MCP configs & .af import/export.',
  },
  {
    area: 'Hindsight Agent Memory Engine',
    items: 'hindsightai/hindsight → hindsightEngine.ts + /api/ultron/hindsight/* + HindsightView',
    status: 'Included in PWA',
    note: 'Isolated memory banks, 4 networks (world/experience/observation/opinion), Entity Graph, TEMPR 4-way RRF recall, CARA disposition Reflect & JSON export/import.',
  },
  {
    area: 'Mnemos Biomimetic Continuity Memory',
    items: 'anthony-maio/mnemos → mnemosEngine.ts + /api/ultron/mnemos/* + MnemosView',
    status: 'Included in PWA',
    note: 'Scoped vault (project/workspace/global), expected-version correction, forget-suppression tombstones, handoffs, journal & opt-in surprisal, affective routing, spreading activation, reconsolidation & sleep upkeep.',
  },
  {
    area: 'SYNQ Multi-Agent Research Engine',
    items: 'shaileshpawar-dev/SYNQ → synqEngine.ts + /api/ultron/synq/* + SynqView',
    status: 'Included in PWA',
    note: 'Adaptive planner, 7 concurrent specialist agents (live GitHub, live arXiv, corpus, docs, GraphRAG, web, safe math), content-derived fusion, context selection, ToT+Debate, verification, reflection, 8 real eval metrics, trace & cascade delete.',
  },
  {
    area: 'Brand Icons, Banner, Looks & Widget Orbs',
    items: 'ultron-logo.png, ultron-banner.png, ultron-looks.png, widget_orb/*.webp, favicon.ico',
    status: 'Included in PWA',
    note: 'Official repo images copied locally; blank docs showcase placeholders and payment QRs skipped.',
  },
  {
    area: 'Desktop OS Control & Local Python Runtime',
    items: 'src/ultron/operators, PyAutoGUI, local Ollama/Kokoro weights, Baileys WhatsApp',
    status: 'PC Python only',
    note: 'Browsers cannot move your PC cursor, run Python DLLs, or hold desktop OAuth secrets.',
  },
];

const WIDGET_ORB_STATES: Array<{ state: string; label: string; desc: string }> = [
  { state: 'idle', label: 'Idle', desc: 'Standing by' },
  { state: 'hearing', label: 'Hearing', desc: 'Mic active' },
  { state: 'thinking', label: 'Thinking', desc: 'Processing' },
  { state: 'speaking', label: 'Speaking', desc: 'Ultron voice' },
  { state: 'error', label: 'Error', desc: 'Alert state' },
];

const DESKTOP_DOWNLOADS = [
  { label: 'macOS (Universal DMG)', icon: Apple },
  { label: 'Windows (64-bit EXE)', icon: Monitor },
  { label: 'Linux (DEB / RPM)', icon: Terminal },
];

export function GetStartedView({
  accentColor,
  onNavigate,
  onOpenTour,
  onTestVoice,
}: GetStartedViewProps) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-4 sm:px-6 lg:py-8">
      <div className="pb-4 border-b border-white/[0.08]">
        <h1 className="text-xl font-display font-semibold text-white">Get started</h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Mobile PWA guide, official OpenUltron visuals, interactive tour, and full repo inventory
        </p>
      </div>

      {/* Official OpenUltron Hero Banner */}
      <section className="mt-5 overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0B0608]">
        <img
          src="/openultron/ultron-banner.png"
          alt="OpenUltron banner — Your own voice AI"
          className="h-auto w-full object-cover"
          loading="eager"
        />
        <div className="flex flex-col gap-4 border-t border-white/[0.07] bg-[#191920] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-display font-semibold text-white">
              OpenUltron Mobile PWA
            </h2>
            <p className="mt-1 max-w-xl text-sm text-zinc-400">
              Install OpenUltron to your home screen, test the metallic Ultron voice from the original repo, or take the 6-step guided tour.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenTour}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: accentColor, color: 'var(--acc-ink, #09090B)' }}
            >
              <Compass className="h-4 w-4" />
              <span>Start guided tour</span>
            </button>
            <button
              type="button"
              onClick={onTestVoice}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-zinc-100 hover:bg-white/[0.09] cursor-pointer"
            >
              <Volume2 className="h-4 w-4" />
              <span>Test Ultron voice</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] bg-[#191920] px-5 pb-5 pt-4 sm:grid-cols-3 sm:px-6 sm:pb-6">
          <button
            type="button"
            onClick={() => onNavigate('ultron')}
            className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#15151E] px-4 text-left hover:bg-white/[0.06] cursor-pointer"
          >
            <Smartphone className="h-5 w-5 shrink-0" style={{ color: accentColor }} />
            <div>
              <p className="text-sm font-medium text-white">Open Neural HUD</p>
              <p className="text-xs text-zinc-400">Orb, Sentinel & instant commands</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pilot')}
            className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#15151E] px-4 text-left hover:bg-white/[0.06] cursor-pointer"
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: accentColor }} />
            <div>
              <p className="text-sm font-medium text-white">Try Pilot planner</p>
              <p className="text-xs text-zinc-400">Approval-gated goal steps</p>
            </div>
          </button>

          <div className="flex items-center">
            <PWAInstallButton />
          </div>
        </div>
      </section>

      {/* Original OpenUltron Looks & Widget Orb Gallery */}
      <section className="mt-5 rounded-3xl border border-white/[0.08] bg-[#191920] p-5">
        <h2 className="text-sm font-display font-semibold text-white">
          Neural Core & Sentinel HUD (original repo visuals)
        </h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          Side-by-side preview from <span className="font-mono text-zinc-300">assets/ultron-looks.png</span> and live animated desktop orbs from <span className="font-mono text-zinc-300">src/ultron/widget_orb/</span>.
        </p>

        <div className="mt-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#07070A]">
          <img
            src="/openultron/ultron-looks.png"
            alt="OpenUltron Neural Orb and Sentinel Humanoid HUD looks"
            className="h-auto w-full object-cover"
            loading="lazy"
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {WIDGET_ORB_STATES.map(({ state, label, desc }) => (
            <div
              key={state}
              className="flex flex-col items-center rounded-2xl border border-white/[0.07] bg-[#09090B] px-2 py-3 text-center"
            >
              <img
                src={`/openultron/widget_orb/${state}.webp`}
                alt={`Ultron widget orb ${label} state`}
                className="h-16 w-16 rounded-full object-contain sm:h-20 sm:w-20"
                loading="lazy"
              />
              <p className="mt-2 text-xs font-semibold text-white">{label}</p>
              <p className="text-[11px] text-zinc-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Architecture Diagram */}
      <section className="mt-5 rounded-3xl border border-white/[0.08] bg-[#191920] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">Architecture diagram</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Original system overview from <span className="font-mono text-zinc-300">docs/assets/OpenJarvis_Architecture.png</span>
            </p>
          </div>
          <img
            src="/openultron/ultron-slack-icon.png"
            alt="OpenUltron icon"
            className="h-8 w-8 rounded-lg border border-white/10 object-cover"
            loading="lazy"
          />
        </div>
        <div className="mt-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-white p-2">
          <img
            src="/openultron/architecture.png"
            alt="OpenJarvis / OpenUltron Architecture diagram"
            className="h-auto w-full object-contain"
            loading="lazy"
          />
        </div>
      </section>

      {/* Complete OpenUltron Repo Parity Table */}
      <section className="mt-5 rounded-3xl border border-white/[0.08] bg-[#191920] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
          <div>
            <h2 className="text-sm font-display font-semibold text-white">
              OpenUltron repository coverage
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Transparent breakdown of every module in <span className="font-mono text-zinc-300">codeWithNitish01/OpenUltron</span>
            </p>
          </div>
          <a
            href="https://github.com/codeWithNitish01/OpenUltron"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white"
          >
            <span>Open GitHub</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <ul className="mt-3 divide-y divide-white/[0.06]">
          {REPO_MODULES.map((mod) => (
            <li key={mod.area} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">{mod.area}</p>
                <p className="font-mono text-[11px] text-zinc-400">{mod.items}</p>
                <p className="mt-0.5 text-xs text-zinc-500">{mod.note}</p>
              </div>
              <span
                className={`shrink-0 self-start text-xs font-medium ${
                  mod.status === 'Included in PWA' ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              >
                {mod.status}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Desktop App Downloads (matches GetStartedPage.tsx) */}
      <section className="mt-5 rounded-3xl border border-white/[0.08] bg-[#191920] p-5">
        <h2 className="text-sm font-display font-semibold text-white">Desktop releases (PC OS control)</h2>
        <p className="mt-1 text-xs text-zinc-400">
          Need PyAutoGUI PC control, local Ollama models, or desktop WhatsApp/Gmail bridges? Grab the desktop build from GitHub Releases.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {DESKTOP_DOWNLOADS.map(({ label, icon: Icon }) => (
            <a
              key={label}
              href={GITHUB_RELEASES}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0 text-zinc-400" />
                <span>{label}</span>
              </span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
