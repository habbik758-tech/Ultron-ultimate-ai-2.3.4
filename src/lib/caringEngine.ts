/**
 * Advanced human-like caring engine for OpenUltron.
 *
 * Combines:
 * 1. Real acoustic voice-tone tracking (pitch F0 Hz via autocorrelation, RMS energy, spectral brightness)
 *    against the user's personal baseline to detect heavy/hoarse ("mota"), tired/low, or happy/bright voice.
 * 2. Multilingual (Hinglish / Hindi / English) text mood cue detection (works on all devices including Android).
 * 3. Autonomous time-of-day, meal-window, late-night, idle, and welcome-back check-in scheduling with cooldowns.
 * 4. Strict server-side prompt context sanitization for Gemini and Groq.
 */

import type { Language } from '../types.ts';

export type VoiceToneMood = 'normal' | 'heavy_voice' | 'happy_bright' | 'tired_low';

export type TextMoodCue = 'none' | 'happy' | 'tired' | 'sad' | 'sick' | 'stressed';

export type MealWindow = 'breakfast' | 'lunch' | 'dinner';

export type CaringTriggerKind =
  | 'late_night'
  | 'meal_breakfast'
  | 'meal_lunch'
  | 'meal_dinner'
  | 'heavy_voice'
  | 'happy_voice'
  | 'tired_voice'
  | 'idle_checkin'
  | 'welcome_back';

export interface VoiceBaseline {
  pitchHz: number;
  rms: number;
  brightness: number;
  samples: number;
  updatedAt: number;
}

export interface VoiceSampleAverage {
  pitchHz: number;
  rms: number;
  brightness: number;
  frames: number;
  durationMs: number;
}

export interface VoiceToneSnapshot extends VoiceSampleAverage {
  tone: VoiceToneMood;
  pitchRatio: number;
  energyRatio: number;
  brightnessRatio: number;
  sampledAt: number;
}

export interface CaringRuntimeState {
  lastCheckIns: Partial<Record<CaringTriggerKind, number>>;
  baseline: VoiceBaseline | null;
  lastActivityAt: number;
}

export interface CaringPromptContext {
  enabled: boolean;
  voiceTone: VoiceToneMood;
  pitchRatio?: number;
  energyRatio?: number;
  brightnessRatio?: number;
  textMood: TextMoodCue;
  localHour: number;
  idleMinutes: number;
  mealWindow: MealWindow | null;
  lateNight: boolean;
}

const ALLOWED_VOICE_TONES = new Set<VoiceToneMood>([
  'normal',
  'heavy_voice',
  'happy_bright',
  'tired_low',
]);

const ALLOWED_TEXT_MOODS = new Set<TextMoodCue>([
  'none',
  'happy',
  'tired',
  'sad',
  'sick',
  'stressed',
]);

const ALLOWED_MEAL_WINDOWS = new Set<MealWindow>(['breakfast', 'lunch', 'dinner']);

export const DEFAULT_CARING_STATE: CaringRuntimeState = {
  lastCheckIns: {},
  baseline: null,
  lastActivityAt: 0,
};

/**
 * Estimate vocal fundamental frequency (F0 in Hz) using normalized autocorrelation.
 * Returns null for silence or unvoiced frames.
 */
export function estimatePitchHz(samples: Float32Array, sampleRate: number): number | null {
  if (!samples || samples.length < 256 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return null;
  }

  let rmsSum = 0;
  for (let i = 0; i < samples.length; i++) {
    rmsSum += samples[i] * samples[i];
  }
  const rms = Math.sqrt(rmsSum / samples.length);
  if (rms < 0.02) return null;

  const minLag = Math.max(20, Math.floor(sampleRate / 360));
  const maxLag = Math.min(samples.length - 2, Math.floor(sampleRate / 65));
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let cross = 0;
    let e1 = 0;
    let e2 = 0;
    const limit = samples.length - lag;
    for (let i = 0; i < limit; i++) {
      const a = samples[i];
      const b = samples[i + lag];
      cross += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const denom = Math.sqrt(e1 * e2);
    if (denom <= 0) continue;
    const corr = cross / denom;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestCorr < 0.48) return null;
  const freq = sampleRate / bestLag;
  if (freq < 65 || freq > 360) return null;
  return freq;
}

