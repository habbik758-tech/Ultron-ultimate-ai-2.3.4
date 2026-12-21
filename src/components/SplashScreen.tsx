import { useEffect, useState } from 'react';
import { UltronWordmark } from './M3UI';

interface SplashScreenProps {
  accentColor: string;
  onFinish: () => void;
}

export function SplashScreen({ accentColor, onFinish }: SplashScreenProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 1080);
    const endTimer = window.setTimeout(onFinish, 1420);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(endTimer);
    };
  }, [onFinish]);

  return (
    <div
      onClick={onFinish}
      role="button"
      tabIndex={0}
      aria-label="Skip intro"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onFinish();
      }}
      className={`ou-grid-bg fixed inset-0 z-[100] flex flex-col items-center justify-center transition-opacity duration-300 cursor-pointer select-none ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Expanding shockwave rings */}
      <div className="relative flex h-56 w-56 items-center justify-center">
        <span
          aria-hidden="true"
          className="ou-ripple absolute h-36 w-36 rounded-full border"
          style={{ borderColor: `${accentColor}55` }}
        />
        <span
          aria-hidden="true"
          className="ou-ripple absolute h-36 w-36 rounded-full border"
          style={{ borderColor: `${accentColor}33`, animationDelay: '0.9s' }}
        />

        {/* Dual Counter-Rotating Gyroscope Rings */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          className="absolute inset-0 h-full w-full"
          fill="none"
        >
          <g className="ou-orbit" style={{ transformOrigin: '110px 110px' }}>
            <circle
              cx="110"
              cy="110"
              r="98"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1"
              strokeDasharray="10 8"
            />
            <circle
              cx="110"
              cy="12"
              r="3.5"
              fill={accentColor}
            />
          </g>
          <g className="ou-orbit-rev" style={{ transformOrigin: '110px 110px' }}>
            <circle
              cx="110"
              cy="110"
              r="78"
              stroke={`${accentColor}80`}
              strokeWidth="1.5"
              strokeDasharray="48 16 14 22"
              strokeLinecap="round"
            />
            <circle
              cx="188"
              cy="110"
              r="2.5"
              fill="#38BDF8"
            />
          </g>
        </svg>

        {/* Central Core Emblem with Laser Scanline */}
        <div
          className="ou-breathe relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-3xl border bg-[#111116] p-4 shadow-2xl"
          style={{
            borderColor: `${accentColor}45`,
            boxShadow: `0 0 48px ${accentColor}24`,
          }}
        >
          <span
            aria-hidden="true"
            className="ou-scan pointer-events-none absolute inset-x-0 h-8 opacity-40"
            style={{
              background: `linear-gradient(180deg, transparent, ${accentColor}66, transparent)`,
            }}
          />
          <img
            src="/openultron/ultron-logo.png"
            alt="OpenUltron"
            className="relative h-full w-full object-contain"
          />
        </div>
      </div>

      {/* Crisp Typography & Boot Progress */}
      <div className="ou-rise mt-4 flex flex-col items-center text-center">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.34em] text-[#A1A1AA]">
          Command Interface
        </p>
        <h1 className="mt-2.5 flex justify-center">
          <UltronWordmark size="lg" />
        </h1>
        <div className="mt-5 h-[3px] w-40 overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="ou-boot-bar h-full w-full rounded-full"
            style={{
              background: `linear-gradient(90deg, ${accentColor}, #38BDF8)`,
            }}
          />
        </div>
        <p className="mt-3 text-[11px] text-[#71717A]">Tap anywhere to skip</p>
      </div>
    </div>
  );
}
