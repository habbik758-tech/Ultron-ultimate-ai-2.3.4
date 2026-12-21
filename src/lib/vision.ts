export type VisionLanguage = 'English' | 'Hinglish' | 'Hindi';

export type VisionMode =
  | 'scene'
  | 'ocr'
  | 'document'
  | 'explain'
  | 'food'
  | 'compare'
  | 'followup';

export type VisionEntityCategory =
  | 'object'
  | 'person'
  | 'animal'
  | 'building'
  | 'surroundings'
  | 'activity';

export type VisionConfidence = 'confirmed' | 'uncertain';
export type VisionOverallConfidence = 'high' | 'medium' | 'low';

export interface VisionEntity {
  label: string;
  category: VisionEntityCategory;
  details: string;
  confidence: VisionConfidence;
}

export interface VisionRelationship {
  subject: string;
  relation: string;
  object: string;
  evidence: string;
}

export interface VisionObservation {
  claim: string;
  evidence: string;
}

export interface VisionUncertainItem {
  guess: string;
  reason: string;
}

export interface VisionActivity {
  actor: string;
  action: string;
  evidence: string;
  confidence: VisionConfidence;
}

export interface VisionReasoningStep {
  step: string;
  evidence: string;
}

export interface VisionDocumentField {
  key: string;
  value: string;
  confidence: VisionConfidence;
}

export interface VisionDocumentInfo {
  docType: string;
  title: string;
  language: string;
  keyFields: VisionDocumentField[];
  summary: string;
}

export interface VisionDifferenceItem {
  aspect: string;
  imageA: string;
  imageB: string;
  evidence: string;
}

export interface VisionComparison {
  overview: string;
  similarities: string[];
  differences: VisionDifferenceItem[];
  changes: string[];
}

export interface VisionAnalysis {
  summary: string;
  sceneContext?: string;
  overallConfidence?: VisionOverallConfidence;
  entities: VisionEntity[];
  relationships: VisionRelationship[];
  activities?: VisionActivity[];
  reasoningSteps?: VisionReasoningStep[];
  happening: string;
  confirmedObservations: VisionObservation[];
  uncertainGuesses: VisionUncertainItem[];
  ocrText: string;
  documentInfo?: VisionDocumentInfo | null;
  comparison?: VisionComparison | null;
  clarifyingQuestion: string;
  suggestedQuestions: string[];
  reply: string;
  mode?: VisionMode;
  modelUsed?: string;
  latencyMs?: number;
  imageCount?: number;
}

export interface VisionHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface VisionTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: VisionLanguage;
  mode?: VisionMode;
  analysis?: VisionAnalysis;
  timestamp: number;
  error?: boolean;
  imageLabels?: string[];
}

export interface VisionPersistedSession {
  version: 1;
  language: VisionLanguage;
  selectedMode: Exclude<VisionMode, 'followup'>;
  imageLabels: string[];
  turns: VisionTurn[];
  lastAnalysis: VisionAnalysis | null;
  savedAt: number;
}

export const VISION_SESSION_STORAGE_KEY = 'openultron_vision_session_v1';

const VALID_CATEGORIES = new Set<VisionEntityCategory>([
  'object',
  'person',
  'animal',
  'building',
  'surroundings',
  'activity',
]);

const VALID_MODES = new Set<VisionMode>([
  'scene',
  'ocr',
  'document',
  'explain',
  'food',
  'compare',
  'followup',
]);

const VALID_OVERALL_CONF = new Set<VisionOverallConfidence>(['high', 'medium', 'low']);