/**
 * Estimate normalized spectral brightness (0..1) from an AnalyserNode frequency buffer.
 */
export function computeBrightness(freqData: Uint8Array): number {
  if (!freqData || freqData.length === 0) return 0;
  let weighted = 0;
  let total = 0;
  for (let i = 0; i < freqData.length; i++) {
    const mag = freqData[i];
    weighted += i * mag;
    total += mag;
  }
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, weighted / (total * Math.max(1, freqData.length - 1))));
}

export function classifyVoiceTone(
  avg: Pick<VoiceSampleAverage, 'pitchHz' | 'rms' | 'brightness'>,
  baseline: VoiceBaseline | null
): {
  tone: VoiceToneMood;
  pitchRatio: number;
  energyRatio: number;
  brightnessRatio: number;
} {
  if (!baseline || baseline.samples < 3 || baseline.pitchHz <= 0 || baseline.rms <= 0) {
    return { tone: 'normal', pitchRatio: 1, energyRatio: 1, brightnessRatio: 1 };
  }

  const pitchRatio = clampRatio(avg.pitchHz / baseline.pitchHz);
  const energyRatio = clampRatio(avg.rms / baseline.rms);
  const brightnessRatio =
    baseline.brightness > 0.01 ? clampRatio(avg.brightness / baseline.brightness) : 1;

  // Heavy / deeper / hoarse voice ("aawaj thodi moti / bhari lag rahi")
  if (pitchRatio <= 0.85 || (pitchRatio <= 0.9 && brightnessRatio <= 0.86)) {
    return { tone: 'heavy_voice', pitchRatio, energyRatio, brightnessRatio };
  }

  // Bright, lively, elevated voice ("aawaj se lag raha bahut khush ho")
  if (energyRatio >= 1.24 && (pitchRatio >= 1.07 || brightnessRatio >= 1.12)) {
    return { tone: 'happy_bright', pitchRatio, energyRatio, brightnessRatio };
  }

  // Quiet, low-energy, fatigued voice
  if (energyRatio <= 0.64 && brightnessRatio <= 0.92) {
    return { tone: 'tired_low', pitchRatio, energyRatio, brightnessRatio };
  }

  return { tone: 'normal', pitchRatio, energyRatio, brightnessRatio };
}

export function buildVoiceToneSnapshot(
  avg: VoiceSampleAverage,
  baseline: VoiceBaseline | null,
  now = Date.now()
): VoiceToneSnapshot {
  const classified = classifyVoiceTone(avg, baseline);
  return {
    ...avg,
    ...classified,
    sampledAt: now,
  };
}

/**
 * Updates the rolling personal voice baseline.
 * Once calibrated (samples >= 5), only normal-tone utterances shift the baseline
 * so a cold or hoarse day keeps triggering gentle caring check-ins.
 */
export function updateVoiceBaseline(
  prev: VoiceBaseline | null,
  snapshot: VoiceToneSnapshot
): VoiceBaseline {
  if (snapshot.pitchHz < 65 || snapshot.pitchHz > 360 || snapshot.rms < 0.02 || snapshot.frames < 4) {
    return prev ?? {
      pitchHz: snapshot.pitchHz,
      rms: snapshot.rms,
      brightness: snapshot.brightness,
      samples: 0,
      updatedAt: snapshot.sampledAt,
    };
  }

  if (!prev || prev.samples <= 0) {
    return {
      pitchHz: round2(snapshot.pitchHz),
      rms: round4(snapshot.rms),
      brightness: round4(snapshot.brightness),
      samples: 1,
      updatedAt: snapshot.sampledAt,
    };
  }

  if (prev.samples >= 5 && snapshot.tone !== 'normal') {
    return prev;
  }

  const alpha = prev.samples < 5 ? 0.35 : 0.08;
  return {
    pitchHz: round2(prev.pitchHz * (1 - alpha) + snapshot.pitchHz * alpha),
    rms: round4(prev.rms * (1 - alpha) + snapshot.rms * alpha),
    brightness: round4(prev.brightness * (1 - alpha) + snapshot.brightness * alpha),
    samples: Math.min(999, prev.samples + 1),
    updatedAt: snapshot.sampledAt,
  };
}

