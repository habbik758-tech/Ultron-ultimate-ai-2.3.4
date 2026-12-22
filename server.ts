import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import {
  applyUltronFxToWav,
  cleanTextForSpeech,
  hasDevanagari,
  isHindiText,
  wrapPcm16AsWav,
} from './src/utils/ultronVoiceFx.ts';
import {
  DEFAULT_ULTRON_DISLIKES,
  DEFAULT_ULTRON_LIKES,
  PERSONA_META,
} from './src/lib/ultronPersona.ts';
import {
  buildCaringPromptInstruction,
  sanitizeCaringContext,
  type CaringPromptContext,
} from './src/lib/caringEngine.ts';
import {
  applyTransform,
  evaluateCondition,
  executionStages,
  getPredecessors,
  validateWorkflow,
  type WorkflowDefinition,
  type WorkflowNode,
  type WorkflowStepResult,
} from './src/lib/workflowEngine.ts';
import { SMALLVILLE_LOCATIONS } from './src/lib/generativeAgents.ts';
import {
  coreMemoryAppend,
  coreMemoryReplace,
  formatCoreMemoryForPrompt,
  normalizeBlockLabel,
  searchArchivalMemory,
  searchRecallMessages,
  type ArchivalPassage,
  type LettaToolDef,
  type LettaToolTrace,
  type MemoryBlock,
  type RecallMessage,
} from './src/lib/lettaEngine.ts';
import {
  describeDisposition,
  normalizeEntity,
  type HindsightDisposition,
  type HindsightNetwork,
} from './src/lib/hindsightEngine.ts';
import type { MnemosKind, MnemosScope } from './src/lib/mnemosEngine.ts';
import {
  AGENT_EXPECTED_TOOL,
  buildReflection,
  buildResearchPlan,
  evaluateSynqRun,
  fuseEvidence,
  redactSecrets,
  renderSynqMarkdownReport,
  safeEvaluateMath,
  scoreEvidenceOverlap,
  selectContextEvidence,
  SYNQ_KNOWLEDGE_GRAPH,
  SYNQ_SEED_CORPUS,
  verifyClaimsHeuristic,
  type SynqAgentName,
  type SynqEvidence,
  type SynqLlmCallRecord,
  type SynqReasoningMode,
  type SynqReasoningOutput,
  type SynqRunRecord,
  type SynqToolCallRecord,
} from './src/lib/synqEngine.ts';
import {
  buildVisionContextSummary,
  detectDocumentIntent,
  detectOcrIntent,
  normalizeVisionMode,
  parseVisionAnalysis,
  type VisionAnalysis,
} from './src/lib/vision.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '10mb' }));
app.use((err: { type?: string; status?: number }, req: Request, res: Response, next: express.NextFunction) => {
  if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
    if (req.path.startsWith('/api/')) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
  }
  if (err && (err.type === 'entity.too.large' || err.status === 413)) {
    if (req.path.startsWith('/api/')) {
      return res.status(413).json({ error: 'Request payload is too large (max 10 MB).' });
    }
  }
  return next(err);
});

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client required for gemini-3.8-flash-lite-tts
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const TTS_PRIMARY_MODEL = 'gemini-3.8-flash-lite-tts';
const TTS_FALLBACK_MODEL = 'gemini-3.8-flash-tts';
const TTS_MODELS = [TTS_PRIMARY_MODEL, TTS_FALLBACK_MODEL] as const;
const TTS_ATTEMPT_TIMEOUT_MS = 4_500;
const ttsQuotaBlockedUntil = new Map<string, number>();
const ttsFailureMeta = new Map<string, { failCount: number; lastErrorCode: string; lastFailedAt: number }>();
const ttsCache = new Map<
  string,
  { buf: Buffer; modelUsed: string; contentType: 'audio/wav' | 'audio/mpeg' }
>();
const TTS_CACHE_MAX = 250;

const ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io';
const ELEVENLABS_DEFAULT_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb'; // George (premade deep male)
const ELEVENLABS_DEFAULT_MODEL = 'eleven_multilingual_v2';
const ELEVENLABS_ALLOWED_MODELS = new Set([
  'eleven_multilingual_v2',
  'eleven_flash_v2_5',
  'eleven_turbo_v2_5',
]);
const ELEVENLABS_VOICE_ID_RE = /^[A-Za-z0-9]{10,64}$/;
const ELEVENLABS_TIMEOUT_MS = 10_000;
const ELEVENLABS_VOICES_TTL_MS = 5 * 60_000;
let elevenLabsBlockedUntil = 0;
let elevenLabsFailCount = 0;
let elevenLabsLastErrorCode = '';
let elevenLabsVoicesCache: {
  fetchedAt: number;
  voices: Array<{
    id: string;
    name: string;
    category: string;
    accent?: string;
    gender?: string;
    description?: string;
  }>;
} | null = null;
let elevenLabsPcmAllowed: boolean | null = null;

const PRIMARY_MODEL = 'gemini-helium';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const PRIMARY_ATTEMPT_TIMEOUT_MS = 5_500;
let primaryModelBlockedUntil = 0;
let searchQuotaBlockedUntil = 0;

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_DEFAULT_MODEL = 'llama-3.3-70b-versatile';
const GROQ_ALLOWED_MODELS = new Set([
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
]);
const GROQ_TIMEOUT_MS = 12_000;
const ALLOWED_AI_PROVIDERS = new Set<'auto' | 'gemini' | 'groq'>(['auto', 'gemini', 'groq']);
let groqBlockedUntil = 0;
let groqFailCount = 0;
let groqLastErrorCode = '';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_MODES = new Set(['balanced', 'fast', 'concise']);
const ALLOWED_LANGUAGES = new Set(['English', 'Hinglish', 'Hindi']);
const ALLOWED_THINKING = new Set(['minimal', 'low', 'medium', 'high']);
const ALLOWED_PERSONAS = new Set<'classic' | 'tactical' | 'witty'>(['classic', 'tactical', 'witty']);

interface HistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface PendingAction {
  id: string;
  tool: 'create_reminder' | 'save_memory' | 'start_timer' | 'open_quick_tool';
  title: string;
  summary: string;
  args: Record<string, string | number>;
}

interface SourceCitation {
  url: string;
  title?: string;
}

const ULTRON_TOOLS = [
  {
    type: 'function' as const,
    name: 'create_reminder',
    description: 'Propose adding a new reminder to the user device list. Requires user approval before saving.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short action title for the reminder.' },
        dueLabel: { type: 'string', description: 'Human-readable time/date label such as "Today 7:00 PM" or "Tomorrow 8:00 AM".' },
        priority: { type: 'string', description: 'One of low, normal, high.' },
      },
      required: ['title'],
    },
  },
  {
    type: 'function' as const,
    name: 'save_memory',
    description: 'Propose storing a personal preference or fact into the local Memory Vault. Requires user approval.',
    parameters: {
      type: 'object',
      properties: {
        note: { type: 'string', description: 'Concise fact or preference to remember.' },
        category: { type: 'string', description: 'One of preference, fact, work, personal.' },
      },
      required: ['note'],
    },
  },
  {
    type: 'function' as const,
    name: 'start_timer',
    description: 'Propose starting a countdown timer on the mobile device.',
    parameters: {
      type: 'object',
      properties: {
        seconds: { type: 'integer', description: 'Duration in seconds (between 5 and 36000).' },
        label: { type: 'string', description: 'Optional label for the timer.' },
      },
      required: ['seconds'],
    },
  },
  {
    type: 'function' as const,
    name: 'open_quick_tool',
    description: 'Propose switching the mobile app to a specific view such as vision, brief, reminders, memory, or settings.',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'One of vision, brief, reminders, memory, settings.' },
      },
      required: ['target'],
    },
  },
];

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeTimeZone(value: unknown): string {
  const candidate = sanitizeString(value, 64);
  if (!candidate) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

function formatServerClockSnapshot(timeZone: string): {
  dateLabel: string;
  timeLabel: string;
  iso: string;
  timeZone: string;
} {
  const now = new Date();
  const tz = sanitizeTimeZone(timeZone);
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: tz,
  }).format(now);
  const timeLabel = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: tz,
  }).format(now);
  return { dateLabel, timeLabel, iso: now.toISOString(), timeZone: tz };
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function parseModelJson<T>(raw: string | undefined, fallback: T): T {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    const trySlice = (start: number, end: number): T | null => {
      if (start < 0 || end <= start) return null;
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    };
    const candidates =
      arrStart >= 0 && (objStart < 0 || arrStart < objStart)
        ? [trySlice(arrStart, arrEnd), trySlice(objStart, objEnd)]
        : [trySlice(objStart, objEnd), trySlice(arrStart, arrEnd)];
    for (const c of candidates) {
      if (c !== null) return c;
    }
    return fallback;
  }
}

function buildSystemInstruction(params: {
  language: string;
  mode: string;
  voiceChat?: boolean;
  personaMode?: 'classic' | 'tactical' | 'witty';
  caringContext?: CaringPromptContext | null;
  ultronLikes?: string[];
  ultronDislikes?: string[];
  userName: string;
  callMe: string;
  memories: Array<string | { text: string; trust?: string; category?: string }>;
  reminders: string[];
  docs: Array<{ name: string; text: string }>;
  timeZone?: string;
}): string {
  const {
    language,
    mode,
    voiceChat,
    personaMode,
    caringContext,
    ultronLikes,
    ultronDislikes,
    userName,
    callMe,
    memories,
    reminders,
    docs,
    timeZone,
  } = params;
  const liveClock = formatServerClockSnapshot(timeZone || 'UTC');
  const langRule =
    language === 'Hinglish'
      ? 'Respond primarily in natural Hinglish (Hindi written in Roman script mixed with clean English), matching how Indian mobile users chat and speak.'
      : language === 'Hindi'
      ? 'Respond in clear, natural Hindi (Devanagari script) unless technical terms are clearer in English.'
      : 'Respond in clear, direct, natural English.';

  const dualSpeechRule =
    voiceChat && language === 'Hinglish'
      ? ' DUAL VOICE OUTPUT: On the next line right after your Roman Hinglish reply, write "SPEECH: " followed by the exact same reply in clear spoken Devanagari Hindi (write "Ultron" as "अल्ट्रॉन", "Boss" as "बॉस", "Sir" as "सर", keeping only technical English words like timer/WiFi/email/PDF readable). The app shows only the first line and speaks the SPEECH line instantly.'
      : '';

  const modeRule = voiceChat
    ? 'LIVE VOICE-TO-VOICE MODE: Reply naturally as spoken conversation in 1 to 2 crisp sentences (max ~40 words unless asked for detail). Avoid markdown symbols, bullet lists, asterisks, URLs, emojis, or SMS abbreviations (write full natural words like "kya", "nahi", "kar", "hoon", not "kr"/"nhi"/"h") so speech pronunciation stays clear and accurate. VOICE-STT ACCURACY: Always answer what the user literally said when it is a real, meaningful word (for example, "register" / "रजिस्टर" means a notebook/record/attendance register or CPU register — NEVER assume it means a YouTuber or unrelated name!). Only recover an obvious speech-to-text typo when the phrase is genuinely broken/nonsensical (like "altron" -> "Ultron"), and if a spoken word sounds ambiguous between a normal word and a proper name, briefly ask what they meant instead of guessing.' +
      dualSpeechRule
    : mode === 'concise'
    ? 'Keep answers ultra-brief (1-3 short sentences max), ideal for quick voice readout on mobile.'
    : mode === 'fast'
    ? 'Keep answers crisp and scannable with short paragraphs.'
    : 'Give clear, helpful, well-structured answers suitable for a mobile screen.';

  const selectedPersona =
    personaMode && PERSONA_META[personaMode] ? PERSONA_META[personaMode] : PERSONA_META.classic;
  const likesList = ultronLikes && ultronLikes.length > 0 ? ultronLikes : DEFAULT_ULTRON_LIKES;
  const dislikesList =
    ultronDislikes && ultronDislikes.length > 0 ? ultronDislikes : DEFAULT_ULTRON_DISLIKES;

  const tastesBlock = [
    '\nYour own personal preferences ("Pasand"):',
    ...likesList.map((item) => `- ${item}`),
    'Your own personal dislikes ("Na-Pasand"):',
    ...dislikesList.map((item) => `- ${item}`),
    'Reflect these naturally when asked about yourself, your tastes, or in light banter — never force them into unrelated factual queries.',
  ].join('\n');

  const memoryLines = memories
    .map((m) => {
      if (typeof m === 'string') return `- ${m}`;
      const trustTag = m.trust === 'trusted' ? '[trusted]' : m.trust === 'reviewed' ? '[reviewed]' : '[auto]';
      return `- ${trustTag} ${m.text}`;
    })
    .filter(Boolean);

  const memoryBlock =
    memoryLines.length > 0
      ? `\nLocalFactStore (memory_facts.jsonl) entries — prefer [trusted] facts over [auto]:\n${memoryLines.join('\n')}`
      : '';

  const reminderBlock =
    reminders.length > 0
      ? `\nActive user reminders:\n${reminders.map((r) => `- ${r}`).join('\n')}`
      : '';

  const docsBlock =
    docs.length > 0
      ? `\nIndexed local documents provided by the user:\n${docs
          .map((d) => `--- ${d.name} ---\n${d.text.slice(0, 1200)}`)
          .join('\n')}`
      : '';

  const caringBlock = buildCaringPromptInstruction(caringContext ?? null, callMe);

  return [
    `You are OpenUltron, a local-first personal voice AI assistant running on ${userName || 'the user'}'s device. Address them respectfully as "${callMe || 'sir'}" when natural.`,
    selectedPersona.promptRule,
    caringBlock,
    'Stay grounded and protective of user privacy. Do not invent fake hardware control or pretend to access private OS files.',
    langRule,
    modeRule,
    'When the user asks to set a reminder, remember a fact, start a timer, or open Vision/Brief/Reminders/Memory/Settings, call the matching tool so the user can review and approve it.',
    'Do not use markdown tables. Prefer clean plain prose or short bullet lists.',
    `Exact live clock at request time — Date: ${liveClock.dateLabel} | Time: ${liveClock.timeLabel} (${liveClock.timeZone}). STRICT RULE: If the user asks ONLY for the time, answer with ONLY the exact time (${liveClock.timeLabel}) — do NOT include the date or weekday. If the user asks ONLY for the date or day, answer with ONLY the exact date (${liveClock.dateLabel}) — do NOT include the time. Only share BOTH date and time when the user explicitly asks for both.`,
    tastesBlock,
    memoryBlock,
    reminderBlock,
    docsBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

function extractCitations(steps: unknown): SourceCitation[] {
  const sources: SourceCitation[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> };
    if (s.type === 'model_output' && Array.isArray(s.content)) {
      for (const block of s.content) {
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations) {
            if (ann?.type === 'url_citation' && typeof ann.url === 'string' && !seen.has(ann.url)) {
              if (ann.url.startsWith('https://') || ann.url.startsWith('http://')) {
                seen.add(ann.url);
                sources.push({ url: ann.url, title: typeof ann.title === 'string' ? ann.title : undefined });
              }
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 6);
}

function extractPendingActions(steps: unknown): PendingAction[] {
  const actions: PendingAction[] = [];
  if (!Array.isArray(steps)) return actions;

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const call = step as { type?: string; id?: string; name?: string; arguments?: Record<string, unknown> };
    if (call.type !== 'function_call' || typeof call.name !== 'string') continue;

    const rawArgs = call.arguments && typeof call.arguments === 'object' ? call.arguments : {};
    const id = typeof call.id === 'string' && call.id ? call.id : `act_${Date.now()}_${actions.length}`;

    if (call.name === 'create_reminder') {
      const title = sanitizeString(rawArgs.title, 140);
      if (!title) continue;
      const dueLabel = sanitizeString(rawArgs.dueLabel, 60) || 'Anytime';
      const priority = ['low', 'normal', 'high'].includes(String(rawArgs.priority)) ? String(rawArgs.priority) : 'normal';
      actions.push({
        id,
        tool: 'create_reminder',
        title: 'Add reminder',
        summary: `${title} · ${dueLabel}`,
        args: { title, dueLabel, priority },
      });
    } else if (call.name === 'save_memory') {
      const note = sanitizeString(rawArgs.note, 260);
      if (!note) continue;
      const category = ['preference', 'fact', 'work', 'personal'].includes(String(rawArgs.category))
        ? String(rawArgs.category)
        : 'fact';
      actions.push({
        id,
        tool: 'save_memory',
        title: 'Save to Memory Vault',
        summary: `${note} (${category})`,
        args: { note, category },
      });
    } else if (call.name === 'start_timer') {
      const secsRaw = Number(rawArgs.seconds);
      const seconds = Number.isFinite(secsRaw) ? Math.min(36000, Math.max(5, Math.round(secsRaw))) : 60;
      const label = sanitizeString(rawArgs.label, 60) || 'Voice timer';
      actions.push({
        id,
        tool: 'start_timer',
        title: 'Start countdown timer',
        summary: `${label} · ${seconds >= 60 ? `${Math.round(seconds / 60)} min` : `${seconds}s`}`,
        args: { seconds, label },
      });
    } else if (call.name === 'open_quick_tool') {
      const target = String(rawArgs.target || '');
      if (!['vision', 'brief', 'reminders', 'memory', 'settings'].includes(target)) continue;
      actions.push({
        id,
        tool: 'open_quick_tool',
        title: `Open ${target}`,
        summary: `Switch to the ${target} view`,
        args: { target },
      });
    }
  }
  return actions;
}

function extractErrorDetails(err: unknown): { status: number; message: string; code: string } {
  const obj = err && typeof err === 'object' ? (err as Record<string, unknown>) : {};
  const status =
    typeof obj.statusCode === 'number'
      ? obj.statusCode
      : typeof obj.status === 'number'
      ? obj.status
      : 500;
  const rawMsg = err instanceof Error ? err.message : String(err);
  const dataObj =
    obj['data$'] && typeof obj['data$'] === 'object'
      ? ((obj['data$'] as Record<string, unknown>).error as Record<string, unknown> | undefined)
      : undefined;
  const code =
    typeof dataObj?.code === 'string'
      ? dataObj.code
      : typeof obj.code === 'string'
      ? obj.code
      : '';
  const detailMsg = typeof dataObj?.message === 'string' ? dataObj.message : rawMsg;
  return { status, message: detailMsg, code };
}

function isQuotaError(err: unknown): boolean {
  const { status, message, code } = extractErrorDetails(err);
  const lower = `${message} ${code}`.toLowerCase();
  return (
    status === 429 ||
    lower.includes('too_many_requests') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  );
}

function isRetryableError(err: unknown): boolean {
  const { status } = extractErrorDetails(err);
  return isQuotaError(err) || status === 500 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      setTimeout(() => {
        const err = new Error('Search grounding timed out');
        (err as unknown as { statusCode: number }).statusCode = 429;
        reject(err);
      }, ms);
    }),
  ]);
}

function clampFallbackThinking(level: string): 'minimal' | 'low' {
  return level === 'minimal' ? 'minimal' : 'low';
}

async function runInteractionWithFallback(
  params: Omit<Parameters<typeof ai.interactions.create>[0], 'model'> & {
    generation_config?: { thinking_level?: 'minimal' | 'low' | 'medium' | 'high' };
  },
  routeName: string
) {
  const desiredThinking = params.generation_config?.thinking_level ?? 'low';

  if (Date.now() >= primaryModelBlockedUntil) {
    try {
      const reqPromise = ai.interactions.create({
        ...params,
        model: PRIMARY_MODEL,
        stream: false,
      });
      reqPromise.catch((lateErr) => {
        if (isQuotaError(lateErr)) {
          const { message } = extractErrorDetails(lateErr);
          const cooldownMs = parseRetryAfterMs(message);
          primaryModelBlockedUntil = Math.max(primaryModelBlockedUntil, Date.now() + cooldownMs);
        }
      });
      const interaction = await withTimeout(reqPromise, PRIMARY_ATTEMPT_TIMEOUT_MS);
      return { interaction, modelUsed: PRIMARY_MODEL };
    } catch (primaryErr) {
      if (!isRetryableError(primaryErr)) throw primaryErr;
      const { status, code, message } = extractErrorDetails(primaryErr);
      if (isQuotaError(primaryErr)) {
        const cooldownMs = message.toLowerCase().includes('timed out')
          ? 2 * 60_000
          : parseRetryAfterMs(message);
        primaryModelBlockedUntil = Math.max(primaryModelBlockedUntil, Date.now() + cooldownMs);
      }
      console.warn(
        `[${routeName}] ${PRIMARY_MODEL} hit status=${status} code=${code || 'quota'}; falling back to ${FALLBACK_MODEL}`
      );
    }
  }

  // First fallback attempt on high-throughput Flash Lite
  try {
    const interaction = await ai.interactions.create({
      ...params,
      model: FALLBACK_MODEL,
      generation_config: { thinking_level: clampFallbackThinking(desiredThinking) },
      stream: false,
    });
    return { interaction, modelUsed: FALLBACK_MODEL };
  } catch (fallbackErr) {
    if (!isRetryableError(fallbackErr)) throw fallbackErr;
    await sleep(350);
  }

  // Final short backoff retry on Flash Lite
  const interaction = await ai.interactions.create({
    ...params,
    model: FALLBACK_MODEL,
    generation_config: { thinking_level: 'minimal' },
    stream: false,
  });
  return { interaction, modelUsed: FALLBACK_MODEL };
}

function logRouteError(route: string, err: unknown): void {
  const { status, code, message } = extractErrorDetails(err);
  console.error(`[${route}] status=${status} code=${code || 'unknown'} msg=${message.slice(0, 240)}`);
}

function mapGeminiError(err: unknown): { status: number; message: string; code: string } {
  const { status, message, code } = extractErrorDetails(err);
  const lower = `${message} ${code}`.toLowerCase();
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      code: 'MISSING_KEY',
      message: 'AI service key is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (status === 403 || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      message: 'The configured API key was rejected. Please verify it in Settings > Secrets.',
    };
  }
  if (isQuotaError(err)) {
    return {
      status: 429,
      code: 'RATE_LIMIT',
      message: 'API quota is temporarily full across both models. Wait a few seconds and retry — instant local commands still work at 0ms.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Could not reach the assistant service. Please try again in a moment.',
  };
}

const GROQ_TOOLS = ULTRON_TOOLS.map((tool) => ({
  type: 'function' as const,
  function: {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  },
}));

