import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  HardDrive,
  RefreshCw,
  Sparkles,
  Volume2,
} from 'lucide-react';

interface HealthStatus {
  ok?: boolean;
  hasApiKey?: boolean;
  hasGeminiKey?: boolean;
  hasGroqKey?: boolean;
  groq?: {
    configured?: boolean;
    available?: boolean;
    cooldownSec?: number;
    defaultModel?: string;
  };
}

interface SpeakStatus {
  configured?: boolean;
}

interface ConnectionsViewProps {
  accentColor: string;
}

export function ConnectionsView({ accentColor }: ConnectionsViewProps) {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [speakStatus, setSpeakStatus] = useState<SpeakStatus | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const checkStatus = useCallback(async () => {
    setLoading(true);
    const t0 = performance.now();
    try {
      const [hRes, sRes] = await Promise.all([
        fetch('/api/health').catch(() => null),
        fetch('/api/ultron/speak/status').catch(() => null),
      ]);
      const elapsed = Math.round(performance.now() - t0);
      setPingMs(elapsed);
      if (hRes?.ok) setHealth((await hRes.json()) as HealthStatus);
      else setHealth({ ok: false, hasApiKey: false, hasGeminiKey: false, hasGroqKey: false });
      if (sRes?.ok) setSpeakStatus((await sRes.json()) as SpeakStatus);
      else setSpeakStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const geminiReady = Boolean(health?.hasGeminiKey);
  const groqConfigured = Boolean(health?.hasGroqKey ?? health?.groq?.configured);
  const groqAvailable = Boolean(health?.groq?.available ?? groqConfigured);
  const aiReady = Boolean(health?.hasApiKey || geminiReady || groqConfigured);
  const ttsReady = Boolean(speakStatus?.configured || geminiReady);

  return (
    <div className="m3-screen mx-auto w-full max-w-3xl px-4 py-4 sm:px-6 lg:py-8 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#A1A1AA]">
            System Matrix
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
            Engine status
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void checkStatus()}
          disabled={loading}
          aria-label="Ping server"
          className="inline-flex min-h-[42px] items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#141419] px-3.5 text-xs font-semibold text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Ping</span>
        </button>
      </div>

      {/* Animated Signal Topology Banner */}
      <div className="ou-rise relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#111116] p-6">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
              <span
                aria-hidden="true"
                className="ou-ripple absolute inset-0 rounded-full border"
                style={{ borderColor: aiReady ? 'rgba(52,211,153,0.55)' : `${accentColor}55` }}
              />
              <span
                className="relative flex h-12 w-12 items-center justify-center rounded-full border bg-[#191920]"
                style={{ borderColor: aiReady ? 'rgba(52,211,153,0.6)' : `${accentColor}66` }}
              >
                <Activity
                  className="h-5 w-5"
                  style={{ color: aiReady ? '#34D399' : accentColor }}
                />
              </span>
            </div>
            <div>
              <p className="font-display text-lg font-bold text-white">
                {geminiReady && groqAvailable
                  ? 'Gemini & Groq engines online'
                  : aiReady
                  ? 'Core AI engine online'
                  : 'Server reachable · Setup pending'}
              </p>
              <p className="mt-0.5 text-xs text-[#A1A1AA]">
                Server-managed credentials · Zero keys stored in browser
              </p>
            </div>
          </div>
          <div className="text-center sm:text-right shrink-0">
            <p className="font-mono text-[10px] uppercase text-[#71717A]">Latency</p>
            <p className="font-mono text-2xl font-bold text-white tabular-nums">
              {pingMs !== null ? `${pingMs}ms` : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Matrix Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {[
          {
            title: 'Gemini Core',
            sub: 'Chat, Vision, Memory & Studio',
            icon: Cpu,
            ok: geminiReady,
            label: geminiReady ? 'Connected' : 'Configure secret',
            detail: geminiReady
              ? 'Server proxy verified and ready.'
              : 'Set GEMINI_API_KEY in Settings > Secrets.',
            tint: '#38BDF8',
            delay: '60ms',
          },
          {
            title: 'Groq LPU Engine',
            sub: health?.groq?.defaultModel || 'llama-3.3-70b-versatile',
            icon: Sparkles,
            ok: groqAvailable,
            label: groqAvailable
              ? 'Connected'
              : groqConfigured
              ? `Cooldown (${health?.groq?.cooldownSec ?? 0}s)`
              : 'Configure secret',
            detail: groqConfigured
              ? 'Ultra-fast chat, Brief, Studio & tool-call actions ready.'
              : 'Set GROQ_API_KEY in Settings > Secrets to enable Groq.',
            tint: '#F97316',
            delay: '120ms',
          },
          {
            title: 'Neural Voice',
            sub: 'Gemini TTS + FX fallback',
            icon: Volume2,
            ok: ttsReady,
            label: ttsReady ? 'Active' : 'Fallback',
            detail: ttsReady
              ? 'Expressive server voice ready.'
              : 'Using local browser speech engine.',
            tint: accentColor,
            delay: '180ms',
          },
          {
            title: 'Device Vault',
            sub: 'Memory, chats & Operator Pass',
            icon: HardDrive,
            ok: true,
            label: 'Private',
            detail: 'Stored locally with salted SHA-256 profile hash.',
            tint: '#E4E4E7',
            delay: '240ms',
          },
        ].map(({ title, sub, icon: Icon, ok, label, detail, tint, delay }) => (
          <div
            key={title}
            className="ou-rise rounded-3xl border border-white/[0.08] bg-[#141419] p-5 space-y-3"
            style={{ animationDelay: delay }}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${tint}1A`, color: tint }}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D4D4D8]">
                <span
                  className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-amber-400'}`}
                />
                {label}
              </span>
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">{title}</h2>
              <p className="text-xs text-[#A1A1AA]">{sub}</p>
            </div>
            <p className="text-xs leading-relaxed text-[#71717A]">{detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