export function normalizeVisionMode(value: unknown, fallback: VisionMode = 'scene'): VisionMode {
  return typeof value === 'string' && VALID_MODES.has(value as VisionMode)
    ? (value as VisionMode)
    : fallback;
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/**
 * Detects whether a user's question asks to read/extract visible text (OCR)
 * across English, Hinglish, and Hindi scripts.
 */
export function detectOcrIntent(prompt: string, mode?: VisionMode): boolean {
  if (mode === 'ocr' || mode === 'document') return true;
  if (!prompt) return false;
  const lower = prompt.toLowerCase();
  const patterns = [
    /\bocr\b/,
    /\bread\s+(?:the\s+|this\s+|all\s+)?text\b/,
    /\bextract\s+(?:the\s+|all\s+)?text\b/,
    /\btranscribe\b/,
    /\bwhat\s+(?:is\s+written|does\s+(?:it|this|the\s+\w+)\s+say)\b/,
    /\blikha\s+hai\b/,
    /\bpadh(?:o|na|ke)?\b/,
    /\btext\s+(?:padh|bata|nikal|read)\b/,
    /\b(?:receipt|invoice|label|signboard|board|bill|note|document|caption|page|menu|certificate|form|prescription)\b/,
    /लिखा\s*है|पढ़|टेक्स्ट|अक्षर|बिल|साइन|रसीद|दस्तावेज़|फॉर्म/,
  ];
  return patterns.some((re) => re.test(lower));
}

export function detectDocumentIntent(prompt: string, mode?: VisionMode): boolean {
  if (mode === 'document') return true;
  if (!prompt) return false;
  const lower = prompt.toLowerCase();
  return /\b(receipt|invoice|bill|form|document|certificate|id card|prescription|table|statement|report|contract|menu)\b|रसीद|बिल|दस्तावेज़|फॉर्म|प्रमाण/.test(
    lower
  );
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function extractFirstJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = stripJsonFences(raw);
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // try slicing outermost braces
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Normalizes a structured model output into a safe VisionAnalysis object.
 * Never fabricates entities, relationships, activities, OCR, or comparisons.
 */
export function parseVisionAnalysis(
  rawText: string,
  options?: { mode?: VisionMode; modelUsed?: string; latencyMs?: number; imageCount?: number }
): VisionAnalysis {
  const mode = options?.mode ?? 'scene';
  const obj = extractFirstJsonObject(rawText);

  if (!obj) {
    const fallbackText = cleanText(rawText, 3500);
    return {
      summary: fallbackText,
      sceneContext: '',
      overallConfidence: undefined,
      entities: [],
      relationships: [],
      activities: [],
      reasoningSteps: [],
      happening: '',
      confirmedObservations: [],
      uncertainGuesses: [],
      ocrText: '',
      documentInfo: null,
      comparison: null,
      clarifyingQuestion: '',
      suggestedQuestions: [],
      reply: fallbackText || 'Could not extract details from this image frame.',
      mode,
      modelUsed: options?.modelUsed,
      latencyMs: options?.latencyMs,
      imageCount: options?.imageCount,
    };
  }

  const entities: VisionEntity[] = Array.isArray(obj.entities)
    ? obj.entities
        .map((item): VisionEntity | null => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const label = cleanText(rec.label, 80);
          if (!label) return null;
          const catRaw = cleanText(rec.category, 30).toLowerCase() as VisionEntityCategory;
          const category = VALID_CATEGORIES.has(catRaw) ? catRaw : 'object';
          const confRaw = cleanText(rec.confidence, 20).toLowerCase();
          const confidence: VisionConfidence = confRaw === 'uncertain' ? 'uncertain' : 'confirmed';
          return {
            label,
            category,
            details: cleanText(rec.details, 240),
            confidence,
          };
        })
        .filter((e): e is VisionEntity => Boolean(e))
        .slice(0, 24)
    : [];

  const relationships: VisionRelationship[] = Array.isArray(obj.relationships)
    ? obj.relationships
        .map((item): VisionRelationship | null => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const subject = cleanText(rec.subject, 80);
          const relation = cleanText(rec.relation, 90);
          const object = cleanText(rec.object, 80);
          if (!subject || !relation || !object) return null;
          return {
            subject,
            relation,
            object,
            evidence: cleanText(rec.evidence, 240),
          };
        })
        .filter((r): r is VisionRelationship => Boolean(r))
        .slice(0, 14)
    : [];

  const activities: VisionActivity[] = Array.isArray(obj.activities)
    ? obj.activities
        .map((item): VisionActivity | null => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const action = cleanText(rec.action, 160);
          if (!action) return null;
          const confRaw = cleanText(rec.confidence, 20).toLowerCase();
          return {
            actor: cleanText(rec.actor, 80) || 'Subject',
            action,
            evidence: cleanText(rec.evidence, 240),
            confidence: confRaw === 'uncertain' ? 'uncertain' : 'confirmed',
          };
        })
        .filter((a): a is VisionActivity => Boolean(a))
        .slice(0, 10)
    : [];

  const reasoningSteps: VisionReasoningStep[] = Array.isArray(obj.reasoningSteps)
    ? obj.reasoningSteps
        .map((item): VisionReasoningStep | null => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const step = cleanText(rec.step, 260);
          if (!step) return null;
          return {
            step,
            evidence: cleanText(rec.evidence, 240),
          };
        })
        .filter((s): s is VisionReasoningStep => Boolean(s))
        .slice(0, 8)
    : [];

  const confirmedObservations: VisionObservation[] = Array.isArray(obj.confirmedObservations)
    ? obj.confirmedObservations
        .map((item): VisionObservation | null => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const claim = cleanText(rec.claim, 240);
          if (!claim) return null;
          return {
            claim,
            evidence: cleanText(rec.evidence, 240),
          };
        })
        .filter((o): o is VisionObservation => Boolean(o))
        .slice(0, 12)
    : [];

  const uncertainGuesses: VisionUncertainItem[] = Array.isArray(obj.uncertainGuesses)
    ? obj.uncertainGuesses
        .map((item): VisionUncertainItem | null => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const guess = cleanText(rec.guess, 240);
          if (!guess) return null;
          return {
            guess,
            reason: cleanText(rec.reason, 220),
          };
        })
        .filter((u): u is VisionUncertainItem => Boolean(u))
        .slice(0, 10)
    : [];

  let documentInfo: VisionDocumentInfo | null = null;
  if (obj.documentInfo && typeof obj.documentInfo === 'object' && !Array.isArray(obj.documentInfo)) {
    const doc = obj.documentInfo as Record<string, unknown>;
    const docType = cleanText(doc.docType, 80);
    const title = cleanText(doc.title, 160);
    const language = cleanText(doc.language, 60);
    const docSummary = cleanText(doc.summary, 400);
    const keyFields: VisionDocumentField[] = Array.isArray(doc.keyFields)
      ? doc.keyFields
          .map((item): VisionDocumentField | null => {
            if (!item || typeof item !== 'object') return null;
            const rec = item as Record<string, unknown>;
            const key = cleanText(rec.key, 80);
            const value = cleanText(rec.value, 220);
            if (!key || !value) return null;
            const confRaw = cleanText(rec.confidence, 20).toLowerCase();
            return {
              key,
              value,
              confidence: confRaw === 'uncertain' ? 'uncertain' : 'confirmed',
            };
          })
          .filter((f): f is VisionDocumentField => Boolean(f))
          .slice(0, 18)
      : [];
    if (docType || title || docSummary || keyFields.length > 0) {
      documentInfo = { docType, title, language, keyFields, summary: docSummary };
    }
  }

  let comparison: VisionComparison | null = null;
  if (obj.comparison && typeof obj.comparison === 'object' && !Array.isArray(obj.comparison)) {
    const cmp = obj.comparison as Record<string, unknown>;
    const overview = cleanText(cmp.overview, 600);
    const similarities = Array.isArray(cmp.similarities)
      ? cmp.similarities.map((s) => cleanText(s, 220)).filter(Boolean).slice(0, 10)
      : [];
    const changes = Array.isArray(cmp.changes)
      ? cmp.changes.map((c) => cleanText(c, 220)).filter(Boolean).slice(0, 10)
      : [];
    const differences: VisionDifferenceItem[] = Array.isArray(cmp.differences)
      ? cmp.differences
          .map((item): VisionDifferenceItem | null => {
            if (!item || typeof item !== 'object') return null;
            const rec = item as Record<string, unknown>;
            const aspect = cleanText(rec.aspect, 90);
            const imageA = cleanText(rec.imageA, 220);
            const imageB = cleanText(rec.imageB, 220);
            if (!aspect && !imageA && !imageB) return null;
            return {
              aspect: aspect || 'Difference',
              imageA,
              imageB,
              evidence: cleanText(rec.evidence, 220),
            };
          })
          .filter((d): d is VisionDifferenceItem => Boolean(d))
          .slice(0, 12)
      : [];
    if (overview || similarities.length > 0 || differences.length > 0 || changes.length > 0) {
      comparison = { overview, similarities, differences, changes };
    }
  }

  const suggestedQuestions = Array.isArray(obj.suggestedQuestions)
    ? obj.suggestedQuestions
        .map((q) => cleanText(q, 120))
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const overallConfRaw = cleanText(obj.overallConfidence, 20).toLowerCase() as VisionOverallConfidence;
  const overallConfidence = VALID_OVERALL_CONF.has(overallConfRaw) ? overallConfRaw : undefined;
  const summary = cleanText(obj.summary, 1200);
  const sceneContext = cleanText(obj.sceneContext, 600);
  const happening = cleanText(obj.happening, 900);
  const ocrText = cleanText(obj.ocrText, 4000);
  const clarifyingQuestion = cleanText(obj.clarifyingQuestion, 300);
  const explicitReply = cleanText(obj.reply, 2200);

  const replyParts = [
    explicitReply || summary,
    !explicitReply && happening ? happening : '',
    !explicitReply && (mode === 'ocr' || mode === 'document') && ocrText ? ocrText : '',
    !explicitReply && clarifyingQuestion ? clarifyingQuestion : '',
  ].filter(Boolean);

  return {
    summary: summary || explicitReply,
    sceneContext,
    overallConfidence,
    entities,
    relationships,
    activities,
    reasoningSteps,
    happening,
    confirmedObservations,
    uncertainGuesses,
    ocrText,
    documentInfo,
    comparison,
    clarifyingQuestion,
    suggestedQuestions,
    reply: replyParts.join('\n\n') || 'Could not extract details from this image frame.',
    mode,
    modelUsed: options?.modelUsed,
    latencyMs: options?.latencyMs,
    imageCount: options?.imageCount,
  };
}