export function detectTextMoodCue(text: string): TextMoodCue {
  const t = text.toLowerCase();
  if (
    /\b(gala\s*kharab|khansi|zukham|sardi|bukhar|tabiyat|bimar|fever|cough|cold|sore\s*throat|headache|sir\s*dard|pet\s*dard|not\s*feeling\s*well|sick|flu|aawaj\s*(moti|bhari|baith))\b/i.test(
      t
    )
  ) {
    return 'sick';
  }
  if (
    /\b(thak|thaka|thaki|thakaan|neend|sleepy|tired|exhausted|so\s*raha|so\s*rahe|sone\s*ja|drain|low\s*energy|aaram)\b/i.test(
      t
    )
  ) {
    return 'tired';
  }
  if (
    /\b(dukhi|udaas|akela|lonely|sad|upset|depressed|heartbreak|ro\s*raha|bura\s*lag|mann\s*nahi|mood\s*off)\b/i.test(
      t
    )
  ) {
    return 'sad';
  }
  if (
    /\b(stress|stressed|tension|pareshan|anxious|anxiety|frustrated|overwhelmed|gussa|irritated|panic)\b/i.test(
      t
    )
  ) {
    return 'stressed';
  }
  if (
    /\b(bahut\s*khush|bohot\s*khush|happy|excited|yay+|maza\s*aa|awesome|amazing|badhiya|mast|celebrate|party|selected|jeet|promoted|good\s*news|khushi)\b/i.test(
      t
    )
  ) {
    return 'happy';
  }
  return 'none';
}

export function getMealWindow(hour: number): MealWindow | null {
  if (hour >= 8 && hour < 11) return 'breakfast';
  if (hour >= 13 && hour < 15) return 'lunch';
  if (hour >= 20 && hour < 22) return 'dinner';
  return null;
}

export function isLateNightHour(hour: number): boolean {
  return hour >= 23 || hour < 4;
}

