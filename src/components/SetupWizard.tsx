import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Bell,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Globe,
  Mic,
  Volume2,
} from 'lucide-react';
import type { Language } from '../types';
import { UltronCoreStage } from './UltronCoreStage';
import { getAccentInk } from './M3UI';

interface SetupWizardProps {
  accentColor: string;
  language: Language;
  autoSpeak: boolean;
  isSpeaking?: boolean;
  onChangeLanguage: (language: Language) => void;
  onChangeAutoSpeak: (enabled: boolean) => void;
  onPreviewVoice: (text: string) => void;
  onStopVoice?: () => void;
  onOpenGuide: () => void;
  onComplete: () => void;
}

type PermKey = 'mic' | 'camera' | 'notifications' | 'voice';
type PermState = 'prompt' | 'allowed' | 'skipped';

const TOTAL_STEPS = 4;

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'Hinglish', label: 'Hinglish' },
  { value: 'English', label: 'English' },
  { value: 'Hindi', label: 'Hindi' },
];

const WAVEFORM_BARS = [
  0.34, 0.56, 0.42, 0.28, 0.62, 0.78, 0.46, 0.3, 0.68, 0.92, 0.54, 0.36, 0.84,
  0.64, 0.32, 0.58, 0.88, 0.48, 0.38, 0.72, 0.5, 0.28, 0.54, 0.36,
];

function getVoicePreviewLine(language: Language): string {
  if (language === 'Hindi') {
    return 'नमस्ते, मैं ओपन अल्ट्रॉन हूँ। बोलकर बताइए, मैं आपकी क्या मदद करूँ?';
  }
  if (language === 'English') {
    return 'Hello, I am OpenUltron. Tap the neural core anytime and just speak.';
  }
  return 'Namaste, main OpenUltron hoon. Core par tap karke seedha baat karein.';
}

