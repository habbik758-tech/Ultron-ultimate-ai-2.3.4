export type MnemosScope = 'project' | 'workspace' | 'global';

export type MnemosKind =
  | 'preference'
  | 'decision'
  | 'incident'
  | 'architecture'
  | 'fact'
  | 'reflection';

export type AffectivePresetKey = 'calm' | 'incident' | 'exploratory' | 'review';

export interface AffectiveState {
  preset: AffectivePresetKey;
  label: string;
  /** -1 (negative/crisis) to +1 (positive/calm confidence) */
  valence: number;
  /** 0 (calm/rest) to 1 (high urgency/panic) */
  arousal: number;
}

export const AFFECTIVE_PRESETS: Record<AffectivePresetKey, AffectiveState> = {
  calm: { preset: 'calm', label: 'Calm architecture', valence: 0.55, arousal: 0.2 },
  incident: { preset: 'incident', label: 'Incident crisis', valence: -0.75, arousal: 0.92 },
  exploratory: { preset: 'exploratory', label: 'Exploratory build', valence: 0.4, arousal: 0.58 },
  review: { preset: 'review', label: 'Careful review', valence: 0.1, arousal: 0.35 },
};

export interface MnemosFlags {
  /** Filter low-novelty clutter using surprisal scoring */
  surprisalGating: boolean;
  surprisalThreshold: number;
  /** Bias recall by operational valence/arousal state */
  affectiveRouting: boolean;
  /** Propagate activation across weighted engram links */
  spreadingActivation: boolean;
  /** Evaluate incoming captures/corrections against existing engrams before overwriting */
  reconsolidation: boolean;
  /** Reinforce recalled engrams and gently decay unused traces */
  recallGatedPlasticity: boolean;
}

export const DEFAULT_MNEMOS_FLAGS: MnemosFlags = {
  surprisalGating: false,
  surprisalThreshold: 0.35,
  affectiveRouting: false,
  spreadingActivation: false,
  reconsolidation: false,
  recallGatedPlasticity: false,
};

export interface MnemosLink {
  targetId: string;
  weight: number;
  reason?: string;
}

export interface MnemosEngram {
  id: string;
  scope: MnemosScope;
  kind: MnemosKind;
  content: string;
  source: string;
  version: number;
  supersedes?: string;
  supersededBy?: string;
  createdAt: number;
  updatedAt: number;
  lastRecalledAt?: number;
  recallCount: number;
  strength: number;
  surprisal: number;
  valence: number;
  arousal: number;
  tags: string[];
  links: MnemosLink[];
  embedding?: number[];
  suppressed?: boolean;
}

export interface MnemosTombstone {
  id: string;
  engramId: string;
  fingerprint: string;
  preview: string;
  reason: string;
  scope: MnemosScope;
  forgottenAt: number;
}

export type MnemosJournalAction =
  | 'store'
  | 'recall'
  | 'correct'
  | 'forget'
  | 'handoff'
  | 'sleep'
  | 'suppressed'
  | 'import';

export interface MnemosJournalEntry {
  id: string;
  timestamp: number;
  scope: MnemosScope;
  action: MnemosJournalAction;
  summary: string;
  engramId?: string;
}

export interface MnemosHandoff {
  scope: MnemosScope;
  summary: string;
  activePriorities: string[];
  openQuestions: string[];
  updatedAt: number;
}

export interface MnemosWorkspaceState {
  activeScope: MnemosScope;
  projectName: string;
  workspaceName: string;
  flags: MnemosFlags;
  currentAffect: AffectiveState;
  engrams: MnemosEngram[];
  tombstones: MnemosTombstone[];
  journal: MnemosJournalEntry[];
  handoffs: Record<MnemosScope, MnemosHandoff>;
  lastSleepAt?: number;
}

export interface MnemosRecallHit {
  engram: MnemosEngram;
  score: number;
  lexical: number;
  semantic: number;
  affect: number;
  spread: number;
  strength: number;
  viaSpreadFrom?: string;
}

export interface MnemosRecallResult {
  hits: MnemosRecallHit[];
  suppressedCount: number;
  activatedIds: string[];
}