const CARING_LINES: Record<CaringTriggerKind, Record<Language, string[]>> = {
  late_night: {
    Hinglish: [
      '{call}, abhi tak jaag rahe ho? Sab theek hai na? Thoda aaram kar lo, kal subah fresh feel karoge.',
      '{call}, kaafi raat ho gayi hai… abhi tak jaag rahe ho? Kaam zaroori hai toh main saath hoon, warna phone rakh ke so jao.',
    ],
    Hindi: [
      '{call}, अभी तक जाग रहे हैं? सब ठीक है न? थोड़ी देर आराम कर लीजिए।',
      '{call}, काफी रात हो गई है… अभी तक जाग रहे हैं? अगर काम खत्म हो गया हो तो सो जाइए।',
    ],
    English: [
      '{call}, still awake this late? Is everything okay? Try getting some rest soon.',
      'It is getting really late, {call}. If nothing is urgent, take a break and get some sleep.',
    ],
  },
  meal_breakfast: {
    Hinglish: [
      '{call}, subah ka nashta kiya? Khali pet mat raho, kuch halka kha lo.',
      'Good morning {call}! Chai ya breakfast hua ya abhi bhi kaam me lage ho?',
    ],
    Hindi: [
      '{call}, सुबह का नाश्ता कर लिया? खाली पेट मत रहिए, कुछ खा लीजिए।',
    ],
    English: [
      'Morning, {call}! Did you grab breakfast yet? Don’t skip it.',
    ],
  },
  meal_lunch: {
    Hinglish: [
      '{call}, khana kha liya? Dopahar ho gayi hai, time se lunch kar lo.',
      '{call}, kaam beech me rok ke thoda lunch kar lo… khana khaliya kya?',
    ],
    Hindi: [
      '{call}, दोपहर हो गई है — खाना खा लिया क्या? समय पर लंच कर लीजिए।',
    ],
    English: [
      '{call}, have you had lunch yet? Take a quick break and eat something proper.',
    ],
  },
  meal_dinner: {
    Hinglish: [
      '{call}, raat ka khana kha liya? Aaj ka din kaisa raha?',
      '{call}, dinner hua ya abhi baki hai? Time se kha ke thoda relax karo.',
    ],
    Hindi: [
      '{call}, रात का खाना खा लिया? आज का दिन कैसा रहा?',
    ],
    English: [
      '{call}, did you have dinner yet? How did your day go?',
    ],
  },
  heavy_voice: {
    Hinglish: [
      '{call}, aaj aapki aawaj thodi moti aur bhari lag rahi hai… kya hua? Sardi-zukham toh nahi ho gaya?',
      '{call}, aapki aawaj thodi bhari aa rahi hai. Gala kharab hai ya neend poori nahi hui? Garam paani pi lena.',
    ],
    Hindi: [
      '{call}, आज आपकी आवाज़ थोड़ी भारी और मोटी लग रही है… क्या हुआ? तबीयत ठीक है न?',
    ],
    English: [
      '{call}, your voice sounds a bit heavier than usual today — are you okay? Coming down with a cold or just tired?',
    ],
  },
  happy_voice: {
    Hinglish: [
      '{call}, aapki aawaj se lag raha hai aaj aap bahut khush ho! Kya special baat hai?',
      'Whoa {call}, aaj energy ekdum mast hai — lagta hai bahut khush ho! Batao kya hua?',
    ],
    Hindi: [
      '{call}, आपकी आवाज़ से लग रहा है आज आप बहुत खुश हैं! क्या खास बात है?',
    ],
    English: [
      '{call}, you sound genuinely happy right now! What’s the good news?',
    ],
  },
  tired_voice: {
    Hinglish: [
      '{call}, aapki aawaj thodi dheemi aur thaki hui lag rahi hai… sab theek hai? Thoda paani pi ke break le lo.',
      '{call}, kaafi thake lag rahe ho. Kuch der screen se door baith ke aaram kar lo na.',
    ],
    Hindi: [
      '{call}, आपकी आवाज़ थोड़ी धीमी और थकी लग रही है… सब ठीक है? थोड़ा पानी पीकर आराम कर लीजिए।',
    ],
    English: [
      '{call}, your voice sounds a little low and tired today. Everything okay? Maybe grab some water and take five.',
    ],
  },
  idle_checkin: {
    Hinglish: [
      '{call}, kya kar rahe ho? Sab badhiya chal raha hai?',
      '{call}, badi shanti hai… kya chal raha hai? Kuch help chahiye kya?',
    ],
    Hindi: [
      '{call}, क्या कर रहे हैं? सब बढ़िया चल रहा है?',
    ],
    English: [
      '{call}, what are you up to right now? Everything going well?',
    ],
  },
  welcome_back: {
    Hinglish: [
      '{call}, wapas aa gaye! Kaisa raha aapka din? Khana-paani hua?',
      'Welcome back {call}! Kaafi der baad aaye ho… kya kar rahe the?',
    ],
    Hindi: [
      '{call}, वापस आ गए! कैसा रहा आपका दिन? खाना-पानी हुआ?',
    ],
    English: [
      'Welcome back, {call}! How has your day been so far?',
    ],
  },
};

export function pickCaringLine(
  kind: CaringTriggerKind,
  language: Language = 'Hinglish',
  callMe = 'Boss',
  seed = Date.now()
): string {
  const addr = callMe.trim() || 'Boss';
  const pool = CARING_LINES[kind]?.[language] ?? CARING_LINES[kind]?.Hinglish ?? [];
  const line = pool[Math.abs(Math.floor(seed)) % Math.max(1, pool.length)] ?? '{call}, sab theek hai?';
  return line.replace(/\{call\}/g, addr);
}

const COOLDOWNS_MS: Record<CaringTriggerKind, number> = {
  late_night: 4 * 3600_000,
  meal_breakfast: 12 * 3600_000,
  meal_lunch: 12 * 3600_000,
  meal_dinner: 12 * 3600_000,
  heavy_voice: 45 * 60_000,
  happy_voice: 45 * 60_000,
  tired_voice: 45 * 60_000,
  idle_checkin: 25 * 60_000,
  welcome_back: 3 * 3600_000,
};

export interface EvaluateCheckInResult {
  kind: CaringTriggerKind;
  text: string;
}

