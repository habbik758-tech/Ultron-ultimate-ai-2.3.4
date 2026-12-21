export const TTS_PRIMARY_MODEL = 'gemini-3.8-flash-lite-tts';
export const TTS_FALLBACK_MODEL = 'gemini-3.8-flash-tts';

export type VoiceProviderId =
  | 'elevenlabs'
  | 'neural_primary'
  | 'neural_fallback'
  | 'unavailable';

export interface VoiceFallbackStatus {
  activeProvider: VoiceProviderId;
  activeModel: string;
  neuralBlockedUntil: number;
  consecutiveFailures: number;
  nextRetryAt: number;
  lastErrorCode: string;
  lastReason: string;
  lastSuccessAt: number;
  lastSwitchAt: number;
}

export interface TtsModelStatus {
  model: string;
  available: boolean;
  cooldownSec: number;
  failCount: number;
  lastErrorCode: string;
}

export interface ElevenLabsServerStatus {
  configured: boolean;
  available: boolean;
  cooldownSec: number;
  model: string;
  defaultVoiceId: string;
  failCount: number;
  lastErrorCode: string;
}

export interface ElevenLabsVoiceOption {
  id: string;
  name: string;
  category: string;
  accent?: string;
  gender?: string;
  description?: string;
}

export interface TtsServerStatus {
  hasApiKey: boolean;
  provider: 'elevenlabs' | 'neural_primary' | 'neural_fallback' | 'cooldown' | 'missing_key';
  primary: TtsModelStatus;
  fallback: TtsModelStatus;
  elevenlabs?: ElevenLabsServerStatus;
  retryAfterSec: number;
  cacheSize: number;
}

export interface BackoffOptions {
  baseMs?: number;
  maxMs?: number;
  retryAfterSec?: number;
}

const DEFAULT_BASE_BACKOFF_MS = 15_000;
const DEFAULT_MAX_BACKOFF_MS = 1_800_000; // 30 minutes max before re-probing Ultron TTS

export function createInitialFallbackState(): VoiceFallbackStatus {
  return {
    activeProvider: 'neural_primary',
    activeModel: TTS_PRIMARY_MODEL,
    neuralBlockedUntil: 0,
    consecutiveFailures: 0,
    nextRetryAt: 0,
    lastErrorCode: '',
    lastReason: '',
    lastSuccessAt: 0,
    lastSwitchAt: 0,
  };
}

/**
 * Deterministic exponential backoff with hard upper cap so retries never spin
 * in infinite loops or hammer a rate-limited Ultron TTS endpoint.
 */
export function computeBackoffMs(attempt: number, options: BackoffOptions = {}): number {
  const baseMs = options.baseMs ?? DEFAULT_BASE_BACKOFF_MS;
  const maxMs = options.maxMs ?? DEFAULT_MAX_BACKOFF_MS;
  const safeAttempt = Math.max(1, Math.min(10, Math.floor(attempt)));
  const expMs = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
  const retryMs =
    typeof options.retryAfterSec === 'number' &&
    Number.isFinite(options.retryAfterSec) &&
    options.retryAfterSec > 0
      ? options.retryAfterSec * 1000
      : 0;
  return Math.min(maxMs, Math.max(expMs, retryMs));
}

export function shouldAttemptNeural(
  state: VoiceFallbackStatus,
  now = Date.now(),
  isOnline = true
): boolean {
  if (!isOnline) return false;
  return now >= state.neuralBlockedUntil && now >= state.nextRetryAt;
}

export function recordNeuralSuccess(
  state: VoiceFallbackStatus,
  modelUsed = TTS_PRIMARY_MODEL,
  now = Date.now()
): VoiceFallbackStatus {
  const provider: VoiceProviderId = modelUsed.startsWith('elevenlabs:')
    ? 'elevenlabs'
    : modelUsed === TTS_FALLBACK_MODEL
    ? 'neural_fallback'
    : 'neural_primary';
  const changed = state.activeProvider !== provider;
  return {
    ...state,
    activeProvider: provider,
    activeModel: modelUsed || TTS_PRIMARY_MODEL,
    neuralBlockedUntil: 0,
    consecutiveFailures: 0,
    nextRetryAt: 0,
    lastErrorCode: '',
    lastReason: '',
    lastSuccessAt: now,
    lastSwitchAt: changed ? now : state.lastSwitchAt,
  };
}

export function recordNeuralFailure(
  state: VoiceFallbackStatus,
  info: { code?: string; reason?: string; retryAfterSec?: number; status?: number },
  now = Date.now()
): VoiceFallbackStatus {
  const nextFailures = state.consecutiveFailures + 1;
  const isMissingKey = info.status === 503 || info.code === 'MISSING_KEY';
  const isQuota = info.status === 429 || info.code === 'TTS_RATE_LIMIT';
  const waitMs = computeBackoffMs(nextFailures, {
    baseMs: isMissingKey ? 120_000 : isQuota ? 30_000 : 15_000,
    maxMs: DEFAULT_MAX_BACKOFF_MS,
    retryAfterSec: info.retryAfterSec,
  });
  const blockedUntil = now + waitMs;
  return {
    ...state,
    activeProvider: 'unavailable',
    activeModel: 'none',
    neuralBlockedUntil: blockedUntil,
    consecutiveFailures: nextFailures,
    nextRetryAt: blockedUntil,
    lastErrorCode: info.code || (info.status ? `HTTP_${info.status}` : 'TTS_ERROR'),
    lastReason:
      info.reason ||
      (isQuota
        ? 'Ultron voice quota reached.'
        : isMissingKey
        ? 'Ultron voice key is not configured.'
        : 'Ultron voice temporarily unavailable.'),
    lastSwitchAt: now,
  };
}

export function clearFallbackCooldown(state: VoiceFallbackStatus): VoiceFallbackStatus {
  return {
    ...state,
    activeProvider: 'neural_primary',
    activeModel: TTS_PRIMARY_MODEL,
    neuralBlockedUntil: 0,
    nextRetryAt: 0,
    consecutiveFailures: 0,
    lastErrorCode: '',
    lastReason: '',
  };
}

export function describeVoiceProvider(provider: VoiceProviderId): string {
  switch (provider) {
    case 'elevenlabs':
      return 'ElevenLabs Neural Voice';
    case 'neural_primary':
      return 'Ultron Voice (Charon · flash-lite-tts)';
    case 'neural_fallback':
      return 'Ultron Voice (Charon · flash-tts)';
    default:
      return 'Text only (Ultron voice unavailable)';
  }
}

export function isAndroidUserAgent(ua = ''): boolean {
  return /android/i.test(ua);
}

export function formatCooldownLabel(targetTimestamp: number, now = Date.now()): string {
  const remainingSec = Math.max(0, Math.ceil((targetTimestamp - now) / 1000));
  if (remainingSec <= 0) return 'Ready to retry';
  if (remainingSec < 60) return `Retry in ${remainingSec}s`;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return secs > 0 ? `Retry in ${mins}m ${secs}s` : `Retry in ${mins}m`;
}