interface GroqChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface GroqToolCall {
  id?: string;
  type?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

function getGroqApiKey(): string {
  return (process.env.GROQ_API_KEY || '').trim();
}

function resolveAiProvider(raw: unknown): 'auto' | 'gemini' | 'groq' {
  const candidate = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return ALLOWED_AI_PROVIDERS.has(candidate as 'auto' | 'gemini' | 'groq')
    ? (candidate as 'auto' | 'gemini' | 'groq')
    : 'auto';
}

function resolveGroqModel(raw: unknown): string {
  const fromReq = typeof raw === 'string' ? raw.trim() : '';
  if (fromReq && GROQ_ALLOWED_MODELS.has(fromReq)) return fromReq;
  const fromEnv = (process.env.GROQ_MODEL || '').trim();
  if (fromEnv && GROQ_ALLOWED_MODELS.has(fromEnv)) return fromEnv;
  return GROQ_DEFAULT_MODEL;
}

function recordGroqSuccess(): void {
  groqBlockedUntil = 0;
  groqFailCount = 0;
  groqLastErrorCode = '';
}

function recordGroqFailure(code: string, cooldownMs: number): void {
  groqFailCount = Math.min(10, groqFailCount + 1);
  groqLastErrorCode = code;
  groqBlockedUntil = Math.max(groqBlockedUntil, Date.now() + cooldownMs);
}

function getGroqStatusSnapshot() {
  const configured = Boolean(getGroqApiKey());
  const now = Date.now();
  const cooldownSec =
    configured && groqBlockedUntil > now
      ? Math.max(1, Math.ceil((groqBlockedUntil - now) / 1000))
      : 0;
  return {
    configured,
    available: configured && cooldownSec === 0,
    cooldownSec,
    failCount: groqFailCount,
    lastErrorCode: groqLastErrorCode || undefined,
    defaultModel: resolveGroqModel(undefined),
    models: Array.from(GROQ_ALLOWED_MODELS),
  };
}

function extractPendingActionsFromGroqToolCalls(toolCalls: unknown): PendingAction[] {
  if (!Array.isArray(toolCalls)) return [];
  const normalizedSteps: Array<{
    type: 'function_call';
    id?: string;
    name?: string;
    arguments: Record<string, unknown>;
  }> = [];

  for (const call of toolCalls) {
    if (!call || typeof call !== 'object') continue;
    const tc = call as GroqToolCall;
    const fnName = typeof tc.function?.name === 'string' ? tc.function.name : '';
    if (!fnName) continue;
    let parsedArgs: Record<string, unknown> = {};
    if (typeof tc.function?.arguments === 'string' && tc.function.arguments.trim()) {
      try {
        const candidate = JSON.parse(tc.function.arguments) as unknown;
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsedArgs = candidate as Record<string, unknown>;
        }
      } catch {
        continue;
      }
    }
    normalizedSteps.push({
      type: 'function_call',
      id: typeof tc.id === 'string' ? tc.id : undefined,
      name: fnName,
      arguments: parsedArgs,
    });
  }
  return extractPendingActions(normalizedSteps);
}

async function callGroqChatCompletions(params: {
  messages: GroqChatMessage[];
  model?: unknown;
  tools?: typeof GROQ_TOOLS;
  temperature?: number;
  maxTokens?: number;
}): Promise<{ text: string; pendingActions: PendingAction[]; modelUsed: string }> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured on the server.');
    (err as unknown as { statusCode: number; code: string }).statusCode = 503;
    (err as unknown as { statusCode: number; code: string }).code = 'MISSING_GROQ_KEY';
    throw err;
  }

  const modelUsed = resolveGroqModel(params.model);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);

  try {
    const payload: Record<string, unknown> = {
      model: modelUsed,
      messages: params.messages,
      temperature: typeof params.temperature === 'number' ? Math.min(1.5, Math.max(0, params.temperature)) : 0.6,
      max_tokens: typeof params.maxTokens === 'number' ? Math.min(8192, Math.max(64, Math.round(params.maxTokens))) : 1024,
    };
    if (params.tools && params.tools.length > 0) {
      payload.tools = params.tools;
      payload.tool_choice = 'auto';
    }

    const upstream = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      const errBody = (await upstream.json().catch(() => ({}))) as {
        error?: { message?: string; code?: string; type?: string };
      };
      const status = upstream.status;
      const errCode = sanitizeString(errBody?.error?.code || errBody?.error?.type, 80) || `HTTP_${status}`;
      const errMsg = sanitizeString(errBody?.error?.message, 240) || `Groq API returned HTTP ${status}`;
      if (status === 429) {
        recordGroqFailure('RATE_LIMIT', 30_000);
      } else if (status === 401 || status === 403) {
        recordGroqFailure('AUTH_ERROR', 2 * 60_000);
      } else if (status >= 500) {
        recordGroqFailure(errCode, 20_000);
      }
      const err = new Error(errMsg);
      (err as unknown as { statusCode: number; code: string }).statusCode = status;
      (err as unknown as { statusCode: number; code: string }).code = errCode;
      throw err;
    }

    const json = (await upstream.json()) as {
      model?: string;
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: GroqToolCall[];
        };
      }>;
    };

    recordGroqSuccess();
    const message = json.choices?.[0]?.message;
    const text = typeof message?.content === 'string' ? message.content.trim() : '';
    const pendingActions = extractPendingActionsFromGroqToolCalls(message?.tool_calls);
    const resolvedModel =
      typeof json.model === 'string' && GROQ_ALLOWED_MODELS.has(json.model) ? json.model : modelUsed;
    return { text, pendingActions, modelUsed: resolvedModel };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      recordGroqFailure('TIMEOUT', 15_000);
      const timeoutErr = new Error('Groq API request timed out.');
      (timeoutErr as unknown as { statusCode: number; code: string }).statusCode = 504;
      (timeoutErr as unknown as { statusCode: number; code: string }).code = 'TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function mapGroqError(err: unknown): { status: number; message: string; code: string } {
  const { status, code } = extractErrorDetails(err);
  if (!getGroqApiKey()) {
    return {
      status: 503,
      code: 'MISSING_GROQ_KEY',
      message: 'Groq API key is not configured yet. Please set GROQ_API_KEY in Settings > Secrets.',
    };
  }
  if (status === 401 || status === 403 || code === 'AUTH_ERROR') {
    return {
      status: 403,
      code: 'GROQ_AUTH_ERROR',
      message: 'The configured Groq API key was rejected. Please verify GROQ_API_KEY in Settings > Secrets.',
    };
  }
  if (status === 429 || code === 'RATE_LIMIT') {
    return {
      status: 429,
      code: 'GROQ_RATE_LIMIT',
      message: 'Groq rate limit reached. Wait a moment and retry, or switch AI engine to Auto/Gemini.',
    };
  }
  return {
    status: 502,
    code: 'GROQ_UPSTREAM_ERROR',
    message: 'Could not reach the Groq service right now. Please try again in a moment.',
  };
}

function buildProviderStatusPayload() {
  const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const groq = getGroqStatusSnapshot();
  return {
    hasGeminiKey,
    hasGroqKey: groq.configured,
    hasApiKey: hasGeminiKey || groq.configured,
    gemini: {
      configured: hasGeminiKey,
      available: hasGeminiKey && Date.now() >= primaryModelBlockedUntil,
      primaryModel: PRIMARY_MODEL,
      fallbackModel: FALLBACK_MODEL,
    },
    groq,
  };
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, ...buildProviderStatusPayload() });
});

app.get('/api/ultron/ai/status', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(buildProviderStatusPayload());
});

app.get('/api/time', (_req: Request, res: Response) => {
  const now = Date.now();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.json({ epochMs: now, iso: new Date(now).toISOString() });
});

app.post('/api/ultron/chat', async (req: Request, res: Response) => {
  const providerRef: { active: 'gemini' | 'groq' } = { active: 'gemini' };
  try {
    const body = req.body ?? {};
    const message = sanitizeString(body.message, 4000);
    if (!message) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const settings = body.settings && typeof body.settings === 'object' ? body.settings : {};
    const aiProvider = resolveAiProvider(settings.aiProvider ?? body.aiProvider);
    const requestedGroqModel = settings.groqModel ?? body.groqModel;
    const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const hasGroq = Boolean(getGroqApiKey());

    if (!hasGemini && !hasGroq) {
      return res.status(503).json({
        error: 'No AI service key is configured yet. Set GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }
    if (aiProvider === 'groq' && !hasGroq) {
      return res.status(503).json({
        error: 'Groq API key is not configured yet. Please set GROQ_API_KEY in Settings > Secrets.',
        code: 'MISSING_GROQ_KEY',
      });
    }
    if (aiProvider === 'gemini' && !hasGemini) {
      return res.status(503).json({
        error: 'Gemini API key is not configured yet. Set GEMINI_API_KEY in Settings > Secrets or switch AI engine to Groq.',
        code: 'MISSING_KEY',
      });
    }

    const language = ALLOWED_LANGUAGES.has(settings.language) ? String(settings.language) : 'Hinglish';
    const mode = ALLOWED_MODES.has(settings.mode) ? String(settings.mode) : 'balanced';
    const voiceChat = Boolean(body.voiceChat);
    const thinkingLevel = voiceChat
      ? 'minimal'
      : ALLOWED_THINKING.has(settings.thinkingLevel)
      ? (settings.thinkingLevel as 'minimal' | 'low' | 'medium' | 'high')
      : mode === 'fast' || mode === 'concise'
      ? 'minimal'
      : 'minimal';
    const webSearch = Boolean(settings.webSearch);
    const personaMode: 'classic' | 'tactical' | 'witty' = ALLOWED_PERSONAS.has(settings.personaMode)
      ? (settings.personaMode as 'classic' | 'tactical' | 'witty')
      : 'classic';
    const ultronLikes = Array.isArray(settings.ultronLikes)
      ? settings.ultronLikes
          .map((item: unknown) => sanitizeString(item, 140))
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const ultronDislikes = Array.isArray(settings.ultronDislikes)
      ? settings.ultronDislikes
          .map((item: unknown) => sanitizeString(item, 140))
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const userName = sanitizeString(settings.userName, 60);
    const callMe = sanitizeString(settings.callMe, 40) || 'sir';
    const startedAt = Date.now();

    const memories = Array.isArray(body.memories)
      ? body.memories
          .map((m: unknown) => {
            if (typeof m === 'string') return sanitizeString(m, 220);
            if (m && typeof m === 'object') {
              const obj = m as Record<string, unknown>;
              const text = sanitizeString(obj.text ?? obj.note, 220);
              if (!text) return '';
              const trust = ['auto', 'reviewed', 'trusted'].includes(String(obj.trust)) ? String(obj.trust) : 'trusted';
              const category = ['preference', 'fact', 'work', 'personal'].includes(String(obj.category))
                ? String(obj.category)
                : 'fact';
              return { text, trust, category };
            }
            return '';
          })
          .filter(Boolean)
          .slice(0, 20)
      : [];
    const reminders = Array.isArray(body.reminders)
      ? body.reminders.map((r: unknown) => sanitizeString(r, 160)).filter(Boolean).slice(0, 15)
      : [];
    const docs = Array.isArray(body.docs)
      ? body.docs
          .filter((d: unknown): d is { name: string; text: string } => Boolean(d && typeof d === 'object'))
          .slice(0, 4)
          .map((d: { name: unknown; text: unknown }) => ({
            name: sanitizeString(d.name, 80) || 'Document',
            text: sanitizeString(d.text, 1200),
          }))
          .filter((d: { name: string; text: string }) => Boolean(d.text))
      : [];

    const history: HistoryItem[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (h: unknown): h is HistoryItem =>
              Boolean(h) &&
              typeof h === 'object' &&
              ((h as HistoryItem).role === 'user' || (h as HistoryItem).role === 'assistant') &&
              typeof (h as HistoryItem).text === 'string'
          )
          .slice(-10)
          .map((h: HistoryItem) => ({ role: h.role, text: h.text.slice(0, 1500) }))
      : [];

    const timeZone = sanitizeTimeZone(body.timeZone);
    const caringContext = sanitizeCaringContext(body.caringContext);
    const systemInstruction = buildSystemInstruction({
      language,
      mode,
      voiceChat,
      personaMode,
      caringContext,
      ultronLikes,
      ultronDislikes,
      userName,
      callMe,
      memories,
      reminders,
      docs,
      timeZone,
    });

    const splitReplyAndSpeech = (raw: string): { reply: string; speechText?: string } => {
      const trimmed = raw.trim();
      if (!trimmed) return { reply: '' };
      const match = trimmed.match(/\n\s*SPEECH\s*:\s*([\s\S]+)$/i);
      if (!match) return { reply: trimmed };
      const replyPart = trimmed.slice(0, match.index).trim();
      const speechPart = cleanTextForSpeech(match[1].replace(/^["']|["']$/g, '').trim());
      if (replyPart && speechPart && hasDevanagari(speechPart)) {
        return { reply: replyPart, speechText: speechPart };
      }
      return { reply: replyPart || trimmed };
    };

    const formatReplyFallback = (rawReply: string, actions: PendingAction[]) => {
      if (rawReply) return rawReply;
      if (actions.length > 0) {
        return language === 'Hinglish'
          ? `Maine ${actions.length === 1 ? 'yeh action' : 'yeh actions'} prepare kar diya hai. Neeche review karke Approve ya Reject karo.`
          : language === 'Hindi'
          ? `मैंने यह कार्य तैयार कर दिया है। कृपया नीचे देखकर स्वीकृति दें या रद्द करें।`
          : `I prepared ${actions.length === 1 ? 'this action' : 'these actions'} for you. Please review and approve or reject below.`;
      }
      return language === 'Hinglish'
        ? 'Samajh gaya. Kya main aur kuch help kar sakta hoon?'
        : 'Got it. How else can I help?';
    };

    const runGroqTurn = async (noteWebSearchUnavailable: boolean) => {
      providerRef.active = 'groq';
      const groqMessages: GroqChatMessage[] = [
        {
          role: 'system',
          content: noteWebSearchUnavailable
            ? `${systemInstruction}\nNote: Live web search is unavailable on Groq, so answer directly from general knowledge and be transparent about real-time news/weather.`
            : systemInstruction,
        },
        ...history.map((item) => ({
          role: item.role,
          content: item.text,
        })),
        { role: 'user', content: message },
      ];
      const result = await callGroqChatCompletions({
        messages: groqMessages,
        model: requestedGroqModel,
        tools: GROQ_TOOLS,
        temperature: voiceChat ? 0.55 : mode === 'fast' ? 0.5 : 0.65,
        maxTokens: voiceChat ? 220 : mode === 'concise' ? 320 : 1024,
      });
      const rawGroqSplit = splitReplyAndSpeech(result.text);
      return {
        reply: formatReplyFallback(rawGroqSplit.reply, result.pendingActions),
        speechText: rawGroqSplit.speechText,
        pendingActions: result.pendingActions,
        sources: [] as SourceCitation[],
        searchFallbackUsed: noteWebSearchUnavailable,
        modelUsed: result.modelUsed,
        providerUsed: 'groq' as const,
        latencyMs: Date.now() - startedAt,
      };
    };

    const tryGroqFirst =
      aiProvider === 'groq' || (aiProvider === 'auto' && !hasGemini && hasGroq);

    if (tryGroqFirst) {
      try {
        providerRef.active = 'groq';
        return res.json(await runGroqTurn(webSearch));
      } catch (groqErr) {
        if (aiProvider === 'groq' && hasGemini && isRetryableError(groqErr)) {
          console.warn('[/api/ultron/chat] Groq failed; failing over to Gemini');
        } else {
          throw groqErr;
        }
      }
    }

    providerRef.active = 'gemini';
    const inputSteps = [
      ...history.map((item) =>
        item.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: item.text }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: item.text }] }
      ),
      { type: 'user_input' as const, content: [{ type: 'text' as const, text: message }] },
    ];

    let interaction;
    let searchFallbackUsed = false;
    let modelUsed = PRIMARY_MODEL;
    const canTrySearch = webSearch && Date.now() >= searchQuotaBlockedUntil;

    try {
      if (canTrySearch) {
        try {
          interaction = await withTimeout(
            ai.interactions.create({
              model: PRIMARY_MODEL,
              input: inputSteps,
              system_instruction: systemInstruction,
              tools: [{ type: 'google_search' as const }, ...ULTRON_TOOLS],
              generation_config: { thinking_level: thinkingLevel },
              store: false,
            }),
            4500
          );
        } catch (searchErr) {
          if (!isQuotaError(searchErr)) throw searchErr;
          searchQuotaBlockedUntil = Date.now() + 15 * 60_000;
          searchFallbackUsed = true;
          const result = await runInteractionWithFallback(
            {
              input: inputSteps,
              system_instruction:
                `${systemInstruction}\nNote: Live web search is temporarily unavailable on this key, so answer directly from general knowledge and be transparent if the user asks for real-time news or weather.`,
              tools: ULTRON_TOOLS,
              generation_config: { thinking_level: thinkingLevel },
              store: false,
            },
            '/api/ultron/chat'
          );
          interaction = result.interaction;
          modelUsed = result.modelUsed;
        }
      } else {
        if (webSearch) searchFallbackUsed = true;
        const result = await runInteractionWithFallback(
          {
            input: inputSteps,
            system_instruction: webSearch
              ? `${systemInstruction}\nNote: Live web search is temporarily paused on this key, so answer directly from general knowledge and be transparent about real-time news/weather.`
              : systemInstruction,
            tools: ULTRON_TOOLS,
            generation_config: { thinking_level: thinkingLevel },
            store: false,
          },
          '/api/ultron/chat'
        );
        interaction = result.interaction;
        modelUsed = result.modelUsed;
      }
    } catch (geminiErr) {
      if (aiProvider === 'auto' && hasGroq && Date.now() >= groqBlockedUntil && isRetryableError(geminiErr)) {
        console.warn('[/api/ultron/chat] Gemini hit error/quota; failing over to Groq');
        providerRef.active = 'groq';
        return res.json(await runGroqTurn(webSearch));
      }
      throw geminiErr;
    }

    const pendingActions = extractPendingActions(interaction.steps);
    const sources = extractCitations(interaction.steps);
    const splitOut = splitReplyAndSpeech(interaction.output_text?.trim() ?? '');
    const reply = formatReplyFallback(splitOut.reply, pendingActions);

    return res.json({
      reply,
      speechText: splitOut.speechText,
      pendingActions,
      sources,
      searchFallbackUsed,
      modelUsed,
      providerUsed: 'gemini' as const,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    logRouteError('/api/ultron/chat', err);
    const mapped = providerRef.active === 'groq' ? mapGroqError(err) : mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

const VISION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Direct, natural conversational answer to the user question in the selected language. Ground every statement in visible evidence.',
    },
    summary: {
      type: 'string',
      description: 'Concise overview of the overall scene or direct answer to the prompt.',
    },
    sceneContext: {
      type: 'string',
      description: 'Deep scene context: setting (indoor/outdoor/digital UI), lighting, depth layers (foreground/midground/background), and environment cues visible in the pixels.',
    },
    overallConfidence: {
      type: 'string',
      description: 'One of high, medium, low reflecting how clearly the image supports the answer.',
    },
    happening: {
      type: 'string',
      description: 'Explanation of what is happening in the image, explicitly citing visible evidence (posture, object positions, lighting, actions). Leave empty if not applicable.',
    },
    entities: {
      type: 'array',
      description: 'Key visible entities across objects, people, animals, buildings, surroundings, and activities.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          category: {
            type: 'string',
            description: 'One of object, person, animal, building, surroundings, activity',
          },
          details: { type: 'string', description: 'Short visible attributes only (color, count, pose, position). Never guess hidden facts.' },
          confidence: {
            type: 'string',
            description: 'confirmed if clearly visible, uncertain if blurry/partial/ambiguous',
          },
        },
        required: ['label', 'category', 'details', 'confidence'],
      },
    },
    relationships: {
      type: 'array',
      description: 'Detailed spatial or functional relationships between entities (who is holding/near/using/facing what, containment, foreground vs background), not a flat list.',
      items: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          relation: { type: 'string' },
          object: { type: 'string' },
          evidence: { type: 'string', description: 'Visible cue supporting this relationship.' },
        },
        required: ['subject', 'relation', 'object', 'evidence'],
      },
    },
    activities: {
      type: 'array',
      description: 'Recognized actions/activities performed by people, animals, or visible systems, each backed by visible cues.',
      items: {
        type: 'object',
        properties: {
          actor: { type: 'string' },
          action: { type: 'string' },
          evidence: { type: 'string' },
          confidence: { type: 'string', description: 'confirmed or uncertain' },
        },
        required: ['actor', 'action', 'evidence', 'confidence'],
      },
    },
    reasoningSteps: {
      type: 'array',
      description: 'Short evidence-based reasoning steps explaining how conclusions were reached from visible pixels.',
      items: {
        type: 'object',
        properties: {
          step: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['step', 'evidence'],
      },
    },
    confirmedObservations: {
      type: 'array',
      description: 'Facts directly and unambiguously visible in the image(s) with concrete visual evidence.',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['claim', 'evidence'],
      },
    },
    uncertainGuesses: {
      type: 'array',
      description: 'Any interpretations that are plausible but not certain due to blur, angle, lighting, or occlusion. Empty array if everything relevant is clearly visible.',
      items: {
        type: 'object',
        properties: {
          guess: { type: 'string' },
          reason: { type: 'string', description: 'Why this cannot be confirmed from the visible pixels.' },
        },
        required: ['guess', 'reason'],
      },
    },
    ocrText: {
      type: 'string',
      description: 'Verbatim visible text transcribed line-by-line in its original script when text is requested or prominently readable. Mark unreadable words as [unclear]. Empty string if no relevant text is visible.',
    },
    documentInfo: {
      type: 'object',
      description: 'Populate when the image contains a document, receipt, invoice, form, label, chart, or screenshot with structured fields. Use empty strings and empty arrays otherwise.',
      properties: {
        docType: { type: 'string' },
        title: { type: 'string' },
        language: { type: 'string' },
        summary: { type: 'string' },
        keyFields: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string' },
              value: { type: 'string' },
              confidence: { type: 'string', description: 'confirmed or uncertain' },
            },
            required: ['key', 'value', 'confidence'],
          },
        },
      },
      required: ['docType', 'title', 'language', 'summary', 'keyFields'],
    },
    comparison: {
      type: 'object',
      description: 'Populate ONLY when 2 or more images are attached. Compare similarities, differences, and changes strictly from visible pixels.',
      properties: {
        overview: { type: 'string' },
        similarities: { type: 'array', items: { type: 'string' } },
        differences: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              aspect: { type: 'string' },
              imageA: { type: 'string' },
              imageB: { type: 'string' },
              evidence: { type: 'string' },
            },
            required: ['aspect', 'imageA', 'imageB', 'evidence'],
          },
        },
        changes: { type: 'array', items: { type: 'string' } },
      },
      required: ['overview', 'similarities', 'differences', 'changes'],
    },
    clarifyingQuestion: {
      type: 'string',
      description: 'If the image or question is unclear, ambiguous, blurry, or cropped, ask ONE short question instead of guessing. Otherwise empty string.',
    },
    suggestedQuestions: {
      type: 'array',
      description: 'Up to 3 short, useful follow-up questions specific to this exact image(s) in the selected language.',
      items: { type: 'string' },
    },
  },
  required: [
    'reply',
    'summary',
    'sceneContext',
    'overallConfidence',
    'happening',
    'entities',
    'relationships',
    'activities',
    'reasoningSteps',
    'confirmedObservations',
    'uncertainGuesses',
    'ocrText',
    'documentInfo',
    'comparison',
    'clarifyingQuestion',
    'suggestedQuestions',
  ],
};

