import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { getClientTimeZone, getExactNowMs } from '../lib/liveClock';

/**
 * Returns crisp dark ink (#09090B) on bright accents (e.g. #FFB938 Amber Gold,
 * #3ee6ff Cyan, #3dffa8 Emerald) and pure white on darker accents so primary
 * buttons always meet WCAG AA contrast across every accent theme.
 */
export function getAccentInk(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '#09090B';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.48 ? '#09090B' : '#FFFFFF';
}

const ULTRON_LETTERS = ['U', 'L', 'T', 'R', 'O', 'N'] as const;

/** Exact ember-red U · L · T · R · O · N wordmark matching the desktop HUD header. */
export function UltronWordmark({
  size = 'sm',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const textClass =
    size === 'lg'
      ? 'text-2xl sm:text-3xl font-bold'
      : size === 'md'
      ? 'text-xl font-bold'
      : 'text-[15px] font-bold';
  const gapClass =
    size === 'lg'
      ? 'gap-2.5 sm:gap-3'
      : size === 'md'
      ? 'gap-2'
      : 'gap-[5px]';
  const dotClass =
    size === 'lg'
      ? 'h-[4px] w-[4px]'
      : size === 'md'
      ? 'h-[3px] w-[3px]'
      : 'h-[2.5px] w-[2.5px]';

  return (
    <span
      aria-label="ULTRON"
      className={`inline-flex items-center font-display leading-none select-none ${gapClass} ${textClass} ${className}`}
      style={{
        color: '#FF3B1F',
        textShadow: '0 0 10px rgba(255, 59, 31, 0.58), 0 0 22px rgba(255, 42, 31, 0.28)',
      }}
    >
      {ULTRON_LETTERS.map((letter, idx) => (
        <span key={letter} aria-hidden="true" className={`inline-flex items-center ${gapClass}`}>
          <span>{letter}</span>
          {idx < ULTRON_LETTERS.length - 1 && (
            <span
              className={`rounded-full shrink-0 ${dotClass}`}
              style={{
                backgroundColor: '#FF3B1F',
                boxShadow: '0 0 6px rgba(255, 59, 31, 0.7)',
              }}
            />
          )}
        </span>
      ))}
    </span>
  );
}

export function getGreeting(tsMs: number = getExactNowMs(), timeZone?: string): string {
  const date = new Date(tsMs);
  let hour = date.getHours();
  try {
    const rawHour = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: timeZone || getClientTimeZone(),
    }).format(date);
    const parsed = Number(rawHour);
    if (Number.isFinite(parsed)) {
      hour = parsed % 24;
    }
  } catch {
    hour = date.getHours();
  }
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

export function M3Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-3xl border border-white/[0.06] bg-[#191920] shadow-[0_1px_0_0_rgba(255,255,255,0.03)_inset] ${className}`}
    >
      {children}
    </div>
  );
}

export function M3Surface({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-white/[0.06] bg-[#141419] ${className}`}>
      {children}
    </div>
  );
}

export function M3SectionLabel({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <h2 className="text-[13px] font-display font-semibold tracking-wide text-[#A1A1AA]">
        {children}
      </h2>
      {action}
    </div>
  );
}

interface M3ListRowProps {
  icon: ReactNode;
  iconBg?: string;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  active?: boolean;
  accentColor?: string;
  onClick: () => void;
}

export function M3ListRow({
  icon,
  iconBg = 'rgba(255,255,255,0.05)',
  title,
  subtitle,
  trailing,
  active = false,
  accentColor = '#ff2a1f',
  onClick,
}: M3ListRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[64px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors duration-150 cursor-pointer active:bg-white/[0.06] ${
        active ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
      }`}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
        style={{ backgroundColor: iconBg }}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className="text-sm font-medium leading-tight truncate"
          style={{ color: active ? accentColor : '#FFFFFF' }}
        >
          {title}
        </p>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[#A1A1AA] truncate">{subtitle}</p>
        )}
      </div>
      {trailing ?? <ChevronRight className="h-4 w-4 shrink-0 text-[#71717A]" />}
    </button>
  );
}