/**
 * Formats a concise factual summary of a prior VisionAnalysis so follow-up
 * calls keep grounded continuity alongside the real image frame(s).
 */
export function buildVisionContextSummary(analysis: Partial<VisionAnalysis> | null | undefined): string {
  if (!analysis || typeof analysis !== 'object') return '';
  const lines: string[] = [];
  if (analysis.summary) lines.push(`Prior summary: ${cleanText(analysis.summary, 400)}`);
  if (analysis.sceneContext) lines.push(`Prior scene context: ${cleanText(analysis.sceneContext, 260)}`);
  if (analysis.happening) lines.push(`Prior scene activity: ${cleanText(analysis.happening, 300)}`);
  if (Array.isArray(analysis.entities) && analysis.entities.length > 0) {
    const items = analysis.entities
      .slice(0, 12)
      .map((e) => `${cleanText(e.label, 50)} (${e.category}, ${e.confidence})`)
      .filter(Boolean);
    if (items.length > 0) lines.push(`Prior entities: ${items.join('; ')}`);
  }
  if (Array.isArray(analysis.activities) && analysis.activities.length > 0) {
    const acts = analysis.activities
      .slice(0, 6)
      .map((a) => `${cleanText(a.actor, 40)}: ${cleanText(a.action, 80)} (${a.confidence})`)
      .filter(Boolean);
    if (acts.length > 0) lines.push(`Prior activities: ${acts.join('; ')}`);
  }
  if (Array.isArray(analysis.relationships) && analysis.relationships.length > 0) {
    const rels = analysis.relationships
      .slice(0, 8)
      .map((r) => `${cleanText(r.subject, 40)} ${cleanText(r.relation, 40)} ${cleanText(r.object, 40)}`)
      .filter(Boolean);
    if (rels.length > 0) lines.push(`Prior relationships: ${rels.join('; ')}`);
  }
  if (Array.isArray(analysis.uncertainGuesses) && analysis.uncertainGuesses.length > 0) {
    const unc = analysis.uncertainGuesses
      .slice(0, 5)
      .map((u) => cleanText(u.guess, 80))
      .filter(Boolean);
    if (unc.length > 0) lines.push(`Previously flagged uncertain: ${unc.join('; ')}`);
  }
  if (analysis.documentInfo && analysis.documentInfo.docType) {
    lines.push(
      `Prior document: ${cleanText(analysis.documentInfo.docType, 60)} ${cleanText(
        analysis.documentInfo.title,
        100
      )}`.trim()
    );
  }
  if (analysis.comparison && analysis.comparison.overview) {
    lines.push(`Prior comparison: ${cleanText(analysis.comparison.overview, 260)}`);
  }
  if (analysis.ocrText) {
    lines.push(`Prior OCR text:\n${cleanText(analysis.ocrText, 700)}`);
  }
  return lines.join('\n');
}