app.post('/api/ultron/vision', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const requestedMode = normalizeVisionMode(body.mode, 'scene');

    type ValidatedImage = { imageBase64: string; mimeType: string; label: string };
    const validatedImages: ValidatedImage[] = [];

    if (Array.isArray(body.images) && body.images.length > 0) {
      for (let i = 0; i < Math.min(4, body.images.length); i++) {
        const raw = body.images[i] as Record<string, unknown> | null;
        if (!raw || typeof raw !== 'object') continue;
        const b64 = sanitizeString(raw.imageBase64, 5_500_000);
        const mime = sanitizeString(raw.mimeType, 40);
        const label = sanitizeString(raw.label, 80) || `Image ${i + 1}`;
        if (!b64 || !ALLOWED_IMAGE_MIMES.has(mime)) {
          return res.status(400).json({ error: `Image ${i + 1} must be a valid JPEG, PNG, or WebP frame.` });
        }
        validatedImages.push({ imageBase64: b64, mimeType: mime, label });
      }
    } else {
      const imageBase64 = sanitizeString(body.imageBase64, 7_000_000);
      const mimeType = sanitizeString(body.mimeType, 40);
      if (!imageBase64 || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return res.status(400).json({ error: 'Please provide a valid JPEG, PNG, or WebP image frame.' });
      }
      validatedImages.push({ imageBase64, mimeType, label: 'Image 1' });
    }

    if (validatedImages.length === 0) {
      return res.status(400).json({ error: 'Please provide at least one valid JPEG, PNG, or WebP image.' });
    }

    if (requestedMode === 'compare' && validatedImages.length < 2) {
      return res.status(400).json({
        error: 'Compare mode needs at least 2 images. Please add another image before comparing.',
      });
    }

    const mode =
      validatedImages.length >= 2 && requestedMode === 'scene' ? 'compare' : requestedMode;

    const defaultPrompt =
      mode === 'compare'
        ? 'Compare these images carefully: describe similarities, concrete differences side-by-side, what changed, and cite visible evidence.'
        : mode === 'document'
        ? 'Read all visible text accurately line-by-line (mark unreadable parts as [unclear]), identify the document type/title, extract key-value fields with confidence, and summarize.'
        : mode === 'ocr'
        ? 'Transcribe all clearly visible text verbatim line-by-line. Mark any unreadable characters as [unclear].'
        : mode === 'food'
        ? 'Identify the visible food or drink, relationships/serving context, confirmed ingredients, uncertain items, and rough nutritional note clearly marked as an estimate.'
        : mode === 'explain'
        ? 'Explain step by step what is happening in this image, screen, page, or diagram using evidence-based reasoning.'
        : 'Perform deep scene understanding: identify setting/lighting/depth, objects, people, animals, buildings, surroundings, activities, object relationships, evidence-based reasoning, and separate confirmed observations from uncertain guesses.';

    const prompt = sanitizeString(body.prompt, 1200) || defaultPrompt;
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    const ocrRequested = Boolean(body.ocrRequested) || detectOcrIntent(prompt, mode);
    const documentRequested = mode === 'document' || detectDocumentIntent(prompt, mode);

    const history: HistoryItem[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (h: unknown): h is HistoryItem =>
              Boolean(h) &&
              typeof h === 'object' &&
              ((h as HistoryItem).role === 'user' || (h as HistoryItem).role === 'assistant') &&
              typeof (h as HistoryItem).text === 'string'
          )
          .slice(-10)
          .map((h: HistoryItem) => ({ role: h.role, text: sanitizeString(h.text, 1000) }))
          .filter((h: HistoryItem) => Boolean(h.text))
      : [];

    const previousAnalysisSummary = buildVisionContextSummary(
      body.previousAnalysis && typeof body.previousAnalysis === 'object'
        ? (body.previousAnalysis as Partial<VisionAnalysis>)
        : null
    );

    const langHint =
      language === 'Hinglish'
        ? 'Respond naturally in Hinglish (Roman Hindi mixed with clean English). Keep verbatim OCR text in its exact original script.'
        : language === 'Hindi'
        ? 'Respond clearly and naturally in Hindi (Devanagari script). Keep verbatim OCR text in its exact original script.'
        : 'Respond clearly and naturally in English. Keep verbatim OCR text in its exact original script.';

    const systemInstruction = [
      'You are OpenUltron Vision, an advanced conversational visual intelligence engine inspecting the exact attached image(s).',
      'Strict grounding & anti-hallucination rules:',
      '1. Only report what is genuinely visible in the pixels. NEVER invent names, brands, off-frame objects, unverified dates, hidden actions, or exact measurements without visible reference.',
      '2. Deep scene understanding: describe setting, lighting, indoor/outdoor/digital context, and depth layers in `sceneContext`.',
      '3. Identify objects, people, animals, buildings, surroundings, and activities with exact category tags: object, person, animal, building, surroundings, activity.',
      '4. Activities & actions: populate `activities` with actor, concrete action, visible evidence, and confidence.',
      '5. Detailed relationships: always explain spatial, containment, and functional RELATIONSHIPS between visible entities in `relationships` with evidence — never just a flat list.',
      '6. Evidence-based reasoning: populate `reasoningSteps` showing how conclusions follow from visible cues.',
      '7. Multi-image comparison: when 2+ images are attached, populate `comparison` with overview, similarities, structured differences (`aspect`, `imageA`, `imageB`, `evidence`), and changes.',
      '8. OCR & Document understanding: transcribe readable text line-by-line in `ocrText` (original script, mark unreadable parts as [unclear]). When the image is a document, receipt, invoice, form, label, or structured screen, populate `documentInfo` with docType, title, language, keyFields (with confidence), and summary.',
      '9. Uncertainty handling: set `overallConfidence` (high/medium/low), separate `confirmedObservations` from `uncertainGuesses` (always explaining why uncertain). If unclear, cropped, or ambiguous, set `clarifyingQuestion` to one short helpful question instead of guessing.',
      '10. Follow-ups: use BOTH the re-attached image(s) and conversation history to answer accurately.',
      `11. Output ONLY valid JSON matching the requested schema. ${langHint}`,
    ].join('\n');

    const promptSections: string[] = [
      `Inspection mode: ${mode} · Attached images: ${validatedImages.length}${ocrRequested ? ' · OCR requested' : ''}${documentRequested ? ' · Document understanding requested' : ''}`,
    ];
    if (previousAnalysisSummary) {
      promptSections.push(`Prior visual memory for this SAME image set:\n${previousAnalysisSummary}`);
    }
    if (history.length > 0) {
      promptSections.push(
        `Conversation so far about this SAME image set:\n${history
          .map((turn) => `${turn.role === 'user' ? 'User' : 'Ultron'}: ${turn.text}`)
          .join('\n')}`
      );
    }
    promptSections.push(`User request: ${prompt}`);
    if (validatedImages.length >= 2) {
      promptSections.push(
        `Compare all ${validatedImages.length} attached images (${validatedImages.map((img) => img.label).join(', ')}) accurately in \`comparison\` using visible evidence only.`
      );
    }
    if (ocrRequested || documentRequested) {
      promptSections.push(
        'Important: Extract all readable text faithfully line-by-line in `ocrText` (mark unreadable characters as [unclear]) and fill `documentInfo.keyFields` when structured fields exist.'
      );
    }

    const inputBlocks: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (validatedImages.length === 1) {
      inputBlocks.push({
        type: 'image',
        mime_type: validatedImages[0].mimeType,
        data: validatedImages[0].imageBase64,
      });
    } else {
      for (const img of validatedImages) {
        inputBlocks.push({ type: 'text', text: `[${img.label}]` });
        inputBlocks.push({ type: 'image', mime_type: img.mimeType, data: img.imageBase64 });
      }
    }
    inputBlocks.push({ type: 'text', text: promptSections.join('\n\n') });

    const startedAt = Date.now();
    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: inputBlocks,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: mode === 'followup' && !ocrRequested && !documentRequested ? 'minimal' : 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: VISION_RESPONSE_SCHEMA,
        },
        store: false,
      },
      '/api/ultron/vision'
    );

    const latencyMs = Date.now() - startedAt;
    const rawText = interaction.output_text?.trim() || '';
    const analysis = parseVisionAnalysis(rawText, {
      mode,
      modelUsed,
      latencyMs,
      imageCount: validatedImages.length,
    });

    return res.json({
      reply: analysis.reply,
      analysis,
      modelUsed,
      latencyMs,
      imageCount: validatedImages.length,
    });
  } catch (err) {
    logRouteError('/api/ultron/vision', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/brief', async (req: Request, res: Response) => {
  let activeProvider: 'gemini' | 'groq' = 'gemini';
  try {
    const body = req.body ?? {};
    const aiProvider = resolveAiProvider(body.aiProvider);
    const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const hasGroq = Boolean(getGroqApiKey());

    if (!hasGemini && !hasGroq) {
      return res.status(503).json({
        error: 'No AI service key is configured yet. Set GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const city = sanitizeString(body.city, 80) || 'New Delhi';
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    const reminders = Array.isArray(body.reminders)
      ? body.reminders.map((r: unknown) => sanitizeString(r, 140)).filter(Boolean).slice(0, 10)
      : [];
    const briefTz = sanitizeTimeZone(body.timeZone);
    const briefClock = formatServerClockSnapshot(briefTz);
    const todayStr = `${briefClock.dateLabel} (${briefClock.timeLabel})`;

    const langHint =
      language === 'Hinglish'
        ? 'Write in crisp, friendly Hinglish.'
        : language === 'Hindi'
        ? 'Write in crisp, natural Hindi.'
        : 'Write in crisp, direct English.';

    const prompt = [
      `Create a short mobile Morning Brief for ${todayStr} in ${city}.`,
      'Include: (1) current weather outlook for the city, (2) 3 brief top tech/world headlines, and (3) a focused plan incorporating the user reminders below.',
      reminders.length > 0 ? `User reminders: ${reminders.join('; ')}` : 'User has no pending reminders.',
      'Keep the entire brief under 160 words so it reads comfortably on a phone screen.',
    ].join('\n');

    const offlinePrompt = [
      `Create a concise mobile Daily Focus Brief for ${todayStr} in ${city}.`,
      reminders.length > 0 ? `User reminders: ${reminders.join('; ')}` : 'User has no pending reminders.',
      'Do NOT invent live weather temperatures or breaking news headlines (live web search is unavailable right now).',
      'Instead, include: (1) a realistic prioritized focus plan based on the reminders, (2) a short productivity cue, and (3) a one-line reminder to check live weather/news when web search quota is active.',
      'Keep the entire brief under 140 words.',
    ].join('\n');

    if ((aiProvider === 'groq' && hasGroq) || (!hasGemini && hasGroq)) {
      activeProvider = 'groq';
      const result = await callGroqChatCompletions({
        model: body.groqModel,
        messages: [
          { role: 'system', content: `You are OpenUltron Mobile preparing a concise daily focus briefing. ${langHint}` },
          { role: 'user', content: offlinePrompt },
        ],
        maxTokens: 512,
      });
      return res.json({
        brief: result.text || 'Morning brief unavailable right now.',
        sources: [],
        liveSearchUsed: false,
        modelUsed: result.modelUsed,
        providerUsed: 'groq',
        generatedAt: new Date().toISOString(),
      });
    }

    let interaction;
    let liveSearchUsed = false;
    let modelUsed = PRIMARY_MODEL;

    if (Date.now() >= searchQuotaBlockedUntil) {
      try {
        interaction = await withTimeout(
          ai.interactions.create({
            model: PRIMARY_MODEL,
            input: prompt,
            system_instruction: `You are OpenUltron Mobile preparing a concise morning briefing. ${langHint}`,
            tools: [{ type: 'google_search' }],
            generation_config: { thinking_level: 'minimal' },
            store: false,
          }),
          4500
        );
        liveSearchUsed = true;
      } catch (searchErr) {
        if (!isQuotaError(searchErr)) throw searchErr;
        searchQuotaBlockedUntil = Date.now() + 15 * 60_000;
        const result = await runInteractionWithFallback(
          {
            input: offlinePrompt,
            system_instruction: `You are OpenUltron Mobile preparing a concise daily focus briefing. ${langHint}`,
            generation_config: { thinking_level: 'minimal' },
            store: false,
          },
          '/api/ultron/brief'
        );
        interaction = result.interaction;
        modelUsed = result.modelUsed;
      }
    } else {
      const result = await runInteractionWithFallback(
        {
          input: offlinePrompt,
          system_instruction: `You are OpenUltron Mobile preparing a concise daily focus briefing. ${langHint}`,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        },
        '/api/ultron/brief'
      );
      interaction = result.interaction;
      modelUsed = result.modelUsed;
    }

    const sources = extractCitations(interaction.steps);
    return res.json({
      brief: interaction.output_text?.trim() || 'Morning brief unavailable right now.',
      sources,
      liveSearchUsed,
      modelUsed,
      providerUsed: 'gemini',
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    logRouteError('/api/ultron/brief', err);
    const mapped = activeProvider === 'groq' ? mapGroqError(err) : mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/pilot', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const goal = sanitizeString(body.goal, 800);
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    if (!goal) {
      return res.status(400).json({ error: 'Please enter a goal for Pilot mode.' });
    }

    const langHint =
      language === 'Hinglish'
        ? 'Write titles and details in natural Hinglish.'
        : language === 'Hindi'
        ? 'Write titles and details in clear Hindi.'
        : 'Write titles and details in crisp English.';

    const startedAt = Date.now();
    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: `Break this goal into 3 to 5 sequential approval-gated actions that OpenUltron Mobile can run.\nGoal: ${goal}`,
        system_instruction: `You are OpenUltron Pilot Mode planner. Output ONLY valid JSON array matching the schema. Allowed kinds: "reminder" (adds a reminder, provide title + dueLabel), "memory" (saves a note to Memory Vault, provide note + category), "timer" (starts countdown timer, provide seconds + label), "brief" (switches to Morning Brief), "note" (informational step the user approves). ${langHint}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                detail: { type: 'string' },
                kind: { type: 'string', description: 'One of reminder, memory, timer, brief, note' },
                dueLabel: { type: 'string' },
                seconds: { type: 'integer' },
                category: { type: 'string' },
              },
              required: ['title', 'detail', 'kind'],
            },
          },
        },
        store: false,
      },
      '/api/ultron/pilot'
    );

    const rawJson = interaction.output_text?.trim() || '[]';
    let parsed: Array<Record<string, unknown>> = [];
    try {
      const candidate = JSON.parse(rawJson);
      if (Array.isArray(candidate)) parsed = candidate;
    } catch {
      parsed = [];
    }

    const validKinds = new Set(['reminder', 'memory', 'timer', 'brief', 'note']);
    const steps = parsed.slice(0, 6).map((item, idx) => {
      const kind = validKinds.has(String(item.kind)) ? String(item.kind) : 'note';
      const title = sanitizeString(item.title, 120) || `Step ${idx + 1}`;
      const detail = sanitizeString(item.detail, 220) || title;
      const payload: Record<string, string | number> = {};
      if (kind === 'reminder') {
        payload.title = title;
        payload.dueLabel = sanitizeString(item.dueLabel, 60) || 'Today';
      } else if (kind === 'memory') {
        payload.note = detail;
        payload.category = ['preference', 'fact', 'work', 'personal'].includes(String(item.category))
          ? String(item.category)
          : 'fact';
      } else if (kind === 'timer') {
        const secs = Number(item.seconds);
        payload.seconds = Number.isFinite(secs) ? Math.max(15, Math.min(36000, Math.round(secs))) : 300;
        payload.label = title;
      }
      return {
        id: `pilot_${Date.now()}_${idx}`,
        title,
        detail,
        kind,
        status: 'pending',
        payload,
      };
    });

    return res.json({
      goal,
      steps,
      modelUsed,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    logRouteError('/api/ultron/pilot', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// OpenUltron DAG Workflow Engine endpoint (ports src/ultron/workflow/engine.py)
app.post('/api/ultron/workflow', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const rawWorkflow = body.workflow as WorkflowDefinition | undefined;
    const initialInput = sanitizeString(body.initialInput, 2000);
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    const reminders = Array.isArray(body.reminders)
      ? body.reminders.slice(0, 12).map((r: unknown) => sanitizeString(r, 160)).filter(Boolean)
      : [];
    const memories = Array.isArray(body.memories)
      ? body.memories.slice(0, 12).map((m: unknown) => sanitizeString(m, 200)).filter(Boolean)
      : [];
    const docs = Array.isArray(body.docs)
      ? body.docs
          .slice(0, 3)
          .map((d: Record<string, unknown>) => ({
            name: sanitizeString(d?.name, 80),
            text: sanitizeString(d?.text, 1200),
          }))
          .filter((d: { name: string; text: string }) => d.name && d.text)
      : [];

    if (!rawWorkflow || !Array.isArray(rawWorkflow.nodes)) {
      return res.status(400).json({ error: 'Invalid workflow definition.' });
    }
    if (rawWorkflow.nodes.length > 8) {
      return res.status(400).json({ error: 'Workflows are capped at 8 nodes in mobile mode.' });
    }

    const validation = validateWorkflow(rawWorkflow);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error || 'Workflow validation failed.' });
    }

    const langHint =
      language === 'Hinglish'
        ? 'Respond in crisp, natural Hinglish.'
        : language === 'Hindi'
        ? 'Respond in clear Hindi.'
        : 'Respond in crisp English.';

    const nodeMap = new Map<string, WorkflowNode>(rawWorkflow.nodes.map((n) => [n.id, n]));
    const stages = executionStages(rawWorkflow);
    const outputs = new Map<string, string>([['_input', initialInput || 'General daily briefing.']]);
    const steps: WorkflowStepResult[] = [];
    let success = true;
    let modelUsed: string | undefined;
    const startedAll = Date.now();

    for (let stageIndex = 0; stageIndex < stages.length; stageIndex++) {
      const stageNodeIds = stages[stageIndex];
      const stageResults = await Promise.all(
        stageNodeIds.map(async (nodeId): Promise<WorkflowStepResult> => {
          const node = nodeMap.get(nodeId)!;
          const t0 = Date.now();
          const preds = getPredecessors(rawWorkflow, nodeId);
          const inputParts =
            preds.length > 0
              ? preds.map((pid) => `[${pid}]: ${outputs.get(pid) ?? ''}`).filter(Boolean)
              : [outputs.get('_input') ?? ''];
          const combinedInput = inputParts.join('\n\n');

          try {
            if (node.nodeType === 'tool') {
              const tool = (node.toolName || '').toLowerCase();
              let out = '';
              if (tool === 'reminders_read') {
                out = reminders.length > 0 ? reminders.map((r: string) => `• ${r}`).join('\n') : 'No active reminders.';
              } else if (tool === 'memory_read') {
                out = memories.length > 0 ? memories.map((m: string) => `• ${m}`).join('\n') : 'Memory vault is empty.';
              } else if (tool === 'docs_read') {
                out =
                  docs.length > 0
                    ? docs.map((d: { name: string; text: string }) => `${d.name}: ${d.text.slice(0, 400)}`).join('\n\n')
                    : 'No local docs uploaded.';
              } else {
                const wfClock = formatServerClockSnapshot(sanitizeTimeZone(body.timeZone));
                out = `${wfClock.dateLabel}, ${wfClock.timeLabel} (${wfClock.timeZone})`;
              }
              return {
                nodeId: node.id,
                label: node.label || node.id,
                nodeType: node.nodeType,
                stageIndex,
                success: true,
                output: out,
                durationMs: Date.now() - t0,
              };
            }

            if (node.nodeType === 'transform') {
              const rawParts =
                preds.length > 0
                  ? preds.map((pid) => outputs.get(pid) ?? '')
                  : [outputs.get('_input') ?? ''];
              return {
                nodeId: node.id,
                label: node.label || node.id,
                nodeType: node.nodeType,
                stageIndex,
                success: true,
                output: applyTransform(node.transformExpr, rawParts),
                durationMs: Date.now() - t0,
              };
            }

            if (node.nodeType === 'condition') {
              const check = evaluateCondition(node.conditionExpr, combinedInput);
              return {
                nodeId: node.id,
                label: node.label || node.id,
                nodeType: node.nodeType,
                stageIndex,
                success: check.passed,
                output: check.passed
                  ? `PASS · ${check.reason}\n\n${combinedInput}`
                  : `STOPPED · ${check.reason}`,
                durationMs: Date.now() - t0,
              };
            }

            // agent / parallel / loop node via Gemini with automatic fallback
            const rolePrompt = sanitizeString(node.prompt, 800) || `Execute step "${node.label || node.id}" concisely.`;
            const { interaction, modelUsed: used } = await runInteractionWithFallback(
              {
                input: `Original user request: ${initialInput || '(none)'}\n\nUpstream stage context:\n${combinedInput.slice(0, 3500)}\n\nTask: ${rolePrompt}`,
                system_instruction: `You are OpenUltron workflow node "${node.id}" (agent profile: ${node.agent || 'simple'}). Be focused, accurate, and concise. ${langHint}`,
                generation_config: { thinking_level: 'low' },
                store: false,
              },
              `/api/ultron/workflow:${node.id}`
            );
            modelUsed = used;
            return {
              nodeId: node.id,
              label: node.label || node.id,
              nodeType: node.nodeType,
              stageIndex,
              success: true,
              output: interaction.output_text?.trim() || 'Completed.',
              durationMs: Date.now() - t0,
            };
          } catch (nodeErr) {
            const mapped = mapGeminiError(nodeErr);
            return {
              nodeId: node.id,
              label: node.label || node.id,
              nodeType: node.nodeType,
              stageIndex,
              success: false,
              output: mapped.message,
              durationMs: Date.now() - t0,
            };
          }
        })
      );

      for (const step of stageResults) {
        steps.push(step);
        outputs.set(step.nodeId, step.output);
        if (!step.success) success = false;
      }
      if (!success) break;
    }

    const lastStep = steps[steps.length - 1];
    return res.json({
      workflowName: rawWorkflow.name,
      success,
      stages,
      steps,
      finalOutput: lastStep?.output || '',
      totalDurationMs: Date.now() - startedAll,
      modelUsed,
    });
  } catch (err) {
    logRouteError('/api/ultron/workflow', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// OpenUltron / OpenJarvis LocalFactStore background fact extractor
// Mirrors `extract_facts` writing durable user facts to `memory_facts.jsonl`.
app.post('/api/ultron/memory/extract', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.json({ facts: [] });
    }

    const body = req.body ?? {};
    const userText = sanitizeString(body.userText, 1200);
    const assistantText = sanitizeString(body.assistantText, 1200);
    if (!userText || userText.length < 8) {
      return res.json({ facts: [] });
    }

    const existingFacts = Array.isArray(body.existingFacts)
      ? body.existingFacts.map((f: unknown) => sanitizeString(f, 200)).filter(Boolean).slice(0, 30)
      : [];

    const { interaction } = await runInteractionWithFallback(
      {
        input: [
          existingFacts.length > 0
            ? `Already known facts (do NOT repeat these):\n${existingFacts.map((f: string) => `- ${f}`).join('\n')}`
            : 'No existing facts yet.',
          `User said: "${userText}"`,
          assistantText ? `Assistant replied: "${assistantText}"` : '',
          'Extract 0 to 2 short, durable facts worth remembering permanently about the user (preferences, name, city, job, device, goals, habits, relationships). Return [] if the turn is just a greeting, question, math, timer, or transient request.',
        ]
          .filter(Boolean)
          .join('\n\n'),
        system_instruction:
          'You are OpenUltron LocalFactStore auto-extractor. Return ONLY a JSON array of objects with "text" (under 140 chars, third-person concise statement like "Lives in Mumbai" or "Prefers tea in the morning") and "category" ("preference" | "fact" | "work" | "personal"). Never invent facts not explicitly stated by the user.',
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                category: { type: 'string' },
              },
              required: ['text', 'category'],
            },
          },
        },
        store: false,
      },
      '/api/ultron/memory/extract'
    );

    const raw = interaction.output_text?.trim() || '[]';
    let parsed: Array<Record<string, unknown>> = [];
    try {
      const candidate = JSON.parse(raw);
      if (Array.isArray(candidate)) parsed = candidate;
    } catch {
      parsed = [];
    }

    const validCats = new Set(['preference', 'fact', 'work', 'personal']);
    const existingSet = new Set(existingFacts.map((f: string) => f.toLowerCase()));
    const facts = parsed
      .slice(0, 2)
      .map((item) => {
        const text = sanitizeString(item.text, 220);
        const category = validCats.has(String(item.category)) ? String(item.category) : 'fact';
        return { text, category, source: 'auto', trust: 'auto' };
      })
      .filter((item) => item.text.length >= 6 && !existingSet.has(item.text.toLowerCase()));

    return res.json({ facts });
  } catch (err) {
    logRouteError('/api/ultron/memory/extract', err);
    return res.json({ facts: [] });
  }
});

function parseRetryAfterMs(message: string): number {
  const match = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!match) return 15 * 60_000;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
  if (!Number.isFinite(totalMs) || totalMs <= 0) return 15 * 60_000;
  return Math.min(24 * 3600_000, Math.max(30_000, Math.ceil(totalMs)));
}

function computeTtsBackoffMs(model: string, baseMs: number, message?: string): number {
  const prev = ttsFailureMeta.get(model)?.failCount ?? 0;
  const failCount = Math.min(10, prev + 1);
  const expMs = Math.min(30 * 60_000, baseMs * Math.pow(2, failCount - 1));
  if (message && /retry in\s+/i.test(message)) {
    return Math.max(expMs, parseRetryAfterMs(message));
  }
  return expMs;
}

function recordTtsModelFailure(model: string, code: string, cooldownMs: number): void {
  const prev = ttsFailureMeta.get(model)?.failCount ?? 0;
  const now = Date.now();
  ttsFailureMeta.set(model, {
    failCount: Math.min(10, prev + 1),
    lastErrorCode: code,
    lastFailedAt: now,
  });
  ttsQuotaBlockedUntil.set(model, Math.max(ttsQuotaBlockedUntil.get(model) ?? 0, now + cooldownMs));
}

function recordTtsModelSuccess(model: string): void {
  ttsQuotaBlockedUntil.delete(model);
  ttsFailureMeta.delete(model);
}

function getTtsRetryAfterSec(now = Date.now()): number {
  let earliest = Infinity;
  for (const model of TTS_MODELS) {
    const blockedUntil = ttsQuotaBlockedUntil.get(model) ?? 0;
    if (blockedUntil < earliest) earliest = blockedUntil;
  }
  if (!Number.isFinite(earliest) || earliest <= now) return 0;
  return Math.max(15, Math.ceil((earliest - now) / 1000));
}

function getElevenLabsApiKey(): string {
  return (process.env.ELEVENLABS_API_KEY || '').trim();
}

function resolveElevenLabsVoiceId(raw: unknown): string {
  const fromReq = typeof raw === 'string' ? raw.trim() : '';
  if (fromReq && ELEVENLABS_VOICE_ID_RE.test(fromReq)) return fromReq;
  const fromEnv = (process.env.ELEVENLABS_VOICE_ID || '').trim();
  if (fromEnv && ELEVENLABS_VOICE_ID_RE.test(fromEnv)) return fromEnv;
  return ELEVENLABS_DEFAULT_VOICE_ID;
}

function resolveElevenLabsModelId(raw: unknown): string {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  return ELEVENLABS_ALLOWED_MODELS.has(candidate) ? candidate : ELEVENLABS_DEFAULT_MODEL;
}

function recordElevenLabsSuccess(): void {
  elevenLabsBlockedUntil = 0;
  elevenLabsFailCount = 0;
  elevenLabsLastErrorCode = '';
}

function recordElevenLabsFailure(code: string, cooldownMs: number): void {
  elevenLabsFailCount = Math.min(10, elevenLabsFailCount + 1);
  elevenLabsLastErrorCode = code;
  elevenLabsBlockedUntil = Math.max(elevenLabsBlockedUntil, Date.now() + cooldownMs);
}

async function fetchElevenLabsAudioOnce(params: {
  apiKey: string;
  voiceId: string;
  modelId: string;
  text: string;
  outputFormat: 'pcm_24000' | 'mp3_44100_128';
  languageCode?: 'hi' | 'en';
}): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ELEVENLABS_TIMEOUT_MS);
  try {
    const url = `${ELEVENLABS_BASE_URL}/v1/text-to-speech/${encodeURIComponent(
      params.voiceId
    )}?output_format=${params.outputFormat}`;
    const supportsLangCode =
      params.modelId === 'eleven_flash_v2_5' || params.modelId === 'eleven_turbo_v2_5';
    const payload: Record<string, unknown> = {
      text: params.text,
      model_id: params.modelId,
      voice_settings: {
        stability: params.languageCode === 'hi' ? 0.58 : 0.52,
        similarity_boost: 0.78,
        style: params.languageCode === 'hi' ? 0.15 : 0.25,
        use_speaker_boost: true,
      },
    };
    if (supportsLangCode && params.languageCode) {
      payload.language_code = params.languageCode;
      payload.apply_text_normalization = 'on';
    }
    return await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': params.apiKey,
        'Content-Type': 'application/json',
        Accept: params.outputFormat === 'pcm_24000' ? 'application/octet-stream' : 'audio/mpeg',
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithElevenLabs(params: {
  text: string;
  voiceId: string;
  modelId: string;
  fxAmount: number;
  languageCode?: 'hi' | 'en';
}): Promise<{ buf: Buffer; contentType: 'audio/wav' | 'audio/mpeg'; modelUsed: string }> {
  const apiKey = getElevenLabsApiKey();
  if (!apiKey) {
    const err = new Error('ElevenLabs API key is not configured on the server.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = 503;
    err.code = 'MISSING_KEY';
    throw err;
  }

  const now = Date.now();
  if (now < elevenLabsBlockedUntil) {
    const retryAfterSec = Math.max(15, Math.ceil((elevenLabsBlockedUntil - now) / 1000));
    const err = new Error(`ElevenLabs is temporarily cooling down. Retry in ~${retryAfterSec}s.`) as Error & {
      status?: number;
      code?: string;
      retryAfterSec?: number;
    };
    err.status = 429;
    err.code = 'TTS_RATE_LIMIT';
    err.retryAfterSec = retryAfterSec;
    throw err;
  }

  const wantPcm = params.fxAmount > 0 && elevenLabsPcmAllowed !== false;
  let outputFormat: 'pcm_24000' | 'mp3_44100_128' = wantPcm ? 'pcm_24000' : 'mp3_44100_128';
  let activeLangCode = params.languageCode;

  try {
    let response = await fetchElevenLabsAudioOnce({
      apiKey,
      voiceId: params.voiceId,
      modelId: params.modelId,
      text: params.text,
      outputFormat,
      languageCode: activeLangCode,
    });

    // Fallback cleanly if model rejects language_code / apply_text_normalization.
    if (response.status === 400 && activeLangCode) {
      const errBody = await response.clone().text().catch(() => '');
      if (/language_code|text_normalization/i.test(errBody)) {
        activeLangCode = undefined;
        response = await fetchElevenLabsAudioOnce({
          apiKey,
          voiceId: params.voiceId,
          modelId: params.modelId,
          text: params.text,
          outputFormat,
        });
      }
    }

    // Free/Starter tiers sometimes disallow raw PCM output; seamlessly switch to MP3.
    if (outputFormat === 'pcm_24000' && (response.status === 400 || response.status === 403)) {
      const errBody = await response.text().catch(() => '');
      if (/output_format|pcm|tier|plan|subscription|pro/i.test(errBody) || response.status === 403) {
        elevenLabsPcmAllowed = false;
        outputFormat = 'mp3_44100_128';
        response = await fetchElevenLabsAudioOnce({
          apiKey,
          voiceId: params.voiceId,
          modelId: params.modelId,
          text: params.text,
          outputFormat,
          languageCode: activeLangCode,
        });
      } else {
        const err = new Error('ElevenLabs rejected the synthesis request.') as Error & {
          status?: number;
          code?: string;
        };
        err.status = response.status;
        err.code = `EL_HTTP_${response.status}`;
        throw err;
      }
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        recordElevenLabsFailure('EL_AUTH', 120_000);
        const err = new Error('ElevenLabs API key is invalid or missing Text to Speech access.') as Error & {
          status?: number;
          code?: string;
        };
        err.status = 503;
        err.code = 'MISSING_KEY';
        throw err;
      }
      if (response.status === 429) {
        const retryHdr = Number(response.headers.get('retry-after'));
        const retryAfterSec =
          Number.isFinite(retryHdr) && retryHdr > 0 ? Math.min(3600, Math.ceil(retryHdr)) : 90;
        recordElevenLabsFailure('EL_RATE_LIMIT', retryAfterSec * 1000);
        const err = new Error('ElevenLabs credit or rate limit reached.') as Error & {
          status?: number;
          code?: string;
          retryAfterSec?: number;
        };
        err.status = 429;
        err.code = 'TTS_RATE_LIMIT';
        err.retryAfterSec = retryAfterSec;
        throw err;
      }
      recordElevenLabsFailure(`EL_HTTP_${response.status}`, 25_000);
      const err = new Error(`ElevenLabs voice error (HTTP ${response.status}).`) as Error & {
        status?: number;
        code?: string;
      };
      err.status = 502;
      err.code = `EL_HTTP_${response.status}`;
      throw err;
    }

    const rawBytes = new Uint8Array(await response.arrayBuffer());
    if (rawBytes.byteLength === 0) {
      recordElevenLabsFailure('EL_EMPTY', 20_000);
      throw new Error('ElevenLabs returned empty audio.');
    }

    recordElevenLabsSuccess();

    if (outputFormat === 'pcm_24000') {
      elevenLabsPcmAllowed = true;
      const wavBytes = wrapPcm16AsWav(rawBytes, 24000, 1);
      const processedWav = params.fxAmount > 0 ? applyUltronFxToWav(wavBytes, params.fxAmount) : wavBytes;
      return {
        buf: Buffer.from(processedWav),
        contentType: 'audio/wav',
        modelUsed: `elevenlabs:${params.modelId}`,
      };
    }

    return {
      buf: Buffer.from(rawBytes),
      contentType: 'audio/mpeg',
      modelUsed: `elevenlabs:${params.modelId}`,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      recordElevenLabsFailure('EL_TIMEOUT', 30_000);
      const timeoutErr = new Error('ElevenLabs synthesis timed out.') as Error & {
        status?: number;
        code?: string;
      };
      timeoutErr.status = 504;
      timeoutErr.code = 'EL_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  }
}

function getTtsServerStatus(now = Date.now()) {
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY);
  const elConfigured = Boolean(getElevenLabsApiKey());
  const elCooldownSec =
    elevenLabsBlockedUntil > now ? Math.ceil((elevenLabsBlockedUntil - now) / 1000) : 0;
  const elevenlabs = {
    configured: elConfigured,
    available: elConfigured && elCooldownSec === 0,
    cooldownSec: elCooldownSec,
    model: ELEVENLABS_DEFAULT_MODEL,
    defaultVoiceId: resolveElevenLabsVoiceId(''),
    failCount: elevenLabsFailCount,
    lastErrorCode: elevenLabsLastErrorCode,
  };

  const buildModel = (model: string) => {
    const blockedUntil = ttsQuotaBlockedUntil.get(model) ?? 0;
    const cooldownSec = blockedUntil > now ? Math.ceil((blockedUntil - now) / 1000) : 0;
    const meta = ttsFailureMeta.get(model);
    return {
      model,
      available: hasGeminiKey && cooldownSec === 0,
      cooldownSec,
      failCount: meta?.failCount ?? 0,
      lastErrorCode: meta?.lastErrorCode ?? '',
    };
  };
  const primary = buildModel(TTS_PRIMARY_MODEL);
  const fallback = buildModel(TTS_FALLBACK_MODEL);
  const hasApiKey = hasGeminiKey || elConfigured;
  const provider = elevenlabs.available
    ? 'elevenlabs'
    : !hasApiKey
    ? 'missing_key'
    : primary.available
    ? 'neural_primary'
    : fallback.available
    ? 'neural_fallback'
    : 'cooldown';
  return {
    hasApiKey,
    provider,
    primary,
    fallback,
    elevenlabs,
    retryAfterSec:
      provider === 'cooldown'
        ? Math.min(
            getTtsRetryAfterSec(now) || 900,
            elCooldownSec > 0 ? elCooldownSec : Number.MAX_SAFE_INTEGER
          )
        : 0,
    cacheSize: ttsCache.size,
  };
}

async function runTtsWithFallback(params: {
  text: string;
  voice: string;
  isHi: boolean;
  style: string;
}): Promise<{ b64: string; modelUsed: string }> {
  const { text, voice, isHi, style } = params;
  const now = Date.now();
  const candidates = TTS_MODELS.filter((m) => now >= (ttsQuotaBlockedUntil.get(m) ?? 0));

  // Fast circuit-breaker: if every neural TTS model is currently cooling down,
  // fail immediately (<5ms) instead of waiting on guaranteed 429s or retry loops.
  if (candidates.length === 0) {
    const retryAfterSec = getTtsRetryAfterSec(now);
    const err = new Error(
      `Neural voice quota is temporarily reached across both models. Retry in ~${retryAfterSec}s.`
    ) as Error & { status?: number; retryAfterSec?: number; code?: string };
    err.status = 429;
    err.retryAfterSec = retryAfterSec;
    err.code = 'TTS_RATE_LIMIT';
    throw err;
  }

  let lastErr: unknown = null;

  for (const model of candidates) {
    if (Date.now() < (ttsQuotaBlockedUntil.get(model) ?? 0)) {
      continue;
    }
    try {
      const requestPromise = audioAi.interactions.create({
        model,
        input: [
          {
            type: 'text',
            text,
            annotations: [{ type: 'speech_metadata', style }],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: isHi ? 'hi-IN' : 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      // Capture late SDK retry-exhaustion details if our timeout wins the race
      requestPromise.catch((lateErr) => {
        if (isQuotaError(lateErr)) {
          const { message } = extractErrorDetails(lateErr);
          const cooldown = computeTtsBackoffMs(model, 60_000, message);
          recordTtsModelFailure(model, 'TTS_RATE_LIMIT', cooldown);
          console.warn(`[/api/ultron/speak] ${model} quota blocked for ${Math.round(cooldown / 1000)}s`);
        }
      });

      const interaction = await withTimeout(requestPromise, TTS_ATTEMPT_TIMEOUT_MS);
      const b64 = interaction.output_audio?.data;
      if (!b64) {
        lastErr = new Error(`No audio returned by ${model}.`);
        recordTtsModelFailure(model, 'EMPTY_AUDIO', computeTtsBackoffMs(model, 20_000));
        continue;
      }
      recordTtsModelSuccess(model);
      return { b64, modelUsed: model };
    } catch (err) {
      lastErr = err;
      const { message, status } = extractErrorDetails(err);
      if (isQuotaError(err)) {
        const isTimeout = message.includes('timed out');
        const cooldown = computeTtsBackoffMs(model, isTimeout ? 45_000 : 60_000, isTimeout ? undefined : message);
        recordTtsModelFailure(model, isTimeout ? 'TTS_TIMEOUT' : 'TTS_RATE_LIMIT', cooldown);
        console.warn(
          `[/api/ultron/speak] ${model} ${isTimeout ? 'timed out (possible 429 retry)' : `hit quota (${status})`}; backoff ${Math.round(cooldown / 1000)}s, trying fallback`
        );
        continue;
      }
      if (isRetryableError(err)) {
        const cooldown = computeTtsBackoffMs(model, 20_000);
        recordTtsModelFailure(model, `HTTP_${status || 503}`, cooldown);
        console.warn(`[/api/ultron/speak] ${model} transient error (${status}); backoff ${Math.round(cooldown / 1000)}s, trying fallback`);
        continue;
      }
      throw err;
    }
  }

  throw lastErr ?? new Error('All neural TTS models are temporarily unavailable.');
}

// Secret-free voice provider health endpoint for Settings status panel
app.get('/api/ultron/speak/status', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json(getTtsServerStatus());
});

// Secret-free ElevenLabs voice catalog proxy (5-minute cache)
app.get('/api/ultron/voices/elevenlabs', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const apiKey = getElevenLabsApiKey();
  const defaultVoiceId = resolveElevenLabsVoiceId('');
  if (!apiKey) {
    return res.json({ configured: false, voices: [], defaultVoiceId });
  }

  const now = Date.now();
  if (elevenLabsVoicesCache && now - elevenLabsVoicesCache.fetchedAt < ELEVENLABS_VOICES_TTL_MS) {
    return res.json({
      configured: true,
      voices: elevenLabsVoicesCache.voices,
      defaultVoiceId,
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ELEVENLABS_TIMEOUT_MS);
  try {
    const upstream = await fetch(`${ELEVENLABS_BASE_URL}/v1/voices`, {
      method: 'GET',
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!upstream.ok) {
      return res.status(upstream.status === 401 || upstream.status === 403 ? 503 : 502).json({
        configured: true,
        voices: [],
        defaultVoiceId,
        error:
          upstream.status === 401 || upstream.status === 403
            ? 'ElevenLabs API key needs Voices Read permission.'
            : 'Could not load voices from ElevenLabs.',
      });
    }
    const payload = (await upstream.json()) as {
      voices?: Array<{
        voice_id?: string;
        name?: string;
        category?: string;
        description?: string;
        labels?: { accent?: string; gender?: string };
      }>;
    };
    const voices = Array.isArray(payload.voices)
      ? payload.voices
          .filter(
            (v) =>
              typeof v?.voice_id === 'string' &&
              ELEVENLABS_VOICE_ID_RE.test(v.voice_id) &&
              typeof v?.name === 'string' &&
              v.name.trim().length > 0
          )
          .slice(0, 60)
          .map((v) => ({
            id: v.voice_id!.trim(),
            name: v.name!.trim().slice(0, 80),
            category: typeof v.category === 'string' ? v.category.slice(0, 32) : 'premade',
            accent: typeof v.labels?.accent === 'string' ? v.labels.accent.slice(0, 32) : undefined,
            gender: typeof v.labels?.gender === 'string' ? v.labels.gender.slice(0, 24) : undefined,
            description:
              typeof v.description === 'string' && v.description.trim()
                ? v.description.trim().slice(0, 140)
                : undefined,
          }))
      : [];

    elevenLabsVoicesCache = { fetchedAt: now, voices };
    return res.json({ configured: true, voices, defaultVoiceId });
  } catch {
    return res.status(502).json({
      configured: true,
      voices: [],
      defaultVoiceId,
      error: 'Network error while fetching ElevenLabs voices.',
    });
  } finally {
    clearTimeout(timer);
  }
});

const HINDI_SCRIPT_CACHE_MAX = 300;
const HINDI_SCRIPT_TIMEOUT_MS = 2_000;
const hindiScriptCache = new Map<string, string>();

async function toSpokenHindiScript(text: string): Promise<{ spokenText: string; script: 'devanagari' | 'original' }> {
  if (hasDevanagari(text)) {
    return { spokenText: text, script: 'devanagari' };
  }
  if (!process.env.GEMINI_API_KEY) {
    return { spokenText: text, script: 'original' };
  }
  const cached = hindiScriptCache.get(text);
  if (cached) {
    hindiScriptCache.delete(text);
    hindiScriptCache.set(text, cached);
    return { spokenText: cached, script: 'devanagari' };
  }
  try {
    const reqPromise = ai.interactions.create({
      model: FALLBACK_MODEL,
      system_instruction:
        'You are a Hindi speech-pronunciation normalizer. Convert the user Roman Hinglish text into natural, accurate spoken Devanagari Hindi (हिन्दी) so a Hindi TTS voice pronounces every word properly. ' +
        'Rules: Keep exact meaning and tone. Transliterate Hindi words into crisp Devanagari with accurate matras (e.g., "Main Ultron hoon. Bataiye sir, aaj kya madad karoon?" -> "मैं अल्ट्रॉन हूँ। बताइए सर, आज क्या मदद करूँ?", "Boss, aaj apki aawaj thodi moti aa rahi hai" -> "बॉस, आज आपकी आवाज़ थोड़ी मोटी आ रही है।"). ' +
        'Transliterate "Ultron" as "अल्ट्रॉन", "Boss" as "बॉस", "Sir" as "सर". Keep genuine technical English terms, brand names, acronyms, and URLs readable (e.g., "timer", "WiFi", "email", "PDF", "Google", "Chrome", "API"). ' +
        'Write short Hindi numbers cleanly in Hindi words if natural for speech (e.g., "10 sec" -> "दस सेकंड"). Output ONLY the final spoken text line with no quotes, labels, or explanations.',
      input: text,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const interaction = await withTimeout(reqPromise, HINDI_SCRIPT_TIMEOUT_MS);
    const out = cleanTextForSpeech(interaction.output_text?.trim() ?? '');
    if (out && hasDevanagari(out) && out.length <= Math.max(60, text.length * 3.5)) {
      if (hindiScriptCache.size >= HINDI_SCRIPT_CACHE_MAX) {
        const oldest = hindiScriptCache.keys().next().value;
        if (oldest) hindiScriptCache.delete(oldest);
      }
      hindiScriptCache.set(text, out);
      return { spokenText: out, script: 'devanagari' };
    }
  } catch {
    // Graceful fallback to original text so TTS never stalls
  }
  return { spokenText: text, script: 'original' };
}

// Ultron voice endpoint (auto-routes Hindi/Hinglish to native Gemini hi-IN; English uses ElevenLabs with Gemini failover)
app.post('/api/ultron/speak', async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const rawText = sanitizeString(body.text, 1200);
    const text = cleanTextForSpeech(rawText);
    if (!text) {
      return res.status(400).json({ error: 'Text is required for Ultron speech synthesis.' });
    }

    const prefRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : 'auto';
    const providerPref: 'auto' | 'elevenlabs' | 'gemini' =
      prefRaw === 'elevenlabs' || prefRaw === 'gemini' ? prefRaw : 'auto';

    const reqLanguage =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language)
        ? String(body.language)
        : '';

    const hasElevenLabs = Boolean(getElevenLabsApiKey());
    const hasGemini = Boolean(process.env.GEMINI_API_KEY);

    if (!hasElevenLabs && !hasGemini) {
      return res.status(503).json({
        error: 'Voice synthesis is not configured on the server.',
        code: 'MISSING_KEY',
      });
    }
    if (providerPref === 'elevenlabs' && !hasElevenLabs) {
      return res.status(503).json({
        error: 'ElevenLabs API key is not configured on the server.',
        code: 'MISSING_KEY',
      });
    }
    if (providerPref === 'gemini' && !hasGemini) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        code: 'MISSING_KEY',
      });
    }

    const fxRaw = Number(body.fxAmount);
    const fxAmount = Number.isFinite(fxRaw) ? Math.max(0, Math.min(2, fxRaw)) : 0;
    const isHi = reqLanguage === 'Hindi' || isHindiText(text);
    const elVoiceId = resolveElevenLabsVoiceId(body.elevenLabsVoiceId);
    const elModelId = resolveElevenLabsModelId(body.elevenLabsModel);

    // In Auto mode, prefer ElevenLabs Flash v2.5 with Devanagari + language_code='hi' for Hindi/Hinglish
    // so voice replies arrive in ~0.3-0.5s instead of waiting on slow/rate-limited Gemini TTS timeouts.
    // Users can still pick Gemini Charon manually in Settings -> Voice, and Gemini stays as failover.
    const tryElevenLabsFirst =
      hasElevenLabs && (providerPref === 'elevenlabs' || providerPref === 'auto');
    const effectiveElModelId =
      providerPref === 'auto' && isHi ? 'eleven_flash_v2_5' : elModelId;

    const langTag = isHi ? 'hi-IN' : 'en-US';
    const cacheKey = tryElevenLabsFirst
      ? `el|${elVoiceId}|${effectiveElModelId}|${langTag}|${fxAmount.toFixed(1)}|${text}`
      : `Charon|${langTag}|${fxAmount.toFixed(1)}|${text}`;

    const cached = ttsCache.get(cacheKey);
    if (cached) {
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, cached);
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Content-Length', String(cached.buf.byteLength));
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Ultron-Voice-Cache', 'hit');
      res.setHeader('X-Ultron-Voice-Lang', langTag);
      res.setHeader('X-Ultron-Voice-Model', cached.modelUsed);
      return res.send(cached.buf);
    }

    // Convert Roman Hinglish to Devanagari right before TTS so BOTH Gemini hi-IN and ElevenLabs pronounce Hindi accurately.
    let spokenText = text;
    let scriptUsed: 'devanagari' | 'original' = hasDevanagari(text) ? 'devanagari' : 'original';
    if (isHi && !hasDevanagari(text)) {
      const normalized = await toSpokenHindiScript(text);
      spokenText = normalized.spokenText;
      scriptUsed = normalized.script;
    }

    let outBuf: Buffer | null = null;
    let outType: 'audio/wav' | 'audio/mpeg' = 'audio/wav';
    let modelUsed = '';

    if (tryElevenLabsFirst) {
      try {
        const elResult = await synthesizeWithElevenLabs({
          text: spokenText,
          voiceId: elVoiceId,
          modelId: effectiveElModelId,
          fxAmount,
          languageCode: isHi ? 'hi' : 'en',
        });
        outBuf = elResult.buf;
        outType = elResult.contentType;
        modelUsed = elResult.modelUsed;
      } catch (elErr) {
        if (providerPref === 'elevenlabs' || !hasGemini) {
          throw elErr;
        }
        console.warn('[/api/ultron/speak] ElevenLabs failed; falling back to Gemini TTS');
      }
    }

    if (!outBuf) {
      if (!hasGemini) {
        return res.status(503).json({ error: 'Voice provider is temporarily unavailable.', code: 'MISSING_KEY' });
      } else {
        const style = isHi
          ? 'Native Indian male voice speaking fluent, natural Hindi in clear Devanagari pronunciation with accurate matras, crisp retroflex consonants, warm calm conversational pace, and zero Western or British accent.'
          : 'Warm, natural, calm, clear human-sounding male voice speaking steadily at a conversational pace.';
        try {
          const geminiResult = await runTtsWithFallback({
            text: spokenText,
            voice: 'Charon',
            isHi,
            style,
          });
          const rawWav = new Uint8Array(Buffer.from(geminiResult.b64, 'base64'));
          outBuf = Buffer.from(applyUltronFxToWav(rawWav, fxAmount));
          outType = 'audio/wav';
          modelUsed = geminiResult.modelUsed;
        } catch (gemErr) {
          if (providerPref === 'gemini' || !hasElevenLabs) {
            throw gemErr;
          }
          console.warn('[/api/ultron/speak] Gemini Hindi TTS failed; falling back to ElevenLabs Flash v2.5');
          const elResult = await synthesizeWithElevenLabs({
            text: spokenText,
            voiceId: elVoiceId,
            modelId: isHi ? 'eleven_flash_v2_5' : elModelId,
            fxAmount,
            languageCode: isHi ? 'hi' : 'en',
          });
          outBuf = elResult.buf;
          outType = elResult.contentType;
          modelUsed = elResult.modelUsed;
        }
      }
    }

    const finalCacheKey = modelUsed.startsWith('elevenlabs:')
      ? `el|${elVoiceId}|${effectiveElModelId}|${langTag}|${fxAmount.toFixed(1)}|${text}`
      : `Charon|${langTag}|${fxAmount.toFixed(1)}|${text}`;

    if (ttsCache.size >= TTS_CACHE_MAX) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(finalCacheKey, { buf: outBuf, modelUsed, contentType: outType });

    res.setHeader('Content-Type', outType);
    res.setHeader('Content-Length', String(outBuf.byteLength));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Ultron-Voice-Fx', fxAmount.toFixed(1));
    res.setHeader('X-Ultron-Voice-Lang', langTag);
    res.setHeader('X-Ultron-Voice-Script', scriptUsed);
    res.setHeader('X-Ultron-Voice-Model', modelUsed);
    return res.send(outBuf);
  } catch (err) {
    const errCode = (err as { code?: string })?.code;
    if (errCode !== 'TTS_RATE_LIMIT') {
      logRouteError('/api/ultron/speak', err);
    }
    if (isQuotaError(err) || errCode === 'TTS_RATE_LIMIT') {
      const retryAfterSec =
        (err as { retryAfterSec?: number })?.retryAfterSec ||
        getTtsRetryAfterSec() ||
        900;
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Ultron voice quota is temporarily reached. Showing text reply instead.',
        code: 'TTS_RATE_LIMIT',
        retryAfterSec,
      });
    }
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

const VALID_LOCATION_IDS = new Set(SMALLVILLE_LOCATIONS.map((l) => l.id));

// Stanford Generative Agents (Smallville) — Step cognition & optional social dialogue
app.post('/api/ultron/sim/step', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI service key is not configured yet.', code: 'MISSING_KEY' });
    }
    const body = req.body ?? {};
    const agent = body.agent && typeof body.agent === 'object' ? (body.agent as Record<string, unknown>) : null;
    if (!agent) return res.status(400).json({ error: 'Agent profile is required.' });

    const name = sanitizeString(agent.name, 80) || 'Agent';
    const role = sanitizeString(agent.role, 80) || 'Resident';
    const traits = sanitizeString(agent.traits, 180) || 'curious, thoughtful';
    const currentLocationId = VALID_LOCATION_IDS.has(String(agent.currentLocationId))
      ? String(agent.currentLocationId)
      : 'hobbs_cafe';
    const currentAction = sanitizeString(agent.currentAction, 180);
    const simTimeLabel = sanitizeString(body.simTimeLabel, 60) || 'Day 1 · 9:00 AM';
    const eventText = sanitizeString(body.eventText, 240);
    const plannedActivity = sanitizeString(body.plannedActivity, 180);
    const plannedLocationId = VALID_LOCATION_IDS.has(String(body.plannedLocationId))
      ? String(body.plannedLocationId)
      : currentLocationId;

    const memories = Array.isArray(body.memories)
      ? body.memories.slice(0, 10).map((m: unknown) => sanitizeString(m, 220)).filter(Boolean)
      : [];
    const nearbyAgent =
      body.nearbyAgent && typeof body.nearbyAgent === 'object'
        ? {
            name: sanitizeString((body.nearbyAgent as Record<string, unknown>).name, 80),
            role: sanitizeString((body.nearbyAgent as Record<string, unknown>).role, 80),
            traits: sanitizeString((body.nearbyAgent as Record<string, unknown>).traits, 160),
          }
        : null;

    const locationCatalog = SMALLVILLE_LOCATIONS.map((l) => `${l.id} (${l.name})`).join(', ');
    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Time: ${simTimeLabel}`,
          `Agent: ${name} (${role}). Traits: ${traits}.`,
          `Currently at: ${currentLocationId}. Current action: ${currentAction || 'idle'}.`,
          plannedActivity ? `Scheduled plan: go to ${plannedLocationId} to ${plannedActivity}.` : '',
          eventText ? `New event observed nearby: "${eventText}"` : '',
          nearbyAgent?.name
            ? `Nearby resident at the same location: ${nearbyAgent.name} (${nearbyAgent.role}, ${nearbyAgent.traits}).`
            : 'No other resident is currently at this location.',
          memories.length > 0 ? `Top recalled memories:\n${memories.map((m: string) => `- ${m}`).join('\n')}` : '',
          `Allowed locationId values: ${locationCatalog}.`,
          'Decide what this agent does next (react to any event or stay on schedule), write a concise 1-sentence observation to log in their memory stream, score its importance 1-10, and if a nearby resident is present include a short natural 2-line greeting/exchange.',
        ]
          .filter(Boolean)
          .join('\n'),
        system_instruction:
          'You simulate believable human behavior for Stanford Generative Agents (Smallville). Return ONLY valid JSON matching the schema.',
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              locationId: { type: 'string' },
              action: { type: 'string' },
              observation: { type: 'string' },
              importance: { type: 'integer' },
              dialogueLine: { type: 'string' },
              replyLine: { type: 'string' },
            },
            required: ['locationId', 'action', 'observation', 'importance'],
          },
        },
        store: false,
      },
      '/api/ultron/sim/step'
    );

    const parsed = parseModelJson<Record<string, unknown>>(interaction.output_text, {});
    const locationId = VALID_LOCATION_IDS.has(String(parsed.locationId))
      ? String(parsed.locationId)
      : plannedLocationId;
    const action = sanitizeString(parsed.action, 180) || plannedActivity || currentAction || 'Walking around town';
    const observation = sanitizeString(parsed.observation, 260) || `${name} is at ${locationId}: ${action}`;
    const importanceRaw = Number(parsed.importance);
    const importance = Number.isFinite(importanceRaw) ? Math.max(1, Math.min(10, Math.round(importanceRaw))) : 5;
    const dialogueLine = nearbyAgent?.name ? sanitizeString(parsed.dialogueLine, 220) : '';
    const replyLine = nearbyAgent?.name ? sanitizeString(parsed.replyLine, 220) : '';

    return res.json({ locationId, action, observation, importance, dialogueLine, replyLine, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/sim/step', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Stanford Generative Agents — Reflection synthesis
app.post('/api/ultron/sim/reflect', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI service key is not configured yet.', code: 'MISSING_KEY' });
    }
    const body = req.body ?? {};
    const agentName = sanitizeString(body.agentName, 80) || 'Agent';
    const traits = sanitizeString(body.traits, 180);
    const memories = Array.isArray(body.memories)
      ? body.memories
          .slice(0, 14)
          .filter((m: unknown): m is { id: string; description: string } => Boolean(m && typeof m === 'object'))
          .map((m: { id: unknown; description: unknown }) => ({
            id: sanitizeString(m.id, 60),
            description: sanitizeString(m.description, 260),
          }))
          .filter((m: { id: string; description: string }) => m.id && m.description)
      : [];

    if (memories.length < 2) {
      return res.status(400).json({ error: 'Need at least 2 memories to synthesize reflections.' });
    }

    const validIds = new Set(memories.map((m: { id: string }) => m.id));
    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Statements about ${agentName} (${traits || 'resident'}):`,
          ...memories.map((m: { id: string; description: string }) => `[${m.id}] ${m.description}`),
          'What 2 high-level insights or reflections can you infer from the statements above? Cite the supporting memory IDs in evidenceIds.',
        ].join('\n'),
        system_instruction:
          'You implement the Reflection step from Stanford Generative Agents (Park et al., 2023). Synthesize concise, third-person psychological/social insights grounded strictly in the listed memories. Return ONLY valid JSON matching the schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                insight: { type: 'string' },
                importance: { type: 'integer' },
                evidenceIds: { type: 'array', items: { type: 'string' } },
              },
              required: ['insight', 'importance', 'evidenceIds'],
            },
          },
        },
        store: false,
      },
      '/api/ultron/sim/reflect'
    );

    const parsed = parseModelJson<Array<Record<string, unknown>>>(interaction.output_text, []);
    const reflections = (Array.isArray(parsed) ? parsed : [])
      .slice(0, 3)
      .map((item) => {
        const insight = sanitizeString(item.insight, 280);
        const impRaw = Number(item.importance);
        const importance = Number.isFinite(impRaw) ? Math.max(6, Math.min(10, Math.round(impRaw))) : 8;
        const evidenceIds = Array.isArray(item.evidenceIds)
          ? item.evidenceIds.map((id) => String(id)).filter((id) => validIds.has(id)).slice(0, 4)
          : [];
        return { insight, importance, evidenceIds };
      })
      .filter((r) => Boolean(r.insight));

    return res.json({ reflections, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/sim/reflect', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Stanford Generative Agents — Direct in-character interview grounded in retrieved memories
app.post('/api/ultron/sim/interview', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI service key is not configured yet.', code: 'MISSING_KEY' });
    }
    const body = req.body ?? {};
    const agent = body.agent && typeof body.agent === 'object' ? (body.agent as Record<string, unknown>) : null;
    const question = sanitizeString(body.question, 600);
    if (!agent || !question) {
      return res.status(400).json({ error: 'Agent profile and question are required.' });
    }

    const name = sanitizeString(agent.name, 80) || 'Resident';
    const role = sanitizeString(agent.role, 80);
    const traits = sanitizeString(agent.traits, 180);
    const bio = sanitizeString(agent.bio, 280);
    const currentLocation = sanitizeString(agent.currentLocation, 80);
    const currentAction = sanitizeString(agent.currentAction, 180);
    const simTimeLabel = sanitizeString(body.simTimeLabel, 60);
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'English';
    const memories = Array.isArray(body.memories)
      ? body.memories.slice(0, 10).map((m: unknown) => sanitizeString(m, 260)).filter(Boolean)
      : [];

    const langHint =
      language === 'Hinglish'
        ? 'If the user asks in Hindi/Hinglish, reply naturally in Hinglish; otherwise match the user language.'
        : language === 'Hindi'
        ? 'Reply naturally in Hindi.'
        : 'Reply in natural conversational English.';

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Time: ${simTimeLabel}`,
          `You are ${name} (${role}), currently at ${currentLocation} (${currentAction}).`,
          `Traits: ${traits}. Bio: ${bio}`,
          memories.length > 0
            ? `Your most relevant recalled memories & reflections:\n${memories.map((m: string) => `- ${m}`).join('\n')}`
            : 'No memories recalled yet.',
          `A visitor asks you: "${question}"`,
          'Answer authentically in first person in 1 to 3 short sentences, referencing your memories and current plans naturally.',
        ].join('\n'),
        system_instruction: `Stay fully in character as ${name} inside the Smallville generative agent simulation. Never break character or mention prompts/LLMs. ${langHint}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      },
      '/api/ultron/sim/interview'
    );

    const reply = interaction.output_text?.trim() || `${name} smiles thoughtfully and considers your question.`;
    return res.json({ reply, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/sim/interview', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Stanford Generative Agents — Hierarchical Daily Plan generator
app.post('/api/ultron/sim/plan', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI service key is not configured yet.', code: 'MISSING_KEY' });
    }
    const body = req.body ?? {};
    const agentName = sanitizeString(body.agentName, 80) || 'Agent';
    const role = sanitizeString(body.role, 80) || 'Resident';
    const traits = sanitizeString(body.traits, 180);
    const reflections = Array.isArray(body.reflections)
      ? body.reflections.slice(0, 8).map((r: unknown) => sanitizeString(r, 220)).filter(Boolean)
      : [];
    const locationCatalog = SMALLVILLE_LOCATIONS.map((l) => `${l.id} (${l.name})`).join(', ');

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Create a believable 5-block daily schedule from 8:00 AM (startMin 480) to 9:00 PM (1260) for ${agentName} (${role}, traits: ${traits}).`,
          reflections.length > 0 ? `Recent memories & reflections:\n${reflections.map((r: string) => `- ${r}`).join('\n')}` : '',
          `Use ONLY these locationId values: ${locationCatalog}.`,
        ]
          .filter(Boolean)
          .join('\n'),
        system_instruction:
          'You create coherent daily plans for Stanford Generative Agents. Return ONLY valid JSON array of 5 sequential schedule blocks matching the schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                startMin: { type: 'integer' },
                durationMin: { type: 'integer' },
                locationId: { type: 'string' },
                activity: { type: 'string' },
              },
              required: ['startMin', 'durationMin', 'locationId', 'activity'],
            },
          },
        },
        store: false,
      },
      '/api/ultron/sim/plan'
    );

    const parsed = parseModelJson<Array<Record<string, unknown>>>(interaction.output_text, []);
    const plan = (Array.isArray(parsed) ? parsed : [])
      .slice(0, 6)
      .map((item, idx) => ({
        id: `plan_${Date.now()}_${idx}`,
        startMin: Math.max(360, Math.min(1380, Math.round(Number(item.startMin) || 480 + idx * 150))),
        durationMin: Math.max(30, Math.min(360, Math.round(Number(item.durationMin) || 120))),
        locationId: VALID_LOCATION_IDS.has(String(item.locationId)) ? String(item.locationId) : 'oak_park',
        activity: sanitizeString(item.activity, 180) || 'Spend time in town',
      }))
      .sort((a, b) => a.startMin - b.startMin);

    return res.json({ plan, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/sim/plan', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// ---------------------------------------------------------------------------
// Letta (MemGPT) Stateful Agent OS Endpoints
// 1. /api/ultron/letta/step  — Multi-step heartbeat loop with self-editing memory tools
// 2. /api/ultron/letta/sleep — Sleep-time subconscious memory consolidation
// 3. /api/ultron/letta/embed — Real Gemini embeddings (gemini-embedding-2) for Archival DB
// ---------------------------------------------------------------------------

function extractThoughtText(steps: unknown): string {
  if (!Array.isArray(steps)) return '';
  const parts: string[] = [];
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; summary?: Array<{ type?: string; text?: string }> };
    if (s.type === 'thought' && Array.isArray(s.summary)) {
      const txt = s.summary
        .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text!)
        .join('')
        .trim();
      if (txt) parts.push(txt);
    }
  }
  return parts.join('\n').slice(0, 900);
}

