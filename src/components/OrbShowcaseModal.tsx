import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Flame,
  Mic,
  Pause,
  Play,
  Sparkles,
  UserRound,
  Volume2,
  Waves,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { Language, Look, OrbStyle } from '../types';
import {
  DEMO_TOUR,
  ORB_PARAMS,
  PARAM_INDEX,
  type OrbState,
} from '../lib/orbStates';
import { UltronCoreStage } from './UltronCoreStage';
import { getAccentInk } from './M3UI';

interface OrbShowcaseModalProps {
  accentColor: string;
  initialLook: Look;
  orbStyle: OrbStyle;
  language: Language;
  onClose: () => void;
  onSpeak?: (text: string) => void;
  onStopSpeak?: () => void;
}

interface StateMeta {
  id: OrbState;
  label: string;
  shortLabel: string;
  tagline: string;
  color: string;
  durationSec: number;
  icon: typeof Sparkles;
  voiceLine: Record<Language, string>;
}

const STATE_ORDER: StateMeta[] = [
  {
    id: 'idle',
    label: 'Idle Standby',
    shortLabel: 'Idle',
    tagline: 'Calm neural breathing while waiting for your voice.',
    color: '#A1A1AA',
    durationSec: DEMO_TOUR.find(([s]) => s === 'idle')?.[1] ?? 2.6,
    icon: Sparkles,
    voiceLine: {
      Hinglish: 'Idle mode: core shaant rehkar aapki awaaz ka wait kar raha hai.',
      English: 'Idle mode. The neural core rests calmly until you speak.',
      Hindi: 'आइडल मोड। कोर शांत रहकर आपकी आवाज़ का इंतज़ार कर रहा है।',
    },
  },
  {
    id: 'wake',
    label: 'Wake Pulse',
    shortLabel: 'Wake',
    tagline: 'Instant amber flush the moment your wake word hits.',
    color: '#FFB938',
    durationSec: DEMO_TOUR.find(([s]) => s === 'wake')?.[1] ?? 1.6,
    icon: Zap,
    voiceLine: {
      Hinglish: 'Wake mode: wake word sunte hi core turant jaag jata hai.',
      English: 'Wake pulse. Triggered the instant your wake word is heard.',
      Hindi: 'वेक मोड। वेक वर्ड सुनते ही कोर तुरंत जाग जाता है।',
    },
  },
  {
    id: 'listen',
    label: 'Active Listen',
    shortLabel: 'Listen',
    tagline: 'Concentric voice ripples react live to your mic volume.',
    color: '#38BDF8',
    durationSec: DEMO_TOUR.find(([s]) => s === 'listen')?.[1] ?? 2.6,
    icon: Mic,
    voiceLine: {
      Hinglish: 'Listen mode: aapki awaaz ke hisaab se live ripples chalti hain.',
      English: 'Listening mode. Voice ripples pulse live with your microphone.',
      Hindi: 'लिसन मोड। आपकी आवाज़ के साथ लाइव रिपल्स चलती हैं।',
    },
  },
  {
    id: 'easy',
    label: 'Fast Thought',
    shortLabel: 'Easy',
    tagline: 'Lightweight cloud unfold for instant quick replies.',
    color: '#67E8F9',
    durationSec: DEMO_TOUR.find(([s]) => s === 'easy')?.[1] ?? 2.4,
    icon: Activity,
    voiceLine: {
      Hinglish: 'Fast thought: chhote aur tez jawab ke liye halki processing.',
      English: 'Fast thought for quick, snappy everyday replies.',
      Hindi: 'फास्ट थॉट। तेज़ और छोटे जवाब के लिए।',
    },
  },
  {
    id: 'normal',
    label: 'Balanced Reason',
    shortLabel: 'Normal',
    tagline: 'Mid-layer synapse firing for everyday reasoning.',
    color: '#A78BFA',
    durationSec: DEMO_TOUR.find(([s]) => s === 'normal')?.[1] ?? 2.4,
    icon: Brain,
    voiceLine: {
      Hinglish: 'Balanced mode: roz ke smart sawalon ke liye gehri soch.',
      English: 'Balanced reasoning with steady multi-layer synapse activity.',
      Hindi: 'बैलेंस्ड मोड। स्मार्ट सवालों के लिए गहरी सोच।',
    },
  },
  {
    id: 'hard',
    label: 'Deep Overdrive',
    shortLabel: 'Hard',
    tagline: 'Molten core heat & 97% synapse fire for hard problems.',
    color: '#F97316',
    durationSec: DEMO_TOUR.find(([s]) => s === 'hard')?.[1] ?? 3.2,
    icon: Flame,
    voiceLine: {
      Hinglish: 'Deep overdrive: mushkil kaam par core poori energy se chalta hai.',
      English: 'Deep overdrive. Maximum synapse firing and molten core heat.',
      Hindi: 'डीप ओवरड्राइव। मुश्किल सवालों के लिए पूरी ताकत।',
    },
  },
  {
    id: 'tool',
    label: 'Tool Gyroscope',
    shortLabel: 'Tool',
    tagline: 'Orbital gyroscope engages while running actions & APIs.',
    color: '#FACC15',
    durationSec: DEMO_TOUR.find(([s]) => s === 'tool')?.[1] ?? 2.6,
    icon: Wrench,
    voiceLine: {
      Hinglish: 'Tool mode: jab agent ya workflow kaam karta hai tab ring ghoomti hai.',
      English: 'Tool gyroscope. Active whenever agents or tools execute.',
      Hindi: 'टूल मोड। एजेंट और टूल चलते समय रिंग घूमती है।',
    },
  },
  {
    id: 'speak',
    label: 'Voice Output',
    shortLabel: 'Speak',
    tagline: 'Fluid surface swirl synced to spoken syllables.',
    color: '#60A5FA',
    durationSec: DEMO_TOUR.find(([s]) => s === 'speak')?.[1] ?? 3.0,
    icon: Waves,
    voiceLine: {
      Hinglish: 'Speak mode: jab OpenUltron bolta hai tab orb awaaz ke saath hilta hai.',
      English: 'Voice output mode. Swirls match every spoken syllable.',
      Hindi: 'स्पीक मोड। आवाज़ के हर शब्द के साथ ऑर्ब हिलता है।',
    },
  },
  {
    id: 'success',
    label: 'Task Complete',
    shortLabel: 'Success',
    tagline: 'Radiant surge flash confirming a completed reply.',
    color: '#34D399',
    durationSec: DEMO_TOUR.find(([s]) => s === 'success')?.[1] ?? 1.8,
    icon: CheckCircle2,
    voiceLine: {
      Hinglish: 'Success flash: kaam poora hone par bright confirmation glow.',
      English: 'Task complete. A bright surge confirms the reply finished.',
      Hindi: 'सक्सेस मोड। काम पूरा होने की चमकदार पुष्टि।',
    },
  },
  {
    id: 'error',
    label: 'Fault Glitch',
    shortLabel: 'Error',
    tagline: 'Horizontal glitch bands & scatter wisps alert issues.',
    color: '#FB7185',
    durationSec: DEMO_TOUR.find(([s]) => s === 'error')?.[1] ?? 2.0,
    icon: AlertTriangle,
    voiceLine: {
      Hinglish: 'Error mode: koi dikkat aane par glitch waves turant alert deti hain.',
      English: 'Error state. Glitch bands and scattered wisps flag an issue.',
      Hindi: 'एरर मोड। दिक्कत आने पर ग्लिच वेव्स अलर्ट देती हैं।',
    },
  },
];

