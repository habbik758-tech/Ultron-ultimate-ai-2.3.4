import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ElevenLabsModelId,
  Language,
  UltronVoiceName,
  VoiceEngine,
  VoiceProviderPreference,
} from '../types';
import { extractWakeWordCommand, isGoodbyePhrase } from '../utils/ultronLogic';
import { cleanTextForSpeech, splitSpeechChunks } from '../utils/ultronVoiceFx';
import {
  clearFallbackCooldown,
  createInitialFallbackState,
  isAndroidUserAgent,
  recordNeuralFailure,
  recordNeuralSuccess,
  shouldAttemptNeural,
  TTS_FALLBACK_MODEL,
  TTS_PRIMARY_MODEL,
  type TtsServerStatus,
  type VoiceFallbackStatus,
} from '../lib/voiceFallback';
import {
  buildVoiceToneSnapshot,
  computeBrightness,
  estimatePitchHz,
  type VoiceBaseline,
  type VoiceToneSnapshot,
} from '../lib/caringEngine';

const FALLBACK_STORAGE_KEY = 'ultron_voice_fallback_v2';

function loadFallbackState(): VoiceFallbackStatus {
  const initial = createInitialFallbackState();
  if (typeof window === 'undefined') return initial;
  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<VoiceFallbackStatus>;
    if (!parsed || typeof parsed !== 'object') return initial;
    return {
      ...initial,
      ...parsed,
      neuralBlockedUntil: Number(parsed.neuralBlockedUntil) || 0,
      consecutiveFailures: Number(parsed.consecutiveFailures) || 0,
      nextRetryAt: Number(parsed.nextRetryAt) || 0,
      lastSuccessAt: Number(parsed.lastSuccessAt) || 0,
      lastSwitchAt: Number(parsed.lastSwitchAt) || 0,
    };
  } catch {
    return initial;
  }
}

function persistFallbackState(state: VoiceFallbackStatus): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function isAndroidMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isAndroidUserAgent(navigator.userAgent);
}

function getLangCode(language: Language): string {
  if (language === 'Hindi') return 'hi-IN';
  if (language === 'Hinglish') return 'en-IN';
  return 'en-US';
}

interface UseVoiceAssistantOptions {
  language: Language;
  wakeWord: string;
  voiceEngine?: VoiceEngine;
  voiceProvider?: VoiceProviderPreference;
  elevenLabsVoiceId?: string;
  elevenLabsModel?: ElevenLabsModelId;
  ultronVoice?: UltronVoiceName;
  ultronFx?: number;
  rate?: number;
  voiceBaseline?: VoiceBaseline | null;
  onFinalTranscript: (text: string) => void;
  onWakeDetected?: () => void;
  onSpeakEnd?: () => void;
}

const WAKE_DEDUPE_MS = 1600;
const WAKE_MAX_RETRY_DELAY_MS = 4000;

