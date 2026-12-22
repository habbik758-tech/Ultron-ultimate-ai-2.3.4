import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  Brain,
  Check,
  Database,
  Globe,
  HardDrive,
  Heart,
  MapPin,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserRound,
  Volume2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import {
  ACCENTS,
  type AIProviderPreference,
  type AccentKey,
  type AssistantMode,
  type ElevenLabsModelId,
  type GroqModelId,
  type Language,
  type Look,
  type OrbStyle,
  type PersonaMode,
  type ThinkingLevel,
  type UltronSettings,
  type VoiceIdProfile,
  type VoiceProviderPreference,
} from '../types';
import {
  DEFAULT_ULTRON_DISLIKES,
  DEFAULT_ULTRON_LIKES,
  PERSONA_META,
  pickSignatureDialogue,
} from '../lib/ultronPersona';
import type { VoiceBaseline } from '../lib/caringEngine';
import {
  describeVoiceProvider,
  formatCooldownLabel,
  type ElevenLabsVoiceOption,
  type TtsServerStatus,
  type VoiceFallbackStatus,
} from '../lib/voiceFallback';
import {
  DEFAULT_WAKE_WORD,
  WAKE_WORD_PRESETS,
  normalizeWakeWord,
} from '../utils/ultronLogic';
import { UltronCoreStage } from './UltronCoreStage';
import { PWAInstallButton } from './PWAInstallButton';
import { getAccentInk } from './M3UI';

interface SettingsViewProps {
  settings: UltronSettings;
  voiceId: VoiceIdProfile | null;
  demoActive: boolean;
  isSpeaking: boolean;
  isSynthLoading: boolean;
  voiceSupported?: boolean;
  isWakeListening?: boolean;
  isWakeArmed?: boolean;
  voiceError?: string | null;
  voiceStatus?: VoiceFallbackStatus;
  serverTtsStatus?: TtsServerStatus | null;
  onRefreshTtsStatus?: () => void;
  onRetryNeuralVoice?: () => void;
  onPreviewVoice: (text: string) => void;
  onStopVoice: () => void;
  onToggleDemo: () => void;
  onUpdateSettings: (patch: Partial<UltronSettings>) => void;
  onSaveVoiceId: (profile: VoiceIdProfile | null) => void;
  voiceBaseline?: VoiceBaseline | null;
  onTestCaringCheckIn?: () => void;
  onResetVoiceBaseline?: () => void;
  onClearAllData: () => void;
}

type SettingsSection = 'core' | 'voice' | 'mic' | 'persona' | 'system';

const SECTION_TABS: Array<{ id: SettingsSection; label: string; icon: typeof Palette }> = [
  { id: 'core', label: 'Core', icon: Palette },
  { id: 'voice', label: 'Voice', icon: AudioLines },
  { id: 'mic', label: 'Mic & ID', icon: Mic },
  { id: 'persona', label: 'Persona', icon: Brain },
  { id: 'system', label: 'System', icon: HardDrive },
];

const VOICE_PHRASES = [
  'Hey Ultron, show me today’s plan.',
  'Open Vision mode and explain what you see.',
  'Switch to Sentinel mode and start a five minute timer.',
];

const RESPONSE_MODES: Array<{ id: AssistantMode; label: string; desc: string }> = [
  { id: 'fast', label: 'Fast', desc: 'Snappy answers' },
  { id: 'balanced', label: 'Balanced', desc: 'Best mix' },
  { id: 'concise', label: 'Concise', desc: 'Voice first' },
];

const THINKING_DEPTHS: Array<{ id: ThinkingLevel; label: string; desc: string }> = [
  { id: 'minimal', label: 'Minimal', desc: 'Instant' },
  { id: 'low', label: 'Low', desc: 'Light' },
  { id: 'medium', label: 'Medium', desc: 'Thoughtful' },
  { id: 'high', label: 'High', desc: 'Deepest' },
];

const EQ_BARS = 18;