function buildLettaToolDeclarations(enabledTools: LettaToolDef[]) {
  const names = new Set(enabledTools.filter((t) => t.enabled).map((t) => t.name));
  const declarations: Array<{
    type: 'function';
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }> = [];

  if (names.has('core_memory_append')) {
    declarations.push({
      type: 'function',
      name: 'core_memory_append',
      description: 'Append text to an editable in-context Core Memory block (such as human, persona, or a custom block).',
      parameters: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Exact block label, e.g. human or persona.' },
          content: { type: 'string', description: 'Short fact or update to append.' },
          request_heartbeat: { type: 'boolean', description: 'Set true to continue reasoning after this tool call.' },
        },
        required: ['label', 'content'],
      },
    });
  }

  if (names.has('core_memory_replace')) {
    declarations.push({
      type: 'function',
      name: 'core_memory_replace',
      description: 'Replace an exact substring inside an editable Core Memory block.',
      parameters: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Exact block label.' },
          old_content: { type: 'string', description: 'Existing substring to replace.' },
          new_content: { type: 'string', description: 'Replacement text.' },
          request_heartbeat: { type: 'boolean', description: 'Set true to continue reasoning after this tool call.' },
        },
        required: ['label', 'old_content', 'new_content'],
      },
    });
  }

  if (names.has('archival_memory_insert')) {
    declarations.push({
      type: 'function',
      name: 'archival_memory_insert',
      description: 'Store a detailed note, fact, or document passage into long-term Archival Memory.',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'Passage to persist in archival storage.' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Short lowercase tags.' },
          request_heartbeat: { type: 'boolean', description: 'Set true to continue reasoning after inserting.' },
        },
        required: ['content'],
      },
    });
  }

  if (names.has('archival_memory_search')) {
    declarations.push({
      type: 'function',
      name: 'archival_memory_search',
      description: 'Search long-term Archival Memory for passages relevant to a query.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query keywords.' },
          top_k: { type: 'integer', description: 'Max passages to return (1-8).' },
          request_heartbeat: { type: 'boolean', description: 'Set true to read results and continue thinking.' },
        },
        required: ['query'],
      },
    });
  }

  if (names.has('conversation_search')) {
    declarations.push({
      type: 'function',
      name: 'conversation_search',
      description: 'Search past Recall Memory messages by keyword.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords to look up in older conversation history.' },
          request_heartbeat: { type: 'boolean', description: 'Set true to continue reasoning with the recalled messages.' },
        },
        required: ['query'],
      },
    });
  }

  if (names.has('send_message')) {
    declarations.push({
      type: 'function',
      name: 'send_message',
      description: 'Send the final reply to the user and finish the current heartbeat loop.',
      parameters: {
        type: 'object',
        properties: {
          message: { type: 'string', description: 'The response text visible to the user.' },
        },
        required: ['message'],
      },
    });
  }

  for (const tool of enabledTools) {
    if (!tool.builtIn && tool.enabled && tool.name) {
      declarations.push({
        type: 'function',
        name: normalizeBlockLabel(tool.name),
        description: tool.description || `Custom tool ${tool.name}`,
        parameters: {
          type: 'object',
          properties: {
            input: { type: 'string', description: `Input payload matching ${tool.parametersHint || '{ input }'}` },
            request_heartbeat: { type: 'boolean', description: 'Set true to continue reasoning after this tool call.' },
          },
        },
      });
    }
  }

  return declarations;
}