export function useVoiceAssistant({
  language,
  wakeWord,
  voiceProvider = 'auto',
  elevenLabsVoiceId = '',
  elevenLabsModel = 'eleven_multilingual_v2',
  ultronFx = 0,
  rate = 1.0,
  voiceBaseline = null,
  onFinalTranscript,
  onWakeDetected,
  onSpeakEnd,
}: UseVoiceAssistantOptions) {
  const [supported] = useState(() => Boolean(getSpeechCtor()));
  const [isListening, setIsListening] = useState(false);
  const [isWakeListening, setIsWakeListening] = useState(false);
  const [isWakeArmed, setIsWakeArmed] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSynthLoading, setIsSynthLoading] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceStatus, setVoiceStatus] = useState<VoiceFallbackStatus>(() => loadFallbackState());
  const [serverTtsStatus, setServerTtsStatus] = useState<TtsServerStatus | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const meterPulseTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const wakeArmedRef = useRef(false);
  const wakeRestartAttemptsRef = useRef(0);
  const lastRecStartAtRef = useRef(0);
  const lastWakeCommandRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const pausedForHiddenRef = useRef(false);
  const languageRef = useRef(language);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const noSpeechRetriesRef = useRef(0);
  const autoRestartRef = useRef(false);
  const audioUnlockedRef = useRef(false);
  const voiceStatusRef = useRef<VoiceFallbackStatus>(voiceStatus);

  const onFinalRef = useRef(onFinalTranscript);
  const onWakeDetectedRef = useRef(onWakeDetected);
  const onSpeakEndRef = useRef(onSpeakEnd);
  const wakeWordRef = useRef(wakeWord);
  const wakeModeRef = useRef(false);
  const speakSessionRef = useRef(0);
  const voiceBaselineRef = useRef<VoiceBaseline | null>(voiceBaseline);
  const toneAccumRef = useRef<{
    pitchSum: number;
    rmsSum: number;
    brightSum: number;
    frames: number;
    startedAt: number;
    lastSampleAt: number;
  }>({ pitchSum: 0, rmsSum: 0, brightSum: 0, frames: 0, startedAt: 0, lastSampleAt: 0 });
  const lastToneSnapshotRef = useRef<VoiceToneSnapshot | null>(null);

  onFinalRef.current = onFinalTranscript;
  onWakeDetectedRef.current = onWakeDetected;
  onSpeakEndRef.current = onSpeakEnd;
  wakeWordRef.current = wakeWord;
  languageRef.current = language;
  voiceStatusRef.current = voiceStatus;
  voiceBaselineRef.current = voiceBaseline;

  const finalizeToneBuffer = useCallback(() => {
    const acc = toneAccumRef.current;
    if (acc.frames >= 4) {
      const avg = {
        pitchHz: acc.pitchSum / acc.frames,
        rms: acc.rmsSum / acc.frames,
        brightness: acc.brightSum / acc.frames,
        frames: acc.frames,
        durationMs: acc.startedAt > 0 ? Math.max(0, Date.now() - acc.startedAt) : acc.frames * 120,
      };
      lastToneSnapshotRef.current = buildVoiceToneSnapshot(avg, voiceBaselineRef.current);
    }
    toneAccumRef.current = {
      pitchSum: 0,
      rmsSum: 0,
      brightSum: 0,
      frames: 0,
      startedAt: 0,
      lastSampleAt: 0,
    };
  }, []);

  const consumeLastVoiceTone = useCallback((): VoiceToneSnapshot | null => {
    if (toneAccumRef.current.frames >= 4) {
      finalizeToneBuffer();
    }
    const snap = lastToneSnapshotRef.current;
    lastToneSnapshotRef.current = null;
    if (snap && Date.now() - snap.sampledAt <= 15_000) {
      return snap;
    }
    return null;
  }, [finalizeToneBuffer]);

  const commitVoiceStatus = useCallback((next: VoiceFallbackStatus) => {
    voiceStatusRef.current = next;
    setVoiceStatus(next);
    persistFallbackState(next);
  }, []);

  const refreshServerTtsStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/ultron/speak/status', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => null)) as TtsServerStatus | null;
      if (data && typeof data.provider === 'string') {
        setServerTtsStatus(data);
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const retryNeuralVoice = useCallback(() => {
    const reset = clearFallbackCooldown(voiceStatusRef.current);
    commitVoiceStatus(reset);
    setVoiceError(null);
    void refreshServerTtsStatus();
  }, [commitVoiceStatus, refreshServerTtsStatus]);

  const ensureAudioElement = useCallback((): HTMLAudioElement => {
    if (!audioElRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      audioElRef.current = el;
    }
    return audioElRef.current;
  }, []);

  /**
   * Unlock HTMLAudioElement during a direct user gesture (tap/submit) so delayed
   * neural TTS playback after async chat + synth round-trips never hits NotAllowedError.
   */
  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined' || audioUnlockedRef.current) return;
    try {
      const el = ensureAudioElement();
      const silentWav =
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      el.muted = true;
      el.src = silentWav;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.removeAttribute('src');
          el.muted = false;
          audioUnlockedRef.current = true;
        }).catch(() => {
          el.muted = false;
        });
      } else {
        el.muted = false;
        audioUnlockedRef.current = true;
      }
    } catch {
      // ignore unlock errors
    }
  }, [ensureAudioElement]);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (meterPulseTimerRef.current !== null) {
      window.clearInterval(meterPulseTimerRef.current);
      meterPulseTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startMeter = useCallback(async () => {
    // On Android Chrome, opening a competing getUserMedia stream alongside SpeechRecognition
    // triggers OS audio-focus switching that causes choppy mic capture and ducked/cut speaker audio.
    if (isAndroidMobile()) {
      if (meterPulseTimerRef.current !== null) window.clearInterval(meterPulseTimerRef.current);
      let phase = 0;
      meterPulseTimerRef.current = window.setInterval(() => {
        phase += 0.35;
        setAudioLevel(0.18 + Math.abs(Math.sin(phase)) * 0.28);
      }, 90);
      return;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Float32Array(analyser.fftSize);
      toneAccumRef.current = {
        pitchSum: 0,
        rmsSum: 0,
        brightSum: 0,
        frames: 0,
        startedAt: 0,
        lastSampleAt: 0,
      };

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setAudioLevel(Math.min(1, avg / 90));

        // Sample pitch & spectral brightness lazily (~8 Hz) to keep CPU near zero
        const now = performance.now();
        if (now - toneAccumRef.current.lastSampleAt >= 120) {
          toneAccumRef.current.lastSampleAt = now;
          analyser.getFloatTimeDomainData(timeData);
          let rmsSum = 0;
          for (let i = 0; i < timeData.length; i++) rmsSum += timeData[i] * timeData[i];
          const rms = Math.sqrt(rmsSum / timeData.length);
          if (rms >= 0.025) {
            const pitch = estimatePitchHz(timeData, ctx.sampleRate);
            if (pitch !== null) {
              if (toneAccumRef.current.startedAt === 0) {
                toneAccumRef.current.startedAt = Date.now();
              }
              toneAccumRef.current.pitchSum += pitch;
              toneAccumRef.current.rmsSum += rms;
              toneAccumRef.current.brightSum += computeBrightness(data);
              toneAccumRef.current.frames += 1;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // SpeechRecognition can still run without visual meter
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearWakeArm = useCallback(() => {
    wakeArmedRef.current = false;
    setIsWakeArmed(false);
  }, []);

  const armWakeWindow = useCallback(() => {
    // Stay persistently armed until the user explicitly says "goodbye ultron" or turns wake mode off.
    wakeArmedRef.current = true;
    setIsWakeArmed(true);
  }, []);

  const teardownRecognition = useCallback((useAbort = false) => {
    if (!recognitionRef.current) return;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (useAbort && typeof rec.abort === 'function') {
        rec.abort();
      } else {
        rec.stop();
      }
    } catch {
      // ignore teardown errors
    }
  }, []);

  const pauseListeningForSpeech = useCallback(() => {
    wakeModeRef.current = false;
    autoRestartRef.current = false;
    pausedForHiddenRef.current = false;
    noSpeechRetriesRef.current = 0;
    wakeRestartAttemptsRef.current = 0;
    clearRestartTimer();
    teardownRecognition(true);
    stopMeter();
    setIsListening(false);
    setIsWakeListening(false);
    setInterimText('');
  }, [clearRestartTimer, stopMeter, teardownRecognition]);

  const stopListening = useCallback(() => {
    clearWakeArm();
    pauseListeningForSpeech();
  }, [clearWakeArm, pauseListeningForSpeech]);

  const startListening = useCallback(
    (wakeMode = false, retryOnSilence = false) => {
      const Ctor = getSpeechCtor();
      if (!Ctor) {
        setVoiceError(
          'Voice recognition is not supported in this browser. Chrome on Android works best.'
        );
        return;
      }
      setVoiceError(null);
      clearRestartTimer();
      pausedForHiddenRef.current = false;
      if (recognitionRef.current) {
        teardownRecognition(true);
        stopMeter();
      }
      if (!wakeMode) {
        clearWakeArm();
      }
      wakeModeRef.current = wakeMode;
      autoRestartRef.current = retryOnSilence;
      noSpeechRetriesRef.current = 0;
      wakeRestartAttemptsRef.current = 0;

      const launchSession = () => {
        if (!wakeModeRef.current && !autoRestartRef.current && recognitionRef.current !== null) {
          return;
        }
        const activeCtor = getSpeechCtor();
        if (!activeCtor) {
          wakeModeRef.current = false;
          autoRestartRef.current = false;
          setIsListening(false);
          setIsWakeListening(false);
          setVoiceError('Voice recognition is not supported in this browser.');
          return;
        }

        const rec = new activeCtor();
        // Keep continuous mode for wake word listening so phrases keep streaming across pauses
        rec.continuous = wakeModeRef.current;
        rec.interimResults = true;
        rec.maxAlternatives = 3;
        rec.lang = getLangCode(languageRef.current);
        let sawFatalError = false;

        rec.onresult = (event) => {
          wakeRestartAttemptsRef.current = 0;
          let interim = '';
          let finalChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            let picked = res[0]?.transcript ?? '';
            if (res.isFinal && res.length > 1) {
              for (let a = 1; a < Math.min(3, res.length); a++) {
                const alt = res[a]?.transcript ?? '';
                if (!alt) continue;
                if (
                  wakeModeRef.current &&
                  (extractWakeWordCommand(alt, wakeWordRef.current).matched ||
                    isGoodbyePhrase(alt, wakeWordRef.current)) &&
                  !extractWakeWordCommand(picked, wakeWordRef.current).matched &&
                  !isGoodbyePhrase(picked, wakeWordRef.current)
                ) {
                  picked = alt;
                  break;
                }
              }
            }
            if (res.isFinal) {
              finalChunk += picked + ' ';
            } else {
              interim += picked;
            }
          }
          if (interim.trim()) {
            noSpeechRetriesRef.current = 0;
            setInterimText(interim.trim());
          }

          const finalized = finalChunk.trim();
          if (!finalized) return;

          noSpeechRetriesRef.current = 0;
          setInterimText('');

          if (wakeModeRef.current) {
            // Check goodbye phrases FIRST so "good bye ultron" stops wake mode instead of arming it
            if (isGoodbyePhrase(finalized, wakeWordRef.current)) {
              clearWakeArm();
              clearRestartTimer();
              wakeModeRef.current = false;
              autoRestartRef.current = false;
              teardownRecognition(false);
              stopMeter();
              setIsListening(false);
              setIsWakeListening(false);
              onFinalRef.current(finalized);
              return;
            }

            const parsed = extractWakeWordCommand(finalized, wakeWordRef.current);
            const isArmed = wakeArmedRef.current;

            if (parsed.matched) {
              const command = parsed.command;
              armWakeWindow();
              if (!command) {
                onWakeDetectedRef.current?.();
                return;
              }
              const norm = command.toLowerCase();
              const now = Date.now();
              if (
                lastWakeCommandRef.current.text === norm &&
                now - lastWakeCommandRef.current.at < WAKE_DEDUPE_MS
              ) {
                return;
              }
              lastWakeCommandRef.current = { text: norm, at: now };
              finalizeToneBuffer();
              onFinalRef.current(command);
              return;
            }

            if (isArmed) {
              const norm = finalized.toLowerCase();
              const now = Date.now();
              if (
                lastWakeCommandRef.current.text === norm &&
                now - lastWakeCommandRef.current.at < WAKE_DEDUPE_MS
              ) {
                return;
              }
              lastWakeCommandRef.current = { text: norm, at: now };
              finalizeToneBuffer();
              onFinalRef.current(finalized);
            }
          } else {
            // Pause mic cleanly while Ultron thinks and speaks to avoid echo feedback
            finalizeToneBuffer();
            teardownRecognition(false);
            autoRestartRef.current = false;
            stopMeter();
            setIsListening(false);
            setIsWakeListening(false);
            onFinalRef.current(finalized);
          }
        };

        rec.onerror = (ev) => {
          const code = ev.error ?? 'unknown';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            sawFatalError = true;
            wakeModeRef.current = false;
            autoRestartRef.current = false;
            clearRestartTimer();
            clearWakeArm();
            setVoiceError('Microphone permission was denied. Allow mic access in browser settings.');
          } else if (code === 'audio-capture') {
            sawFatalError = true;
            wakeModeRef.current = false;
            autoRestartRef.current = false;
            clearRestartTimer();
            clearWakeArm();
            setVoiceError('No microphone detected or mic is busy in another app.');
          } else if (code === 'language-not-supported') {
            sawFatalError = true;
            wakeModeRef.current = false;
            autoRestartRef.current = false;
            clearRestartTimer();
            clearWakeArm();
            setVoiceError('Selected speech language is not supported by this browser.');
          } else if (code === 'network') {
            if (wakeModeRef.current) {
              // Transient speech-recognition network hiccups should retry in wake mode instead of shutting off.
              wakeRestartAttemptsRef.current = Math.min(12, wakeRestartAttemptsRef.current + 1);
              return;
            }
            sawFatalError = true;
            autoRestartRef.current = false;
            clearRestartTimer();
            clearWakeArm();
            setVoiceError('Speech recognition network error. Check connection and retry.');
          } else if (code === 'no-speech') {
            if (wakeModeRef.current) {
              return;
            }
            if (autoRestartRef.current && noSpeechRetriesRef.current < 3) {
              noSpeechRetriesRef.current += 1;
              return;
            }
            autoRestartRef.current = false;
            setVoiceError('No speech detected. Tap the orb or Voice chat to continue.');
          } else if (code !== 'aborted') {
            if (!wakeModeRef.current) {
              autoRestartRef.current = false;
              setVoiceError('Voice input paused. Tap the core to retry.');
            }
          }

          if (sawFatalError || (!wakeModeRef.current && !autoRestartRef.current)) {
            stopMeter();
            setIsListening(false);
            setIsWakeListening(false);
          }
        };

        rec.onend = () => {
          if (recognitionRef.current !== rec) return;
          recognitionRef.current = null;

          if (sawFatalError) {
            stopMeter();
            setIsListening(false);
            setIsWakeListening(false);
            setInterimText('');
            return;
          }

          if (typeof document !== 'undefined' && document.hidden) {
            pausedForHiddenRef.current = wakeModeRef.current;
            stopMeter();
            setIsListening(false);
            setIsWakeListening(false);
            setInterimText('');
            return;
          }

          if (wakeModeRef.current || autoRestartRef.current) {
            const ranMs = Date.now() - lastRecStartAtRef.current;
            if (ranMs < 1200) {
              wakeRestartAttemptsRef.current = Math.min(12, wakeRestartAttemptsRef.current + 1);
            } else {
              wakeRestartAttemptsRef.current = 0;
            }
            if (!wakeModeRef.current && wakeRestartAttemptsRef.current > 8) {
              autoRestartRef.current = false;
              stopMeter();
              setIsListening(false);
              setIsWakeListening(false);
              setInterimText('');
              setVoiceError('Voice mic paused after repeated restarts. Tap the core to retry.');
              return;
            }
            const delayMs = Math.min(
              WAKE_MAX_RETRY_DELAY_MS,
              260 + wakeRestartAttemptsRef.current * 280
            );
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              restartTimerRef.current = null;
              if (!wakeModeRef.current && !autoRestartRef.current) return;
              launchSession();
            }, delayMs);
            return;
          }

          stopMeter();
          setIsListening(false);
          setIsWakeListening(false);
          setInterimText('');
        };

        try {
          recognitionRef.current = rec;
          lastRecStartAtRef.current = Date.now();
          rec.start();
          setIsListening(true);
          setIsWakeListening(wakeModeRef.current);
          if (!streamRef.current && meterPulseTimerRef.current === null) {
            void startMeter();
          }
        } catch {
          recognitionRef.current = null;
          if (wakeModeRef.current) {
            wakeRestartAttemptsRef.current = Math.min(12, wakeRestartAttemptsRef.current + 1);
            const retryDelay = Math.min(
              WAKE_MAX_RETRY_DELAY_MS,
              450 + wakeRestartAttemptsRef.current * 250
            );
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              restartTimerRef.current = null;
              if (wakeModeRef.current) launchSession();
            }, retryDelay);
            return;
          }
          setVoiceError('Could not start microphone listening. Tap the core or allow mic permission.');
          stopListening();
        }
      };

      launchSession();
    },
    [armWakeWindow, clearRestartTimer, clearWakeArm, finalizeToneBuffer, startMeter, stopListening, stopMeter, teardownRecognition]
  );

  const stopSpeaking = useCallback(() => {
    speakSessionRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.onplay = null;
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current.removeAttribute('src');
      audioElRef.current.load();
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsSynthLoading(false);
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (
      text: string,
      override?: {
        engine?: VoiceEngine;
        voice?: UltronVoiceName;
        fx?: number;
        forceRetryNeural?: boolean;
        speechText?: string;
      }
    ) => {
      const clean = cleanTextForSpeech(override?.speechText?.trim() || text);
      if (!clean) {
        onSpeakEndRef.current?.();
        return;
      }

      // Release mic/audio-focus BEFORE playback without dropping the persistent wake-word latch
      pauseListeningForSpeech();
      stopSpeaking();
      const sessionId = speakSessionRef.current;
      setVoiceError(null);

      // Manual neural retry clears backoff immediately
      let currentStatus = voiceStatusRef.current;
      if (override?.forceRetryNeural) {
        currentStatus = clearFallbackCooldown(currentStatus);
        commitVoiceStatus(currentStatus);
      }

      // Strictly Ultron-only voice: never fall back to any browser or system voice
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (!isOnline) {
        setIsSynthLoading(false);
        setIsSpeaking(false);
        setVoiceError('Ultron voice requires an internet connection — showing text reply.');
        onSpeakEndRef.current?.();
        return;
      }

      if (!shouldAttemptNeural(currentStatus, Date.now(), isOnline)) {
        setIsSynthLoading(false);
        setIsSpeaking(false);
        setVoiceError(currentStatus.lastReason || 'Ultron voice is temporarily unavailable — showing text reply.');
        onSpeakEndRef.current?.();
        return;
      }

      // Fast-start chunking: keep the first sentence small so audio starts speaking quickly
      // while the remainder prefetches in parallel.
      const fineChunks = splitSpeechChunks(clean, 110);
      const chunks: string[] = [];
      if (fineChunks.length > 1) {
        chunks.push(fineChunks[0]);
        const rest = fineChunks.slice(1).join(' ');
        chunks.push(...splitSpeechChunks(rest, 950));
      } else {
        chunks.push(...splitSpeechChunks(clean, 950));
      }
      if (chunks.length === 0) {
        onSpeakEndRef.current?.();
        return;
      }

      const ac = new AbortController();
      ttsAbortRef.current = ac;
      setIsSynthLoading(true);

      const fxVal = override?.fx ?? ultronFx;

      const fetchChunkBlob = async (
        chunkText: string,
        attempt = 0
      ): Promise<{ blob: Blob; modelUsed: string }> => {
        const res = await fetch('/api/ultron/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ac.signal,
          body: JSON.stringify({
            text: chunkText,
            voice: 'Charon',
            fxAmount: fxVal,
            language: languageRef.current,
            provider: voiceProvider,
            elevenLabsVoiceId,
            elevenLabsModel,
          }),
        });
        if (!res.ok) {
          let errMsg = `Ultron voice unavailable (HTTP ${res.status}).`;
          let errCode = '';
          let retryAfterSec = 0;
          try {
            const payload = (await res.json()) as {
              error?: string;
              code?: string;
              retryAfterSec?: number;
            };
            if (payload.error) errMsg = payload.error;
            if (payload.code) errCode = payload.code;
            if (typeof payload.retryAfterSec === 'number' && Number.isFinite(payload.retryAfterSec)) {
              retryAfterSec = payload.retryAfterSec;
            }
          } catch {
            // ignore non-JSON error body
          }
          if (!retryAfterSec) {
            const hdr = Number(res.headers.get('Retry-After'));
            if (Number.isFinite(hdr) && hdr > 0) retryAfterSec = hdr;
          }
          // Retry once for transient upstream errors (never retry quota/missing-key errors)
          if (attempt === 0 && (res.status === 502 || res.status === 504)) {
            await new Promise((r) => window.setTimeout(r, 450));
            if (ac.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            return fetchChunkBlob(chunkText, 1);
          }
          const err = new Error(errMsg) as Error & {
            status?: number;
            code?: string;
            retryAfterSec?: number;
          };
          err.status = res.status;
          err.code = errCode;
          err.retryAfterSec = retryAfterSec;
          throw err;
        }
        const modelUsed =
          res.headers.get('X-Ultron-Voice-Model') ||
          (res.ok ? TTS_PRIMARY_MODEL : '');
        const blob = await res.blob();
        return { blob, modelUsed };
      };

      const playBlob = (blob: Blob): Promise<void> =>
        new Promise((resolve, reject) => {
          if (ac.signal.aborted || speakSessionRef.current !== sessionId) {
            resolve();
            return;
          }
          const url = URL.createObjectURL(blob);
          if (audioUrlRef.current) {
            URL.revokeObjectURL(audioUrlRef.current);
          }
          audioUrlRef.current = url;
          const audio = ensureAudioElement();
          audio.muted = false;
          audio.preload = 'auto';
          audio.src = url;
          // Avoid glitchy mobile resampling when speed is near 1.0x
          const clampedRate = Math.max(0.8, Math.min(1.35, rate));
          if (Math.abs(clampedRate - 1) > 0.08) {
            audio.playbackRate = clampedRate;
            if ('preservesPitch' in audio) {
              audio.preservesPitch = true;
            }
          } else {
            audio.playbackRate = 1;
          }

          const cleanup = () => {
            audio.onplay = null;
            audio.onended = null;
            audio.onerror = null;
            if (audioUrlRef.current === url) {
              URL.revokeObjectURL(url);
              audioUrlRef.current = null;
            }
          };

          audio.onplay = () => {
            if (speakSessionRef.current !== sessionId) return;
            setIsSynthLoading(false);
            setIsSpeaking(true);
          };
          audio.onended = () => {
            cleanup();
            resolve();
          };
          audio.onerror = () => {
            cleanup();
            reject(new Error('Audio element playback failed'));
          };

          audio.play().catch((err) => {
            cleanup();
            reject(err);
          });
        });

      void (async () => {
        try {
          // Prefetch next chunk while current chunk is playing for gapless sentence transitions
          let nextPromise: Promise<{ blob: Blob; modelUsed: string }> | null =
            fetchChunkBlob(chunks[0]);

          for (let i = 0; i < chunks.length; i++) {
            if (ac.signal.aborted || speakSessionRef.current !== sessionId) return;
            const { blob: currentBlob, modelUsed } = await (nextPromise ??
              fetchChunkBlob(chunks[i]));
            if (i === 0) {
              const resolvedModel = modelUsed.startsWith('elevenlabs:')
                ? modelUsed
                : modelUsed === TTS_FALLBACK_MODEL
                ? TTS_FALLBACK_MODEL
                : TTS_PRIMARY_MODEL;
              commitVoiceStatus(recordNeuralSuccess(voiceStatusRef.current, resolvedModel));
              void refreshServerTtsStatus();
            }
            nextPromise = i + 1 < chunks.length ? fetchChunkBlob(chunks[i + 1]) : null;
            await playBlob(currentBlob);
          }

          if (speakSessionRef.current === sessionId) {
            setIsSynthLoading(false);
            setIsSpeaking(false);
            onSpeakEndRef.current?.();
          }
        } catch (err) {
          if (ac.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
            return;
          }
          if (speakSessionRef.current !== sessionId) return;

          const isAutoplayBlocked =
            err instanceof Error &&
            (err.name === 'NotAllowedError' || /user didn't interact|autoplay/i.test(err.message));

          if (isAutoplayBlocked) {
            setIsSynthLoading(false);
            setIsSpeaking(false);
            setVoiceError('Tap the speaker icon to play Ultron’s voice reply.');
            onSpeakEndRef.current?.();
            return;
          }

          // No backup voice — record cooldown and stay text-only until Ultron voice recovers
          const typedErr = err as Error & { status?: number; code?: string; retryAfterSec?: number };
          const updated = recordNeuralFailure(voiceStatusRef.current, {
            status: typedErr.status,
            code: typedErr.code,
            reason: typedErr.message,
            retryAfterSec: typedErr.retryAfterSec,
          });
          commitVoiceStatus(updated);
          void refreshServerTtsStatus();

          setIsSynthLoading(false);
          setIsSpeaking(false);
          setVoiceError(
            typedErr.status === 429 || typedErr.code === 'TTS_RATE_LIMIT'
              ? 'Ultron voice quota reached — showing text reply.'
              : 'Ultron voice temporarily unavailable — showing text reply.'
          );
          onSpeakEndRef.current?.();
        }
      })();
    },
    [
      commitVoiceStatus,
      elevenLabsModel,
      elevenLabsVoiceId,
      ensureAudioElement,
      pauseListeningForSpeech,
      rate,
      refreshServerTtsStatus,
      stopSpeaking,
      ultronFx,
      voiceProvider,
    ]
  );

  // Immediately release mic & audio focus when tab/app goes to background so background audio/games are never blocked
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const releaseForBackground = () => {
      if (recognitionRef.current || streamRef.current || restartTimerRef.current !== null || meterPulseTimerRef.current !== null) {
        if (wakeModeRef.current) {
          pausedForHiddenRef.current = true;
        }
        clearRestartTimer();
        teardownRecognition(true);
        stopMeter();
        setIsListening(false);
        setIsWakeListening(false);
        setInterimText('');
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        releaseForBackground();
      } else if (pausedForHiddenRef.current && wakeModeRef.current && !recognitionRef.current) {
        pausedForHiddenRef.current = false;
        startListening(true, false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', releaseForBackground);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', releaseForBackground);
    };
  }, [clearRestartTimer, startListening, stopMeter, teardownRecognition]);

  // Fetch initial secret-free Ultron TTS status
  useEffect(() => {
    void refreshServerTtsStatus();
  }, [refreshServerTtsStatus]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    supported,
    isListening,
    isWakeListening,
    isWakeArmed,
    isSpeaking,
    isSynthLoading,
    interimText,
    voiceError,
    audioLevel,
    voiceStatus,
    serverTtsStatus,
    setVoiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    unlockAudio,
    refreshServerTtsStatus,
    retryNeuralVoice,
    consumeLastVoiceTone,
  };
}