export function SettingsView({
  settings,
  voiceId,
  demoActive,
  isSpeaking,
  isSynthLoading,
  voiceSupported = true,
  isWakeListening = false,
  isWakeArmed = false,
  voiceError = null,
  voiceStatus,
  serverTtsStatus,
  onRefreshTtsStatus,
  onRetryNeuralVoice,
  onPreviewVoice,
  onStopVoice,
  onToggleDemo,
  onUpdateSettings,
  onSaveVoiceId,
  voiceBaseline = null,
  onTestCaringCheckIn,
  onResetVoiceBaseline,
  onClearAllData,
}: SettingsViewProps) {
  const accentColor = ACCENTS[settings.accent]?.c ?? '#ff2a1f';
  const accentInk = getAccentInk(accentColor);

  const [activeSection, setActiveSection] = useState<SettingsSection>('core');
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [newLike, setNewLike] = useState('');
  const [newDislike, setNewDislike] = useState('');
  const [wakeDraft, setWakeDraft] = useState(settings.wakeWord);
  const [wakeNote, setWakeNote] = useState<string | null>(null);
  const [elVoices, setElVoices] = useState<ElevenLabsVoiceOption[]>([]);
  const [elDefaultVoiceId, setElDefaultVoiceId] = useState('');
  const [elVoicesLoading, setElVoicesLoading] = useState(false);
  const [elVoicesError, setElVoicesError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{
    hasGeminiKey?: boolean;
    hasGroqKey?: boolean;
    groq?: { configured?: boolean; available?: boolean; cooldownSec?: number; defaultModel?: string };
  } | null>(null);

  const loadAiStatus = async () => {
    try {
      const res = await fetch('/api/ultron/ai/status', { cache: 'no-store' });
      if (res.ok) {
        setAiStatus(
          (await res.json()) as {
            hasGeminiKey?: boolean;
            hasGroqKey?: boolean;
            groq?: { configured?: boolean; available?: boolean; cooldownSec?: number; defaultModel?: string };
          }
        );
      }
    } catch {
      // ignore transient network check failure
    }
  };

  const loadElevenLabsVoices = async () => {
    setElVoicesLoading(true);
    setElVoicesError(null);
    try {
      const res = await fetch('/api/ultron/voices/elevenlabs', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        voices?: ElevenLabsVoiceOption[];
        defaultVoiceId?: string;
        error?: string;
      };
      if (!res.ok) {
        setElVoicesError(data.error || 'Could not load ElevenLabs voices.');
        return;
      }
      setElVoices(Array.isArray(data.voices) ? data.voices : []);
      if (data.defaultVoiceId) setElDefaultVoiceId(data.defaultVoiceId);
    } catch {
      setElVoicesError('Network error while loading ElevenLabs voices.');
    } finally {
      setElVoicesLoading(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'voice' && serverTtsStatus?.elevenlabs?.configured) {
      void loadElevenLabsVoices();
    }
    if (activeSection === 'core') {
      void loadAiStatus();
    }
  }, [activeSection, serverTtsStatus?.elevenlabs?.configured]);

  useEffect(() => {
    setWakeDraft(settings.wakeWord);
  }, [settings.wakeWord]);

  const applyWakeWord = (raw: string) => {
    const next = normalizeWakeWord(raw);
    setWakeDraft(next);
    if (next !== settings.wakeWord) {
      onUpdateSettings({ wakeWord: next });
      setWakeNote(`Wake word updated to “${next}”.`);
    } else {
      setWakeNote(`Active wake word is “${next}”.`);
    }
  };

  const addLike = () => {
    const val = newLike.trim().slice(0, 140);
    if (!val || settings.ultronLikes.length >= 12) return;
    if (settings.ultronLikes.some((x) => x.toLowerCase() === val.toLowerCase())) {
      setNewLike('');
      return;
    }
    onUpdateSettings({ ultronLikes: [...settings.ultronLikes, val] });
    setNewLike('');
  };

  const addDislike = () => {
    const val = newDislike.trim().slice(0, 140);
    if (!val || settings.ultronDislikes.length >= 12) return;
    if (settings.ultronDislikes.some((x) => x.toLowerCase() === val.toLowerCase())) {
      setNewDislike('');
      return;
    }
    onUpdateSettings({ ultronDislikes: [...settings.ultronDislikes, val] });
    setNewDislike('');
  };

  // Voice ID 3-phrase enrollment state
  const [enrollStep, setEnrollStep] = useState<number | null>(null);
  const [enrollRecording, setEnrollRecording] = useState(false);
  const [enrollEnergy, setEnrollEnergy] = useState<number[]>([]);
  const [enrollNote, setEnrollNote] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopAudio = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    ctxRef.current?.close().catch(() => {});
    streamRef.current = null;
    ctxRef.current = null;
    rafRef.current = null;
    setTestingMic(false);
    setEnrollRecording(false);
    setMicLevel(0);
  };

  const toggleMicTest = async () => {
    if (testingMic) {
      stopAudio();
      return;
    }
    setMicNote(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      setTestingMic(true);

      const loop = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        setMicLevel(Math.min(100, Math.round((sum / data.length / 80) * 100)));
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setMicNote('Microphone access denied or unavailable in this browser.');
    }
  };

  const recordPhraseSample = async () => {
    if (enrollRecording || enrollStep === null) return;
    setEnrollNote(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      setEnrollRecording(true);
      const samples: number[] = [];
      const started = performance.now();

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const norm = sum / data.length / 255;
        samples.push(norm);
        setMicLevel(Math.min(100, Math.round(norm * 320)));

        if (performance.now() - started >= 2400) {
          stopAudio();
          const avg =
            samples.length > 0 ? samples.reduce((a, b) => a + b, 0) / samples.length : 0.08;
          const nextEnergies = [...enrollEnergy, avg];
          setEnrollEnergy(nextEnergies);

          if (enrollStep + 1 < VOICE_PHRASES.length) {
            setEnrollStep(enrollStep + 1);
            setEnrollNote(`Sample ${enrollStep + 1} captured. Read phrase ${enrollStep + 2}.`);
          } else {
            const totalAvg = nextEnergies.reduce((a, b) => a + b, 0) / nextEnergies.length;
            const profile: VoiceIdProfile = {
              enrolled: true,
              samples: nextEnergies.length,
              avgEnergy: Number(totalAvg.toFixed(4)),
              threshold: Number(Math.max(0.02, totalAvg * 0.55).toFixed(4)),
              enrolledAt: Date.now(),
            };
            onSaveVoiceId(profile);
            setEnrollStep(null);
            setEnrollEnergy([]);
            setEnrollNote('Voice ID baseline saved locally on this device.');
          }
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      stopAudio();
      setEnrollNote('Microphone access denied. Allow mic permission to enroll Voice ID.');
    }
  };

  useEffect(() => () => stopAudio(), []);

  const voiceTestLine =
    settings.language === 'Hinglish'
      ? 'Main Ultron hoon. Bataiye sir, aaj kya madad karoon?'
      : settings.language === 'Hindi'
      ? 'मैं अल्ट्रॉन हूँ। बताइए सर, आज क्या मदद करूँ?'
      : 'I am Ultron. How can I help, sir?';

  const heroOrbState = isSpeaking
    ? 'speak'
    : testingMic || enrollRecording
    ? 'listen'
    : 'idle';

  return (
    <div className="m3-screen mx-auto w-full max-w-4xl px-4 py-4 sm:px-6 lg:py-7 space-y-4">
      {/* 1. Live Interactive Control Studio Hero */}
      <section
        className="relative overflow-hidden rounded-[28px] border bg-[#111116] p-4 sm:p-5 transition-colors duration-300"
        style={{
          borderColor: `${accentColor}30`,
          boxShadow: `0 18px 48px rgba(0,0,0,0.45)`,
        }}
      >
        {/* Dynamic accent ambient glow (radial-gradient avoids mobile blur tile artifacts) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full"
          style={{
            background: `radial-gradient(circle closest-side, color-mix(in srgb, ${accentColor} 22%, transparent) 0%, color-mix(in srgb, ${accentColor} 7%, transparent) 48%, transparent 76%)`,
          }}
        />

        <div className="relative flex items-center gap-4">
          {/* Live mini Neural Core Preview */}
          <div
            className="relative flex h-[86px] w-[86px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.08] bg-[#09090B] transition-transform active:scale-[0.96]"
            style={{ boxShadow: `0 0 28px ${accentColor}22` }}
          >
            <UltronCoreStage
              look={settings.look}
              orbStyle={settings.orbStyle}
              state={heroOrbState}
              audioLevel={
                isSpeaking ? 0.62 : testingMic || enrollRecording ? Math.max(0.2, micLevel / 100) : 0.14
              }
              accentColor={accentColor}
              demoActive={false}
              size={82}
              onPress={onToggleDemo}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                Control Studio
              </h1>
              <span
                className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
                {ACCENTS[settings.accent].label}
              </span>
            </div>

            <p className="mt-1 text-xs text-[#A1A1AA] truncate">
              {settings.userName || 'Friend'} · {settings.language} · Wake “{settings.wakeWord}”
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleDemo}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-[11px] font-bold transition-transform active:scale-[0.97] cursor-pointer"
                style={{ backgroundColor: accentColor, color: accentInk }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{demoActive ? 'Stop lab' : 'Orb Lab'}</span>
              </button>

              <button
                type="button"
                onClick={() => (isSpeaking ? onStopVoice() : onPreviewVoice(voiceTestLine))}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#191920] px-3 text-[11px] font-semibold text-white hover:bg-[#22222B] active:scale-[0.97] transition-all cursor-pointer"
              >
                {isSpeaking ? (
                  <>
                    <Square className="h-3 w-3 text-rose-300" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" style={{ color: accentColor }} />
                    <span>{isSynthLoading ? 'Loading…' : 'Test voice'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Live 3-stat mini telemetry strip */}
        <div className="relative mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3">
          <div className="rounded-xl bg-[#09090B]/70 px-3 py-2">
            <p className="font-mono text-[9px] uppercase tracking-wider text-[#71717A]">Engine</p>
            <p className="mt-0.5 text-xs font-semibold text-white capitalize truncate">
              {settings.look === 'humanoid' ? 'Sentinel' : settings.orbStyle}
            </p>
          </div>
          <div className="rounded-xl bg-[#09090B]/70 px-3 py-2">
            <p className="font-mono text-[9px] uppercase tracking-wider text-[#71717A]">Voice FX</p>
            <p className="mt-0.5 font-mono text-xs font-semibold text-white tabular-nums">
              {settings.ultronFx === 0 ? 'Clean' : settings.ultronFx.toFixed(1)}
            </p>
          </div>
          <div className="rounded-xl bg-[#09090B]/70 px-3 py-2">
            <p className="font-mono text-[9px] uppercase tracking-wider text-[#71717A]">Voice ID</p>
            <p
              className="mt-0.5 text-xs font-semibold truncate"
              style={{ color: voiceId?.enrolled ? '#6EE7B7' : '#A1A1AA' }}
            >
              {voiceId?.enrolled ? 'Calibrated' : 'Not set'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Tactile Category Navigation Rail */}
      <nav
        aria-label="Settings sections"
        className="flex gap-1.5 overflow-x-auto pb-1 ultron-scroll sm:grid sm:grid-cols-5"
      >
        {SECTION_TABS.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveSection(id)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-2xl border px-3.5 text-xs font-semibold transition-all active:scale-[0.97] cursor-pointer whitespace-nowrap sm:px-2"
              style={
                active
                  ? {
                      backgroundColor: `${accentColor}1E`,
                      borderColor: `${accentColor}77`,
                      color: '#FFFFFF',
                    }
                  : {
                      backgroundColor: '#111116',
                      borderColor: 'rgba(255,255,255,0.06)',
                      color: '#A1A1AA',
                    }
              }
            >
              <Icon className="h-3.5 w-3.5 shrink-0" style={active ? { color: accentColor } : undefined} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* 3. Active Section Stage */}
      <div key={activeSection} className="ou-rise space-y-4 pb-4">
        {/* ================= CORE TAB ================= */}
        {activeSection === 'core' && (
          <>
            {/* 7 Tactile Accent Swatches */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold text-white">Signature Accent</h2>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    Tints the core glow, active controls &amp; highlights
                  </p>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                  7 themes
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(Object.keys(ACCENTS) as AccentKey[]).map((key) => {
                  const { label, c } = ACCENTS[key];
                  const active = settings.accent === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSettings({ accent: key })}
                      className="group relative flex min-h-[58px] items-center gap-3 overflow-hidden rounded-2xl border px-3 text-left transition-all active:scale-[0.97] cursor-pointer"
                      style={{
                        backgroundColor: active ? `${c}18` : '#09090B',
                        borderColor: active ? `${c}99` : 'rgba(255,255,255,0.07)',
                        boxShadow: active ? `0 0 24px ${c}22` : undefined,
                      }}
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full shadow-inner transition-transform group-hover:scale-105"
                        style={{ backgroundColor: c, color: getAccentInk(c) }}
                      >
                        {active && <Check className="h-3.5 w-3.5 stroke-[2.8]" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-white truncate">
                          {label}
                        </span>
                        <span className="block font-mono text-[9px] text-[#71717A] uppercase">
                          {c}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Visual Look & Engine Cards */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" style={{ color: accentColor }} />
                  <h2 className="font-display text-sm font-bold text-white">Assistant Look</h2>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'orb', label: 'Neural Orb', desc: 'Living sphere' },
                    { id: 'humanoid', label: 'Sentinel', desc: 'Hologram bust' },
                  ] as Array<{ id: Look; label: string; desc: string }>).map((item) => {
                    const active = settings.look === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateSettings({ look: item.id })}
                        className="flex min-h-[68px] flex-col items-start justify-center rounded-2xl border p-3 text-left transition-all active:scale-[0.97] cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: accentColor,
                                borderColor: accentColor,
                                color: accentInk,
                              }
                            : {
                                backgroundColor: '#09090B',
                                borderColor: 'rgba(255,255,255,0.08)',
                                color: '#FFFFFF',
                              }
                        }
                      >
                        <span className="text-xs font-bold">{item.label}</span>
                        <span
                          className="mt-0.5 text-[10px]"
                          style={{ color: active ? accentInk : '#A1A1AA', opacity: active ? 0.8 : 1 }}
                        >
                          {item.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-sky-300" />
                  <h2 className="font-display text-sm font-bold text-white">Render Engine</h2>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'neural', label: 'Neural 3D', desc: 'WebGL2 swarm' },
                    { id: 'classic', label: 'Classic', desc: 'Filament mesh' },
                  ] as Array<{ id: OrbStyle; label: string; desc: string }>).map((item) => {
                    const active = settings.orbStyle === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateSettings({ orbStyle: item.id })}
                        className="flex min-h-[68px] flex-col items-start justify-center rounded-2xl border p-3 text-left transition-all active:scale-[0.97] cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: accentColor,
                                borderColor: accentColor,
                                color: accentInk,
                              }
                            : {
                                backgroundColor: '#09090B',
                                borderColor: 'rgba(255,255,255,0.08)',
                                color: '#FFFFFF',
                              }
                        }
                      >
                        <span className="text-xs font-bold">{item.label}</span>
                        <span
                          className="mt-0.5 text-[10px]"
                          style={{ color: active ? accentInk : '#A1A1AA', opacity: active ? 0.8 : 1 }}
                        >
                          {item.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Profile & Language */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <UserRound className="h-4 w-4" style={{ color: accentColor }} />
                <h2 className="font-display text-sm font-bold text-white">Identity &amp; Language</h2>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                    <UserRound className="h-3 w-3" /> Display name
                  </span>
                  <input
                    id="settings-name"
                    type="text"
                    value={settings.userName}
                    onChange={(e) => onUpdateSettings({ userName: e.target.value })}
                    className="min-h-[46px] w-full rounded-2xl border border-white/[0.09] bg-[#09090B] px-3.5 text-sm text-white focus:border-white/30 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                    <Sparkles className="h-3 w-3" /> Address me as
                  </span>
                  <input
                    id="settings-callme"
                    type="text"
                    value={settings.callMe}
                    onChange={(e) => onUpdateSettings({ callMe: e.target.value })}
                    placeholder="sir / boss / name"
                    className="min-h-[46px] w-full rounded-2xl border border-white/[0.09] bg-[#09090B] px-3.5 text-sm text-white placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                    <MapPin className="h-3 w-3" /> Default city
                  </span>
                  <input
                    id="settings-city"
                    type="text"
                    value={settings.city}
                    onChange={(e) => onUpdateSettings({ city: e.target.value })}
                    className="min-h-[46px] w-full rounded-2xl border border-white/[0.09] bg-[#09090B] px-3.5 text-sm text-white focus:border-white/30 focus:outline-none"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA]">
                  <Globe className="h-3 w-3" /> Reply &amp; voice language
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['Hinglish', 'English', 'Hindi'] as Language[]).map((lang) => {
                    const active = settings.language === lang;
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => onUpdateSettings({ language: lang })}
                        className="min-h-[44px] rounded-2xl border text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: accentColor,
                                borderColor: accentColor,
                                color: accentInk,
                              }
                            : {
                                backgroundColor: '#09090B',
                                borderColor: 'rgba(255,255,255,0.08)',
                                color: '#A1A1AA',
                              }
                        }
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* AI Engine & Groq LPU Selector */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4" style={{ color: accentColor }} />
                  <div>
                    <h2 className="font-display text-sm font-bold text-white">AI Engine</h2>
                    <p className="text-[11px] text-[#A1A1AA]">
                      Route Chat, Brief &amp; Studio between Gemini and Groq
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-medium ${
                    aiStatus?.groq?.available
                      ? 'text-emerald-400'
                      : aiStatus?.groq?.configured
                      ? 'text-amber-300'
                      : 'text-[#71717A]'
                  }`}
                >
                  Groq:{' '}
                  {aiStatus?.groq?.available
                    ? 'Connected'
                    : aiStatus?.groq?.configured
                    ? `Cooldown (${aiStatus.groq.cooldownSec ?? 0}s)`
                    : 'Key not set'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'auto', label: 'Auto', desc: 'Smart failover' },
                    { id: 'gemini', label: 'Gemini', desc: 'Search & Vision' },
                    { id: 'groq', label: 'Groq', desc: 'Ultra-fast LPU' },
                  ] as Array<{ id: AIProviderPreference; label: string; desc: string }>
                ).map((opt) => {
                  const active = (settings.aiProvider ?? 'auto') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateSettings({ aiProvider: opt.id })}
                      className="flex min-h-[54px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.97] cursor-pointer"
                      style={
                        active
                          ? {
                              backgroundColor: `${accentColor}1E`,
                              borderColor: `${accentColor}88`,
                            }
                          : {
                              backgroundColor: '#09090B',
                              borderColor: 'rgba(255,255,255,0.07)',
                            }
                      }
                    >
                      <span className="text-xs font-bold text-white">{opt.label}</span>
                      <span className="text-[10px] text-[#A1A1AA]">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>

              {(settings.aiProvider ?? 'auto') !== 'gemini' && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-[#A1A1AA]">Groq model</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B', desc: 'Versatile · Best all-round' },
                        { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B', desc: 'Instant · Ultra-fast' },
                        { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', desc: 'Deep reasoning MoE' },
                        { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', desc: 'Fast lightweight MoE' },
                      ] as Array<{ id: GroqModelId; label: string; desc: string }>
                    ).map((m) => {
                      const active = (settings.groqModel ?? 'llama-3.3-70b-versatile') === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onUpdateSettings({ groqModel: m.id })}
                          className="flex min-h-[54px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.97] cursor-pointer"
                          style={
                            active
                              ? {
                                  backgroundColor: `${accentColor}1E`,
                                  borderColor: `${accentColor}88`,
                                }
                              : {
                                  backgroundColor: '#09090B',
                                  borderColor: 'rgba(255,255,255,0.07)',
                                }
                          }
                        >
                          <span className="text-xs font-bold text-white">{m.label}</span>
                          <span className="text-[10px] text-[#A1A1AA]">{m.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!aiStatus?.hasGroqKey && (
                <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                  Add <span className="font-mono text-zinc-200">GROQ_API_KEY</span> in Settings
                  &gt; Secrets to enable Groq (keys stay strictly on the server, never in the
                  browser).
                </p>
              )}
            </section>
          </>
        )}

        {/* ================= VOICE TAB ================= */}
        {activeSection === 'voice' && (
          <>
            {/* Signature Voice Studio Card */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                    style={{ backgroundColor: `${accentColor}1E`, color: accentColor }}
                  >
                    {isSpeaking ? (
                      <div className="flex h-4 items-center gap-0.5">
                        <span className="ou-eq-bar w-[3px] rounded-full" style={{ backgroundColor: accentColor, height: '14px' }} />
                        <span className="ou-eq-bar w-[3px] rounded-full" style={{ backgroundColor: accentColor, height: '14px', animationDelay: '0.16s' }} />
                        <span className="ou-eq-bar w-[3px] rounded-full" style={{ backgroundColor: accentColor, height: '14px', animationDelay: '0.32s' }} />
                      </div>
                    ) : (
                      <Waves className="h-5 w-5" />
                    )}
                  </span>
                  <div>
                    <h2 className="font-display text-sm font-bold text-white">
                      {(settings.voiceProvider ?? 'auto') === 'elevenlabs'
                        ? 'ElevenLabs Neural Voice'
                        : (settings.voiceProvider ?? 'auto') === 'gemini'
                        ? 'Charon · Deep Ultron'
                        : serverTtsStatus?.elevenlabs?.available
                        ? 'ElevenLabs Fast Voice'
                        : 'Charon · Deep Ultron'}
                    </h2>
                    <p className="text-[11px] text-[#A1A1AA]">
                      {(settings.voiceProvider ?? 'auto') === 'elevenlabs'
                        ? 'ElevenLabs studio voice (Hindi converts to Devanagari automatically)'
                        : (settings.voiceProvider ?? 'auto') === 'gemini'
                        ? 'Gemini TTS native hi-IN/en-US voice with live FX shaping'
                        : 'Fast Flash v2.5 Devanagari Hindi voice with Gemini failover'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => (isSpeaking ? onStopVoice() : onPreviewVoice(voiceTestLine))}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-2xl px-4 text-xs font-bold transition-transform active:scale-[0.97] cursor-pointer"
                  style={{ backgroundColor: accentColor, color: accentInk }}
                >
                  {isSpeaking ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-4 w-4" />}
                  <span>
                    {isSynthLoading ? 'Synthesizing…' : isSpeaking ? 'Stop' : 'Preview voice'}
                  </span>
                </button>
              </div>

              {/* Voice Engine Provider Selector */}
              <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#09090B] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#A1A1AA]">Voice engine</span>
                  <span
                    className={`text-[11px] font-medium ${
                      serverTtsStatus?.elevenlabs?.available
                        ? 'text-emerald-400'
                        : serverTtsStatus?.elevenlabs?.configured
                        ? 'text-amber-300'
                        : 'text-[#71717A]'
                    }`}
                  >
                    ElevenLabs:{' '}
                    {serverTtsStatus?.elevenlabs?.available
                      ? 'Connected'
                      : serverTtsStatus?.elevenlabs?.configured
                      ? `Cooldown (${serverTtsStatus.elevenlabs.cooldownSec}s)`
                      : 'Key not set'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'auto', label: 'Auto', desc: 'Smart failover' },
                      { id: 'elevenlabs', label: 'ElevenLabs', desc: 'Studio voice' },
                      { id: 'gemini', label: 'Gemini', desc: 'Charon TTS' },
                    ] as Array<{ id: VoiceProviderPreference; label: string; desc: string }>
                  ).map((opt) => {
                    const active = (settings.voiceProvider ?? 'auto') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ voiceProvider: opt.id })}
                        className="flex min-h-[54px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.97] cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: `${accentColor}1E`,
                                borderColor: `${accentColor}88`,
                              }
                            : {
                                backgroundColor: '#111116',
                                borderColor: 'rgba(255,255,255,0.07)',
                              }
                        }
                      >
                        <span className="text-xs font-bold text-white">{opt.label}</span>
                        <span className="text-[10px] text-[#A1A1AA]">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>

                {!serverTtsStatus?.elevenlabs?.configured ? (
                  <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                    Add <span className="font-mono text-zinc-200">ELEVENLABS_API_KEY</span> in your
                    server Secrets/environment variables to enable ElevenLabs voices (no key is
                    stored in the browser).
                  </p>
                ) : (
                  <div className="space-y-3 border-t border-white/[0.06] pt-3">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-[#A1A1AA]">
                        ElevenLabs model
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            {
                              id: 'eleven_multilingual_v2',
                              label: 'Multilingual v2',
                              desc: 'Rich tone (auto)',
                            },
                            {
                              id: 'eleven_flash_v2_5',
                              label: 'Flash v2.5',
                              desc: 'Fast + Hindi code',
                            },
                            {
                              id: 'eleven_turbo_v2_5',
                              label: 'Turbo v2.5',
                              desc: 'Balanced + hi code',
                            },
                          ] as Array<{ id: ElevenLabsModelId; label: string; desc: string }>
                        ).map((m) => {
                          const active =
                            (settings.elevenLabsModel ?? 'eleven_multilingual_v2') === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => onUpdateSettings({ elevenLabsModel: m.id })}
                              className="flex min-h-[52px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors cursor-pointer"
                              style={
                                active
                                  ? {
                                      backgroundColor: `${accentColor}1E`,
                                      borderColor: `${accentColor}88`,
                                    }
                                  : {
                                      backgroundColor: '#111116',
                                      borderColor: 'rgba(255,255,255,0.07)',
                                    }
                              }
                            >
                              <span className="text-[11px] font-semibold text-white truncate w-full">
                                {m.label}
                              </span>
                              <span className="text-[10px] text-[#A1A1AA] truncate w-full">
                                {m.desc}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#A1A1AA]">
                          ElevenLabs voice
                        </span>
                        <button
                          type="button"
                          disabled={elVoicesLoading}
                          onClick={() => void loadElevenLabsVoices()}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A1A1AA] hover:text-white cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${elVoicesLoading ? 'animate-spin' : ''}`}
                          />
                          <span>Refresh</span>
                        </button>
                      </div>

                      {elVoicesError ? (
                        <p className="text-[11px] text-amber-300">{elVoicesError}</p>
                      ) : elVoices.length > 0 ? (
                        <select
                          aria-label="ElevenLabs voice"
                          value={settings.elevenLabsVoiceId || elDefaultVoiceId}
                          onChange={(e) =>
                            onUpdateSettings({ elevenLabsVoiceId: e.target.value })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-white/[0.09] bg-[#111116] px-3 text-xs font-medium text-white focus:border-white/30 focus:outline-none"
                        >
                          {elVoices.map((v) => (
                            <option key={v.id} value={v.id} className="bg-[#111116] text-white">
                              {v.name}
                              {v.accent ? ` · ${v.accent}` : ''}
                              {v.gender ? ` · ${v.gender}` : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-[11px] text-[#71717A]">
                          {elVoicesLoading
                            ? 'Loading voices from ElevenLabs…'
                            : 'Using default ElevenLabs voice. Tap Refresh to load your list.'}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Acoustic Tuning Sliders */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SliderCard
                  id="settings-fx"
                  label="Metallic FX"
                  valueLabel={settings.ultronFx === 0 ? 'Natural' : settings.ultronFx.toFixed(1)}
                  min={0}
                  max={2}
                  step={0.1}
                  value={settings.ultronFx}
                  accentColor={accentColor}
                  onChange={(val) => onUpdateSettings({ ultronFx: val })}
                />
                <SliderCard
                  id="settings-rate"
                  label="Speech speed"
                  valueLabel={`${settings.rate.toFixed(2)}×`}
                  min={0.7}
                  max={1.5}
                  step={0.05}
                  value={settings.rate}
                  accentColor={accentColor}
                  onChange={(val) => onUpdateSettings({ rate: val })}
                />
                <SliderCard
                  id="settings-sens"
                  label="Mic sensitivity"
                  valueLabel={`${settings.sensitivity} / 5`}
                  min={1}
                  max={5}
                  step={1}
                  value={settings.sensitivity}
                  accentColor={accentColor}
                  onChange={(val) => onUpdateSettings({ sensitivity: val })}
                />
                <SliderCard
                  id="settings-pause"
                  label="Pause window"
                  valueLabel={`${settings.pauseMs}ms`}
                  min={800}
                  max={2500}
                  step={100}
                  value={settings.pauseMs}
                  accentColor={accentColor}
                  onChange={(val) => onUpdateSettings({ pauseMs: val })}
                />
              </div>

              {voiceStatus && (
                <div className="rounded-2xl border border-white/[0.07] bg-[#09090B] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-wider text-[#71717A]">
                        Voice Pipeline Status
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-white">
                        {describeVoiceProvider(voiceStatus.activeProvider)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {onRetryNeuralVoice && (
                        <button
                          type="button"
                          onClick={() => {
                            onRetryNeuralVoice();
                            onPreviewVoice(voiceTestLine);
                          }}
                          className="min-h-[34px] rounded-xl border border-white/[0.1] bg-[#191920] px-3 text-[11px] font-semibold text-white hover:bg-[#22222B] cursor-pointer"
                        >
                          Retry
                        </button>
                      )}
                      {onRefreshTtsStatus && (
                        <button
                          type="button"
                          aria-label="Refresh voice status"
                          onClick={onRefreshTtsStatus}
                          className="flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-white/[0.08] bg-[#191920] text-[#A1A1AA] hover:text-white cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div className="rounded-xl bg-[#111116] px-3 py-2 text-[#A1A1AA]">
                      ElevenLabs:{' '}
                      <span className="font-semibold text-white">
                        {serverTtsStatus
                          ? !serverTtsStatus.elevenlabs?.configured
                            ? 'Off'
                            : serverTtsStatus.elevenlabs.available
                            ? 'Ready'
                            : `${serverTtsStatus.elevenlabs.cooldownSec}s`
                          : '…'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#111116] px-3 py-2 text-[#A1A1AA]">
                      Primary:{' '}
                      <span className="font-semibold text-white">
                        {serverTtsStatus
                          ? serverTtsStatus.primary.available
                            ? 'Ready'
                            : `${serverTtsStatus.primary.cooldownSec}s`
                          : '…'}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#111116] px-3 py-2 text-[#A1A1AA]">
                      Backup:{' '}
                      <span className="font-semibold text-white">
                        {serverTtsStatus
                          ? serverTtsStatus.fallback.available
                            ? 'Ready'
                            : `${serverTtsStatus.fallback.cooldownSec}s`
                          : '…'}
                      </span>
                    </div>
                  </div>
                  {voiceStatus.nextRetryAt > Date.now() && (
                    <p className="text-[11px] text-amber-300">
                      {voiceStatus.lastReason || 'Voice quota reached.'}{' '}
                      {formatCooldownLabel(voiceStatus.nextRetryAt)}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Response Style & Reasoning Depth (Tactile Cards — No Plain Select!) */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4" style={{ color: accentColor }} />
                <h2 className="font-display text-sm font-bold text-white">Thinking &amp; Style</h2>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[#A1A1AA]">Response style</p>
                <div className="grid grid-cols-3 gap-2">
                  {RESPONSE_MODES.map((m) => {
                    const active = settings.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateSettings({ mode: m.id })}
                        className="flex min-h-[60px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.97] cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: `${accentColor}1E`,
                                borderColor: `${accentColor}88`,
                              }
                            : {
                                backgroundColor: '#09090B',
                                borderColor: 'rgba(255,255,255,0.07)',
                              }
                        }
                      >
                        <span className="text-xs font-bold text-white">{m.label}</span>
                        <span className="text-[10px] text-[#A1A1AA]">{m.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[#A1A1AA]">Reasoning depth</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {THINKING_DEPTHS.map((d) => {
                    const active = settings.thinkingLevel === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onUpdateSettings({ thinkingLevel: d.id })}
                        className="flex min-h-[56px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition-all active:scale-[0.97] cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: `${accentColor}1E`,
                                borderColor: `${accentColor}88`,
                              }
                            : {
                                backgroundColor: '#09090B',
                                borderColor: 'rgba(255,255,255,0.07)',
                              }
                        }
                      >
                        <span className="text-xs font-bold text-white">{d.label}</span>
                        <span className="text-[10px] text-[#A1A1AA]">{d.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Wake Word Studio */}
            <section
              id="settings-wake-word"
              className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-3"
            >
              <ToggleRow
                label={`Wake word (“${settings.wakeWord}”)`}
                description="Listen hands-free while the app stays open."
                checked={settings.handsFreeWake}
                accentColor={accentColor}
                onChange={(handsFreeWake) => onUpdateSettings({ handsFreeWake })}
              />

              <div className="rounded-2xl border border-white/[0.07] bg-[#09090B] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="wake-word-input"
                    type="text"
                    value={wakeDraft}
                    maxLength={24}
                    onChange={(e) => {
                      setWakeDraft(e.target.value);
                      if (wakeNote) setWakeNote(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyWakeWord(wakeDraft);
                      }
                    }}
                    placeholder={DEFAULT_WAKE_WORD}
                    className="min-h-[44px] min-w-[140px] flex-1 rounded-xl border border-white/[0.1] bg-[#141419] px-3.5 text-sm text-white placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => applyWakeWord(wakeDraft)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-xs font-bold cursor-pointer"
                    style={{ backgroundColor: accentColor, color: accentInk }}
                  >
                    Save
                  </button>
                  {settings.wakeWord.toLowerCase() !== DEFAULT_WAKE_WORD.toLowerCase() && (
                    <button
                      type="button"
                      onClick={() => applyWakeWord(DEFAULT_WAKE_WORD)}
                      className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-white/[0.1] bg-[#141419] text-[#A1A1AA] hover:text-white cursor-pointer"
                      aria-label="Reset wake word"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {WAKE_WORD_PRESETS.map((preset) => {
                    const active = settings.wakeWord.toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={active}
                        onClick={() => applyWakeWord(preset)}
                        className="min-h-[34px] rounded-xl border px-3 text-xs font-semibold transition-all cursor-pointer"
                        style={
                          active
                            ? {
                                backgroundColor: `${accentColor}22`,
                                borderColor: `${accentColor}77`,
                                color: '#FFFFFF',
                              }
                            : {
                                backgroundColor: '#111116',
                                borderColor: 'rgba(255,255,255,0.07)',
                                color: '#A1A1AA',
                              }
                        }
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {wakeNote && <p className="text-xs text-emerald-300">{wakeNote}</p>}
                {settings.handsFreeWake && (
                  <p
                    className={`text-xs ${
                      !voiceSupported || voiceError
                        ? 'text-rose-300'
                        : isWakeArmed
                        ? 'text-amber-300'
                        : isWakeListening
                        ? 'text-emerald-300'
                        : 'text-[#A1A1AA]'
                    }`}
                  >
                    {!voiceSupported
                      ? 'Speech recognition is unavailable in this browser. Try Chrome.'
                      : voiceError
                      ? voiceError
                      : isWakeArmed
                      ? 'Wake word heard — speak your command now.'
                      : isWakeListening
                      ? `Listening for “${settings.wakeWord}”…`
                      : 'Waiting for mic — tap the core once to start.'}
                  </p>
                )}
              </div>
            </section>

            {/* Smart Behavior Switches */}
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] px-4 sm:px-5 divide-y divide-white/[0.06]">
              <ToggleRow
                label="Auto-speak replies"
                description="Read assistant replies out loud automatically."
                checked={settings.autoSpeak}
                accentColor={accentColor}
                onChange={(autoSpeak) => onUpdateSettings({ autoSpeak })}
              />
              <ToggleRow
                label="Barge-in interrupt"
                description="Stop speaking immediately when you speak or tap the core."
                checked={settings.bargeIn}
                accentColor={accentColor}
                onChange={(bargeIn) => onUpdateSettings({ bargeIn })}
              />
              <ToggleRow
                label="Auto-learn facts"
                description="Remember useful details from conversations locally."
                checked={settings.autoExtractMemory}
                accentColor={accentColor}
                onChange={(autoExtractMemory) => onUpdateSettings({ autoExtractMemory })}
              />
              <ToggleRow
                label="Live web search"
                description="Uses real-time search when enabled and quota allows."
                checked={settings.webSearch}
                accentColor={accentColor}
                onChange={(webSearch) => onUpdateSettings({ webSearch })}
              />
            </section>
          </>
        )}

        {/* ================= MIC & VOICE ID TAB ================= */}
        {activeSection === 'mic' && (
          <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-white">Microphone Calibration</h2>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  Live input meter &amp; 3-phrase local Voice ID baseline
                </p>
              </div>
              <button
                type="button"
                onClick={toggleMicTest}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-2xl border px-4 text-xs font-bold transition-all active:scale-[0.97] cursor-pointer"
                style={
                  testingMic
                    ? {
                        backgroundColor: 'rgba(239,68,68,0.16)',
                        borderColor: 'rgba(239,68,68,0.45)',
                        color: '#FCA5A5',
                      }
                    : {
                        backgroundColor: '#191920',
                        borderColor: 'rgba(255,255,255,0.1)',
                        color: '#FFFFFF',
                      }
                }
              >
                {testingMic ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-4 w-4 text-sky-300" />}
                <span>{testingMic ? 'Stop test' : 'Test mic'}</span>
              </button>
            </div>

            {/* 18-bar Live Equalizer Meter */}
            <div className="flex h-20 items-center justify-center gap-1.5 rounded-2xl border border-white/[0.06] bg-[#09090B] px-4">
              {Array.from({ length: EQ_BARS }).map((_, idx) => {
                const centerWeight = 1 - Math.abs(idx - (EQ_BARS - 1) / 2) / (EQ_BARS / 2);
                const level =
                  testingMic || enrollRecording
                    ? Math.max(12, Math.min(100, micLevel * (0.45 + centerWeight * 0.75)))
                    : 10;
                return (
                  <span
                    key={idx}
                    className="w-1.5 rounded-full transition-all duration-75"
                    style={{
                      height: `${level}%`,
                      backgroundColor:
                        testingMic || enrollRecording
                          ? idx % 4 === 0
                            ? '#38BDF8'
                            : accentColor
                          : 'rgba(255,255,255,0.14)',
                    }}
                  />
                );
              })}
            </div>

            {micNote && <p className="text-xs text-rose-300">{micNote}</p>}

            <div className="border-t border-white/[0.07] pt-4">
              {voiceId?.enrolled && enrollStep === null ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.08] p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-white">Voice ID calibrated</p>
                      <p className="font-mono text-[11px] text-emerald-200/80">
                        {voiceId.samples} phrases · threshold {voiceId.threshold}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollEnergy([]);
                        setEnrollStep(0);
                        setEnrollNote(null);
                      }}
                      className="min-h-[38px] rounded-xl border border-white/[0.12] bg-[#191920] px-3.5 text-xs font-semibold text-white hover:bg-[#22222B] cursor-pointer"
                    >
                      Re-enroll
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveVoiceId(null)}
                      className="min-h-[38px] rounded-xl border border-white/[0.08] px-3 text-xs text-[#A1A1AA] hover:text-rose-300 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : enrollStep !== null ? (
                <div className="space-y-3 rounded-2xl border border-white/[0.1] bg-[#09090B] p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                      Phrase {enrollStep + 1} of {VOICE_PHRASES.length}
                    </p>
                    <div className="flex gap-1.5">
                      {VOICE_PHRASES.map((_, idx) => (
                        <span
                          key={idx}
                          className="h-1.5 w-6 rounded-full"
                          style={{
                            backgroundColor:
                              idx < enrollStep
                                ? '#34D399'
                                : idx === enrollStep
                                ? accentColor
                                : 'rgba(255,255,255,0.12)',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-base font-display font-semibold text-white">
                    “
                    {enrollStep === 0
                      ? `Hey ${settings.wakeWord}, show me today’s plan.`
                      : VOICE_PHRASES[enrollStep]}
                    ”
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={enrollRecording}
                      onClick={() => void recordPhraseSample()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-xs font-bold disabled:opacity-60 cursor-pointer"
                      style={{ backgroundColor: accentColor, color: accentInk }}
                    >
                      {enrollRecording ? <Activity className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      <span>{enrollRecording ? 'Listening (2.4s)…' : 'Record phrase'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopAudio();
                        setEnrollStep(null);
                        setEnrollEnergy([]);
                      }}
                      className="min-h-[44px] rounded-2xl border border-white/[0.1] px-4 text-xs font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEnrollEnergy([]);
                    setEnrollStep(0);
                    setEnrollNote(null);
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl text-xs font-bold transition-transform active:scale-[0.98] cursor-pointer"
                  style={{ backgroundColor: accentColor, color: accentInk }}
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Enroll Voice ID (3 quick phrases)</span>
                </button>
              )}
              {enrollNote && <p className="mt-2.5 text-xs text-emerald-300">{enrollNote}</p>}
            </div>
          </section>
        )}

        {/* ================= PERSONA TAB ================= */}
        {activeSection === 'persona' && (
          <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-white">Tone &amp; Character</h2>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  Shape how Ultron talks, reacts &amp; expresses opinions
                </p>
              </div>
              <button
                type="button"
                onClick={() => onPreviewVoice(pickSignatureDialogue(settings.language))}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-2xl border border-white/[0.1] bg-[#191920] px-3.5 text-xs font-semibold text-white hover:bg-[#22222B] cursor-pointer"
              >
                <Volume2 className="h-4 w-4" style={{ color: accentColor }} />
                <span>Signature line</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(['classic', 'tactical', 'witty'] as PersonaMode[]).map((modeKey) => {
                const meta = PERSONA_META[modeKey];
                const active = settings.personaMode === modeKey;
                return (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => onUpdateSettings({ personaMode: modeKey })}
                    className="flex min-h-[84px] flex-col items-start rounded-2xl border p-4 text-left transition-all active:scale-[0.98] cursor-pointer"
                    style={{
                      backgroundColor: active ? `${accentColor}16` : '#09090B',
                      borderColor: active ? `${accentColor}88` : 'rgba(255,255,255,0.07)',
                    }}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {meta.label}
                      </span>
                      {active && (
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full"
                          style={{ backgroundColor: accentColor, color: accentInk }}
                        >
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#A1A1AA]">{meta.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Human-Like Caring */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#09090B] p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold text-white">
                    <Heart className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
                    <span>Human-Like Caring</span>
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#A1A1AA]">
                    Notices your voice tone (heavy/mota, tired, or happy), late-night wakefulness, meal times &amp; checks in naturally like a close friend
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.humanCaring !== false}
                  onClick={() =>
                    onUpdateSettings({ humanCaring: settings.humanCaring === false })
                  }
                  className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: settings.humanCaring !== false ? accentColor : '#1C1C24',
                    borderColor:
                      settings.humanCaring !== false ? accentColor : 'rgba(255,255,255,0.12)',
                  }}
                >
                  <span
                    className="inline-block h-5 w-5 rounded-full bg-white shadow transition-transform"
                    style={{
                      transform:
                        settings.humanCaring !== false ? 'translateX(24px)' : 'translateX(3px)',
                    }}
                  />
                </button>
              </div>

              {settings.humanCaring !== false && (
                <>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ caringVoiceMood: settings.caringVoiceMood === false })
                      }
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor:
                          settings.caringVoiceMood !== false ? `${accentColor}14` : '#111116',
                        borderColor:
                          settings.caringVoiceMood !== false
                            ? `${accentColor}66`
                            : 'rgba(255,255,255,0.08)',
                      }}
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">Voice Tone Detection</p>
                        <p className="text-[10px] text-[#A1A1AA]">
                          Heavy/mota, tired &amp; happy cues
                        </p>
                      </div>
                      <span
                        className="font-mono text-[10px] font-bold"
                        style={{
                          color: settings.caringVoiceMood !== false ? accentColor : '#71717A',
                        }}
                      >
                        {settings.caringVoiceMood !== false ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ caringCheckIns: settings.caringCheckIns === false })
                      }
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor:
                          settings.caringCheckIns !== false ? `${accentColor}14` : '#111116',
                        borderColor:
                          settings.caringCheckIns !== false
                            ? `${accentColor}66`
                            : 'rgba(255,255,255,0.08)',
                      }}
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">Spontaneous Check-ins</p>
                        <p className="text-[10px] text-[#A1A1AA]">
                          Late night, meals &amp; idle care
                        </p>
                      </div>
                      <span
                        className="font-mono text-[10px] font-bold"
                        style={{
                          color: settings.caringCheckIns !== false ? accentColor : '#71717A',
                        }}
                      >
                        {settings.caringCheckIns !== false ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <div className="text-[11px] text-[#A1A1AA]">
                      {voiceBaseline && voiceBaseline.samples >= 3 ? (
                        <span>
                          Voice baseline calibrated{' '}
                          <span className="font-mono text-white">
                            ~{Math.round(voiceBaseline.pitchHz)} Hz
                          </span>
                        </span>
                      ) : (
                        <span>
                          Learning your normal voice ({voiceBaseline?.samples ?? 0}/3 samples)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {onResetVoiceBaseline && voiceBaseline && voiceBaseline.samples > 0 && (
                        <button
                          type="button"
                          onClick={onResetVoiceBaseline}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/[0.1] bg-[#14141A] px-2.5 text-[11px] font-semibold text-[#D4D4D8] hover:text-white cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset</span>
                        </button>
                      )}
                      {onTestCaringCheckIn && (
                        <button
                          type="button"
                          onClick={onTestCaringCheckIn}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-[11px] font-bold active:scale-[0.98] cursor-pointer"
                          style={{ backgroundColor: accentColor, color: accentInk }}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          <span>Test check-in</span>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-white/[0.07] pt-4 md:grid-cols-2">
              {/* Likes */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ThumbsUp className="h-3.5 w-3.5" /> Pasand (Likes)
                  </span>
                  <span className="font-mono text-[10px] opacity-80">
                    {settings.ultronLikes.length}/12
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {settings.ultronLikes.map((item, idx) => (
                    <span
                      key={`like_${idx}_${item}`}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.07] px-2.5 py-1.5 text-xs text-emerald-100"
                    >
                      <span className="truncate">{item}</span>
                      <button
                        type="button"
                        aria-label={`Remove like ${item}`}
                        onClick={() =>
                          onUpdateSettings({
                            ultronLikes: settings.ultronLikes.filter((_, i) => i !== idx),
                          })
                        }
                        className="shrink-0 text-emerald-300/70 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLike}
                    onChange={(e) => setNewLike(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addLike();
                      }
                    }}
                    maxLength={140}
                    placeholder="Add a like…"
                    className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-[#09090B] px-3 text-xs text-white placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addLike}
                    disabled={!newLike.trim() || settings.ultronLikes.length >= 12}
                    className="inline-flex min-h-[42px] items-center gap-1 rounded-xl px-3.5 text-xs font-bold disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: accentColor, color: accentInk }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              {/* Dislikes */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-rose-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ThumbsDown className="h-3.5 w-3.5" /> Na-Pasand (Dislikes)
                  </span>
                  <span className="font-mono text-[10px] opacity-80">
                    {settings.ultronDislikes.length}/12
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {settings.ultronDislikes.map((item, idx) => (
                    <span
                      key={`dislike_${idx}_${item}`}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/[0.07] px-2.5 py-1.5 text-xs text-rose-100"
                    >
                      <span className="truncate">{item}</span>
                      <button
                        type="button"
                        aria-label={`Remove dislike ${item}`}
                        onClick={() =>
                          onUpdateSettings({
                            ultronDislikes: settings.ultronDislikes.filter((_, i) => i !== idx),
                          })
                        }
                        className="shrink-0 text-rose-300/70 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newDislike}
                    onChange={(e) => setNewDislike(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addDislike();
                      }
                    }}
                    maxLength={140}
                    placeholder="Add a dislike…"
                    className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-[#09090B] px-3 text-xs text-white placeholder:text-[#71717A] focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addDislike}
                    disabled={!newDislike.trim() || settings.ultronDislikes.length >= 12}
                    className="inline-flex min-h-[42px] items-center gap-1 rounded-xl px-3.5 text-xs font-bold disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: accentColor, color: accentInk }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-white/[0.07] pt-3">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    personaMode: 'classic',
                    ultronLikes: [...DEFAULT_ULTRON_LIKES],
                    ultronDislikes: [...DEFAULT_ULTRON_DISLIKES],
                  })
                }
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#191920] px-3.5 text-xs font-semibold text-[#E4E4E7] hover:bg-[#22222B] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset defaults</span>
              </button>
            </div>
          </section>
        )}

        {/* ================= SYSTEM TAB ================= */}
        {activeSection === 'system' && (
          <div className="space-y-3">
            <section className="rounded-3xl border border-white/[0.08] bg-[#111116] p-4 sm:p-5 space-y-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
                  <Database className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-bold text-white">Local-first Privacy</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                    Conversations, reminders, agents, documents, logs, and Voice ID stay stored
                    privately on this device. Install OpenUltron for a full-screen app experience.
                  </p>
                </div>
              </div>
              <div className="pt-1">
                <PWAInstallButton />
              </div>
            </section>

            <section className="rounded-3xl border border-rose-500/20 bg-rose-500/[0.04] p-4 sm:p-5 space-y-3">
              <div>
                <h2 className="font-display text-sm font-bold text-rose-200">Reset Local Vault</h2>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  Permanently clears saved chats, memories, reminders, and Voice ID from this browser.
                </p>
              </div>
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/20 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Clear local data</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllData();
                      setConfirmClear(false);
                    }}
                    className="min-h-[44px] rounded-2xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    Confirm wipe
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[44px] rounded-2xl border border-white/[0.12] px-4 text-xs font-semibold text-[#E4E4E7] hover:bg-white/[0.06] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

interface SliderCardProps {
  id: string;
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  accentColor: string;
  onChange: (value: number) => void;
}

function SliderCard({
  id,
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  accentColor,
  onChange,
}: SliderCardProps) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#09090B] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="font-medium text-[#A1A1AA]">
          {label}
        </label>
        <span
          className="rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums"
          style={{ backgroundColor: `${accentColor}1C`, color: accentColor }}
        >
          {valueLabel}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full cursor-pointer"
        style={{ accentColor }}
      />
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  accentColor: string;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, accentColor, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{label}</p>
        <p className="mt-0.5 text-xs text-[#A1A1AA]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-all cursor-pointer"
        style={{
          backgroundColor: checked ? accentColor : 'rgba(255,255,255,0.08)',
          borderColor: checked ? accentColor : 'rgba(255,255,255,0.14)',
        }}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
