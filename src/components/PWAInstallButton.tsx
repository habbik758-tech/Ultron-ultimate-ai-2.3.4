import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install OpenUltron app"
        className={
          compact
            ? 'inline-flex items-center justify-center min-h-[40px] px-3 rounded-xl border border-white/[0.08] bg-[#141419] hover:bg-[#191920] text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer gap-1.5'
            : 'inline-flex items-center justify-center min-h-[48px] px-5 rounded-2xl text-sm font-semibold whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] cursor-pointer gap-2 w-full'
        }
        style={
          compact
            ? undefined
            : { backgroundColor: 'var(--acc, #ff2a1f)', color: 'var(--acc-ink, #FFFFFF)' }
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Install' : 'Install app on phone'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="m3-sheet max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/[0.08] bg-[#191920] p-6 text-white shadow-2xl ultron-scroll"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="install-guide-title" className="text-lg font-display font-bold text-white">
                  Install OpenUltron
                </h3>
                <p className="mt-1 text-sm text-[#A1A1AA]">
                  Add it to your home screen for full-screen Android app mode.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-2xl text-[#A1A1AA] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-3 text-sm text-[#E4E4E7] leading-relaxed">
                <li className="flex gap-3">
                  <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--acc, #ff2a1f)' }}>01</span>
                  <span>
                    Tap the <Share className="inline w-4 h-4 mx-0.5 text-white" /> Share button in Safari.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--acc, #ff2a1f)' }}>02</span>
                  <span>Scroll down and select Add to Home Screen.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--acc, #ff2a1f)' }}>03</span>
                  <span>Tap Add to launch in standalone mode.</span>
                </li>
              </ol>
            ) : (
              <ol className="mt-5 space-y-3 text-sm text-[#E4E4E7] leading-relaxed">
                <li className="flex gap-3">
                  <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--acc, #ff2a1f)' }}>01</span>
                  <span>Open your browser menu (three dots in Chrome).</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--acc, #ff2a1f)' }}>02</span>
                  <span>Tap Install app or Add to Home screen.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--acc, #ff2a1f)' }}>03</span>
                  <span>Confirm to launch OpenUltron from your app drawer.</span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[48px] rounded-2xl bg-[#141419] border border-white/[0.08] hover:bg-white/[0.06] text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
