/**
 * Port of OpenUltron / OpenJarvis `LocalFactStore` (`src/openjarvis/memory/store.py`)
 * backing `~/.openjarvis/memory_facts.jsonl`.
 *
 * Each JSONL record stores:
 *   - text:       durable fact or preference string (deduplicated case-insensitively)
 *   - source:     origin tag ('auto' | 'manual' | 'voice' | 'tool' | 'import' | 'seed')
 *   - created_at: POSIX timestamp in seconds (float), matching Python `time.time()`
 *   - trust:      provenance tier ('auto' | 'reviewed' | 'trusted')
 *
 * Plus optional mobile UI metadata (`id`, `category`, `updated_at`).
 */

import type {
  MemoryCategory,
  MemoryItem,
  MemorySource,
  MemoryTrust,
} from '../types.ts';

export const TRUST_AUTO: MemoryTrust = 'auto';
export const TRUST_REVIEWED: MemoryTrust = 'reviewed';
export const TRUST_TRUSTED: MemoryTrust = 'trusted';

export const MAX_FACTS_CAPACITY = 500;
export const MEMORY_FACTS_FILENAME = 'memory_facts.jsonl';

export interface JsonlFactRecord {
  text: string;
  source: string;
  created_at: number;
  trust: MemoryTrust;
  category?: MemoryCategory;
}

const VALID_TRUST = new Set<MemoryTrust>(['auto', 'reviewed', 'trusted']);
const VALID_SOURCES = new Set<MemorySource>(['auto', 'manual', 'voice', 'tool', 'import', 'seed']);
const VALID_CATEGORIES = new Set<MemoryCategory>(['preference', 'fact', 'work', 'personal']);

const TRUST_RANK: Record<MemoryTrust, number> = {
  auto: 1,
  reviewed: 2,
  trusted: 3,
};

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'its',
  'may', 'new', 'now', 'old', 'see', 'two', 'who', 'did', 'let', 'put', 'say',
  'she', 'too', 'use', 'hai', 'hain', 'kya', 'aur', 'mein', 'mera', 'meri',
  'mere', 'aap', 'mujhe', 'karo', 'karke', 'bhi', 'tha', 'thi', 'ho', 'se',
  'ko', 'ka', 'ki', 'ke', 'par', 'pe', 'ek', 'ye', 'yeh', 'woh', 'wo',
]);

export function normalizeFactText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').slice(0, 280);
}

export function factKey(text: string): string {
  return normalizeFactText(text).toLowerCase();
}

export function coerceTrust(value: unknown, fallback: MemoryTrust = TRUST_TRUSTED): MemoryTrust {
  if (typeof value === 'string' && VALID_TRUST.has(value as MemoryTrust)) {
    return value as MemoryTrust;
  }
  return fallback;
}

export function coerceSource(value: unknown, fallback: MemorySource = 'manual'): MemorySource {
  if (typeof value === 'string' && VALID_SOURCES.has(value as MemorySource)) {
    return value as MemorySource;
  }
  return fallback;
}

export function coerceCategory(value: unknown, fallback: MemoryCategory = 'fact'): MemoryCategory {
  if (typeof value === 'string' && VALID_CATEGORIES.has(value as MemoryCategory)) {
    return value as MemoryCategory;
  }
  return fallback;
}

/**
 * Normalize legacy `{ id, note, category, createdAt }` items and OpenUltron
 * `{ text, source, created_at, trust }` items into a single canonical MemoryItem.
 */
export function normalizeMemoryItem(raw: Partial<MemoryItem> & { text?: string; note?: string; created_at?: number; createdAt?: number }): MemoryItem | null {
  const rawText = typeof raw.text === 'string' && raw.text.trim() ? raw.text : raw.note ?? '';
  const text = normalizeFactText(rawText);
  if (!text) return null;

  const createdAtMs =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : typeof raw.created_at === 'number' && Number.isFinite(raw.created_at)
      ? raw.created_at * 1000
      : Date.now();

  const createdAtSec =
    typeof raw.created_at === 'number' && Number.isFinite(raw.created_at)
      ? raw.created_at
      : Math.round((createdAtMs / 1000) * 1000) / 1000;

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id
        : `mem_${Math.round(createdAtMs)}_${Math.random().toString(36).slice(2, 7)}`,
    note: text,
    text,
    category: coerceCategory(raw.category, 'fact'),
    source: coerceSource(raw.source, 'manual'),
    trust: coerceTrust(raw.trust, TRUST_TRUSTED),
    createdAt: createdAtMs,
    created_at: createdAtSec,
    updated_at: typeof raw.updated_at === 'number' && Number.isFinite(raw.updated_at) ? raw.updated_at : undefined,
  };
}