const METRICS: Array<{
  key: 'fire' | 'morph' | 'spin' | 'heat' | 'energy' | 'special';
  label: string;
}> = [
  { key: 'fire', label: 'Synapse Fire' },
  { key: 'morph', label: 'Cloud Morph' },
  { key: 'spin', label: 'Core Spin' },
  { key: 'heat', label: 'Molten Heat' },
  { key: 'energy', label: 'Energy Swirl' },
  { key: 'special', label: 'Special FX' },
];

export function OrbShowcaseModal({
  accentColor,
  initialLook,
  orbStyle,
  language,
  onClose,
  onSpeak,
  onStopSpeak,
}: OrbShowcaseModalProps) {
  const accentInk = getAccentInk(accentColor);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [look, setLook] = useState<Look>(initialLook);
  const [progress, setProgress] = useState(0);
  const [simAudio, setSimAudio] = useState(0.2);

  const startedAtRef = useRef(performance.now());
  const activeMeta = STATE_ORDER[selectedIndex];
  const ActiveIcon = activeMeta.icon;

  // Reset cycle timer whenever active state changes
  useEffect(() => {
    startedAtRef.current = performance.now();
    setProgress(0);
  }, [selectedIndex, autoPlay]);

  // Smooth auto-tour progression + simulated voice level for listen/speak states
  useEffect(() => {
    let rafId = 0;
    const tick = (now: number) => {
      const elapsedSec = (now - startedAtRef.current) / 1000;
      const dur = activeMeta.durationSec;

      if (activeMeta.id === 'listen' || activeMeta.id === 'speak') {
        const rate = activeMeta.id === 'speak' ? 3.2 : 2.3;
        const level =
          0.25 +
          0.62 *
            Math.abs(Math.sin(now * 0.001 * Math.PI * rate)) *
            (0.65 + 0.35 * Math.sin(now * 0.0019));
        setSimAudio(level);
      } else {
        setSimAudio(0.18);
      }

      if (autoPlay) {
        const pct = Math.min(1, elapsedSec / dur);
        setProgress(pct);
        if (elapsedSec >= dur) {
          setSelectedIndex((prev) => (prev + 1) % STATE_ORDER.length);
          startedAtRef.current = now;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeMeta.durationSec, activeMeta.id, autoPlay]);

  // Keyboard navigation: Left/Right/Space/Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onStopSpeak?.();
        onClose();
      } else if (e.key === 'ArrowRight') {
        setAutoPlay(false);
        setSelectedIndex((i) => (i + 1) % STATE_ORDER.length);
      } else if (e.key === 'ArrowLeft') {
        setAutoPlay(false);
        setSelectedIndex((i) => (i - 1 + STATE_ORDER.length) % STATE_ORDER.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoPlay((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onStopSpeak]);

  // Extract live 0-100 telemetry percentages straight from ORB_PARAMS table
  const telemetry = useMemo(() => {
    const row = ORB_PARAMS[activeMeta.id];
    const fire = Math.round(Math.min(1, row[PARAM_INDEX.fire]) * 100);
    const morph = Math.round(Math.min(1, row[PARAM_INDEX.morph]) * 100);
    const spin = Math.round(Math.min(1, row[PARAM_INDEX.spin] / 2.0) * 100);
    const heat = Math.round(Math.min(1, row[PARAM_INDEX.heat]) * 100);
    const energy = Math.round(Math.min(1, row[PARAM_INDEX.energy]) * 100);
    const specialRaw = Math.max(
      row[PARAM_INDEX.ring],
      row[PARAM_INDEX.ripple],
      row[PARAM_INDEX.glitch],
      row[PARAM_INDEX.flush]
    );
    const specialLabel =
      row[PARAM_INDEX.glitch] > 0.1
        ? 'Glitch Bands'
        : row[PARAM_INDEX.ring] > 0.1
        ? 'Gyro Ring'
        : row[PARAM_INDEX.ripple] > 0.1
        ? 'Voice Ripple'
        : row[PARAM_INDEX.flush] > 0.1
        ? 'Amber Flush'
        : 'Special FX';
    return {
      fire,
      morph,
      spin,
      heat,
      energy,
      special: Math.round(Math.min(1, specialRaw) * 100),
      specialLabel,
    };
  }, [activeMeta.id]);

  const handleSelect = (idx: number) => {
    setAutoPlay(false);
    setSelectedIndex(idx);
  };

  const handleSpeak = () => {
    if (!onSpeak) return;
    onSpeak(activeMeta.voiceLine[language]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="10-State Neural Core Lab"
      className="ou-grid-bg fixed inset-0 z-[92] flex flex-col bg-[#070709] text-white"
    >
      {/* Dynamic State Glow (pure radial-gradient avoids mobile blur tile artifacts) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-[30%] h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background: `radial-gradient(circle closest-side, color-mix(in srgb, ${activeMeta.color} 22%, transparent) 0%, color-mix(in srgb, ${activeMeta.color} 8%, transparent) 46%, transparent 75%)`,
        }}
      />

      {/* Top Pinned Header */}
      <header className="relative shrink-0 border-b border-white/[0.06] bg-[#070709]/90 px-4 py-3 pt-safe backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#141419]"
              style={{ color: activeMeta.color }}
            >
              <Cpu className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-display font-bold tracking-tight text-white truncate">
                Neural Core Lab
              </p>
              <p className="font-mono text-[10px] text-[#A1A1AA]">
                State {String(selectedIndex + 1).padStart(2, '0')} / 10 · Live morph preview
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onStopSpeak?.();
              onClose();
            }}
            aria-label="Close preview"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#141419] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden ultron-scroll px-4 py-4">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-6">
          {/* Hero Orb Stage Card */}
          <section
            className="relative overflow-hidden rounded-[28px] border bg-[#111116]/90 px-4 pt-5 pb-4 backdrop-blur-sm transition-colors duration-300"
            style={{ borderColor: `${activeMeta.color}38` }}
          >
            {/* Top Auto-Tour Progress Line */}
            <div className="absolute inset-x-0 top-0 h-[3px] bg-white/[0.06]">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: autoPlay ? `${Math.round(progress * 100)}%` : '100%',
                  backgroundColor: activeMeta.color,
                  opacity: autoPlay ? 1 : 0.45,
                }}
              />
            </div>

            {/* Mode & Look Switcher Row */}
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{
                  backgroundColor: `${activeMeta.color}18`,
                  borderColor: `${activeMeta.color}45`,
                  color: activeMeta.color,
                }}
              >
                <ActiveIcon className="h-3 w-3" />
                <span>{activeMeta.id}</span>
              </span>

              <div className="inline-flex rounded-2xl border border-white/[0.08] bg-[#09090B] p-0.5">
                <button
                  type="button"
                  onClick={() => setLook('orb')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    look === 'orb' ? 'bg-[#191920] text-white' : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Orb</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLook('humanoid')}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    look === 'humanoid' ? 'bg-[#191920] text-white' : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <UserRound className="h-3 w-3" />
                  <span>Humanoid</span>
                </button>
              </div>
            </div>

            {/* Gyroscope Frame + Real Neural Orb */}
            <div className="relative mx-auto mt-2 flex h-[248px] w-[248px] items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 260 260"
                className="pointer-events-none absolute inset-0 h-full w-full"
                fill="none"
              >
                <g className="ou-orbit-slow" style={{ transformOrigin: '130px 130px' }}>
                  <circle
                    cx="130"
                    cy="130"
                    r="122"
                    stroke="rgba(255,255,255,0.09)"
                    strokeWidth="1"
                    strokeDasharray="6 8"
                  />
                  <circle cx="130" cy="8" r="3" fill={activeMeta.color} />
                </g>
                <g className="ou-orbit-rev" style={{ transformOrigin: '130px 130px' }}>
                  <circle
                    cx="130"
                    cy="130"
                    r="112"
                    stroke={`${activeMeta.color}55`}
                    strokeWidth="1.2"
                    strokeDasharray="28 18 10 24"
                    strokeLinecap="round"
                  />
                </g>
              </svg>

              <UltronCoreStage
                look={look}
                orbStyle={orbStyle}
                state={activeMeta.id}
                audioLevel={simAudio}
                accentColor={look === 'humanoid' ? activeMeta.color : accentColor}
                demoActive={false}
                size={212}
                onPress={() => {
                  setAutoPlay(false);
                  setSelectedIndex((i) => (i + 1) % STATE_ORDER.length);
                }}
              />
            </div>

            {/* State Title & Description */}
            <div className="mt-1 text-center">
              <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                {activeMeta.label}
              </h1>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
                {activeMeta.tagline}
              </p>
            </div>

            {/* Transport Controls */}
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <button
                type="button"
                aria-label="Previous state"
                onClick={() => {
                  setAutoPlay(false);
                  setSelectedIndex((i) => (i - 1 + STATE_ORDER.length) % STATE_ORDER.length);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#191920] text-white hover:bg-[#22222B] active:scale-[0.96] transition-all cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setAutoPlay((p) => !p)}
                className="inline-flex min-h-[44px] min-w-[132px] items-center justify-center gap-2 rounded-2xl px-4 text-xs font-bold transition-transform active:scale-[0.97] cursor-pointer"
                style={{
                  backgroundColor: autoPlay ? accentColor : '#191920',
                  color: autoPlay ? accentInk : '#FFFFFF',
                  border: autoPlay ? 'none' : '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {autoPlay ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Pause tour</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    <span>Auto tour</span>
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label="Next state"
                onClick={() => {
                  setAutoPlay(false);
                  setSelectedIndex((i) => (i + 1) % STATE_ORDER.length);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#191920] text-white hover:bg-[#22222B] active:scale-[0.96] transition-all cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {onSpeak && (
                <button
                  type="button"
                  aria-label="Hear state description"
                  onClick={handleSpeak}
                  className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#191920] text-[#A1A1AA] hover:text-white active:scale-[0.96] transition-all cursor-pointer"
                  style={{ color: activeMeta.color }}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>

          {/* 10-State Interactive Selector Grid */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#A1A1AA]">
                Tap any state to morph
              </h2>
              <span className="font-mono text-[10px] text-[#71717A]">
                {activeMeta.durationSec.toFixed(1)}s cycle
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {STATE_ORDER.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(idx)}
                    className="flex min-h-[58px] items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.97] cursor-pointer sm:flex-col sm:items-center sm:justify-center sm:gap-1.5 sm:py-3 sm:text-center"
                    style={
                      active
                        ? {
                            backgroundColor: `${item.color}1C`,
                            borderColor: `${item.color}88`,
                            boxShadow: `0 0 20px ${item.color}20`,
                          }
                        : {
                            backgroundColor: '#111116',
                            borderColor: 'rgba(255,255,255,0.07)',
                          }
                    }
                  >
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: active ? `${item.color}28` : 'rgba(255,255,255,0.05)',
                        color: active ? item.color : '#A1A1AA',
                      }}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 sm:w-full">
                      <p className="text-xs font-semibold text-white truncate">
                        {item.shortLabel}
                      </p>
                      <p className="font-mono text-[9px] text-[#71717A] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Live Engine Telemetry Bars (derived from real ORB_PARAMS table) */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#111116]/95 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#A1A1AA]">
                Live neural parameters
              </h2>
              <span className="font-mono text-[10px] text-[#71717A]">
                16-channel blend engine
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              {METRICS.map((m) => {
                const value = telemetry[m.key];
                const label = m.key === 'special' ? telemetry.specialLabel : m.label;
                return (
                  <div key={m.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#A1A1AA] truncate">{label}</span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {value}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(value, 3)}%`,
                          backgroundColor: value > 0 ? activeMeta.color : 'rgba(255,255,255,0.14)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