export interface CorrectEngramResult {
  ok: boolean;
  error?: string;
  workspace: MnemosWorkspaceState;
  created?: MnemosEngram;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'our', 'their', 'into',
  'about', 'just', 'very', 'more', 'also', 'when', 'what', 'which', 'will',
  'can', 'should', 'would', 'could', 'use', 'using', 'used', 'hai', 'aur',
  'mein', 'kar', 'kiya', 'nahi', 'tha', 'thi', 'kya', 'woh', 'yeh',
]);

export function tokenizeMnemos(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function fingerprintContent(text: string): string {
  const tokens = tokenizeMnemos(text);
  const canonical = tokens.length > 0 ? Array.from(new Set(tokens)).sort().join('|') : text.trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16)}`;
}

export function tokenJaccard(a: string, b: string): number {
  const sa = new Set(tokenizeMnemos(a));
  const sb = new Set(tokenizeMnemos(b));
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  sa.forEach((t) => {
    if (sb.has(t)) inter += 1;
  });
  return inter / (sa.size + sb.size - inter);
}

export function cosineSimilarity(a?: number[], b?: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(na) * Math.sqrt(nb))));
}

export function isSuppressedByTombstone(
  tombstones: MnemosTombstone[],
  content: string,
  scope: MnemosScope
): MnemosTombstone | null {
  const fp = fingerprintContent(content);
  for (const t of tombstones) {
    if (t.scope !== scope && t.scope !== 'global' && scope !== 'global') continue;
    if (t.fingerprint === fp) return t;
    if (t.preview && tokenJaccard(t.preview, content) >= 0.85) return t;
  }
  return null;
}

/**
 * Estimates novelty / information gain (0..1) relative to active engrams in the same scope.
 * Higher surprisal = more novel decisions, errors, numbers, or unseen vocabulary.
 */
export function computeSurprisal(
  content: string,
  existing: MnemosEngram[],
  scope: MnemosScope
): number {
  const tokens = tokenizeMnemos(content);
  if (tokens.length === 0) return 0.05;

  const active = existing.filter((e) => !e.suppressed && !e.supersededBy && (e.scope === scope || e.scope === 'global'));
  if (active.length === 0) return 0.85;

  let maxSim = 0;
  const vocab = new Set<string>();
  for (const e of active) {
    const sim = tokenJaccard(content, e.content);
    if (sim > maxSim) maxSim = sim;
    tokenizeMnemos(e.content).forEach((t) => vocab.add(t));
  }

  const uniqueTokens = Array.from(new Set(tokens));
  const unseenCount = uniqueTokens.filter((t) => !vocab.has(t)).length;
  const noveltyRatio = unseenCount / uniqueTokens.length;

  const hasSalientCue =
    /\b(fix|fixed|bug|error|crash|incident|429|500|502|504|timeout|never|always|must|decision|migrate|replace|fallback|root cause)\b/i.test(
      content
    )
      ? 0.16
      : 0;
  const hasSpecificNumber = /\b\d+(?:\.\d+)?(?:ms|s|kb|mb|%|px)?\b/i.test(content) ? 0.08 : 0;

  const raw = 0.52 * (1 - maxSim) + 0.34 * noveltyRatio + hasSalientCue + hasSpecificNumber;
  return Number(Math.max(0.05, Math.min(0.99, raw)).toFixed(2));
}

export function inferAffectForText(text: string, kind: MnemosKind): { valence: number; arousal: number } {
  const lower = text.toLowerCase();
  if (
    kind === 'incident' ||
    /\b(crash|bug|error|429|timeout|broken|fail|panic|outage|stall|robotic)\b/.test(lower)
  ) {
    return { valence: -0.7, arousal: 0.88 };
  }
  if (kind === 'architecture' || kind === 'decision') {
    return { valence: 0.48, arousal: 0.28 };
  }
  if (kind === 'preference') {
    return { valence: 0.6, arousal: 0.22 };
  }
  if (kind === 'reflection') {
    return { valence: 0.35, arousal: 0.32 };
  }
  return { valence: 0.2, arousal: 0.35 };
}

function affectiveAffinity(current: AffectiveState, engram: MnemosEngram): number {
  const dv = current.valence - engram.valence;
  const da = current.arousal - engram.arousal;
  const dist = Math.sqrt(dv * dv + da * da); // max ~2.24
  let score = Math.max(0, 1 - dist / 2.24);
  if (current.preset === 'incident' && engram.kind === 'incident') {
    score = Math.min(1, score + 0.22);
  }
  if (current.preset === 'calm' && (engram.kind === 'architecture' || engram.kind === 'decision')) {
    score = Math.min(1, score + 0.14);
  }
  return Number(score.toFixed(3));
}

export function recallMnemos(
  workspace: MnemosWorkspaceState,
  query: string,
  options?: {
    scope?: MnemosScope;
    includeGlobal?: boolean;
    queryEmbedding?: number[] | null;
    limit?: number;
    now?: number;
  }
): MnemosRecallResult {
  const scope = options?.scope ?? workspace.activeScope;
  const includeGlobal = options?.includeGlobal ?? scope !== 'global';
  const limit = options?.limit ?? 8;
  const now = options?.now ?? Date.now();
  const qTokens = new Set(tokenizeMnemos(query));

  let suppressedCount = 0;
  const candidates: MnemosEngram[] = [];
  for (const e of workspace.engrams) {
    if (e.suppressed) {
      suppressedCount += 1;
      continue;
    }
    if (e.supersededBy) continue;
    if (e.scope !== scope && !(includeGlobal && e.scope === 'global')) continue;
    candidates.push(e);
  }

  const byId = new Map<string, MnemosEngram>(candidates.map((e) => [e.id, e]));
  const baseScores = new Map<string, { lexical: number; semantic: number; affect: number; strength: number; direct: number }>();

  for (const e of candidates) {
    let lexical = 0;
    if (qTokens.size > 0) {
      const eTokens = new Set([...tokenizeMnemos(e.content), ...e.tags.map((t) => t.toLowerCase())]);
      let overlap = 0;
      qTokens.forEach((t) => {
        if (eTokens.has(t)) overlap += 1;
      });
      lexical = overlap / qTokens.size;
      if (e.content.toLowerCase().includes(query.trim().toLowerCase()) && query.trim().length >= 3) {
        lexical = Math.min(1, lexical + 0.25);
      }
    } else {
      lexical = 0.25;
    }

    const semantic = options?.queryEmbedding ? cosineSimilarity(options.queryEmbedding, e.embedding) : 0;
    const affect = workspace.flags.affectiveRouting ? affectiveAffinity(workspace.currentAffect, e) : 0;
    const ageDays = Math.max(0, (now - (e.lastRecalledAt ?? e.updatedAt)) / 86_400_000);
    const recency = Math.exp(-0.04 * ageDays);
    const strength = Math.max(0.15, Math.min(1, e.strength * (0.65 + 0.35 * recency)));

    const contentRelevance =
      options?.queryEmbedding && e.embedding ? 0.45 * lexical + 0.55 * semantic : lexical;
    const direct = workspace.flags.affectiveRouting
      ? 0.58 * contentRelevance + 0.30 * affect + 0.12 * strength
      : 0.80 * contentRelevance + 0.20 * strength;

    baseScores.set(e.id, { lexical, semantic, affect, strength, direct });
  }

  // Optional 1-hop spreading activation over weighted associative engram links
  const spreadScores = new Map<string, { value: number; fromId: string }>();
  const activatedIds: string[] = [];

  if (workspace.flags.spreadingActivation) {
    const seeds = candidates
      .map((e) => ({ e, direct: baseScores.get(e.id)?.direct ?? 0 }))
      .filter((x) => x.direct >= 0.22)
      .sort((a, b) => b.direct - a.direct)
      .slice(0, 3);

    for (const seed of seeds) {
      activatedIds.push(seed.e.id);
      for (const link of seed.e.links) {
        if (!byId.has(link.targetId) || link.targetId === seed.e.id) continue;
        const boost = Math.min(0.45, seed.direct * link.weight * 0.55);
        const prev = spreadScores.get(link.targetId);
        if (!prev || boost > prev.value) {
          spreadScores.set(link.targetId, { value: boost, fromId: seed.e.id });
        }
      }
    }
  }

  const hits: MnemosRecallHit[] = candidates
    .map((engram) => {
      const b = baseScores.get(engram.id)!;
      const sp = spreadScores.get(engram.id);
      const spread = sp ? sp.value : 0;
      const score = b.direct + spread;
      return {
        engram,
        score: Number(score.toFixed(3)),
        lexical: Number(b.lexical.toFixed(3)),
        semantic: Number(b.semantic.toFixed(3)),
        affect: Number(b.affect.toFixed(3)),
        spread: Number(spread.toFixed(3)),
        strength: Number(b.strength.toFixed(3)),
        viaSpreadFrom: sp && sp.value > 0.05 ? sp.fromId : undefined,
      };
    })
    .filter((h) => qTokens.size === 0 || h.lexical > 0 || h.semantic >= 0.35 || h.spread > 0.05 || (workspace.flags.affectiveRouting && h.affect >= 0.72))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return { hits, suppressedCount, activatedIds };
}

export function correctEngramWithVersion(
  workspace: MnemosWorkspaceState,
  engramId: string,
  expectedVersion: number,
  newContent: string,
  options?: { source?: string; reason?: string; now?: number }
): CorrectEngramResult {
  const target = workspace.engrams.find((e) => e.id === engramId);
  if (!target) {
    return { ok: false, error: 'Engram not found.', workspace };
  }
  if (target.suppressed) {
    return { ok: false, error: 'Cannot correct a forgotten/suppressed engram.', workspace };
  }
  if (target.version !== expectedVersion) {
    return {
      ok: false,
      error: `Version conflict: expected v${expectedVersion}, current is v${target.version}. Refresh before saving.`,
      workspace,
    };
  }
  const trimmed = newContent.trim();
  if (trimmed.length < 4) {
    return { ok: false, error: 'Corrected content is too short.', workspace };
  }

  const now = options?.now ?? Date.now();
  const createdId = `mn_${now}_v${target.version + 1}`;
  const affect = inferAffectForText(trimmed, target.kind);
  const created: MnemosEngram = {
    ...target,
    id: createdId,
    content: trimmed,
    source: options?.source || 'explicit-correction',
    version: target.version + 1,
    supersedes: target.id,
    supersededBy: undefined,
    updatedAt: now,
    surprisal: computeSurprisal(trimmed, workspace.engrams, target.scope),
    valence: affect.valence,
    arousal: affect.arousal,
    embedding: undefined,
  };

  const engrams = [
    created,
    ...workspace.engrams.map((e) =>
      e.id === target.id ? { ...e, supersededBy: createdId, updatedAt: now } : e
    ),
  ];

  const journalEntry: MnemosJournalEntry = {
    id: `mj_${now}`,
    timestamp: now,
    scope: target.scope,
    action: 'correct',
    summary: `Superseded v${target.version} → v${created.version}${options?.reason ? ` (${options.reason})` : ''}: ${trimmed.slice(0, 72)}`,
    engramId: createdId,
  };

  return {
    ok: true,
    created,
    workspace: {
      ...workspace,
      engrams,
      journal: [journalEntry, ...workspace.journal].slice(0, 80),
    },
  };
}

export function forgetEngram(
  workspace: MnemosWorkspaceState,
  engramId: string,
  reason = 'User requested forget suppression',
  now = Date.now()
): MnemosWorkspaceState {
  const target = workspace.engrams.find((e) => e.id === engramId);
  if (!target) return workspace;

  const tombstone: MnemosTombstone = {
    id: `mt_${now}`,
    engramId: target.id,
    fingerprint: fingerprintContent(target.content),
    preview: target.content.slice(0, 120),
    reason: reason.trim() || 'Forgotten',
    scope: target.scope,
    forgottenAt: now,
  };

  const journalEntry: MnemosJournalEntry = {
    id: `mj_${now}`,
    timestamp: now,
    scope: target.scope,
    action: 'forget',
    summary: `Suppressed "${target.content.slice(0, 56)}" (${tombstone.reason})`,
    engramId: target.id,
  };

  return {
    ...workspace,
    engrams: workspace.engrams.map((e) =>
      e.id === engramId ? { ...e, suppressed: true, updatedAt: now } : e
    ),
    tombstones: [tombstone, ...workspace.tombstones.filter((t) => t.fingerprint !== tombstone.fingerprint)],
    journal: [journalEntry, ...workspace.journal].slice(0, 80),
  };
}

export function applyRecallPlasticity(
  engrams: MnemosEngram[],
  hitIds: string[],
  now = Date.now()
): MnemosEngram[] {
  const hitSet = new Set(hitIds);
  return engrams.map((e) => {
    if (!hitSet.has(e.id)) return e;
    return {
      ...e,
      recallCount: e.recallCount + 1,
      lastRecalledAt: now,
      strength: Number(Math.min(1, e.strength + 0.08 * (1 - e.strength)).toFixed(2)),
    };
  });
}

export function applySleepDecayAndBoost(
  engrams: MnemosEngram[],
  strengthenIds: string[],
  softenIds: string[],
  now = Date.now()
): MnemosEngram[] {
  const up = new Set(strengthenIds);
  const down = new Set(softenIds);
  return engrams.map((e) => {
    if (e.suppressed) return e;
    if (up.has(e.id)) {
      return { ...e, strength: Number(Math.min(1, e.strength + 0.14).toFixed(2)), updatedAt: now };
    }
    if (down.has(e.id)) {
      return { ...e, strength: Number(Math.max(0.18, e.strength - 0.12).toFixed(2)), updatedAt: now };
    }
    const ageDays = Math.max(0, (now - (e.lastRecalledAt ?? e.updatedAt)) / 86_400_000);
    if (ageDays > 3 && e.kind !== 'reflection' && e.recallCount === 0) {
      return { ...e, strength: Number(Math.max(0.2, e.strength - 0.04).toFixed(2)) };
    }
    return e;
  });
}

export function exportMnemosJson(workspace: MnemosWorkspaceState): string {
  return JSON.stringify(
    {
      format: 'mnemos-vault-v1',
      exportedAt: new Date().toISOString(),
      projectName: workspace.projectName,
      workspaceName: workspace.workspaceName,
      flags: workspace.flags,
      engrams: workspace.engrams.filter((e) => !e.suppressed),
      tombstones: workspace.tombstones,
      handoffs: workspace.handoffs,
    },
    null,
    2
  );
}

export function parseAndImportMnemos(
  rawJson: string,
  existing: MnemosWorkspaceState
): { workspace?: MnemosWorkspaceState; importedCount: number; suppressedSkipped: number; error?: string } {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.engrams)) {
      return { importedCount: 0, suppressedSkipped: 0, error: 'Invalid Mnemos JSON: missing engrams array.' };
    }

    const now = Date.now();
    const mergedTombstones: MnemosTombstone[] = [...existing.tombstones];
    if (Array.isArray(parsed.tombstones)) {
      for (const rawT of parsed.tombstones as Array<Record<string, unknown>>) {
        if (!rawT || typeof rawT !== 'object' || !rawT.fingerprint) continue;
        const fp = String(rawT.fingerprint);
        if (!mergedTombstones.some((t) => t.fingerprint === fp)) {
          mergedTombstones.push({
            id: String(rawT.id || `mt_imp_${now}_${mergedTombstones.length}`),
            engramId: String(rawT.engramId || ''),
            fingerprint: fp,
            preview: String(rawT.preview || '').slice(0, 120),
            reason: String(rawT.reason || 'Imported suppression').slice(0, 120),
            scope: (['project', 'workspace', 'global'].includes(String(rawT.scope))
              ? String(rawT.scope)
              : 'project') as MnemosScope,
            forgottenAt: Number(rawT.forgottenAt) || now,
          });
        }
      }
    }

    const validScopes = new Set<MnemosScope>(['project', 'workspace', 'global']);
    const validKinds = new Set<MnemosKind>([
      'preference', 'decision', 'incident', 'architecture', 'fact', 'reflection',
    ]);
    const existingIds = new Set(existing.engrams.map((e) => e.id));
    let importedCount = 0;
    let suppressedSkipped = 0;
    const toAdd: MnemosEngram[] = [];

    for (const rawE of parsed.engrams as Array<Record<string, unknown>>) {
      if (!rawE || typeof rawE !== 'object' || !rawE.content) continue;
      const content = String(rawE.content).trim();
      if (content.length < 4) continue;
      const scope = validScopes.has(String(rawE.scope) as MnemosScope)
        ? (String(rawE.scope) as MnemosScope)
        : existing.activeScope;

      // Enforce forget suppression on replay/import!
      if (isSuppressedByTombstone(mergedTombstones, content, scope)) {
        suppressedSkipped += 1;
        continue;
      }

      const id = String(rawE.id || `mn_imp_${now}_${importedCount}`);
      if (existingIds.has(id)) continue;
      existingIds.add(id);

      const kind = validKinds.has(String(rawE.kind) as MnemosKind)
        ? (String(rawE.kind) as MnemosKind)
        : 'fact';
      const affect = inferAffectForText(content, kind);
      toAdd.push({
        id,
        scope,
        kind,
        content,
        source: String(rawE.source || 'import'),
        version: Math.max(1, Number(rawE.version) || 1),
        supersedes: rawE.supersedes ? String(rawE.supersedes) : undefined,
        supersededBy: rawE.supersededBy ? String(rawE.supersededBy) : undefined,
        createdAt: Number(rawE.createdAt) || now,
        updatedAt: Number(rawE.updatedAt) || now,
        lastRecalledAt: rawE.lastRecalledAt ? Number(rawE.lastRecalledAt) : undefined,
        recallCount: Math.max(0, Number(rawE.recallCount) || 0),
        strength: Math.max(0.15, Math.min(1, Number(rawE.strength) || 0.72)),
        surprisal: Math.max(0.05, Math.min(0.99, Number(rawE.surprisal) || 0.55)),
        valence: Number.isFinite(Number(rawE.valence)) ? Number(rawE.valence) : affect.valence,
        arousal: Number.isFinite(Number(rawE.arousal)) ? Number(rawE.arousal) : affect.arousal,
        tags: Array.isArray(rawE.tags) ? rawE.tags.map(String).slice(0, 6) : [],
        links: Array.isArray(rawE.links)
          ? rawE.links
              .filter((l): l is { targetId: string; weight: number; reason?: string } =>
                Boolean(l && typeof l === 'object' && (l as Record<string, unknown>).targetId)
              )
              .map((l) => ({
                targetId: String(l.targetId),
                weight: Math.max(0.1, Math.min(1, Number(l.weight) || 0.6)),
                reason: l.reason ? String(l.reason) : undefined,
              }))
          : [],
        embedding: Array.isArray(rawE.embedding) ? rawE.embedding.map(Number) : undefined,
      });
      importedCount += 1;
    }

    const journalEntry: MnemosJournalEntry = {
      id: `mj_${now}`,
      timestamp: now,
      scope: existing.activeScope,
      action: 'import',
      summary: `Imported ${importedCount} engram(s)${suppressedSkipped > 0 ? `, blocked ${suppressedSkipped} by tombstones` : ''}.`,
    };

    return {
      importedCount,
      suppressedSkipped,
      workspace: {
        ...existing,
        engrams: [...toAdd, ...existing.engrams],
        tombstones: mergedTombstones,
        journal: [journalEntry, ...existing.journal].slice(0, 80),
      },
    };
  } catch {
    return { importedCount: 0, suppressedSkipped: 0, error: 'Could not parse JSON file.' };
  }
}

export function createInitialMnemosWorkspace(): MnemosWorkspaceState {
  const now = Date.now();
  const h = 3_600_000;
  return {
    activeScope: 'project',
    projectName: 'OpenUltron Mobile',
    workspaceName: 'Personal AI Lab',
    flags: { ...DEFAULT_MNEMOS_FLAGS },
    currentAffect: { ...AFFECTIVE_PRESETS.calm },
    engrams: [
      {
        id: 'mn_seed_1',
        scope: 'project',
        kind: 'incident',
        content:
          'TTS HTTP 429 caused silent robotic browser voice fallback; fixed with dual Gemini TTS failover (flash-lite-tts → flash-tts), cooldown map, and removing silent speechSynthesis fallback.',
        source: 'voice-fix-commit',
        version: 1,
        createdAt: now - 14 * h,
        updatedAt: now - 14 * h,
        lastRecalledAt: now - 2 * h,
        recallCount: 4,
        strength: 0.92,
        surprisal: 0.91,
        valence: -0.78,
        arousal: 0.9,
        tags: ['tts', '429', 'voice', 'incident'],
        links: [
          { targetId: 'mn_seed_2', weight: 0.85, reason: 'Same quota cooldown pattern' },
          { targetId: 'mn_seed_4', weight: 0.65, reason: 'Preserves Hinglish natural speech' },
        ],
      },
      {
        id: 'mn_seed_2',
        scope: 'project',
        kind: 'incident',
        content:
          'Multi-step Letta calls stalled for 69s waiting on primary model retries; fixed with an 8s PRIMARY_ATTEMPT_TIMEOUT_MS and primaryModelBlockedUntil cooldown cutting latency to ~3.2s.',
        source: 'latency-audit',
        version: 1,
        createdAt: now - 10 * h,
        updatedAt: now - 10 * h,
        lastRecalledAt: now - 4 * h,
        recallCount: 3,
        strength: 0.88,
        surprisal: 0.86,
        valence: -0.68,
        arousal: 0.84,
        tags: ['latency', 'timeout', 'fallback', 'incident'],
        links: [{ targetId: 'mn_seed_1', weight: 0.85, reason: 'Shared retry-after cooldown' }],
      },
      {
        id: 'mn_seed_3',
        scope: 'project',
        kind: 'architecture',
        content:
          'OpenUltron Mobile runs React 19 + Vite SPA served by Express server.ts on port 3000 with server-side @google/genai calls and localStorage persistence for offline PWA support.',
        source: 'architecture-doc',
        version: 1,
        createdAt: now - 36 * h,
        updatedAt: now - 20 * h,
        recallCount: 2,
        strength: 0.82,
        surprisal: 0.64,
        valence: 0.52,
        arousal: 0.22,
        tags: ['architecture', 'express', 'vite', 'pwa'],
        links: [{ targetId: 'mn_seed_5', weight: 0.72, reason: 'Scoped memory engines run locally' }],
      },
      {
        id: 'mn_seed_4',
        scope: 'global',
        kind: 'preference',
        content:
          'User prefers concise Hinglish explanations (2-3 plain sentences) with zero silent robotic browser voice fallbacks and clear honesty about local-only vs desktop features.',
        source: 'user-explicit',
        version: 2,
        supersedes: 'mn_seed_4_v1',
        createdAt: now - 48 * h,
        updatedAt: now - 12 * h,
        lastRecalledAt: now - h,
        recallCount: 6,
        strength: 0.96,
        surprisal: 0.74,
        valence: 0.62,
        arousal: 0.2,
        tags: ['hinglish', 'voice', 'concise', 'preference'],
        links: [{ targetId: 'mn_seed_1', weight: 0.7, reason: 'Drives voice UX guarantee' }],
      },
      {
        id: 'mn_seed_5',
        scope: 'workspace',
        kind: 'decision',
        content:
          'Integrated Smallville, Letta OS, Hindsight, and Mnemos as isolated memory/agent tabs sharing Agents quick-launch buttons and slash commands.',
        source: 'workspace-plan',
        version: 1,
        createdAt: now - 5 * h,
        updatedAt: now - 5 * h,
        recallCount: 1,
        strength: 0.78,
        surprisal: 0.72,
        valence: 0.48,
        arousal: 0.34,
        tags: ['memory', 'agents', 'letta', 'hindsight', 'mnemos'],
        links: [{ targetId: 'mn_seed_3', weight: 0.72, reason: 'Built on same Express + PWA stack' }],
      },
    ],
    tombstones: [],
    journal: [
      {
        id: 'mj_seed_1',
        timestamp: now - 2 * h,
        scope: 'project',
        action: 'handoff',
        summary: 'Initialized Mnemos continuity layer with scoped vault, tombstones, and opt-in biomimetic toggles.',
      },
      {
        id: 'mj_seed_2',
        timestamp: now - 10 * h,
        scope: 'project',
        action: 'store',
        summary: 'Captured 69s → 3.2s model fallback timeout fix as high-surprisal incident engram.',
        engramId: 'mn_seed_2',
      },
    ],
    handoffs: {
      project: {
        scope: 'project',
        summary:
          'OpenUltron voice reliability (dual TTS failover, no robotic fallback) and 8s primary model timeout cooldown are live. Ready for cross-session continuity and biomimetic upkeep passes.',
        activePriorities: [
          'Keep neural voice mode free of silent browser TTS fallback',
          'Verify biomimetic recall toggles against baseline explicit recall',
        ],
        openQuestions: [
          'Which scope (project vs global) should receive auto-extracted chat facts?',
        ],
        updatedAt: now - 2 * h,
      },
      workspace: {
        scope: 'workspace',
        summary:
          'Personal AI Lab hosts Smallville, Letta OS, Hindsight, and Mnemos memory experiments inside the mobile PWA.',
        activePriorities: ['Compare Hindsight TEMPR vs Mnemos affective routing'],
        openQuestions: ['Export consolidated snapshot before next reset?'],
        updatedAt: now - 5 * h,
      },
      global: {
        scope: 'global',
        summary: 'Default user preference: concise Hinglish replies, transparent feature parity notes, 44px mobile controls.',
        activePriorities: ['Preserve concise Hinglish communication style'],
        openQuestions: [],
        updatedAt: now - 12 * h,
      },
    },
  };
}