/**
 * Create a new fact matching OpenUltron's LocalFactStore record format.
 */
export function createFactRecord(
  inputText: string,
  options?: {
    category?: MemoryCategory;
    source?: MemorySource;
    trust?: MemoryTrust;
    nowMs?: number;
  }
): MemoryItem | null {
  const text = normalizeFactText(inputText);
  if (!text) return null;
  const nowMs = options?.nowMs ?? Date.now();
  const source = options?.source ?? 'manual';
  const defaultTrust: MemoryTrust = source === 'auto' ? TRUST_AUTO : TRUST_TRUSTED;

  return {
    id: `mem_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    note: text,
    text,
    category: coerceCategory(options?.category, 'fact'),
    source: coerceSource(source, 'manual'),
    trust: coerceTrust(options?.trust, defaultTrust),
    createdAt: nowMs,
    created_at: Math.round((nowMs / 1000) * 1000) / 1000,
  };
}

/**
 * Add or deduplicate a fact into the store (matching LocalFactStore behavior).
 * If the exact normalized text already exists (case-insensitive), upgrades its trust
 * when the new entry has higher trust and refreshes `updated_at`.
 * Bounded at MAX_FACTS_CAPACITY, evicting oldest `auto` facts first.
 */
export function upsertFact(
  facts: MemoryItem[],
  incoming: MemoryItem
): { facts: MemoryItem[]; added: boolean; upgraded: boolean } {
  const key = factKey(incoming.text || incoming.note);
  if (!key) return { facts, added: false, upgraded: false };

  const existingIdx = facts.findIndex((f) => factKey(f.text || f.note) === key);
  if (existingIdx !== -1) {
    const existing = facts[existingIdx];
    const shouldUpgrade = TRUST_RANK[incoming.trust] > TRUST_RANK[existing.trust];
    if (!shouldUpgrade) {
      return { facts, added: false, upgraded: false };
    }
    const next = [...facts];
    next[existingIdx] = {
      ...existing,
      trust: incoming.trust,
      source: incoming.source === 'manual' || incoming.source === 'voice' ? incoming.source : existing.source,
      category: incoming.category,
      updated_at: Math.round((Date.now() / 1000) * 1000) / 1000,
    };
    return { facts: next, added: false, upgraded: true };
  }

  let next = [incoming, ...facts];
  if (next.length > MAX_FACTS_CAPACITY) {
    // Prefer keeping trusted/reviewed facts; evict oldest auto facts first.
    const sorted = [...next].sort((a, b) => {
      const trustDiff = TRUST_RANK[b.trust] - TRUST_RANK[a.trust];
      if (trustDiff !== 0) return trustDiff;
      return b.created_at - a.created_at;
    });
    next = sorted.slice(0, MAX_FACTS_CAPACITY);
  }
  return { facts: next, added: true, upgraded: false };
}

/**
 * Update trust tier for a single fact (`LocalFactStore.set_trust`).
 */
export function setFactTrust(facts: MemoryItem[], id: string, trust: MemoryTrust): MemoryItem[] {
  const nowSec = Math.round((Date.now() / 1000) * 1000) / 1000;
  return facts.map((f) =>
    f.id === id ? { ...f, trust, updated_at: nowSec } : f
  );
}

/**
 * Promote all `reviewed` facts to `trusted` (`LocalFactStore.promote_reviewed`).
 * If none are `reviewed`, optionally promotes nothing and returns count 0.
 */
export function promoteReviewedFacts(facts: MemoryItem[]): { facts: MemoryItem[]; promotedCount: number } {
  const nowSec = Math.round((Date.now() / 1000) * 1000) / 1000;
  let promotedCount = 0;
  const next = facts.map((f) => {
    if (f.trust === TRUST_REVIEWED) {
      promotedCount++;
      return { ...f, trust: TRUST_TRUSTED, updated_at: nowSec };
    }
    return f;
  });
  return { facts: next, promotedCount };
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter(
    (t) => t.length >= 2 && !STOP_WORDS.has(t)
  );
}

/**
 * Lightweight BM25-inspired + trust + recency retrieval (mirrors OpenUltron
 * `memory-bm25` + recency-biased `LocalFactStore` context injection).
 */
export function retrieveRelevantFacts(
  facts: MemoryItem[],
  query: string,
  topK = 12,
  nowSec = Date.now() / 1000
): MemoryItem[] {
  if (facts.length === 0) return [];
  const qTokens = tokenize(query);

  const scored = facts.map((fact) => {
    const text = fact.text || fact.note;
    const fTokens = tokenize(text);
    const fSet = new Set(fTokens);

    // Keyword / BM25-lite overlap
    let lexical = 0;
    if (qTokens.length > 0 && fTokens.length > 0) {
      let matches = 0;
      for (const qt of qTokens) {
        if (fSet.has(qt)) matches += 1;
        else if (fTokens.some((ft) => ft.length >= 4 && qt.length >= 4 && (ft.startsWith(qt.slice(0, 4)) || qt.startsWith(ft.slice(0, 4))))) {
          matches += 0.5;
        }
      }
      // Mild length normalization similar to BM25
      lexical = (matches / (1 + 0.08 * Math.max(0, fTokens.length - 6))) * 4.0;
    }

    // Recency bias (half-life ~14 days)
    const ageDays = Math.max(0, (nowSec - (fact.created_at || nowSec)) / 86400);
    const recency = Math.exp(-ageDays / 14);

    // Trust bonus (trusted facts always favored over unverified auto facts)
    const trustBoost = fact.trust === TRUST_TRUSTED ? 1.5 : fact.trust === TRUST_REVIEWED ? 0.9 : 0.35;

    // Preferences stay gently boosted for personal continuity
    const catBoost = fact.category === 'preference' ? 0.45 : 0;

    return {
      fact,
      score: lexical + recency + trustBoost + catBoost,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).map((entry) => entry.fact);
}

/**
 * Serialize facts as OpenUltron-compatible `~/.openjarvis/memory_facts.jsonl`.
 */
export function exportFactsJsonl(facts: MemoryItem[]): string {
  const ordered = [...facts].sort((a, b) => a.created_at - b.created_at);
  return ordered
    .map((f) => {
      const record: JsonlFactRecord = {
        text: f.text || f.note,
        source: f.source,
        created_at: f.created_at,
        trust: f.trust,
        category: f.category,
      };
      return JSON.stringify(record);
    })
    .join('\n');
}

/**
 * Parse OpenUltron `memory_facts.jsonl` (or JSON array) into MemoryItem records.
 */
export function parseFactsJsonl(raw: string): MemoryItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const parsed: MemoryItem[] = [];

  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      if (Array.isArray(arr)) {
        for (const item of arr) {
          const rec = normalizeMemoryItem({
            id: typeof item.id === 'string' ? item.id : undefined,
            text: typeof item.text === 'string' ? item.text : undefined,
            note: typeof item.note === 'string' ? item.note : undefined,
            source: coerceSource(item.source, 'import'),
            trust: coerceTrust(item.trust, TRUST_REVIEWED),
            category: coerceCategory(item.category, 'fact'),
            created_at: typeof item.created_at === 'number' ? item.created_at : undefined,
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : undefined,
          });
          if (rec) parsed.push(rec);
        }
      }
      return parsed;
    } catch {
      return [];
    }
  }

  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;
    try {
      const obj = JSON.parse(clean) as Record<string, unknown>;
      const rec = normalizeMemoryItem({
        text: typeof obj.text === 'string' ? obj.text : undefined,
        note: typeof obj.note === 'string' ? obj.note : undefined,
        source: coerceSource(obj.source, 'import'),
        trust: coerceTrust(obj.trust, TRUST_REVIEWED),
        category: coerceCategory(obj.category, 'fact'),
        created_at: typeof obj.created_at === 'number' ? obj.created_at : undefined,
        createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : undefined,
      });
      if (rec) parsed.push(rec);
    } catch {
      // Skip malformed JSONL lines gracefully
    }
  }
  return parsed;
}