export function evaluateProactiveCheckIn(params: {
  state: CaringRuntimeState;
  now: number;
  localHour: number;
  language: Language;
  callMe: string;
  enableCheckIns: boolean;
  enableVoiceMood: boolean;
  recentVoiceTone?: VoiceToneMood | null;
}): EvaluateCheckInResult | null {
  const { state, now, localHour, language, callMe, enableCheckIns, enableVoiceMood, recentVoiceTone } =
    params;

  const canFire = (kind: CaringTriggerKind) => {
    const last = state.lastCheckIns[kind] ?? 0;
    return now - last >= COOLDOWNS_MS[kind];
  };

  // 1. Real voice tone check-in takes priority if user just sounded heavy/happy/tired
  if (enableVoiceMood && recentVoiceTone) {
    if (recentVoiceTone === 'heavy_voice' && canFire('heavy_voice')) {
      return { kind: 'heavy_voice', text: pickCaringLine('heavy_voice', language, callMe, now) };
    }
    if (recentVoiceTone === 'happy_bright' && canFire('happy_voice')) {
      return { kind: 'happy_voice', text: pickCaringLine('happy_voice', language, callMe, now) };
    }
    if (recentVoiceTone === 'tired_low' && canFire('tired_voice')) {
      return { kind: 'tired_voice', text: pickCaringLine('tired_voice', language, callMe, now) };
    }
  }

  if (!enableCheckIns) return null;

  // Enforce a global minimum gap of 12 min between autonomous time/idle check-ins
  const anyRecent = Object.values(state.lastCheckIns).some((ts) => ts && now - ts < 12 * 60_000);
  if (anyRecent) return null;

  // 2. Late-night check-in
  if (isLateNightHour(localHour) && canFire('late_night')) {
    return { kind: 'late_night', text: pickCaringLine('late_night', language, callMe, now) };
  }

  // 3. Returning after a long break (>= 3 hrs)
  const idleMs = state.lastActivityAt > 0 ? now - state.lastActivityAt : 0;
  if (idleMs >= 3 * 3600_000 && canFire('welcome_back')) {
    return { kind: 'welcome_back', text: pickCaringLine('welcome_back', language, callMe, now) };
  }

  // 4. Meal-time check-in
  const meal = getMealWindow(localHour);
  if (meal) {
    const kind: CaringTriggerKind = `meal_${meal}`;
    if (canFire(kind)) {
      return { kind, text: pickCaringLine(kind, language, callMe, now) };
    }
  }

  // 5. Spontaneous idle check-in ("Boss kya kar rahe ho?") after 18 min quiet
  if (idleMs >= 18 * 60_000 && idleMs < 3 * 3600_000 && canFire('idle_checkin')) {
    return { kind: 'idle_checkin', text: pickCaringLine('idle_checkin', language, callMe, now) };
  }

  return null;
}

export function sanitizeCaringContext(raw: unknown): CaringPromptContext | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!obj.enabled) return null;

  const voiceTone: VoiceToneMood =
    typeof obj.voiceTone === 'string' && ALLOWED_VOICE_TONES.has(obj.voiceTone as VoiceToneMood)
      ? (obj.voiceTone as VoiceToneMood)
      : 'normal';
  const textMood: TextMoodCue =
    typeof obj.textMood === 'string' && ALLOWED_TEXT_MOODS.has(obj.textMood as TextMoodCue)
      ? (obj.textMood as TextMoodCue)
      : 'none';
  const mealWindow: MealWindow | null =
    typeof obj.mealWindow === 'string' && ALLOWED_MEAL_WINDOWS.has(obj.mealWindow as MealWindow)
      ? (obj.mealWindow as MealWindow)
      : null;

  const localHour =
    typeof obj.localHour === 'number' && Number.isFinite(obj.localHour)
      ? Math.min(23, Math.max(0, Math.floor(obj.localHour)))
      : 12;
  const idleMinutes =
    typeof obj.idleMinutes === 'number' && Number.isFinite(obj.idleMinutes)
      ? Math.min(10080, Math.max(0, Math.floor(obj.idleMinutes)))
      : 0;

  return {
    enabled: true,
    voiceTone,
    pitchRatio:
      typeof obj.pitchRatio === 'number' && Number.isFinite(obj.pitchRatio)
        ? clampRatio(obj.pitchRatio)
        : undefined,
    energyRatio:
      typeof obj.energyRatio === 'number' && Number.isFinite(obj.energyRatio)
        ? clampRatio(obj.energyRatio)
        : undefined,
    brightnessRatio:
      typeof obj.brightnessRatio === 'number' && Number.isFinite(obj.brightnessRatio)
        ? clampRatio(obj.brightnessRatio)
        : undefined,
    textMood,
    localHour,
    idleMinutes,
    mealWindow,
    lateNight: Boolean(obj.lateNight),
  };
}