export function buildVisionSpeakText(analysis: VisionAnalysis): string {
  const parts = [analysis.reply || analysis.summary];
  if (analysis.ocrText && !parts[0].includes(analysis.ocrText.slice(0, 40))) {
    parts.push(analysis.ocrText);
  }
  if (analysis.clarifyingQuestion && !parts[0].includes(analysis.clarifyingQuestion)) {
    parts.push(analysis.clarifyingQuestion);
  }
  return parts.filter(Boolean).join('. ');
}

/**
 * Safely persists visual conversation context (text + structured analyses, no
 * raw base64 blobs) to localStorage so conversations survive page reloads.
 */
export function safeSaveVisionSession(session: Omit<VisionPersistedSession, 'version' | 'savedAt'>): void {
  try {
    const payload: VisionPersistedSession = {
      version: 1,
      language: session.language,
      selectedMode: session.selectedMode,
      imageLabels: session.imageLabels.slice(0, 4),
      turns: session.turns.slice(-24),
      lastAnalysis: session.lastAnalysis,
      savedAt: Date.now(),
    };
    localStorage.setItem(VISION_SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function safeLoadVisionSession(): VisionPersistedSession | null {
  try {
    const raw = localStorage.getItem(VISION_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VisionPersistedSession>;
    if (parsed.version !== 1 || !Array.isArray(parsed.turns)) return null;
    const language: VisionLanguage =
      parsed.language === 'English' || parsed.language === 'Hindi' || parsed.language === 'Hinglish'
        ? parsed.language
        : 'Hinglish';
    const validPresetModes = new Set<Exclude<VisionMode, 'followup'>>([
      'scene',
      'ocr',
      'document',
      'explain',
      'food',
      'compare',
    ]);
    const selectedMode =
      parsed.selectedMode && validPresetModes.has(parsed.selectedMode) ? parsed.selectedMode : 'scene';
    return {
      version: 1,
      language,
      selectedMode,
      imageLabels: Array.isArray(parsed.imageLabels) ? parsed.imageLabels.slice(0, 4) : [],
      turns: parsed.turns.slice(-24),
      lastAnalysis: parsed.lastAnalysis ?? null,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearVisionSession(): void {
  try {
    localStorage.removeItem(VISION_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}