export function SetupWizard({
  accentColor,
  language,
  autoSpeak,
  isSpeaking = false,
  onChangeLanguage,
  onChangeAutoSpeak,
  onPreviewVoice,
  onStopVoice,
  onOpenGuide,
  onComplete,
}: SetupWizardProps) {
  const accentInk = getAccentInk(accentColor);
  const [step, setStep] = useState(0);
  const [waveTick, setWaveTick] = useState(0);
  const [busyPerm, setBusyPerm] = useState<PermKey | null>(null);
  const [perms, setPerms] = useState<Record<PermKey, PermState>>({
    mic: 'prompt',
    camera: 'prompt',
    notifications: 'prompt',
    voice: autoSpeak ? 'allowed' : 'prompt',
  });

  // Gentle live waveform pulse on Step 2
  useEffect(() => {
    if (step !== 1) return;
    const id = window.setInterval(() => {
      setWaveTick((t) => t + 1);
    }, isSpeaking ? 95 : 190);
    return () => window.clearInterval(id);
  }, [isSpeaking, step]);

  // Pre-detect existing Notification permission if browser already granted it
  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      setPerms((prev) => ({ ...prev, notifications: 'allowed' }));
    }
  }, []);

  // Stop voice preview cleanly when leaving wizard
  useEffect(() => {
    return () => {
      onStopVoice?.();
    };
  }, [onStopVoice]);

  const requestPermission = useCallback(
    async (key: PermKey) => {
      setBusyPerm(key);
      try {
        if (key === 'mic') {
          if (navigator.mediaDevices?.getUserMedia) {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach((t) => t.stop());
          }
          setPerms((prev) => ({ ...prev, mic: 'allowed' }));
        } else if (key === 'camera') {
          if (navigator.mediaDevices?.getUserMedia) {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            stream.getTracks().forEach((t) => t.stop());
          }
          setPerms((prev) => ({ ...prev, camera: 'allowed' }));
        } else if (key === 'notifications') {
          if (typeof Notification !== 'undefined' && Notification.requestPermission) {
            const result = await Notification.requestPermission();
            setPerms((prev) => ({
              ...prev,
              notifications: result === 'granted' ? 'allowed' : 'skipped',
            }));
          } else {
            setPerms((prev) => ({ ...prev, notifications: 'allowed' }));
          }
        } else if (key === 'voice') {
          onChangeAutoSpeak(true);
          setPerms((prev) => ({ ...prev, voice: 'allowed' }));
        }
      } catch {
        setPerms((prev) => ({ ...prev, [key]: 'skipped' }));
      } finally {
        setBusyPerm(null);
      }
    },
    [onChangeAutoSpeak]
  );

  const handleAllowAll = async () => {
    onChangeAutoSpeak(true);
    setPerms((prev) => ({ ...prev, voice: 'allowed' }));
    for (const key of ['mic', 'camera', 'notifications'] as PermKey[]) {
      if (perms[key] !== 'allowed') {
        await requestPermission(key);
      }
    }
  };

  const handleFinish = () => {
    onStopVoice?.();
    onComplete();
  };

  const handleNextStep = () => {
    onStopVoice?.();
    if (step < TOTAL_STEPS - 1) {
      setStep((s) => s + 1);
    } else {
      handleFinish();
    }
  };

  const handlePrevStep = () => {
    onStopVoice?.();
    if (step > 0) setStep((s) => s - 1);
  };

  const handleOrbTap = () => {
    if (step === 1) {
      if (isSpeaking) {
        onStopVoice?.();
      } else {
        onPreviewVoice(getVoicePreviewLine(language));
      }
    }
  };

  const allAllowed = Object.values(perms).every((v) => v === 'allowed');
  const orbState =
    step === 0
      ? 'idle'
      : step === 1
      ? isSpeaking
        ? 'speak'
        : 'listen'
      : step === 2
      ? 'tool'
      : allAllowed
      ? 'success'
      : 'idle';

  const permissionItems: Array<{
    key: PermKey;
    title: string;
    desc: string;
    icon: typeof Mic;
    tint: string;
    tintBg: string;
  }> = [
    {
      key: 'mic',
      title: 'Microphone',
      desc: 'So OpenUltron can hear your commands',
      icon: Mic,
      tint: accentColor,
      tintBg: `${accentColor}1F`,
    },
    {
      key: 'camera',
      title: 'Camera & Vision',
      desc: 'Scan text, objects and live scenes',
      icon: Camera,
      tint: '#38BDF8',
      tintBg: 'rgba(56,189,248,0.16)',
    },
    {
      key: 'notifications',
      title: 'Notifications',
      desc: 'Reminders, timers and live alerts',
      icon: Bell,
      tint: '#A78BFA',
      tintBg: 'rgba(167,139,250,0.16)',
    },
    {
      key: 'voice',
      title: 'Spoken replies',
      desc: 'Read responses out loud automatically',
      icon: Volume2,
      tint: '#34D399',
      tintBg: 'rgba(52,211,153,0.16)',
    },
  ];

  return (
    <div className="ou-grid-bg fixed inset-0 z-[95] flex flex-col bg-[#070709] text-white select-none">
      {/* Subtle dynamic ambient glow behind the Neural Orb (pure radial-gradient avoids mobile blur tile clipping) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-[34%] h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle closest-side, color-mix(in srgb, ${accentColor} 20%, transparent) 0%, color-mix(in srgb, ${accentColor} 8%, transparent) 45%, transparent 75%)`,
        }}
      />

      {/* Top 4-Segment Progress Bar + Back / Skip */}
      <header className="relative shrink-0 pt-safe px-5 pt-4 pb-2">
        <div className="mx-auto flex w-full max-w-md flex-col gap-3">
          <div className="grid grid-cols-4 gap-2" aria-label={`Step ${step + 1} of ${TOTAL_STEPS}`}>
            {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
              <span
                key={idx}
                className="h-[3px] overflow-hidden rounded-full bg-white/[0.12]"
              >
                <span
                  className="block h-full rounded-full transition-all duration-300"
                  style={{
                    width: idx <= step ? '100%' : '0%',
                    backgroundColor: accentColor,
                  }}
                />
              </span>
            ))}
          </div>

          <div className="flex min-h-[36px] items-center justify-between">
            {step > 0 ? (
              <button
                type="button"
                onClick={handlePrevStep}
                aria-label="Previous step"
                className="inline-flex h-9 items-center gap-1 rounded-xl px-2 text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#71717A]">
                OpenUltron
              </span>
            )}

            {step < TOTAL_STEPS - 1 && (
              <button
                type="button"
                onClick={handleFinish}
                className="h-9 rounded-xl px-3 text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                Skip
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Scrollable Stage Body */}
      <main className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden ultron-scroll px-5">
        <div
          key={step}
          className="ou-rise mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center py-4 text-center"
        >
          {/* STEP 1 — Meet OpenUltron */}
          {step === 0 && (
            <>
              <div className="relative flex items-center justify-center py-2">
                <UltronCoreStage
                  look="orb"
                  orbStyle="neural"
                  state="idle"
                  audioLevel={0.12}
                  accentColor={accentColor}
                  demoActive={false}
                  size={232}
                  onPress={handleOrbTap}
                />
              </div>

              <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-white">
                Meet Open<span style={{ color: accentColor }}>Ultron</span>
              </h1>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#A1A1AA]">
                Your personal command intelligence. Talk naturally in Hinglish,
                Hindi, or English — built to feel effortless.
              </p>

              {/* Subtle Language Picker */}
              <div className="mt-7 grid w-full max-w-xs grid-cols-3 gap-2">
                {LANGUAGES.map((item) => {
                  const active = language === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onChangeLanguage(item.value)}
                      className="min-h-[40px] rounded-2xl border text-xs font-semibold transition-all active:scale-[0.97] cursor-pointer"
                      style={
                        active
                          ? {
                              backgroundColor: `${accentColor}22`,
                              borderColor: `${accentColor}88`,
                              color: '#FFFFFF',
                            }
                          : {
                              backgroundColor: '#141419',
                              borderColor: 'rgba(255,255,255,0.08)',
                              color: '#A1A1AA',
                            }
                      }
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* STEP 2 — Just Speak Naturally (with Live Neural Waveform) */}
          {step === 1 && (
            <>
              <div className="relative flex items-center justify-center py-1">
                <UltronCoreStage
                  look="orb"
                  orbStyle="neural"
                  state={orbState}
                  audioLevel={isSpeaking ? 0.68 : 0.34}
                  accentColor={accentColor}
                  demoActive={false}
                  size={216}
                  onPress={handleOrbTap}
                />
              </div>

              {/* Animated Waveform Strip */}
              <div
                className="mt-3 flex h-12 w-full max-w-xs items-center justify-center gap-[5px]"
                aria-hidden="true"
              >
                {WAVEFORM_BARS.map((base, idx) => {
                  const wave = Math.abs(Math.sin((waveTick * 0.45) + idx * 0.52));
                  const heightPct = isSpeaking
                    ? 24 + Math.round((base * 0.5 + wave * 0.5) * 76)
                    : 18 + Math.round((base * 0.65 + wave * 0.35) * 58);
                  return (
                    <span
                      key={idx}
                      className="w-[4px] rounded-full transition-all duration-150"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: idx % 5 === 0 ? '#38BDF8' : accentColor,
                        opacity: isSpeaking ? 0.96 : 0.8,
                      }}
                    />
                  );
                })}
              </div>

              <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-white">
                Just speak naturally
              </h1>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#A1A1AA]">
                Tap the neural core and talk. OpenUltron listens, replies out
                loud, and keeps the conversation flowing.
              </p>

              <button
                type="button"
                onClick={handleOrbTap}
                className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-2xl border border-white/[0.1] bg-[#141419] px-4 text-xs font-semibold text-white hover:bg-[#191920] active:scale-[0.97] transition-all cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" style={{ color: accentColor }} />
                <span>{isSpeaking ? 'Stop preview' : 'Hear voice preview'}</span>
              </button>
            </>
          )}

          {/* STEP 3 — Built To Get Things Done */}
          {step === 2 && (
            <>
              <div className="relative flex items-center justify-center py-1">
                <UltronCoreStage
                  look="orb"
                  orbStyle="neural"
                  state="tool"
                  audioLevel={0.42}
                  accentColor={accentColor}
                  demoActive={false}
                  size={216}
                  onPress={handleOrbTap}
                />
              </div>

              <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-white">
                Built to act with you
              </h1>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#A1A1AA]">
                Scan documents with Vision, run multi-agent workflows, recall
                memories, manage reminders, or build websites — just ask.
              </p>

              <div className="mt-6 grid w-full max-w-xs grid-cols-3 gap-2">
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#141419] px-2 py-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                    <Eye className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-semibold text-white">Vision OCR</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#141419] px-2 py-3">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}
                  >
                    <Bot className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-semibold text-white">AI Agents</span>
                </div>
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#141419] px-2 py-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                    <Globe className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-semibold text-white">Web Forge</span>
                </div>
              </div>
            </>
          )}

          {/* STEP 4 — Permissions & Quick Start */}
          {step === 3 && (
            <div className="w-full space-y-4 text-center">
              <div className="flex justify-center">
                <UltronCoreStage
                  look="orb"
                  orbStyle="neural"
                  state={allAllowed ? 'success' : 'idle'}
                  audioLevel={allAllowed ? 0.35 : 0.14}
                  accentColor={accentColor}
                  demoActive={false}
                  size={112}
                  onPress={handleOrbTap}
                />
              </div>

              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                  Ready to assist
                </h1>
                <p className="mt-1.5 text-xs text-[#A1A1AA]">
                  Each permission is optional. Change them anytime in Settings.
                </p>
              </div>

              {/* Interactive Tour Card (replaces fake video card) */}
              <button
                type="button"
                onClick={() => {
                  onStopVoice?.();
                  onOpenGuide();
                }}
                className="flex w-full items-center gap-3 rounded-3xl border border-white/[0.08] bg-[#141419] p-3.5 text-left hover:bg-[#191920] active:scale-[0.98] transition-all cursor-pointer"
              >
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}
                >
                  <Compass className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">
                    Take the quick walkthrough
                  </p>
                  <p className="text-[11px] text-[#A1A1AA] truncate">
                    Voice, Vision, memory &amp; safety tips step by step
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#71717A]" />
              </button>

              {/* Grouped Permissions Card */}
              <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#141419] divide-y divide-white/[0.06] text-left">
                {permissionItems.map(({ key, title, desc, icon: Icon, tint, tintBg }) => {
                  const st = perms[key];
                  const isBusy = busyPerm === key;
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-3 px-4 py-3.5"
                    >
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                        style={{ backgroundColor: tintBg, color: tint }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">
                          {title}
                        </p>
                        <p className="text-[11px] text-[#A1A1AA] truncate">
                          {desc}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void requestPermission(key)}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-2xl px-3 text-xs font-semibold transition-all active:scale-[0.96] cursor-pointer disabled:opacity-60"
                        style={
                          st === 'allowed'
                            ? {
                                backgroundColor: 'rgba(16,185,129,0.16)',
                                color: '#6EE7B7',
                              }
                            : st === 'skipped'
                            ? {
                                backgroundColor: 'rgba(255,255,255,0.06)',
                                color: '#A1A1AA',
                              }
                            : {
                                backgroundColor: `${accentColor}22`,
                                color: accentColor,
                              }
                        }
                      >
                        {st === 'allowed' ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Allowed</span>
                          </>
                        ) : st === 'skipped' ? (
                          <span>Retry</span>
                        ) : isBusy ? (
                          <span>…</span>
                        ) : (
                          <span>Allow</span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-[#71717A]">
                Your chats, memories and settings stay privately on this device.
              </p>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Action Footer */}
      <footer className="relative shrink-0 px-5 pt-2 pb-5 pb-safe">
        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2">
          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={handleNextStep}
              className="min-h-[54px] w-full rounded-2xl text-sm font-bold shadow-lg transition-transform hover:brightness-105 active:scale-[0.98] cursor-pointer"
              style={{
                backgroundColor: accentColor,
                color: accentInk,
                boxShadow: `0 10px 30px ${accentColor}33`,
              }}
            >
              Continue
            </button>
          ) : allAllowed ? (
            <button
              type="button"
              onClick={handleFinish}
              className="min-h-[54px] w-full rounded-2xl text-sm font-bold shadow-lg transition-transform hover:brightness-105 active:scale-[0.98] cursor-pointer"
              style={{
                backgroundColor: accentColor,
                color: accentInk,
                boxShadow: `0 10px 30px ${accentColor}33`,
              }}
            >
              Get started
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleAllowAll()}
                className="min-h-[54px] w-full rounded-2xl text-sm font-bold shadow-lg transition-transform hover:brightness-105 active:scale-[0.98] cursor-pointer"
                style={{
                  backgroundColor: accentColor,
                  color: accentInk,
                  boxShadow: `0 10px 30px ${accentColor}33`,
                }}
              >
                Allow all
              </button>
              <button
                type="button"
                onClick={handleFinish}
                className="min-h-[38px] w-full rounded-xl text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              >
                Not now
              </button>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