app.post('/api/ultron/letta/step', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const message = sanitizeString(body.message, 3000);
    if (!message) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const rawAgent = body.agent && typeof body.agent === 'object' ? (body.agent as Record<string, unknown>) : {};
    const agentName = sanitizeString(rawAgent.name, 60) || 'Letta Agent';
    const systemPrompt =
      sanitizeString(rawAgent.systemPrompt, 2600) ||
      'You are a stateful Letta (MemGPT) OS agent with Core Memory, Recall Memory, and Archival Memory.';
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';

    let workingBlocks: MemoryBlock[] = Array.isArray(rawAgent.coreMemory)
      ? rawAgent.coreMemory.slice(0, 12).map((b: Record<string, unknown>, idx: number) => ({
          id: sanitizeString(b?.id, 60) || `blk_${idx}`,
          label: normalizeBlockLabel(String(b?.label || `block_${idx}`)) || `block_${idx}`,
          description: sanitizeString(b?.description, 200),
          value: typeof b?.value === 'string' ? b.value.slice(0, 4000) : '',
          limitChars: Math.max(200, Math.min(4000, Number(b?.limitChars) || 1200)),
          readOnly: Boolean(b?.readOnly),
          updatedAt: Number(b?.updatedAt) || Date.now(),
        }))
      : [];

    const workingArchival: ArchivalPassage[] = Array.isArray(rawAgent.archivalMemory)
      ? rawAgent.archivalMemory.slice(0, 200).map((p: Record<string, unknown>, idx: number) => ({
          id: sanitizeString(p?.id, 60) || `arc_${idx}`,
          text: sanitizeString(p?.text, 2000),
          tags: Array.isArray(p?.tags)
            ? p.tags.map((t: unknown) => sanitizeString(t, 32)).filter(Boolean).slice(0, 6)
            : [],
          createdAt: Number(p?.createdAt) || Date.now(),
          source: p?.source === 'agent' || p?.source === 'sleep' ? p.source : 'user',
          embedding: Array.isArray(p?.embedding) ? (p.embedding as number[]) : undefined,
        }))
      : [];

    const recallMessages: RecallMessage[] = Array.isArray(rawAgent.recallMessages)
      ? rawAgent.recallMessages.slice(-80).map((m: Record<string, unknown>, idx: number) => ({
          id: sanitizeString(m?.id, 60) || `rec_${idx}`,
          role: m?.role === 'user' || m?.role === 'assistant' ? m.role : 'system',
          text: sanitizeString(m?.text, 2500),
          timestamp: Number(m?.timestamp) || Date.now(),
        }))
      : [];

    const toolDefs: LettaToolDef[] = Array.isArray(rawAgent.tools)
      ? rawAgent.tools.slice(0, 20).map((t: Record<string, unknown>, idx: number) => ({
          id: sanitizeString(t?.id, 60) || `tool_${idx}`,
          name: normalizeBlockLabel(String(t?.name || `tool_${idx}`)) || `tool_${idx}`,
          description: sanitizeString(t?.description, 220),
          parametersHint: sanitizeString(t?.parametersHint, 140),
          builtIn: Boolean(t?.builtIn),
          enabled: t?.enabled !== false,
        }))
      : [];

    const toolDeclarations = buildLettaToolDeclarations(toolDefs);
    const archivalAdditions: ArchivalPassage[] = [];
    const toolTraces: LettaToolTrace[] = [];
    const innerThoughts: string[] = [];
    let finalReply = '';
    let modelUsed = PRIMARY_MODEL;
    const startedAt = Date.now();

    const langHint =
      language === 'Hinglish'
        ? 'Reply naturally in Hinglish if the user writes in Hindi/Hinglish, or match the user language.'
        : language === 'Hindi'
        ? 'Reply in clear natural Hindi.'
        : 'Reply in clear concise English.';

    const buildSystem = () =>
      [
        `Agent process: ${agentName}`,
        systemPrompt,
        langHint,
        '\n### CORE MEMORY (ALWAYS IN CONTEXT — USE TOOLS TO SELF-EDIT) ###',
        formatCoreMemoryForPrompt(workingBlocks),
        `\n### MEMORY STATS ###\nArchival passages stored: ${workingArchival.length}\nRecall messages stored: ${recallMessages.length}`,
        '\nKeep replies concise, honest, and grounded in Core/Archival/Recall memory. Do not mention fake external tool execution.',
      ].join('\n');

    const recentRecall = recallMessages.slice(-12).filter((m) => m.role === 'user' || m.role === 'assistant');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conversationSteps: any[] = [
      ...recentRecall.map((m) =>
        m.role === 'user'
          ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.text }] }
          : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.text }] }
      ),
      { type: 'user_input' as const, content: [{ type: 'text' as const, text: message }] },
    ];

    const MAX_HEARTBEATS = 4;
    for (let stepIdx = 0; stepIdx < MAX_HEARTBEATS; stepIdx++) {
      const { interaction, modelUsed: used } = await runInteractionWithFallback(
        {
          input: conversationSteps,
          system_instruction: buildSystem(),
          tools: toolDeclarations.length > 0 ? toolDeclarations : undefined,
          generation_config: { thinking_level: 'low' },
          store: false,
        },
        `/api/ultron/letta/step:${stepIdx}`
      );
      modelUsed = used;

      const thought = extractThoughtText(interaction.steps);
      if (thought) innerThoughts.push(thought);

      const priorSteps = Array.isArray(interaction.steps) ? interaction.steps : [];
      const calls = priorSteps.filter(
        (s): s is Extract<(typeof priorSteps)[number], { type: 'function_call' }> =>
          Boolean(s && typeof s === 'object' && s.type === 'function_call')
      );

      if (calls.length === 0) {
        const outText = interaction.output_text?.trim() ?? '';
        if (outText) finalReply = outText;
        break;
      }

      conversationSteps.push(...priorSteps);
      let shouldContinueHeartbeat = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resultSteps: any[] = [];

      for (const call of calls) {
        const args = call.arguments && typeof call.arguments === 'object' ? call.arguments : {};
        const reqHeartbeat = Boolean(args.request_heartbeat);
        let resultMsg = '';
        let ok = true;

        if (call.name === 'core_memory_append') {
          const outcome = coreMemoryAppend(workingBlocks, String(args.label ?? ''), String(args.content ?? ''));
          workingBlocks = outcome.blocks;
          ok = outcome.ok;
          resultMsg = outcome.message;
        } else if (call.name === 'core_memory_replace') {
          const outcome = coreMemoryReplace(
            workingBlocks,
            String(args.label ?? ''),
            String(args.old_content ?? ''),
            String(args.new_content ?? '')
          );
          workingBlocks = outcome.blocks;
          ok = outcome.ok;
          resultMsg = outcome.message;
        } else if (call.name === 'archival_memory_insert') {
          const content = sanitizeString(args.content, 1600);
          if (!content) {
            ok = false;
            resultMsg = 'Passage content cannot be empty.';
          } else {
            const tags = Array.isArray(args.tags)
              ? args.tags.map((t) => normalizeBlockLabel(String(t))).filter(Boolean).slice(0, 6)
              : [];
            const passage: ArchivalPassage = {
              id: `arc_${Date.now()}_${archivalAdditions.length}`,
              text: content,
              tags,
              createdAt: Date.now(),
              source: 'agent',
            };
            workingArchival.unshift(passage);
            archivalAdditions.unshift(passage);
            resultMsg = `Saved passage to Archival Memory (${passage.id}). Total archival passages: ${workingArchival.length}.`;
          }
        } else if (call.name === 'archival_memory_search') {
          const q = sanitizeString(args.query, 240);
          const topK = Math.max(1, Math.min(8, Number(args.top_k) || 4));
          const hits = searchArchivalMemory(workingArchival, q, { topK });
          resultMsg =
            hits.length > 0
              ? hits.map((h, i) => `${i + 1}. [score ${h.score}] ${h.passage.text}`).join('\n')
              : `No archival passages matched "${q}".`;
        } else if (call.name === 'conversation_search') {
          const q = sanitizeString(args.query, 240);
          const hits = searchRecallMessages(recallMessages, q, 6);
          resultMsg =
            hits.length > 0
              ? hits.map((h) => `[${h.role}] ${h.text.slice(0, 220)}`).join('\n')
              : `No recall messages matched "${q}".`;
        } else if (call.name === 'send_message') {
          const sent = sanitizeString(args.message, 2500);
          if (sent) finalReply = sent;
          resultMsg = 'Message delivered to user.';
        } else {
          resultMsg = `Executed custom tool schema "${call.name}" in mobile sandbox (args: ${JSON.stringify(args).slice(0, 180)}). Note: external network/MCP execution requires desktop Letta server.`;
        }

        const trace: LettaToolTrace = {
          id: call.id || `trace_${Date.now()}_${toolTraces.length}`,
          name: call.name,
          args,
          result: resultMsg,
          ok,
          heartbeat: reqHeartbeat && call.name !== 'send_message',
          stepIndex: stepIdx + 1,
        };
        toolTraces.push(trace);

        resultSteps.push({
          type: 'function_result' as const,
          call_id: call.id || trace.id,
          name: call.name,
          result: resultMsg,
        });

        if (call.name !== 'send_message' && (reqHeartbeat || !finalReply)) {
          shouldContinueHeartbeat = true;
        }
      }

      conversationSteps.push(...resultSteps);
      if (finalReply && !shouldContinueHeartbeat) break;
      if (!shouldContinueHeartbeat && stepIdx === MAX_HEARTBEATS - 1) break;
    }

    if (!finalReply) {
      const updatedBlock = toolTraces.some((t) => t.ok && (t.name === 'core_memory_append' || t.name === 'core_memory_replace'));
      const savedArch = toolTraces.some((t) => t.ok && t.name === 'archival_memory_insert');
      if (updatedBlock || savedArch) {
        finalReply =
          language === 'Hinglish'
            ? 'Maine apni memory update kar di hai. Aur kuch batana ya check karna hai?'
            : 'I updated my memory state. Anything else you want to save or check?';
      } else {
        finalReply =
          language === 'Hinglish'
            ? 'Samajh gaya. Memory tiers check kar liye hain.'
            : 'Understood. My memory tiers are up to date.';
      }
    }

    return res.json({
      reply: finalReply,
      innerMonologue: innerThoughts.join('\n\n') || undefined,
      toolTraces,
      coreMemory: workingBlocks,
      archivalAdditions,
      modelUsed,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    logRouteError('/api/ultron/letta/step', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Letta Sleep-Time Compute — Subconscious background memory consolidation
app.post('/api/ultron/letta/sleep', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI service key is not configured yet.', code: 'MISSING_KEY' });
    }

    const body = req.body ?? {};
    const agentName = sanitizeString(body.agentName, 60) || 'Letta Agent';
    const coreMemory: MemoryBlock[] = Array.isArray(body.coreMemory)
      ? body.coreMemory.slice(0, 10).map((b: Record<string, unknown>, idx: number) => ({
          id: sanitizeString(b?.id, 60) || `blk_${idx}`,
          label: normalizeBlockLabel(String(b?.label || `block_${idx}`)) || `block_${idx}`,
          description: sanitizeString(b?.description, 200),
          value: typeof b?.value === 'string' ? b.value.slice(0, 3000) : '',
          limitChars: Math.max(200, Math.min(4000, Number(b?.limitChars) || 1200)),
          readOnly: Boolean(b?.readOnly),
          updatedAt: Number(b?.updatedAt) || Date.now(),
        }))
      : [];

    const recentMessages = Array.isArray(body.recentMessages)
      ? body.recentMessages
          .slice(-20)
          .filter((m: unknown): m is { role: string; text: string } => Boolean(m && typeof m === 'object'))
          .map((m: { role: unknown; text: unknown }) => `${String(m.role)}: ${sanitizeString(m.text, 400)}`)
      : [];

    const existingArchival = Array.isArray(body.existingArchival)
      ? body.existingArchival.slice(0, 15).map((t: unknown) => sanitizeString(t, 260)).filter(Boolean)
      : [];

    if (recentMessages.length === 0) {
      return res.status(400).json({ error: 'Need recent conversation turns to run sleep-time consolidation.' });
    }

    const editableLabels = new Set(coreMemory.filter((b) => !b.readOnly).map((b) => b.label));

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Agent: ${agentName}`,
          'Current Core Memory blocks:',
          formatCoreMemoryForPrompt(coreMemory),
          existingArchival.length > 0
            ? `Existing Archival notes (avoid duplicating):\n${existingArchival.map((x: string) => `- ${x}`).join('\n')}`
            : 'Archival memory currently empty.',
          'Recent Recall conversation turns:',
          recentMessages.join('\n'),
          'Run a Sleep-Time consolidation cycle: (1) suggest concise rewrites for ONLY editable Core Memory blocks if new durable facts appeared, (2) extract 0-2 novel high-value facts to archive permanently, and (3) write a 1-sentence summary of what was consolidated.',
        ].join('\n\n'),
        system_instruction:
          'You are a Letta Sleep-Time Compute background agent. Consolidate memory concisely without hallucinating facts. Never modify [READ-ONLY] blocks. Return ONLY valid JSON matching the schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              blockUpdates: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    value: { type: 'string' },
                  },
                  required: ['label', 'value'],
                },
              },
              newArchivalPassages: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string' },
                    tags: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['text'],
                },
              },
            },
            required: ['summary', 'blockUpdates', 'newArchivalPassages'],
          },
        },
        store: false,
      },
      '/api/ultron/letta/sleep'
    );

    const parsed = parseModelJson<Record<string, unknown>>(interaction.output_text, {});
    const summary = sanitizeString(parsed.summary, 280) || 'Reviewed memory tiers; no changes needed.';
    const blockUpdates = Array.isArray(parsed.blockUpdates)
      ? parsed.blockUpdates
          .map((u: Record<string, unknown>) => ({
            label: normalizeBlockLabel(String(u?.label || '')),
            value: typeof u?.value === 'string' ? u.value.trim().slice(0, 2000) : '',
          }))
          .filter((u) => u.label && u.value && editableLabels.has(u.label))
          .slice(0, 4)
      : [];

    const existingLower = new Set(existingArchival.map((x: string) => x.toLowerCase()));
    const newArchivalPassages = Array.isArray(parsed.newArchivalPassages)
      ? parsed.newArchivalPassages
          .map((p: Record<string, unknown>) => ({
            text: sanitizeString(p?.text, 600),
            tags: Array.isArray(p?.tags)
              ? p.tags.map((t: unknown) => normalizeBlockLabel(String(t))).filter(Boolean).slice(0, 5)
              : ['sleep-time'],
          }))
          .filter((p) => p.text.length >= 10 && !existingLower.has(p.text.toLowerCase()))
          .slice(0, 3)
      : [];

    return res.json({ summary, blockUpdates, newArchivalPassages, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/letta/sleep', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Letta Archival Semantic Embeddings (gemini-embedding-2)
app.post('/api/ultron/letta/embed', async (req: Request, res: Response) => {
  const text = sanitizeString(req.body?.text, 2000);
  if (!text) {
    return res.status(400).json({ error: 'Text is required for embedding.' });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.json({ embedding: null, fallback: 'lexical' });
  }
  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text],
    });
    const values = result.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      return res.json({ embedding: null, fallback: 'lexical' });
    }
    return res.json({ embedding: values, modelUsed: 'gemini-embedding-2' });
  } catch (err) {
    logRouteError('/api/ultron/letta/embed', err);
    return res.json({ embedding: null, fallback: 'lexical' });
  }
});

// ---------------------------------------------------------------------------
// Hindsight (hindsightai/hindsight) Agent Memory Endpoints
// 1. /api/ultron/hindsight/retain  — Parse raw text into structured 4-network facts + entities
// 2. /api/ultron/hindsight/reflect — Disposition-conditioned reasoning + opinion updates
// 3. /api/ultron/hindsight/embed   — Real Gemini embeddings (gemini-embedding-2) for TEMPR
// ---------------------------------------------------------------------------

app.post('/api/ultron/hindsight/retain', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const content = sanitizeString(body.content, 3000);
    const context = sanitizeString(body.context, 200);
    const bankName = sanitizeString(body.bankName, 60) || 'Memory Bank';
    const background = sanitizeString(body.background, 300);

    if (!content) {
      return res.status(400).json({ error: 'Content to retain cannot be empty.' });
    }

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Memory bank: ${bankName}`,
          background ? `Bank background: ${background}` : '',
          context ? `Source context: ${context}` : '',
          `Raw input to retain:\n"""${content}"""`,
          'Extract 1 to 5 atomic structured facts. Classify each into EXACTLY one network:',
          '- "world": objective external facts (names, places, projects, specs, rules)',
          '- "experience": first-person actions, mistakes, corrections, or tool outcomes',
          '- "observation": neutral synthesized summaries/patterns',
          '- "opinion": subjective preferences, beliefs, or judgments with confidence (0.3-0.95)',
          'For each fact also extract 1-5 concise normalized entities (lowercase names/concepts) and 1-4 tags.',
        ]
          .filter(Boolean)
          .join('\n'),
        system_instruction:
          'You implement the Hindsight Retain pipeline (hindsightai/hindsight). Extract only facts grounded in the input. Never invent unstated claims. Return ONLY valid JSON matching the schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                network: { type: 'string', description: 'One of world, experience, observation, opinion' },
                text: { type: 'string' },
                entities: { type: 'array', items: { type: 'string' } },
                tags: { type: 'array', items: { type: 'string' } },
                confidence: { type: 'number' },
              },
              required: ['network', 'text', 'entities', 'tags', 'confidence'],
            },
          },
        },
        store: false,
      },
      '/api/ultron/hindsight/retain'
    );

    const validNets = new Set<HindsightNetwork>(['world', 'experience', 'observation', 'opinion']);
    const parsed = parseModelJson<Array<Record<string, unknown>>>(interaction.output_text, []);
    const now = Date.now();
    const facts = (Array.isArray(parsed) ? parsed : [])
      .slice(0, 6)
      .map((item, idx) => {
        const netRaw = String(item.network || 'world').toLowerCase() as HindsightNetwork;
        const network: HindsightNetwork = validNets.has(netRaw) ? netRaw : 'world';
        const text = sanitizeString(item.text, 500);
        const entities = Array.isArray(item.entities)
          ? item.entities.map((e) => normalizeEntity(String(e))).filter(Boolean).slice(0, 6)
          : [];
        const tags = Array.isArray(item.tags)
          ? item.tags.map((t) => normalizeEntity(String(t))).filter(Boolean).slice(0, 5)
          : [];
        const confRaw = Number(item.confidence);
        const confidence =
          network === 'opinion'
            ? Math.max(0.25, Math.min(0.98, Number.isFinite(confRaw) ? confRaw : 0.72))
            : Math.max(0.5, Math.min(1, Number.isFinite(confRaw) ? confRaw : 0.95));
        return {
          id: `hf_${now}_${idx}`,
          network,
          text,
          context: context || undefined,
          entities,
          tags,
          confidence: Number(confidence.toFixed(2)),
          occurredAt: now,
          createdAt: now,
        };
      })
      .filter((f) => f.text.length >= 6);

    return res.json({ facts, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/hindsight/retain', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/hindsight/reflect', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const query = sanitizeString(body.query, 800);
    if (!query) {
      return res.status(400).json({ error: 'Question for reflection cannot be empty.' });
    }

    const bankName = sanitizeString(body.bankName, 60) || 'Memory Bank';
    const background = sanitizeString(body.background, 300);
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    const rawDisp = body.disposition && typeof body.disposition === 'object' ? (body.disposition as Record<string, unknown>) : {};
    const disposition: HindsightDisposition = {
      skepticism: Math.max(1, Math.min(5, Math.round(Number(rawDisp.skepticism ?? 3)))),
      literalism: Math.max(1, Math.min(5, Math.round(Number(rawDisp.literalism ?? 3)))),
      empathy: Math.max(1, Math.min(5, Math.round(Number(rawDisp.empathy ?? 3)))),
    };

    const memories = Array.isArray(body.memories)
      ? body.memories
          .slice(0, 14)
          .filter((m: unknown): m is { id: string; network: string; text: string; confidence?: number } =>
            Boolean(m && typeof m === 'object' && (m as Record<string, unknown>).text)
          )
          .map((m: { id: unknown; network: unknown; text: unknown; confidence?: unknown }) => ({
            id: sanitizeString(m.id, 60),
            network: sanitizeString(m.network, 20) || 'world',
            text: sanitizeString(m.text, 400),
            confidence: Number.isFinite(Number(m.confidence)) ? Number(m.confidence) : 1,
          }))
      : [];

    const validIds = new Set(memories.map((m: { id: string }) => m.id).filter(Boolean));
    const langHint =
      language === 'Hinglish'
        ? 'Answer naturally in Hinglish if the question uses Hindi/Hinglish; otherwise match the question language.'
        : language === 'Hindi'
        ? 'Answer in clear natural Hindi.'
        : 'Answer in clear direct English.';

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Bank: ${bankName}. ${background ? `Background: ${background}` : ''}`,
          `Disposition traits (skepticism=${disposition.skepticism}/5, literalism=${disposition.literalism}/5, empathy=${disposition.empathy}/5):`,
          describeDisposition(disposition),
          memories.length > 0
            ? `TEMPR-recalled memories:\n${memories
                .map((m: { id: string; network: string; text: string; confidence: number }) =>
                  `[${m.id}] (${m.network}, conf=${m.confidence}) ${m.text}`
                )
                .join('\n')}`
            : 'No relevant memories were recalled from this bank.',
          `Question to reflect on: "${query}"`,
          'Produce: (1) an evidence-grounded synthesized answer honoring the disposition traits, (2) citedIds referencing supporting memory IDs, and (3) 0-2 new or revised opinion beliefs grounded in the evidence.',
        ].join('\n\n'),
        system_instruction: `You implement Hindsight Reflect (CARA reasoning layer). Distinguish facts from experiences and opinions. Return ONLY valid JSON matching the schema. ${langHint}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              citedIds: { type: 'array', items: { type: 'string' } },
              newOpinions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string' },
                    confidence: { type: 'number' },
                    entities: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['text', 'confidence'],
                },
              },
            },
            required: ['answer', 'citedIds', 'newOpinions'],
          },
        },
        store: false,
      },
      '/api/ultron/hindsight/reflect'
    );

    const parsed = parseModelJson<Record<string, unknown>>(interaction.output_text, {});
    const answer = sanitizeString(parsed.answer, 2000) || 'Not enough evidence in this memory bank yet.';
    const citedIds = Array.isArray(parsed.citedIds)
      ? parsed.citedIds.map(String).filter((id) => validIds.has(id)).slice(0, 8)
      : [];
    const newOpinions = Array.isArray(parsed.newOpinions)
      ? parsed.newOpinions
          .slice(0, 2)
          .map((op: Record<string, unknown>) => ({
            text: sanitizeString(op?.text, 360),
            confidence: Math.max(0.25, Math.min(0.95, Number(op?.confidence) || 0.7)),
            entities: Array.isArray(op?.entities)
              ? op.entities.map((e) => normalizeEntity(String(e))).filter(Boolean).slice(0, 5)
              : [],
          }))
          .filter((op) => op.text.length >= 10)
      : [];

    return res.json({ answer, citedIds, newOpinions, modelUsed });
  } catch (err) {
    logRouteError('/api/ultron/hindsight/reflect', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/hindsight/embed', async (req: Request, res: Response) => {
  const text = sanitizeString(req.body?.text, 2000);
  if (!text) {
    return res.status(400).json({ error: 'Text is required for embedding.' });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.json({ embedding: null, fallback: 'bm25' });
  }
  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text],
    });
    const values = result.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      return res.json({ embedding: null, fallback: 'bm25' });
    }
    return res.json({ embedding: values, modelUsed: 'gemini-embedding-2' });
  } catch (err) {
    logRouteError('/api/ultron/hindsight/embed', err);
    return res.json({ embedding: null, fallback: 'bm25' });
  }
});

