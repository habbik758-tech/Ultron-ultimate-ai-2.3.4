import { Check, ShieldCheck, Zap } from 'lucide-react';
import { getAccentInk } from './M3UI';

interface OpenAppsDialogProps {
  accentColor: string;
  onLater: () => void;
  onAllow: () => void;
}

export function OpenAppsDialog({ accentColor, onLater, onAllow }: OpenAppsDialogProps) {
  const accentInk = getAccentInk(accentColor);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-apps-dialog-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center sm:p-5"
    >
      <div className="m3-sheet w-full max-w-md overflow-hidden rounded-[28px] border border-white/[0.1] bg-[#111116] text-white shadow-2xl">
        {/* Top Accent Strip */}
        <div
          className="h-1 w-full"
          style={{ background: `linear-gradient(90deg, ${accentColor}, #38BDF8)` }}
        />

        <div className="p-6">
          <div className="flex items-center gap-3">
            <span
              className="ou-breathe flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
              style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}
            >
              <Zap className="h-5 w-5" />
            </span>
            <div>
              <h2 id="open-apps-dialog-title" className="font-display text-lg font-bold text-white">
                Instant voice shortcuts
              </h2>
              <p className="text-xs text-[#A1A1AA]">Optional · Change anytime in More</p>
            </div>
          </div>

          <ul className="mt-5 space-y-2.5 text-xs text-[#D4D4D8]">
            {[
              'Jump straight to Vision, Writer, or Website Builder by voice.',
              'Trigger timers, reminders, and morning briefs faster.',
              'Sensitive actions still ask for your explicit approval.',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Check className="h-2.5 w-2.5" />
                </span>
                <span className="leading-relaxed">{line}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 flex items-center gap-1.5 text-[11px] text-[#71717A]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Stays strictly inside OpenUltron on your device.</span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onLater}
              className="min-h-[48px] rounded-2xl border border-white/[0.08] bg-[#191920] text-sm font-semibold text-[#D4D4D8] hover:text-white cursor-pointer"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={onAllow}
              className="min-h-[48px] rounded-2xl text-sm font-bold transition-transform active:scale-[0.98] cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              Enable
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
