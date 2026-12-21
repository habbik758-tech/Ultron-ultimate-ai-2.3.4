import type {
  MemoryCategory,
  MemoryItem,
  MemorySource,
  MemoryTrust,
  PendingAction,
  PriorityLevel,
  Reminder,
} from '../types';

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function filterReminders(
  reminders: Reminder[],
  filter: 'all' | 'active' | 'done'
): Reminder[] {
  if (filter === 'active') return reminders.filter((r) => !r.done);
  if (filter === 'done') return reminders.filter((r) => r.done);
  return reminders;
}

export function createReminderRecord(
  title: string,
  dueLabel = 'Anytime',
  priority: PriorityLevel = 'normal',
  now = Date.now()
): Reminder | null {
  const cleanTitle = title.trim().slice(0, 140);
  if (!cleanTitle) return null;
  const cleanDue = dueLabel.trim().slice(0, 60) || 'Anytime';
  const safePriority: PriorityLevel =
    priority === 'low' || priority === 'high' ? priority : 'normal';
  return {
    id: `rem_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    dueLabel: cleanDue,
    priority: safePriority,
    done: false,
    createdAt: now,
  };
}

export function createMemoryRecord(
  note: string,
  category: MemoryCategory = 'fact',
  now = Date.now(),
  source: MemorySource = 'manual',
  trust: MemoryTrust = source === 'auto' ? 'auto' : 'trusted'
): MemoryItem | null {
  const cleanNote = note.trim().replace(/\s+/g, ' ').slice(0, 260);
  if (!cleanNote) return null;
  const safeCat: MemoryCategory =
    category === 'preference' || category === 'work' || category === 'personal'
      ? category
      : 'fact';
  return {
    id: `mem_${now}_${Math.random().toString(36).slice(2, 7)}`,
    note: cleanNote,
    text: cleanNote,
    source,
    trust,
    category: safeCat,
    createdAt: now,
    created_at: Math.round((now / 1000) * 1000) / 1000,
  };
}

export const DEFAULT_WAKE_WORD = 'Ultron';

export const WAKE_WORD_PRESETS = ['Ultron', 'Jarvis', 'Nova', 'Friday', 'Atlas'] as const;

export function normalizeWakeWord(raw: string): string {
  const cleaned = raw
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’.,!?।;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned || DEFAULT_WAKE_WORD;
}

const ULTRON_WAKE_ALIASES = [
  'ultron',
  'altron',
  'ultran',
  'oltron',
  'ultra on',
  'ultra-on',
  'अल्ट्रॉन',
  'अल्ट्रान',
  'अल्ट्रोन',
  'अल्त्रॉन',
  'अल्टरोन',
];

export function extractWakeWordCommand(
  transcript: string,
  wakeWord = DEFAULT_WAKE_WORD
): { matched: boolean; command: string } {
  const raw = transcript.trim();
  const cleanWake = normalizeWakeWord(wakeWord).toLowerCase();
  if (!raw) return { matched: false, command: '' };

  const candidates =
    cleanWake === 'ultron'
      ? ULTRON_WAKE_ALIASES
      : [cleanWake];
  const escapedGroup = candidates
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const pattern = new RegExp(
    `(?:^|[\\s,.:;!?।\\-])(?:(?:hey|ok|okay|hi|hello|suno|arre|arey|अरे|सुनो|हे|ओके)\\s+)?(?:${escapedGroup})(?=$|[\\s,.:;!?।\\-])[\\s,.:;!?।\\-]*(.*)`,
    'i'
  );
  const match = raw.match(pattern);
  if (!match) return { matched: false, command: '' };
  return { matched: true, command: (match[1] ?? '').trim() };
}

const GOODBYE_CORE_RE =
  /^(?:good\s*bye|bye|alvida|band\s+karo|गुड\s*बाय|गुडबाय|बाय|अलविदा|बंद\s+करो)$/i;

/**
 * Strictly detects only: "good bye ultron", "bye ultron", "alvida ultron",
 * and "ultron band karo" (wake word accepted before or after the phrase).
 */
export function isGoodbyePhrase(
  transcript: string,
  wakeWord = DEFAULT_WAKE_WORD
): boolean {
  const cleaned = transcript
    .replace(/[\"'“”‘’.,!?।;:\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return false;

  const cleanWake = normalizeWakeWord(wakeWord).toLowerCase();
  const candidates =
    cleanWake === 'ultron' ? ULTRON_WAKE_ALIASES : [cleanWake];
  const escapedGroup = candidates
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const leadRe = new RegExp(`^(?:${escapedGroup})(?:\\s+|$)`, 'i');
  const trailRe = new RegExp(`(?:^|\\s+)(?:${escapedGroup})$`, 'i');
  const hasWake = leadRe.test(cleaned) || trailRe.test(cleaned);
  if (!hasWake) return false;

  const core = cleaned.replace(leadRe, '').replace(trailRe, '').trim();
  if (!core) return false;

  return GOODBYE_CORE_RE.test(core);
}

export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeActionTitle(action: PendingAction): PendingAction | null {
  if (!action || typeof action.tool !== 'string') return null;
  const allowedTools = new Set([
    'create_reminder',
    'save_memory',
    'start_timer',
    'open_quick_tool',
  ]);
  if (!allowedTools.has(action.tool)) return null;
  return {
    ...action,
    status: action.status ?? 'pending',
  };
}

/**
 * Safe recursive-descent arithmetic evaluator (+, -, *, /, %, parentheses).
 * Never uses eval or Function constructor.
 */
export function parseQuickMath(expression: string): string | null {
  const cleaned = expression.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!cleaned || cleaned.length > 80) return null;
  if (!/^[0-9+\-*/().%]+$/.test(cleaned)) return null;

  let index = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (index < cleaned.length) {
      const op = cleaned[index];
      if (op === '+' || op === '-') {
        index++;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (index < cleaned.length) {
      const op = cleaned[index];
      if (op === '*' || op === '/' || op === '%') {
        index++;
        const right = parseFactor();
        if ((op === '/' || op === '%') && right === 0) {
          throw new Error('Division by zero');
        }
        left = op === '*' ? left * right : op === '/' ? left / right : left % right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (cleaned[index] === '+') {
      index++;
      return parseFactor();
    }
    if (cleaned[index] === '-') {
      index++;
      return -parseFactor();
    }
    if (cleaned[index] === '(') {
      index++;
      const val = parseExpression();
      if (cleaned[index] !== ')') {
        throw new Error('Unmatched paren');
      }
      index++;
      return val;
    }
    const start = index;
    while (index < cleaned.length && /[0-9.]/.test(cleaned[index])) {
      index++;
    }
    if (start === index) {
      throw new Error('Expected number');
    }
    const numStr = cleaned.slice(start, index);
    if ((numStr.match(/\./g) ?? []).length > 1) {
      throw new Error('Invalid number');
    }
    const parsed = Number(numStr);
    if (!Number.isFinite(parsed)) {
      throw new Error('Non-finite');
    }
    return parsed;
  }

  try {
    const result = parseExpression();
    if (index !== cleaned.length || !Number.isFinite(result)) return null;
    const rounded = Math.round(result * 1e6) / 1e6;
    return String(rounded);
  } catch {
    return null;
  }
}

export function formatTimeAgo(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getHostLabel(url: string): string {
  try {
    const host = new URL(url).hostname;
    return host.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}