// ---------------------------------------------------------------------------
// Mnemos (anthony-maio/mnemos) Biomimetic & Continuity Memory Endpoints
// 1. /api/ultron/mnemos/reconsolidate — Evaluate new capture vs existing engrams
// 2. /api/ultron/mnemos/sleep         — Sleep consolidation, links & decay hints
// 3. /api/ultron/mnemos/handoff       — Synthesize cross-session continuity handoff
// 4. /api/ultron/mnemos/embed         — Gemini embedding-2 for hybrid recall
// ---------------------------------------------------------------------------

app.post('/api/ultron/mnemos/reconsolidate', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const content = sanitizeString(body.content, 2000);
    const scope = (['project', 'workspace', 'global'].includes(String(body.scope))
      ? String(body.scope)
      : 'project') as MnemosScope;
    const existing = Array.isArray(body.existing)
      ? body.existing
          .slice(0, 10)
          .filter((e: unknown): e is { id: string; version: number; kind: string; content: string } =>
            Boolean(e && typeof e === 'object' && (e as Record<string, unknown>).content)
          )
          .map((e: { id: unknown; version: unknown; kind: unknown; content: unknown }) => ({
            id: sanitizeString(e.id, 60),
            version: Number(e.version) || 1,
            kind: sanitizeString(e.kind, 24) || 'fact',
            content: sanitizeString(e.content, 400),
          }))
      : [];

    if (!content) {
      return res.status(400).json({ error: 'Proposed memory content cannot be empty.' });
    }

    const validIds = new Set(existing.map((e: { id: string }) => e.id).filter(Boolean));
    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Scope: ${scope}`,
          `Candidate memory:\n"""${content}"""`,
          existing.length > 0
            ? `Existing active engrams in scope:\n${existing
                .map((e: { id: string; version: number; kind: string; content: string }) =>
                  `[${e.id} v${e.version}] (${e.kind}) ${e.content}`
                )
                .join('\n')}`
            : 'No existing engrams in this scope yet.',
          'Evaluate the candidate via Mnemos reconsolidation:',
          '- verdict: "new" (distinct fact), "supersede" (replaces outdated existing engram), "merge" (combines cleanly with existing engram), or "conflict" (contradicts existing fact — needs user review)',
          '- targetId: ID of existing engram to supersede/merge/compare (empty string if "new")',
          '- kind: one of preference, decision, incident, architecture, fact, reflection',
          '- surprisal: 0.05..0.99 novelty score',
          '- valence: -1..1 emotional valence (negative for incidents/bugs, positive for calm wins)',
          '- arousal: 0..1 urgency/arousal (high for outages/timeouts/429s)',
          '- reasoning: 1 concise sentence explaining the verdict',
          '- mergedContent: concise improved phrasing if merge/supersede, else candidate text',
          '- tags: 1-4 concise lowercase tags',
          '- suggestedLinkIds: 0-3 IDs of related existing engrams',
        ].join('\n\n'),
        system_instruction:
          'You implement the Mnemos reconsolidation & surprisal evaluator (anthony-maio/mnemos). Never invent unsupported claims. Return ONLY valid JSON matching the schema.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verdict: { type: 'string' },
              targetId: { type: 'string' },
              kind: { type: 'string' },
              surprisal: { type: 'number' },
              valence: { type: 'number' },
              arousal: { type: 'number' },
              reasoning: { type: 'string' },
              mergedContent: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
              suggestedLinkIds: { type: 'array', items: { type: 'string' } },
            },
            required: ['verdict', 'targetId', 'kind', 'surprisal', 'valence', 'arousal', 'reasoning', 'mergedContent', 'tags', 'suggestedLinkIds'],
          },
        },
        store: false,
      },
      '/api/ultron/mnemos/reconsolidate'
    );

    const parsed = parseModelJson<Record<string, unknown>>(interaction.output_text, {});
    const validVerdicts = new Set(['new', 'supersede', 'merge', 'conflict']);
    const validKinds = new Set<MnemosKind>(['preference', 'decision', 'incident', 'architecture', 'fact', 'reflection']);
    const verdictRaw = String(parsed.verdict || 'new').toLowerCase();
    const verdict = validVerdicts.has(verdictRaw) ? verdictRaw : 'new';
    const targetId = validIds.has(String(parsed.targetId || '')) ? String(parsed.targetId) : '';
    const kindRaw = String(parsed.kind || 'fact').toLowerCase() as MnemosKind;
    const kind: MnemosKind = validKinds.has(kindRaw) ? kindRaw : 'fact';

    return res.json({
      verdict,
      targetId: targetId || null,
      kind,
      surprisal: Math.max(0.05, Math.min(0.99, Number(parsed.surprisal) || 0.6)),
      valence: Math.max(-1, Math.min(1, Number(parsed.valence) || 0.2)),
      arousal: Math.max(0, Math.min(1, Number(parsed.arousal) || 0.35)),
      reasoning: sanitizeString(parsed.reasoning, 280) || 'Evaluated against active scope engrams.',
      mergedContent: sanitizeString(parsed.mergedContent, 800) || content,
      tags: Array.isArray(parsed.tags) ? parsed.tags.map((t) => sanitizeString(t, 30).toLowerCase()).filter(Boolean).slice(0, 5) : [],
      suggestedLinkIds: Array.isArray(parsed.suggestedLinkIds)
        ? parsed.suggestedLinkIds.map(String).filter((id) => validIds.has(id) && id !== targetId).slice(0, 3)
        : [],
      modelUsed,
    });
  } catch (err) {
    logRouteError('/api/ultron/mnemos/reconsolidate', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/mnemos/sleep', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const scope = (['project', 'workspace', 'global'].includes(String(body.scope))
      ? String(body.scope)
      : 'project') as MnemosScope;
    const engrams = Array.isArray(body.engrams)
      ? body.engrams
          .slice(0, 18)
          .filter((e: unknown): e is { id: string; kind: string; content: string; recallCount?: number; strength?: number } =>
            Boolean(e && typeof e === 'object' && (e as Record<string, unknown>).content)
          )
          .map((e: { id: unknown; kind: unknown; content: unknown; recallCount?: unknown; strength?: unknown }) => ({
            id: sanitizeString(e.id, 60),
            kind: sanitizeString(e.kind, 24) || 'fact',
            content: sanitizeString(e.content, 360),
            recallCount: Number(e.recallCount) || 0,
            strength: Number(e.strength) || 0.7,
          }))
      : [];
    const journal = Array.isArray(body.journal)
      ? body.journal.slice(0, 10).map((j: unknown) => sanitizeString(j, 200)).filter(Boolean)
      : [];

    if (engrams.length === 0) {
      return res.status(400).json({ error: 'Add at least one active engram before running sleep consolidation.' });
    }

    const validIds = new Set(engrams.map((e: { id: string }) => e.id).filter(Boolean));
    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Scope: ${scope}`,
          `Active engrams:\n${engrams
            .map((e: { id: string; kind: string; content: string; recallCount: number; strength: number }) =>
              `[${e.id}] (${e.kind}, recalls=${e.recallCount}, strength=${e.strength}) ${e.content}`
            )
            .join('\n')}`,
          journal.length > 0 ? `Recent journal:\n${journal.map((j: string) => `- ${j}`).join('\n')}` : '',
          'Perform a Mnemos Sleep Consolidation upkeep pass:',
          '1. reflections: 1-2 higher-level durable lessons synthesized across engrams.',
          '2. newLinks: 0-4 weighted associative links between pairs of engram IDs ({fromId, toId, weight, reason}).',
          '3. strengthenIds: IDs of core reusable memories to consolidate stronger.',
          '4. softenIds: IDs of stale/low-signal memories safe to gently decay.',
          '5. handoffSummary: concise 1-2 sentence continuity handoff for the next session.',
        ]
          .filter(Boolean)
          .join('\n\n'),
        system_instruction:
          'You implement the Mnemos Sleep Consolidation & Upkeep layer (anthony-maio/mnemos). Only reference provided engram IDs. Return ONLY valid JSON.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reflections: { type: 'array', items: { type: 'string' } },
              newLinks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    fromId: { type: 'string' },
                    toId: { type: 'string' },
                    weight: { type: 'number' },
                    reason: { type: 'string' },
                  },
                  required: ['fromId', 'toId', 'weight', 'reason'],
                },
              },
              strengthenIds: { type: 'array', items: { type: 'string' } },
              softenIds: { type: 'array', items: { type: 'string' } },
              handoffSummary: { type: 'string' },
            },
            required: ['reflections', 'newLinks', 'strengthenIds', 'softenIds', 'handoffSummary'],
          },
        },
        store: false,
      },
      '/api/ultron/mnemos/sleep'
    );

    const parsed = parseModelJson<Record<string, unknown>>(interaction.output_text, {});
    const reflections = Array.isArray(parsed.reflections)
      ? parsed.reflections.map((r) => sanitizeString(r, 400)).filter((r) => r.length >= 10).slice(0, 2)
      : [];
    const newLinks = Array.isArray(parsed.newLinks)
      ? parsed.newLinks
          .map((l: Record<string, unknown>) => ({
            fromId: String(l?.fromId || ''),
            toId: String(l?.toId || ''),
            weight: Math.max(0.2, Math.min(1, Number(l?.weight) || 0.65)),
            reason: sanitizeString(l?.reason, 120) || 'Consolidated association',
          }))
          .filter((l) => validIds.has(l.fromId) && validIds.has(l.toId) && l.fromId !== l.toId)
          .slice(0, 5)
      : [];
    const strengthenIds = Array.isArray(parsed.strengthenIds)
      ? parsed.strengthenIds.map(String).filter((id) => validIds.has(id)).slice(0, 6)
      : [];
    const softenIds = Array.isArray(parsed.softenIds)
      ? parsed.softenIds.map(String).filter((id) => validIds.has(id) && !strengthenIds.includes(id)).slice(0, 6)
      : [];

    return res.json({
      reflections,
      newLinks,
      strengthenIds,
      softenIds,
      handoffSummary: sanitizeString(parsed.handoffSummary, 600),
      modelUsed,
    });
  } catch (err) {
    logRouteError('/api/ultron/mnemos/sleep', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/mnemos/handoff', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service key is not configured yet. Please check Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }

    const body = req.body ?? {};
    const scope = (['project', 'workspace', 'global'].includes(String(body.scope))
      ? String(body.scope)
      : 'project') as MnemosScope;
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    const engrams = Array.isArray(body.engrams)
      ? body.engrams.slice(0, 14).map((e: unknown) => sanitizeString(e, 260)).filter(Boolean)
      : [];
    const journal = Array.isArray(body.journal)
      ? body.journal.slice(0, 10).map((j: unknown) => sanitizeString(j, 180)).filter(Boolean)
      : [];

    const langHint =
      language === 'Hinglish'
        ? 'Write clearly in natural Hinglish or concise English matching the notes.'
        : language === 'Hindi'
        ? 'Write clearly in Hindi.'
        : 'Write clearly in concise English.';

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: [
          `Scope: ${scope}`,
          engrams.length > 0 ? `Key active memories:\n${engrams.map((e: string) => `- ${e}`).join('\n')}` : '',
          journal.length > 0 ? `Recent session journal:\n${journal.map((j: string) => `- ${j}`).join('\n')}` : '',
          'Generate a crisp cross-session Continuity Handoff: summary (2 sentences), activePriorities (2-4 short items), openQuestions (0-2 short items).',
        ]
          .filter(Boolean)
          .join('\n\n'),
        system_instruction: `You generate Mnemos session handoff snapshots for seamless agent continuity. Return ONLY valid JSON. ${langHint}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              activePriorities: { type: 'array', items: { type: 'string' } },
              openQuestions: { type: 'array', items: { type: 'string' } },
            },
            required: ['summary', 'activePriorities', 'openQuestions'],
          },
        },
        store: false,
      },
      '/api/ultron/mnemos/handoff'
    );

    const parsed = parseModelJson<Record<string, unknown>>(interaction.output_text, {});
    return res.json({
      summary: sanitizeString(parsed.summary, 600) || 'Session handoff updated.',
      activePriorities: Array.isArray(parsed.activePriorities)
        ? parsed.activePriorities.map((p) => sanitizeString(p, 140)).filter(Boolean).slice(0, 4)
        : [],
      openQuestions: Array.isArray(parsed.openQuestions)
        ? parsed.openQuestions.map((q) => sanitizeString(q, 140)).filter(Boolean).slice(0, 3)
        : [],
      modelUsed,
    });
  } catch (err) {
    logRouteError('/api/ultron/mnemos/handoff', err);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/mnemos/embed', async (req: Request, res: Response) => {
  const text = sanitizeString(req.body?.text, 2000);
  if (!text) {
    return res.status(400).json({ error: 'Text is required for embedding.' });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.json({ embedding: null, fallback: 'lexical' });
  }
  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text],
    });
    const values = result.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length === 0) {
      return res.json({ embedding: null, fallback: 'lexical' });
    }
    return res.json({ embedding: values, modelUsed: 'gemini-embedding-2' });
  } catch (err) {
    logRouteError('/api/ultron/mnemos/embed', err);
    return res.json({ embedding: null, fallback: 'lexical' });
  }
});

// ---------------------------------------------------------------------------
// SYNQ (shaileshpawar-dev/SYNQ) Autonomous Multi-Agent Research Engine
// 1. /api/ultron/synq/plan — Deterministic intent + adaptive planner preview
// 2. /api/ultron/synq/run  — Full parallel multi-agent pipeline + live tools
// ---------------------------------------------------------------------------

function estimateTokens(text: string): number {
  return Math.max(1, Math.round(text.length / 4));
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

app.post('/api/ultron/synq/plan', (req: Request, res: Response) => {
  const query = sanitizeString(req.body?.query, 600);
  if (!query) {
    return res.status(400).json({ error: 'Research query cannot be empty.' });
  }
  const hasDocs = Boolean(req.body?.hasDocs);
  const plan = buildResearchPlan(query, { hasDocs });
  return res.json({ plan });
});

app.post('/api/ultron/synq/run', async (req: Request, res: Response) => {
  const runStart = Date.now();
  const nodeTimingsMs: Record<string, number> = {};
  const toolCalls: SynqToolCallRecord[] = [];
  const llmCalls: SynqLlmCallRecord[] = [];

  try {
    const body = req.body ?? {};
    const query = sanitizeString(body.query, 600);
    if (!query) {
      return res.status(400).json({ error: 'Research query cannot be empty.' });
    }
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    const overrideAgents = Array.isArray(body.agents)
      ? body.agents
          .map((a: unknown) => String(a) as SynqAgentName)
          .filter((a: SynqAgentName) => a in AGENT_EXPECTED_TOOL)
      : undefined;
    const requestedMode: SynqReasoningMode | undefined =
      body.reasoningMode === 'direct' || body.reasoningMode === 'tot_debate'
        ? body.reasoningMode
        : undefined;
    const docs = Array.isArray(body.docs)
      ? body.docs
          .slice(0, 8)
          .filter((d: unknown): d is { name: string; text: string } =>
            Boolean(d && typeof d === 'object' && (d as Record<string, unknown>).text)
          )
          .map((d: { name: unknown; text: unknown }) => ({
            name: sanitizeString(d.name, 80) || 'Document',
            text: sanitizeString(d.text, 2500),
          }))
      : [];

    // 1. Intent + Adaptive Planner
    const planT0 = Date.now();
    const plan = buildResearchPlan(query, {
      overrideAgents,
      reasoningMode: requestedMode,
      hasDocs: docs.length > 0,
    });
    nodeTimingsMs.plan = Date.now() - planT0;
    const queryKws = plan.intent.keywords;

    // 2. Concurrent Specialist Agent Execution via typed ToolRegistry semantics
    const agentsT0 = Date.now();
    const evidencePool: SynqEvidence[] = [];

    const executeAgent = async (agent: SynqAgentName): Promise<SynqEvidence[]> => {
      const tool = AGENT_EXPECTED_TOOL[agent];
      const t0 = Date.now();
      const recordId = `tc_${agent}_${t0}`;
      const argsRedacted = redactSecrets(`query="${query.slice(0, 80)}"`);

      try {
        if (agent === 'research_agent') {
          const hits = SYNQ_SEED_CORPUS.map((doc) => {
            const rel = scoreEvidenceOverlap(queryKws, `${doc.title} ${doc.text} ${doc.tags.join(' ')}`);
            return { doc, rel };
          })
            .filter((x) => x.rel > 0 || queryKws.length === 0)
            .sort((a, b) => b.rel - a.rel)
            .slice(0, 3);
          const out = hits.map(({ doc, rel }): SynqEvidence => ({
            id: `ev_res_${doc.id}`,
            agent,
            tool,
            sourceTitle: doc.title,
            claim: doc.text,
            confidence: 0.86,
            relevanceScore: Math.max(0.25, rel),
          }));
          toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: out.length > 0 ? 'ok' : 'empty', latencyMs: Date.now() - t0, resultCount: out.length });
          return out;
        }

        if (agent === 'knowledge_agent') {
          const hits = docs
            .map((d: { name: string; text: string }, idx: number) => ({
              idx,
              name: d.name,
              snippet: d.text.slice(0, 320).replace(/\s+/g, ' ').trim(),
              rel: scoreEvidenceOverlap(queryKws, `${d.name} ${d.text}`),
            }))
            .filter((x: { rel: number }) => x.rel > 0)
            .sort((a: { rel: number }, b: { rel: number }) => b.rel - a.rel)
            .slice(0, 2);
          const out = hits.map((h: { idx: number; name: string; snippet: string; rel: number }): SynqEvidence => ({
            id: `ev_doc_${h.idx}`,
            agent,
            tool,
            sourceTitle: `Local doc: ${h.name}`,
            claim: h.snippet,
            confidence: 0.9,
            relevanceScore: h.rel,
          }));
          toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: out.length > 0 ? 'ok' : 'empty', latencyMs: Date.now() - t0, resultCount: out.length });
          return out;
        }

        if (agent === 'graphrag_agent') {
          const matchedEdges = SYNQ_KNOWLEDGE_GRAPH.filter((edge) =>
            queryKws.some((kw) => edge.from.includes(kw) || edge.to.includes(kw) || edge.note.toLowerCase().includes(kw))
          ).slice(0, 4);
          // 1-hop expansion from matched nodes
          const frontier = new Set<string>(matchedEdges.flatMap((e) => [e.from, e.to]));
          const expanded =
            matchedEdges.length < 3
              ? SYNQ_KNOWLEDGE_GRAPH.filter((e) => frontier.has(e.from) || frontier.has(e.to))
                  .filter((e) => !matchedEdges.includes(e))
                  .slice(0, 3 - matchedEdges.length)
              : [];
          const out = [...matchedEdges, ...expanded].map((e, idx): SynqEvidence => ({
            id: `ev_graph_${idx}`,
            agent,
            tool,
            sourceTitle: `Graph: ${e.from} —[${e.rel}]→ ${e.to}`,
            claim: e.note,
            confidence: e.weight,
            relevanceScore: Number(Math.max(0.35, scoreEvidenceOverlap(queryKws, `${e.from} ${e.to} ${e.note}`)).toFixed(2)),
          }));
          toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: out.length > 0 ? 'ok' : 'empty', latencyMs: Date.now() - t0, resultCount: out.length });
          return out;
        }

        if (agent === 'math_agent') {
          if (!plan.intent.mathExpression) {
            toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: 'empty', latencyMs: Date.now() - t0, resultCount: 0 });
            return [];
          }
          const evalRes = safeEvaluateMath(plan.intent.mathExpression);
          if (!evalRes.ok) {
            toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: 'error', latencyMs: Date.now() - t0, resultCount: 0, error: evalRes.error });
            return [];
          }
          const ev: SynqEvidence = {
            id: 'ev_math_0',
            agent,
            tool,
            sourceTitle: `Calculator: ${plan.intent.mathExpression}`,
            claim: `Deterministic evaluation of ${plan.intent.mathExpression} equals ${evalRes.value}.`,
            confidence: 1,
            relevanceScore: 1,
          };
          toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: 'ok', latencyMs: Date.now() - t0, resultCount: 1 });
          return [ev];
        }

        if (agent === 'github_agent') {
          const ghQuery = (queryKws.slice(0, 4).join(' ') || query).slice(0, 100);
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          try {
            const resp = await fetch(
              `https://api.github.com/search/repositories?q=${encodeURIComponent(ghQuery)}&sort=stars&per_page=3`,
              {
                headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OpenUltron-SYNQ' },
                signal: ctrl.signal,
              }
            );
            if (!resp.ok) throw new Error(`GitHub HTTP ${resp.status}`);
            const json = (await resp.json()) as {
              items?: Array<{ full_name?: string; html_url?: string; description?: string; stargazers_count?: number }>;
            };
            const items = (json.items ?? []).slice(0, 3);
            const out = items.map((repo, idx): SynqEvidence => {
              const title = `${repo.full_name || 'repo'} (${repo.stargazers_count ?? 0}★)`;
              const desc = (repo.description || 'Open-source repository matching query.').slice(0, 240);
              return {
                id: `ev_gh_${idx}`,
                agent,
                tool,
                sourceTitle: title,
                sourceUrl: safeHttpUrl(repo.html_url),
                claim: `${repo.full_name}: ${desc}`,
                confidence: Math.min(0.92, 0.65 + Math.log10((repo.stargazers_count ?? 1) + 1) * 0.06),
                relevanceScore: Math.max(0.3, scoreEvidenceOverlap(queryKws, `${repo.full_name} ${desc}`)),
              };
            });
            toolCalls.push({ id: recordId, agent, tool, argsRedacted: redactSecrets(`q=${ghQuery}`), status: out.length > 0 ? 'ok' : 'empty', latencyMs: Date.now() - t0, resultCount: out.length });
            return out;
          } finally {
            clearTimeout(timer);
          }
        }

        if (agent === 'arxiv_agent') {
          const axTerms = queryKws.slice(0, 3).map((k) => `all:${encodeURIComponent(k)}`);
          const axQuery = axTerms.length > 0 ? axTerms.join('+OR+') : `all:${encodeURIComponent(query.slice(0, 40))}`;
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 5000);
          try {
            const resp = await fetch(
              `https://export.arxiv.org/api/query?search_query=${axQuery}&start=0&max_results=3`,
              { headers: { 'User-Agent': 'OpenUltron-SYNQ' }, signal: ctrl.signal }
            );
            if (!resp.ok) throw new Error(`arXiv HTTP ${resp.status}`);
            const xml = await resp.text();
            const entries = xml.split('<entry>').slice(1, 4);
            const out: SynqEvidence[] = entries.map((entry, idx) => {
              const titleMatch = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/);
              const sumMatch = entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/);
              const idMatch = entry.match(/<id[^>]*>([\s\S]*?)<\/id>/);
              const title = decodeXmlEntities(titleMatch?.[1] || `arXiv Paper ${idx + 1}`).slice(0, 140);
              const summary = decodeXmlEntities(sumMatch?.[1] || '').slice(0, 240);
              const url = decodeXmlEntities(idMatch?.[1] || '');
              return {
                id: `ev_ax_${idx}`,
                agent,
                tool,
                sourceTitle: `arXiv: ${title}`,
                sourceUrl: safeHttpUrl(url),
                claim: summary || title,
                confidence: 0.85,
                relevanceScore: Math.max(0.3, scoreEvidenceOverlap(queryKws, `${title} ${summary}`)),
              };
            });
            toolCalls.push({ id: recordId, agent, tool, argsRedacted: `q=${queryKws.slice(0, 3).join(',')}`, status: out.length > 0 ? 'ok' : 'empty', latencyMs: Date.now() - t0, resultCount: out.length });
            return out;
          } finally {
            clearTimeout(timer);
          }
        }

        if (agent === 'websearch_agent') {
          if (!process.env.GEMINI_API_KEY || Date.now() < searchQuotaBlockedUntil) {
            toolCalls.push({
              id: recordId,
              agent,
              tool,
              argsRedacted,
              status: 'skipped',
              latencyMs: Date.now() - t0,
              resultCount: 0,
              error: 'Web grounding unavailable or in quota cooldown',
            });
            return [];
          }
          try {
            const wsT0 = Date.now();
            const wsPromise = ai.interactions.create({
              model: FALLBACK_MODEL,
              input: `Give 2 concise factual findings with trade-offs for: ${query}`,
              tools: [{ type: 'google_search' }],
              store: false,
            });
            wsPromise.catch((lateErr: unknown) => {
              const lateMsg = lateErr instanceof Error ? lateErr.message : '';
              if (/429|RESOURCE_EXHAUSTED|quota/i.test(lateMsg)) {
                searchQuotaBlockedUntil = Date.now() + 120_000;
              }
            });
            const interaction = await Promise.race([
              wsPromise,
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('Web search timeout (4.5s)')), 4500)
              ),
            ]);
            const text = interaction.output_text?.trim() || '';
            const wsLat = Date.now() - wsT0;
            llmCalls.push({
              stage: 'web_search',
              model: FALLBACK_MODEL,
              inputTokensEst: estimateTokens(query),
              outputTokensEst: estimateTokens(text),
              latencyMs: wsLat,
              realInference: true,
            });
            const citations: string[] = [];
            for (const step of interaction.steps ?? []) {
              if (step.type === 'model_output' && Array.isArray(step.content)) {
                for (const block of step.content) {
                  if (block.type === 'text' && Array.isArray(block.annotations)) {
                    for (const ann of block.annotations) {
                      if (ann.type === 'url_citation' && ann.url) citations.push(ann.url);
                    }
                  }
                }
              }
            }
            const out: SynqEvidence[] = text
              ? [
                  {
                    id: 'ev_web_0',
                    agent,
                    tool,
                    sourceTitle: 'Web search synthesis',
                    sourceUrl: safeHttpUrl(citations[0]),
                    claim: text.replace(/\s+/g, ' ').slice(0, 320),
                    confidence: 0.8,
                    relevanceScore: Math.max(0.45, scoreEvidenceOverlap(queryKws, text)),
                  },
                ]
              : [];
            toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: out.length > 0 ? 'ok' : 'empty', latencyMs: Date.now() - t0, resultCount: out.length });
            return out;
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Web search failed';
            if (/429|RESOURCE_EXHAUSTED|quota|timeout/i.test(msg)) {
              searchQuotaBlockedUntil = Date.now() + 120_000;
            }
            toolCalls.push({ id: recordId, agent, tool, argsRedacted, status: 'skipped', latencyMs: Date.now() - t0, resultCount: 0, error: msg.slice(0, 80) });
            return [];
          }
        }

        return [];
      } catch (err) {
        toolCalls.push({
          id: recordId,
          agent,
          tool,
          argsRedacted,
          status: 'error',
          latencyMs: Date.now() - t0,
          resultCount: 0,
          error: err instanceof Error ? err.message.slice(0, 120) : 'Tool failed',
        });
        return [];
      }
    };

    const agentResults = await Promise.all(plan.selectedAgents.map((a) => executeAgent(a)));
    for (const batch of agentResults) evidencePool.push(...batch);
    nodeTimingsMs.agents = Date.now() - agentsT0;

    // 3. Knowledge Fusion (content-derived clustering)
    const fuseT0 = Date.now();
    const fusedKnowledge = fuseEvidence(query, evidencePool);
    nodeTimingsMs.fuse = Date.now() - fuseT0;

    // 4. Deterministic Context Selection (NEVER mutates fusedKnowledge!)
    const selT0 = Date.now();
    const { selected, stats: contextStats } = selectContextEvidence(fusedKnowledge, {
      maxItems: plan.reasoningMode === 'tot_debate' ? 6 : 8,
      maxChars: 3000,
    });
    nodeTimingsMs.context_select = Date.now() - selT0;

    // 5. Reasoning (Direct or Tree-of-Thoughts + Debate)
    const reasonT0 = Date.now();
    let reasoning: SynqReasoningOutput;
    const contextText = selected
      .map((s) => `[${s.evidence.id} | ${s.clusterLabel} | ${s.evidence.agent}] ${s.evidence.sourceTitle}: ${s.evidence.claim}`)
      .join('\n');

    if (process.env.GEMINI_API_KEY && selected.length > 0) {
      const langHint =
        language === 'Hinglish'
          ? 'Write summary and recommendation in clear natural Hinglish or concise English.'
          : language === 'Hindi'
          ? 'Write summary and recommendation in clear Hindi.'
          : 'Write summary and recommendation in clear direct English.';
      const prompt = [
        `Research Query: ${query}`,
        `Intent: ${plan.intent.intent} · Reasoning mode: ${plan.reasoningMode}`,
        `Selected evidence subset (${selected.length}/${contextStats.totalAvailable} items):\n${contextText}`,
        plan.reasoningMode === 'tot_debate'
          ? 'Use Tree-of-Thoughts + Debate: provide pro argument, con argument, synthesis, executive summary, recommendation, comparisonPoints (0-3), and 3-5 verifiable atomic claims strictly grounded in the evidence.'
          : 'Provide a concise executive summary, recommendation, comparisonPoints (0-3), and 3-5 verifiable atomic claims strictly grounded in the evidence.',
      ].join('\n\n');

      try {
        const llmT0 = Date.now();
        const { interaction, modelUsed } = await runInteractionWithFallback(
          {
            input: prompt,
            system_instruction: `You are SYNQ's reasoning engine. Only make claims supported by the provided evidence pool. Return ONLY valid JSON matching the schema. ${langHint}`,
            generation_config: { thinking_level: 'low' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  summary: { type: 'string' },
                  recommendation: { type: 'string' },
                  claims: { type: 'array', items: { type: 'string' } },
                  comparisonPoints: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        subject: { type: 'string' },
                        strengths: { type: 'string' },
                        tradeoffs: { type: 'string' },
                        bestFor: { type: 'string' },
                      },
                      required: ['subject', 'strengths', 'tradeoffs', 'bestFor'],
                    },
                  },
                  debatePro: { type: 'string' },
                  debateCon: { type: 'string' },
                  debateSynthesis: { type: 'string' },
                },
                required: ['summary', 'recommendation', 'claims', 'comparisonPoints'],
              },
            },
            store: false,
          },
          '/api/ultron/synq/run'
        );
        const rawOut = interaction.output_text?.trim() || '{}';
        llmCalls.push({
          stage: plan.reasoningMode === 'tot_debate' ? 'debate' : 'reasoning',
          model: modelUsed,
          inputTokensEst: estimateTokens(prompt),
          outputTokensEst: estimateTokens(rawOut),
          latencyMs: Date.now() - llmT0,
          realInference: true,
        });
        const parsed = parseModelJson<Record<string, unknown>>(rawOut, {});
        reasoning = {
          mode: plan.reasoningMode,
          summary: sanitizeString(parsed.summary, 1000) || 'Evidence synthesized across specialist agents.',
          recommendation: sanitizeString(parsed.recommendation, 700) || 'Review evidence clusters and trade-offs below.',
          comparisonPoints: Array.isArray(parsed.comparisonPoints)
            ? parsed.comparisonPoints.slice(0, 4).map((p: Record<string, unknown>) => ({
                subject: sanitizeString(p?.subject, 80),
                strengths: sanitizeString(p?.strengths, 180),
                tradeoffs: sanitizeString(p?.tradeoffs, 180),
                bestFor: sanitizeString(p?.bestFor, 120),
              })).filter((p) => p.subject)
            : [],
          claims: Array.isArray(parsed.claims)
            ? parsed.claims.map((c) => sanitizeString(c, 260)).filter((c) => c.length >= 10).slice(0, 6)
            : [],
          debateNotes:
            plan.reasoningMode === 'tot_debate' && (parsed.debatePro || parsed.debateCon || parsed.debateSynthesis)
              ? {
                  pro: sanitizeString(parsed.debatePro, 400),
                  con: sanitizeString(parsed.debateCon, 400),
                  synthesis: sanitizeString(parsed.debateSynthesis, 400),
                }
              : undefined,
          modelUsed,
          realInference: true,
        };
      } catch {
        reasoning = {
          mode: plan.reasoningMode,
          summary: `Gathered ${fusedKnowledge.totalEvidence} evidence item(s) across ${fusedKnowledge.uniqueSources} source(s) (deterministic fallback used because live LLM reasoning failed).`,
          recommendation: selected[0]?.evidence.claim || 'Inspect retrieved evidence directly.',
          comparisonPoints: [],
          claims: selected.slice(0, 4).map((s) => s.evidence.claim.slice(0, 200)),
          modelUsed: 'template:deterministic',
          realInference: false,
        };
      }
    } else {
      reasoning = {
        mode: plan.reasoningMode,
        summary: `Gathered ${fusedKnowledge.totalEvidence} evidence item(s) across ${fusedKnowledge.uniqueSources} source(s) using labeled deterministic template synthesis.`,
        recommendation: selected[0]?.evidence.claim || 'Add more sources or documents for richer grounding.',
        comparisonPoints: [],
        claims: selected.slice(0, 4).map((s) => s.evidence.claim.slice(0, 200)),
        modelUsed: 'template:deterministic',
        realInference: false,
      };
    }
    nodeTimingsMs.reason = Date.now() - reasonT0;

    // 6. Claim-to-Evidence Verification (reads FULL fusedKnowledge, not truncated subset!)
    const verifyT0 = Date.now();
    const verification = verifyClaimsHeuristic(reasoning.claims, fusedKnowledge);
    nodeTimingsMs.verify = Date.now() - verifyT0;

    // 7. Reflection
    const reflectT0 = Date.now();
    const reflection = buildReflection(fusedKnowledge, verification, toolCalls);
    nodeTimingsMs.reflect = Date.now() - reflectT0;

    // 8. Evaluation (8 real metrics + signal breakdown)
    const evalT0 = Date.now();
    const totalLatency = Date.now() - runStart;
    const { scores: evalScores, breakdown: evalBreakdown } = evaluateSynqRun({
      plan,
      fused: fusedKnowledge,
      verification,
      toolCalls,
      llmCalls,
      latencyMs: totalLatency,
    });
    nodeTimingsMs.evaluate = Date.now() - evalT0;

    const now = Date.now();
    const partialRun: Omit<SynqRunRecord, 'markdownReport'> = {
      id: `synq_${now}`,
      query,
      createdAt: now,
      status: 'completed',
      plan,
      fusedKnowledge,
      contextStats,
      reasoning,
      verification,
      reflection,
      evalScores,
      evalBreakdown,
      toolCalls,
      llmCalls,
      nodeTimingsMs,
    };
    const run: SynqRunRecord = {
      ...partialRun,
      markdownReport: renderSynqMarkdownReport(partialRun),
    };

    const memoryTakeaway = {
      id: `sm_${now}`,
      runId: run.id,
      topic: plan.intent.keywords.slice(0, 3).join(', ') || query.slice(0, 40),
      takeaway: reasoning.recommendation.slice(0, 260),
      confidence: reflection.confidence,
      createdAt: now,
    };

    return res.json({ run, memory: memoryTakeaway });
  } catch (err) {
    logRouteError('/api/ultron/synq/run', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'SYNQ research pipeline failed.',
    });
  }
});

