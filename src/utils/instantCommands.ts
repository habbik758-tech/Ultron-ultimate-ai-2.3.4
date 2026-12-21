import {
  ACCENTS,
  type AccentKey,
  type Language,
  type Look,
  type TabId,
  type SourcesSubTab,
} from '../types';
import {
  buildDislikesReply,
  buildIntroLine,
  buildLikesReply,
  buildStatusLine,
  buildThanksLine,
  pickSignatureDialogue,
} from '../lib/ultronPersona';
import { isGoodbyePhrase, normalizeWakeWord, parseQuickMath } from './ultronLogic';
import { formatExactDate, formatExactTime } from '../lib/liveClock';

const BOTH_TIME_DATE_RE =
  /\b(time\s*(and|&|aur|or)\s*date|date\s*(and|&|aur|or)\s*time|time\s+date|date\s+time)\b/i;

export const TIME_QUERY_RE =
  /\b(what('s| is) the (exact |current |live )?time|what time is it|(exact|current|live)\s+time(\s+batao|\s+kya\s+hai|\s+please)?|time\s+kya\s+(hua|hai|ho\s*raha)|kya\s+time\s+(hua|hai|ho\s*raha)|kitna\s+time\s+(hua|hai|ho\s*raha)|abhi\s+(ka|kya)?\s*time|kitne\s+baje(\s+hain|\s+hai)?|kya\s+baje(\s+hain|\s+hai)?|time\s+batao|batao\s+time|samay\s+kya(\s+hua|\s+hai|\s+ho\s*raha)?|samay\s+batao|exact\s+samay)\b/i;

export const DATE_QUERY_RE =
  /\b(what('s| is) (the |today'?s )?(exact |current |live )?date|today'?s date|(exact|current|live)\s+date(\s+batao|\s+kya\s+hai|\s+please)?|date\s+kya\s+(hai|chal\s*rahi)|kya\s+date\s+hai|aaj\s+ki\s+(exact\s+)?(date|tareekh|tarikh|tithi)|aaj\s+kya\s+(date|din|tareekh|tarikh)|aaj\s+kaun\s*sa\s+din|tareekh\s+kya\s+hai|tarikh\s+kya\s+hai|what\s+day\s+is\s+it|date\s+batao|batao\s+date|din\s+kya\s+hai)\b/i;

export function isTimeOrDateQuery(input: string): boolean {
  const lower = input.trim().toLowerCase();
  return BOTH_TIME_DATE_RE.test(lower) || TIME_QUERY_RE.test(lower) || DATE_QUERY_RE.test(lower);
}

export interface PersonaContext {
  language?: Language;
  callMe?: string;
  likes?: string[];
  dislikes?: string[];
}

export const STOP_WORDS_RE =
  /^\s*(ok(ay)?\s+)?(ultron\s+)?(stop|wait|hold on|enough|shut up|quiet|ruko|bas|chup)\b[\s.!,]*(ultron|please)?[\s.!]*$/i;

export const NEW_CHAT_RE =
  /^\W*(ultron\W+)?(start (a )?)?(new|fresh) (conversation|chat)\W*$|^\W*(ultron\W+)?forget (this|our) (conversation|chat)\W*$/i;

export const LEARN_VOICE_RE = /\b(learn|train on|record|set up|remember) my voice\b/i;

function normalizeApprovalPhrase(input: string): string {
  return input
    .replace(/[\"'“”‘’.,!?।;:\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^(?:ok|okay|alright|accha|acha|hey|hi|suno|please|ultron|ओके|अच्छा|हे|सुनो|प्लीज|अल्ट्रॉन)\s+/i, '')
    .replace(/\s+(?:please|sir|boss|bro|yaar|bhai|ji|ultron|now|प्लीज|सर|भाई|यार|जी|अल्ट्रॉन)$/i, '')
    .trim();
}

const APPROVE_ALL_RE =
  /^(?:approve\s+all|all\s+approve|confirm\s+all|accept\s+all|sab\s*(?:ko\s+)?approve(?:\s+kar\s*do|\s+karo)?|sab\s*(?:ko\s+)?confirm(?:\s+kar\s*do|\s+karo)?|saare\s+approve(?:\s+kar\s*do|\s+karo)?|sare\s+approve(?:\s+kar\s*do|\s+karo)?|सब\s*(?:को\s+)?अप्रूव(?:\s+कर\s*दो|\s+करो)?|सभी\s+अप्रूव(?:\s+कर\s*दो|\s+करो)?)$/i;

const APPROVE_RE =
  /^(?:(?:(?:haan?|ha|yes|हाँ)(?:\s+ji)?\s+)?(?:approve(?:\s+it|\s+this|\s+action|\s+kar\s*do|\s+karo|\s+de|\s+kar\s+de)?|confirm(?:\s+it|\s+this|\s+kar\s*do|\s+karo)?|अप्रूव(?:\s+कर\s*दो|\s+करो)?|कन्फर्म(?:\s+कर\s*दो|\s+करो)?)|accept(?:\s+it|\s+this)?|allow(?:\s+it|\s+this)?|yes(?:\s+do\s+it|\s+go\s+ahead|\s+kar\s*do|\s+karo)?|haan?(?:\s+ji)?(?:\s+kar\s*do|\s+karo|\s+laga\s*do|\s+lagao)?|ha(?:\s+kar\s*do|\s+karo)?|kar\s*do|kardo|go\s+ahead|proceed|do\s+it|execute(?:\s+it)?|theek\s+hai\s+(?:kar\s*do|approve)|मंजूर(?:\s+है|\s+करो|\s+कर\s*दो)?|हाँ(?:\s+कर\s*दो|\s+करो)?|कर\s*दो)$/i;

const REJECT_RE =
  /^(?:reject(?:\s+it|\s+this|\s+kar\s*do|\s+karo)?|dismiss(?:\s+it|\s+this)?|decline(?:\s+it|\s+this)?|deny(?:\s+it|\s+this)?|cancel(?:\s+it|\s+this|\s+kar\s*do|\s+karo)?|skip(?:\s+it|\s+this|\s+kar\s*do|\s+karo)?|no(?:\s+thanks)?|nahi(?:\s+chahiye)?|na|mat\s+karo|rehne\s+do|chhod\s*do|छोड़\s*दो|रद्द(?:\s+कर\s*दो|\s+करो)?|रिजेक्ट(?:\s+कर\s*दो|\s+करो)?|मत\s+करो|मना\s+करो|रहने\s+दो)$/i;

export function isApproveAllCommand(input: string): boolean {
  const core = normalizeApprovalPhrase(input);
  if (!core) return false;
  return APPROVE_ALL_RE.test(core);
}

export function isApproveCommand(input: string): boolean {
  const core = normalizeApprovalPhrase(input);
  if (!core) return false;
  return APPROVE_RE.test(core);
}

export function isRejectCommand(input: string): boolean {
  const core = normalizeApprovalPhrase(input);
  if (!core) return false;
  return REJECT_RE.test(core);
}

export type InstantCommandResult =
  | { handled: false }
  | { handled: true; type: 'stop'; reply: string }
  | { handled: true; type: 'goodbye'; reply: string }
  | { handled: true; type: 'new_chat'; reply: string }
  | { handled: true; type: 'learn_voice'; reply: string }
  | { handled: true; type: 'look'; look: Look; reply: string }
  | { handled: true; type: 'accent'; accent: AccentKey; reply: string }
  | { handled: true; type: 'navigate'; tab: TabId; subTab?: SourcesSubTab; reply: string }
  | { handled: true; type: 'timer'; seconds: number; label: string; reply: string }
  | { handled: true; type: 'wake_word'; wakeWord: string; reply: string }
  | { handled: true; type: 'wake_toggle'; enabled: boolean; reply: string }
  | { handled: true; type: 'answer'; reply: string };

export function matchInstantCommand(
  input: string,
  now = new Date(),
  persona?: PersonaContext
): InstantCommandResult {
  const clean = input.trim();
  if (!clean) return { handled: false };
  const lower = clean.toLowerCase();
  const lang: Language = persona?.language ?? 'Hinglish';
  const callMe = persona?.callMe ?? 'sir';

  // Goodbye / Sleep words (also turn off hands-free wake mode)
  if (isGoodbyePhrase(clean)) {
    const byeReply =
      lang === 'Hinglish'
        ? `Goodbye, ${callMe}. Wake mode band kar diya hai.`
        : lang === 'Hindi'
        ? `अलविदा, ${callMe}। वेक मोड बंद कर दिया है।`
        : `Goodbye, ${callMe}. Listening paused.`;
    return { handled: true, type: 'goodbye', reply: byeReply };
  }

  // Stop words
  if (STOP_WORDS_RE.test(clean)) {
    return { handled: true, type: 'stop', reply: 'Stopped.' };
  }

  // New conversation
  if (NEW_CHAT_RE.test(clean)) {
    return { handled: true, type: 'new_chat', reply: 'Fresh conversation started.' };
  }

  // Learn voice ID
  if (LEARN_VOICE_RE.test(clean)) {
    return { handled: true, type: 'learn_voice', reply: 'Opening Voice ID calibration.' };
  }

  // Look toggle: Humanoid / Sentinel vs Orb
  if (/\b(humanoid|sentinel)\s*(mode|look|face)?\b/i.test(lower)) {
    return { handled: true, type: 'look', look: 'humanoid', reply: 'Switching to Sentinel humanoid mode.' };
  }
  if (/\b(orb\s*mode|neural\s*orb|switch\s*to\s*orb)\b/i.test(lower)) {
    return { handled: true, type: 'look', look: 'orb', reply: 'Switching to Neural Orb mode.' };
  }

  // Wake word toggle & customization (English + Hinglish)
  if (/^(?:turn\s+on|enable|start)\s+wake\s*word(?:\s+mode)?$|^wake\s*word(?:\s+mode)?\s+(?:on|enable|chalu|start)(?:\s+karo)?$/i.test(clean)) {
    return { handled: true, type: 'wake_toggle', enabled: true, reply: 'Wake word mode enabled.' };
  }
  if (/^(?:turn\s+off|disable|stop)\s+wake\s*word(?:\s+mode)?$|^wake\s*word(?:\s+mode)?\s+(?:off|disable|band|stop)(?:\s+karo)?$/i.test(clean)) {
    return { handled: true, type: 'wake_toggle', enabled: false, reply: 'Wake word mode paused.' };
  }
  const wakeSetMatch =
    clean.match(/^\/wake\s+(.+)$/i) ||
    clean.match(/^(?:change|set|update)\s+(?:my\s+)?wake\s*word\s+(?:to\s+)?(.+)$/i) ||
    clean.match(/^wake\s*word\s+(?:ko\s+)?(.+?)\s+(?:rakho|rakh\s+do|set\s+karo|kar\s+do|banao)$/i);
  if (wakeSetMatch) {
    const rawWord = wakeSetMatch[1].trim();
    if (rawWord) {
      const nextWord = normalizeWakeWord(rawWord);
      return {
        handled: true,
        type: 'wake_word',
        wakeWord: nextWord,
        reply: `Wake word updated to “${nextWord}”.`,
      };
    }
  }

  // Accent color switchers
  for (const key of Object.keys(ACCENTS) as AccentKey[]) {
    const label = ACCENTS[key].label.toLowerCase();
    if (lower.includes(label) || lower === key || lower === `${key} mode` || lower === `color ${key}`) {
      return { handled: true, type: 'accent', accent: key, reply: `Accent set to ${ACCENTS[key].label}.` };
    }
  }

  // Instant navigation
  if (/^(open|show|go to)?\s*(vision|camera)(\s*mode)?$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'vision', reply: 'Opening Vision mode.' };
  }
  if (/^(open|show|go to|start)?\s*pilot(\s*mode)?$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'pilot', reply: 'Opening Pilot mode.' };
  }
  if (/^(open|show|go to)?\s*agents?$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'agents', reply: 'Opening Agents console.' };
  }
  if (/^(open|show|go to)?\s*(dashboard|system|overview)$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'dashboard', reply: 'Opening System Dashboard.' };
  }
  if (/^(open|show|go to)?\s*(logs?|trace)$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'logs', reply: 'Opening Logs.' };
  }
  if (/^(open|show|go to)?\s*settings?$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'settings', reply: 'Opening Settings.' };
  }
  if (/^(open|show|go to)?\s*chat$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'chat', reply: 'Opening Chat.' };
  }
  if (/^(open|show|go to)?\s*(reminders?)$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'sources', subTab: 'reminders', reply: 'Opening Reminders.' };
  }
  if (/^(open|show|go to)?\s*(memory|vault)$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'sources', subTab: 'memory', reply: 'Opening Memory Vault.' };
  }
  if (/^(open|show|go to)?\s*(data\s*sources?|sources?|docs?)$/i.test(lower)) {
    return { handled: true, type: 'navigate', tab: 'sources', subTab: 'docs', reply: 'Opening Data Sources.' };
  }

  // Time / Date instant commands (English + Hinglish, exact to the second)
  const asksBoth = BOTH_TIME_DATE_RE.test(lower);
  const asksTime = asksBoth || TIME_QUERY_RE.test(lower);
  const asksDate = asksBoth || DATE_QUERY_RE.test(lower);
  if (asksTime && asksDate) {
    const t = formatExactTime(now);
    const d = formatExactDate(now);
    const reply =
      lang === 'Hinglish'
        ? `Abhi exact time ${t} hai aur aaj ${d} hai.`
        : lang === 'Hindi'
        ? `अभी ठीक समय ${t} है और आज ${d} है।`
        : `It is ${t} on ${d}.`;
    return { handled: true, type: 'answer', reply };
  }
  if (asksTime) {
    const t = formatExactTime(now);
    const reply =
      lang === 'Hinglish'
        ? `Abhi exact time ${t} hai.`
        : lang === 'Hindi'
        ? `अभी ठीक समय ${t} है।`
        : `It is ${t}.`;
    return { handled: true, type: 'answer', reply };
  }
  if (asksDate) {
    const d = formatExactDate(now);
    const reply =
      lang === 'Hinglish'
        ? `Aaj ${d} hai.`
        : lang === 'Hindi'
        ? `आज ${d} है।`
        : `Today is ${d}.`;
    return { handled: true, type: 'answer', reply };
  }

  // Personality & tastes ("Pasand / Na-Pasand") — check dislikes BEFORE likes so "pasand nahi" matches correctly
  if (
    /\b(what do you dislike|your dislikes|things you hate|what you hate|tumhe kya pasand nahi|kya pasand nahi|aapko kya pasand nahi|na\s*pasand|kya nafrat)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      type: 'answer',
      reply: buildDislikesReply(persona?.dislikes ?? [], lang, callMe),
    };
  }
  if (
    /\b(what do you like|your likes|your favou?rites?|tumhe kya pasand|kya pasand hai|aapko kya pasand|pasand kya)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      type: 'answer',
      reply: buildLikesReply(persona?.likes ?? [], lang, callMe),
    };
  }
  if (
    /^\s*(ultron\s+)?(who are you|what are you|introduce yourself|tell me about yourself|tum kaun ho|aap kaun ho|apna intro(\s+do)?|kaun hai tu)\b[\s?!.]*$/i.test(
      clean
    )
  ) {
    return {
      handled: true,
      type: 'answer',
      reply: buildIntroLine(lang, callMe),
    };
  }
  if (
    /\b(say (a|an|your) (dialogue|line|quote)|ultron (dialogue|line|quote)|dialogue sunao|koi dialogue|koi line bolo|ek line bolo)\b/i.test(
      lower
    )
  ) {
    return {
      handled: true,
      type: 'answer',
      reply: pickSignatureDialogue(lang),
    };
  }
  if (
    /^\s*(ultron\s+)?(how are you|kaise ho|kya haal(\s+hai)?|how's it going|subah kaisi)\b[\s?!.]*$/i.test(
      clean
    )
  ) {
    return {
      handled: true,
      type: 'answer',
      reply: buildStatusLine(lang, callMe),
    };
  }
  if (/^\s*(ultron\s+)?(thanks|thank you|shukriya|dhanyavaad|thx)\b[\s.!]*$/i.test(clean)) {
    return {
      handled: true,
      type: 'answer',
      reply: buildThanksLine(lang, callMe),
    };
  }

  // Instant timer ("5 minute ka timer lagao", "set timer for 30s")
  const timerMatch = lower.match(
    /(?:set\s+(?:a\s+)?)?timer\s+(?:for\s+)?(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i
  ) || lower.match(
    /(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s*(?:ka\s+)?timer/i
  );
  if (timerMatch) {
    const qty = Number(timerMatch[1]);
    const unit = timerMatch[2].toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
    const seconds = Math.max(5, Math.min(36000, Math.round(qty * mult)));
    const label = `${qty}${unit.startsWith('h') ? 'h' : unit.startsWith('m') ? 'm' : 's'} timer`;
    return {
      handled: true,
      type: 'timer',
      seconds,
      label,
      reply: `Started a ${label} right away.`,
    };
  }

  // Instant arithmetic ("calc 12 + 30" or bare "12 * 8")
  const calcMatch = clean.match(/^(?:calc(?:ulate)?|math|what is)\s+([0-9+\-*/().%\s×÷]+)\??$/i);
  const expr = calcMatch ? calcMatch[1] : /^[0-9+\-*/().%\s×÷]{3,}$/.test(clean) && /[+\-*/%×÷]/.test(clean) ? clean : '';
  if (expr) {
    const val = parseQuickMath(expr);
    if (val !== null) {
      return { handled: true, type: 'answer', reply: `${expr.trim()} = ${val}` };
    }
  }

  return { handled: false };
}

export const SLASH_COMMANDS = [
  { cmd: '/vision', desc: 'Open single-frame Vision camera' },
  { cmd: '/pilot', desc: 'Open Pilot multi-step planner' },
  { cmd: '/humanoid', desc: 'Switch HUD to Sentinel humanoid hologram' },
  { cmd: '/orb', desc: 'Switch HUD to Neural Orb' },
  { cmd: '/agents', desc: 'Open Agents console' },
  { cmd: '/dashboard', desc: 'Open System Dashboard' },
  { cmd: '/logs', desc: 'Open live trace Logs' },
  { cmd: '/sources', desc: 'Open Data Sources & Memory' },
  { cmd: '/voice', desc: 'Start Voice ID calibration' },
  { cmd: '/wake Nova', desc: 'Customize the wake word' },
  { cmd: '/dialogue', desc: 'Hear an Ultron signature line' },
  { cmd: '/new', desc: 'Start a fresh conversation' },
  { cmd: '/accent neon', desc: 'Switch theme accent to Neon blue' },
  { cmd: '/accent gold', desc: 'Switch theme accent to Gold' },
];
