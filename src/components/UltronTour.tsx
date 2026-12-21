import { useState } from 'react';
import { ChevronLeft, ChevronRight, Volume2, X } from 'lucide-react';
import { UltronWordmark } from './M3UI';

interface UltronTourProps {
  accentColor: string;
  onClose: () => void;
  onTestVoice: () => void;
  onOpenSettings: () => void;
}

const SKILLS: Array<[string, string, string]> = [
  ['Everyday', 'Reminders, timers, Morning Brief, and instant math/time', '“5 minute ka timer lagao”'],
  ['Memory & Docs', 'Save preferences and upload `.txt` / `.md` / `.json` notes locally', '“Remember my theme is dark”'],
  ['Vision Mode', 'Capture a single camera frame and ask OpenUltron to analyze it', '“Open vision”'],
  ['Pilot Mode', 'Break any goal into 3–6 approval-gated steps · double Esc stops', '“Open pilot”'],
  ['Agents & Logs', 'Run reusable workflow agents and inspect real AI/instant latency', '“Open agents”'],
  ['Sentinel Look', 'Switch between WebGL2 Neural Orb and Sentinel Humanoid bust', '“Humanoid mode”'],
];

const STEPS = ['Welcome', 'Talking', 'What I can do', 'Your screen', 'Ultron Voice', 'Ready'];

export function UltronTour({
  accentColor,
  onClose,
  onTestVoice,
  onOpenSettings,
}: UltronTourProps) {
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`OpenUltron Tour: ${STEPS[step]}`}
      onClick={onClose}
    >
      <section
        className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/12 bg-[#191920] p-6 text-zinc-100 shadow-2xl ultron-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex gap-1.5" aria-hidden="true">
              {STEPS.map((s, i) => (
                <span
                  key={s}
                  className="h-1.5 w-6 rounded-full transition-colors"
                  style={{
                    backgroundColor:
                      i === step
                        ? accentColor
                        : i < step
                        ? `${accentColor}70`
                        : 'rgba(255,255,255,0.14)',
                  }}
                />
              ))}
            </div>
            <p className="mt-2.5 font-mono text-[11px] text-zinc-400">
              Step {step + 1} of {STEPS.length} · {STEPS[step]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="flex min-h-[40px] min-w-[40px] -mr-2 -mt-2 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-300">
          {step === 0 && (
            <>
              <h2 className="flex flex-wrap items-center gap-2 text-xl font-display font-semibold text-white">
                <span>I’m</span>
                <UltronWordmark size="md" />
              </h2>
              <p>
                Your local-first personal voice AI HUD adapted from{' '}
                <span className="font-mono text-xs text-zinc-200">codeWithNitish01/OpenUltron</span>{' '}
                for both mobile PWA and desktop.
              </p>
              <p>This quick tour covers voice, instant commands, approvals, and the metallic Ultron voice engine.</p>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="text-lg font-display font-semibold text-white">Talking to me</h2>
              <ul className="space-y-2 list-disc pl-5 text-zinc-300">
                <li>Tap the core (or press <span className="font-mono text-white">Speak now</span>) to talk in English, Hinglish, or Hindi.</li>
                <li>Say <span className="font-mono text-white">“stop”</span> / <span className="font-mono text-white">“ruko”</span> anytime to cut speech instantly.</li>
                <li>Type <span className="font-mono text-white">/</span> in Chat for instant slash commands.</li>
                <li>Anything that saves a reminder, memory, or runs a Pilot step waits for your explicit approval.</li>
              </ul>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-lg font-display font-semibold text-white">What I can do</h2>
              <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SKILLS.map(([title, desc, example]) => (
                  <div key={title} className="rounded-xl border border-white/[0.08] bg-[#161620] p-3">
                    <dt className="text-xs font-semibold text-white">{title}</dt>
                    <dd className="mt-0.5 text-[11px] text-zinc-400">
                      {desc}
                      <span className="mt-1 block font-mono text-[10px] text-zinc-300">{example}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="text-lg font-display font-semibold text-white">Your screen</h2>
              <ul className="space-y-2 list-disc pl-5">
                <li><strong>Center:</strong> Neural Orb (WebGL2 dust cloud / classic filament) or Sentinel Humanoid hologram.</li>
                <li><strong>Left & Right (Desktop):</strong> Activity trace, active reminders, latency metrics, instant commands, and Morning Brief.</li>
                <li><strong>Mobile:</strong> Clean 5-tab thumb bar with Pilot, Dashboard, Sources, Logs, Get Started, and Settings inside <strong>More</strong>.</li>
              </ul>
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="text-lg font-display font-semibold text-white">Signature Ultron Voice</h2>
              <p>
                Ported directly from <span className="font-mono text-xs text-zinc-200">src/ultron/ultron_voice.py</span>:
                deep <span className="font-mono text-xs text-white">Charon</span> speech layered with a 118 Hz metallic comb, 21 ms echo doubling, 260 Hz weight, and 46 Hz ring modulation.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onTestVoice}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: accentColor, color: 'var(--acc-ink, #09090B)' }}
                >
                  <Volume2 className="h-4 w-4" />
                  <span>Test Ultron voice</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                >
                  Tune FX & Voice ID
                </button>
              </div>
            </>
          )}

          {last && (
            <>
              <h2 className="text-xl font-display font-semibold text-white">You’re ready</h2>
              <p>
                OpenUltron runs offline-friendly as an installable PWA on your phone. Start with{' '}
                <span className="font-mono text-xs text-white">“humanoid mode”</span> or{' '}
                <span className="font-mono text-xs text-white">“5 minute ka timer lagao”</span>.
              </p>
            </>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-4">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-white/12 bg-white/[0.03] px-3.5 text-xs text-zinc-200 disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => (last ? onClose() : setStep((s) => s + 1))}
            className="inline-flex min-h-[42px] items-center gap-1 rounded-xl px-5 text-xs font-semibold text-white cursor-pointer"
            style={{ backgroundColor: accentColor, color: 'var(--acc-ink, #09090B)' }}
          >
            <span>{last ? 'Start using OpenUltron' : 'Next'}</span>
            {!last && <ChevronRight className="h-4 w-4" />}
          </button>
        </div>
      </section>
    </div>
  );
}