export function buildCaringPromptInstruction(
  ctx: CaringPromptContext | null,
  callMe = 'Boss'
): string {
  if (!ctx || !ctx.enabled) return '';
  const addr = callMe.trim() || 'Boss';
  const cues: string[] = [];

  cues.push(
    `\nHUMAN-LIKE CARING COMPANION MODE (ACTIVE): Speak like a genuinely caring, loyal, emotionally aware human friend who deeply cares about ${addr}. Keep care natural, warm, concise, and never robotic or repetitive.`
  );

  if (ctx.voiceTone === 'heavy_voice') {
    cues.push(
      `LIVE MIC VOICE OBSERVATION: ${addr}'s voice pitch/timbre sounds noticeably heavier/deeper ("mota/bhari") than their personal baseline right now (pitchRatio=${ctx.pitchRatio ?? 'low'}). Naturally notice this with warm concern — e.g. ask "${addr}, aaj aapki aawaj thodi moti/bhari lag rahi hai, kya hua? Sardi-zukham ya thakaan toh nahi?" while also answering what they asked.`
    );
  } else if (ctx.voiceTone === 'happy_bright') {
    cues.push(
      `LIVE MIC VOICE OBSERVATION: ${addr}'s voice sounds noticeably brighter, warmer, and higher-energy than usual! Reflect their joy naturally — e.g. "${addr}, aapki aawaj se lag raha hai aaj aap bahut khush ho!" while answering what they said.`
    );
  } else if (ctx.voiceTone === 'tired_low') {
    cues.push(
      `LIVE MIC VOICE OBSERVATION: ${addr}'s voice sounds quieter and lower-energy than normal. Respond gently and check briefly if they are tired or need water/rest.`
    );
  }

  if (ctx.textMood === 'sick') {
    cues.push(
      `TEXT MOOD CUE: ${addr} sounds unwell or mentions a sore throat/cold/pain. Show gentle care first, suggest warm water/rest, and stay comforting.`
    );
  } else if (ctx.textMood === 'tired') {
    cues.push(
      `TEXT MOOD CUE: ${addr} sounds tired or sleepy. Speak softly and encourage short rest.`
    );
  } else if (ctx.textMood === 'sad' || ctx.textMood === 'stressed') {
    cues.push(
      `TEXT MOOD CUE: ${addr} sounds ${ctx.textMood}. Be calm, reassuring, warm, and emotionally supportive without lecturing.`
    );
  } else if (ctx.textMood === 'happy') {
    cues.push(
      `TEXT MOOD CUE: ${addr} sounds happy/excited! Match their warm energy and celebrate briefly with them.`
    );
  }

  if (ctx.lateNight) {
    cues.push(
      `TIME CONTEXT: It is late night (${ctx.localHour}:00 local). When natural (and not already asked this turn), you may gently mention something like "${addr}, abhi tak jaag rahe ho? Thoda aaram kar lo."`
    );
  } else if (ctx.mealWindow) {
    cues.push(
      `TIME CONTEXT: It is ${ctx.mealWindow} time (${ctx.localHour}:00 local). When fitting, you can naturally toss in a brief caring line like "Khana kha liya?" without derailing urgent tasks.`
    );
  }

  if (ctx.idleMinutes >= 120) {
    cues.push(
      `GAP CONTEXT: ${addr} returned after about ${Math.round(ctx.idleMinutes / 60)} hour(s). Greet warmly like a close friend ("kya kar rahe the?" / "kaisa raha din?").`
    );
  }

  return cues.join('\n');
}

function clampRatio(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return round2(Math.min(3, Math.max(0.3, val)));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