function extractHtmlDocument(raw: string): string {
  const cleaned = raw
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const docStart = cleaned.search(/<!doctype html|<html/i);
  const docEnd = cleaned.search(/<\/html>/i);
  if (docStart >= 0 && docEnd > docStart) {
    return cleaned.slice(docStart, docEnd + 7).trim();
  }
  return cleaned;
}

app.post('/api/ultron/write', async (req: Request, res: Response) => {
  let activeProvider: 'gemini' | 'groq' = 'gemini';
  try {
    const body = req.body ?? {};
    const aiProvider = resolveAiProvider(body.aiProvider);
    const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const hasGroq = Boolean(getGroqApiKey());

    if (!hasGemini && !hasGroq) {
      return res.status(503).json({
        error: 'No AI service key is configured yet. Set GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }
    const prompt = sanitizeString(body.prompt, 2000);
    const format = sanitizeString(body.format, 40) || 'Note';
    const tone = sanitizeString(body.tone, 40) || 'Friendly';
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'Hinglish';
    if (!prompt) {
      return res.status(400).json({ error: 'Please tell me what to write.' });
    }

    const langRule =
      language === 'Hinglish'
        ? 'Write primarily in natural Hinglish (Roman Hindi + clean English) unless the user asks for pure code.'
        : language === 'Hindi'
        ? 'Write in natural Hindi (Devanagari script) unless the user asks for code.'
        : 'Write in clear, natural English.';

    const systemInstruction = [
      'You are a versatile writing and coding assistant inside OpenUltron.',
      'Deliver polished, ready-to-use output directly without unnecessary preamble.',
      format.toLowerCase() === 'code'
        ? 'Return clean, well-structured, runnable code with brief comments and minimal explanation.'
        : 'Match the requested format cleanly (headings, concise paragraphs, or bullets where helpful).',
      langRule,
    ].join('\n');

    const startedAt = Date.now();
    if ((aiProvider === 'groq' && hasGroq) || (!hasGemini && hasGroq)) {
      activeProvider = 'groq';
      const result = await callGroqChatCompletions({
        model: body.groqModel,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: `Format: ${format}\nTone: ${tone}\nRequest: ${prompt}` },
        ],
        maxTokens: format.toLowerCase() === 'code' ? 2048 : 1400,
      });
      if (!result.text) {
        return res.status(502).json({ error: 'No draft returned. Please try again.' });
      }
      return res.json({
        content: result.text,
        modelUsed: result.modelUsed,
        providerUsed: 'groq',
        latencyMs: Date.now() - startedAt,
      });
    }

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: `Format: ${format}\nTone: ${tone}\nRequest: ${prompt}`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: format.toLowerCase() === 'code' ? 'medium' : 'low' },
        store: false,
      },
      '/api/ultron/write'
    );

    const content = interaction.output_text?.trim() || '';
    if (!content) {
      return res.status(502).json({ error: 'No draft returned. Please try again.' });
    }

    return res.json({
      content,
      modelUsed,
      providerUsed: 'gemini',
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    logRouteError('/api/ultron/write', err);
    const mapped = activeProvider === 'groq' ? mapGroqError(err) : mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

app.post('/api/ultron/website', async (req: Request, res: Response) => {
  let activeProvider: 'gemini' | 'groq' = 'gemini';
  try {
    const body = req.body ?? {};
    const aiProvider = resolveAiProvider(body.aiProvider);
    const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const hasGroq = Boolean(getGroqApiKey());

    if (!hasGemini && !hasGroq) {
      return res.status(503).json({
        error: 'No AI service key is configured yet. Set GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
        code: 'MISSING_KEY',
      });
    }
    const prompt = sanitizeString(body.prompt, 1200);
    const language = ALLOWED_LANGUAGES.has(body.language) ? String(body.language) : 'English';
    if (!prompt) {
      return res.status(400).json({ error: 'Describe the website you want to build.' });
    }

    const startedAt = Date.now();
    const systemInstruction = [
      'You are an award-winning web designer and frontend engineer.',
      'Build a complete, responsive, single-file HTML5 website with embedded CSS inside <style> and optional lightweight vanilla JS inside <script> (no external build steps, no broken image URLs — use clean CSS gradients, shapes, and inline SVG accents instead).',
      'Return ONLY the complete <!DOCTYPE html>...</html> document with no markdown fences and no extra commentary.',
      'Make it look like a real, polished modern website with strong typography, cohesive color palette, hero section, features/menu/showcase grid, testimonials or highlights, CTA, and footer.',
      'Ensure mobile responsiveness (@media rules or flex/grid layouts) and smooth spacing.',
      language === 'Hinglish'
        ? 'Use natural Hinglish or crisp English copy matching the user prompt.'
        : language === 'Hindi'
        ? 'Use Hindi (Devanagari) copy where natural matching the prompt.'
        : 'Use crisp, realistic English copy matching the prompt.',
    ].join('\n');

    if ((aiProvider === 'groq' && hasGroq) || (!hasGemini && hasGroq)) {
      activeProvider = 'groq';
      const result = await callGroqChatCompletions({
        model: body.groqModel,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: `Build a complete responsive single-file website for: ${prompt}` },
        ],
        maxTokens: 4096,
      });
      const html = extractHtmlDocument(result.text);
      if (!html || !/<html|<!doctype html/i.test(html)) {
        return res.status(502).json({ error: 'Could not generate website code. Please try again with a short description.' });
      }
      return res.json({
        html,
        modelUsed: result.modelUsed,
        providerUsed: 'groq',
        latencyMs: Date.now() - startedAt,
      });
    }

    const { interaction, modelUsed } = await runInteractionWithFallback(
      {
        input: `Build a complete responsive single-file website for: ${prompt}`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      },
      '/api/ultron/website'
    );

    const html = extractHtmlDocument(interaction.output_text || '');
    if (!html || !/<html|<!doctype html/i.test(html)) {
      return res.status(502).json({ error: 'Could not generate website code. Please try again with a short description.' });
    }

    return res.json({
      html,
      modelUsed,
      providerUsed: 'gemini',
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    logRouteError('/api/ultron/website', err);
    const mapped = activeProvider === 'groq' ? mapGroqError(err) : mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

async function startServer() {
  // Ensure unknown /api/* paths always return clean JSON 404 instead of the SPA HTML shell
  app.use('/api', (_req: Request, res: Response) => {
    return res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Vite 8's /@vite/client still calls transport.connect() to :24678 even
    // when hmr:false and ws:false in middlewareMode. Keep updateStyle/hotContext
    // intact and skip only the dead WebSocket connect call.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) return next();
        const patched = transformed.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled in preview: skipping WebSocket connect */'
          )
          .replace(
            'throw new SendBeforeConnectError();',
            'return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch {
        return next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenUltron Mobile server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
